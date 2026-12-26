import {
  HardwareEncoderTarget,
  RecordingFormatId,
  RecordingPreset,
  ResolutionId,
  StudioSettings,
} from '../types/studio';
import { HostHardwareSnapshot } from './hardwareOptimizer';

export type SmartPresetId = 'preset-low-pc' | 'preset-balanced' | 'preset-max-quality';
export type SimplePresetSelectionId = SmartPresetId | 'custom';

export interface SmartHardwarePreset {
  id: SmartPresetId;
  name: string;
  subtitle: string;
  badge: string;
  recommended: boolean;
  summary: string;
  bestFor: string;
  fpsImpactLabel: 'Minimal PC Load' | 'Low PC Load' | 'High-End GPU';
  resolutionLabel: string;
  fps: number;
  bitrateMbps: number;
  estimatedGbPerHour: number;
  codecShortLabel: string;
  captureModeLabel: string;
  recordingPreset: RecordingPreset;
}

export interface SmartHardwareContext {
  hw: HostHardwareSnapshot;
  isNativeDesktop: boolean;
  ffmpegAvailable: boolean;
  gpuEncoders: string[];
  ssdWriteMBps: number | null;
  monitorWidth?: number | null;
  monitorRefreshHz?: number | null;
}

export interface PcTestRecommendation {
  recommendedId: SmartPresetId;
  recommendedName: 'Low PC' | 'Balanced' | 'Max Quality';
  hardwareSummary: string;
  reason: string;
}

function resolveHardwareVendorAndArchiveCodec(
  hw: HostHardwareSnapshot,
  gpuEncoders: string[]
): {
  archiveFormat: RecordingFormatId;
  archiveShortLabel: string;
  archiveNativeCodec: NonNullable<StudioSettings['nativeGpuCaptureCodec']>;
  encoderTarget: HardwareEncoderTarget;
} {
  const lower = gpuEncoders.map((e) => e.toLowerCase());
  const renderer = (hw.gpuRenderer || '').toLowerCase();

  let encoderTarget: HardwareEncoderTarget = 'auto';
  if (
    renderer.includes('nvidia') ||
    renderer.includes('geforce') ||
    renderer.includes('rtx') ||
    renderer.includes('gtx')
  ) {
    encoderTarget = 'nvenc';
  } else if (
    renderer.includes('amd') ||
    renderer.includes('radeon') ||
    /\brx\s*\d{3,4}/i.test(renderer)
  ) {
    encoderTarget = 'amf';
  } else if (renderer.includes('apple')) {
    encoderTarget = 'videotoolbox';
  } else if (renderer.includes('intel') || renderer.includes('arc')) {
    encoderTarget = 'quicksync';
  } else if (lower.some((e) => e.includes('nvenc'))) {
    encoderTarget = 'nvenc';
  } else if (lower.some((e) => e.includes('amf'))) {
    encoderTarget = 'amf';
  } else if (lower.some((e) => e.includes('videotoolbox'))) {
    encoderTarget = 'videotoolbox';
  } else if (lower.some((e) => e.includes('qsv'))) {
    encoderTarget = 'quicksync';
  } else if (lower.some((e) => e.includes('vaapi'))) {
    encoderTarget = 'vaapi';
  }

  const hasHevcHw = lower.some((e) => e.includes('hevc_')) || Boolean(hw.supportsHevc);
  const hasAv1Hw = lower.some((e) => e.includes('av1_'));

  if (hasHevcHw) {
    return {
      archiveFormat: 'hevc-mp4',
      archiveShortLabel: 'H.265 MP4',
      archiveNativeCodec: 'hevc-8bit',
      encoderTarget,
    };
  }
  if (hasAv1Hw) {
    return {
      archiveFormat: 'av1-webm',
      archiveShortLabel: 'AV1 GPU',
      archiveNativeCodec: 'av1-8bit',
      encoderTarget,
    };
  }
  return {
    archiveFormat: 'h264-mp4',
    archiveShortLabel: 'H.264 MP4',
    archiveNativeCodec: 'h264-8bit',
    encoderTarget,
  };
}

function resolutionShortLabel(res: ResolutionId): string {
  switch (res) {
    case '1280x720':
      return '720p HD';
    case '1920x1080':
      return '1080p';
    case '2560x1440':
      return '1440p 2K';
    case '3840x2160':
      return '4K UHD';
    case '7680x4320':
      return '8K UHD';
    default:
      return res;
  }
}

function capResolutionToDisplay(desired: ResolutionId, screenWidth: number): ResolutionId {
  if (desired === '3840x2160' && screenWidth > 0 && screenWidth < 2560) {
    return screenWidth >= 1920 ? '1920x1080' : '1280x720';
  }
  if (desired === '2560x1440' && screenWidth > 0 && screenWidth < 1920) {
    return '1280x720';
  }
  return desired;
}

function computeEffectiveTier(ctx: SmartHardwareContext): {
  effectiveTier: HostHardwareSnapshot['tier'];
  hasDedicatedHwEncoder: boolean;
  slowDisk: boolean;
  verySlowDisk: boolean;
} {
  const { hw, gpuEncoders, ssdWriteMBps } = ctx;
  const renderer = (hw.gpuRenderer || '').toLowerCase();
  const hasDedicatedGpuString =
    /rtx|gtx|radeon\s+rx|arc\s+a\d|apple\s+m[1-9]/i.test(renderer) &&
    !/uhd\s+graphics|iris\s+xe|hd\s+graphics/i.test(renderer);
  const hasDedicatedHwEncoder =
    gpuEncoders.some((e) => /nvenc|amf|videotoolbox|qsv/i.test(e)) || hasDedicatedGpuString;
  const hasAv1Desktop = gpuEncoders.some((e) => /av1_/i.test(e));

  const effectiveTier: HostHardwareSnapshot['tier'] =
    hasAv1Desktop && hw.cpuThreads >= 8
      ? 'flagship'
      : hasDedicatedHwEncoder && hw.tier === 'ultralight'
        ? 'balanced'
        : hasDedicatedHwEncoder && hw.tier === 'balanced' && hw.cpuThreads >= 8
          ? 'performance'
          : hw.tier;

  const slowDisk = ssdWriteMBps !== null && ssdWriteMBps < 120;
  const verySlowDisk = ssdWriteMBps !== null && ssdWriteMBps < 60;

  return { effectiveTier, hasDedicatedHwEncoder, slowDisk, verySlowDisk };
}

/**
 * Evaluates a PC Test snapshot (GPU, CPU threads, RAM, display, and disk write speed)
 * and recommends the single clearest starting preset: Low PC, Balanced, or Max Quality.
 */
export function recommendPresetFromPcTest(ctx: SmartHardwareContext): PcTestRecommendation {
  const { hw, ssdWriteMBps } = ctx;
  const { effectiveTier, hasDedicatedHwEncoder, slowDisk, verySlowDisk } =
    computeEffectiveTier(ctx);

  const ssdPart = ssdWriteMBps !== null ? ` · ${Math.round(ssdWriteMBps)} MB/s storage` : '';
  const hardwareSummary = `${hw.gpuRenderer} · ${hw.cpuThreads} threads${ssdPart}`;

  if (
    effectiveTier === 'ultralight' ||
    verySlowDisk ||
    (hw.cpuThreads <= 4 && !hasDedicatedHwEncoder)
  ) {
    return {
      recommendedId: 'preset-low-pc',
      recommendedName: 'Low PC',
      hardwareSummary,
      reason: verySlowDisk
        ? 'Storage write speed is below 60 MB/s — Low PC keeps files light so recordings never drop frames.'
        : 'Low PC keeps CPU and GPU usage minimal so your games stay smooth with zero stutter.',
    };
  }

  if (effectiveTier === 'flagship' && !slowDisk && hw.cpuThreads >= 12) {
    return {
      recommendedId: 'preset-max-quality',
      recommendedName: 'Max Quality',
      hardwareSummary,
      reason:
        'Your high-end GPU and fast storage can record at Max Quality with full in-game FPS.',
    };
  }

  return {
    recommendedId: 'preset-balanced',
    recommendedName: 'Balanced',
    hardwareSummary,
    reason: slowDisk
      ? 'Balanced delivers crisp 60 FPS gameplay while keeping bitrates safe for your drive.'
      : 'Best balance of sharp 60 FPS video, zero in-game lag, and reasonable MP4 file sizes for your PC.',
  };
}

/**
 * Maps any activePresetId (including legacy preset IDs or saved custom preset IDs)
 * onto the 4 simple cards: Low PC, Balanced, Max Quality, or Custom.
 */
export function resolveActiveSimplePresetId(
  activePresetId: string | undefined | null
): SimplePresetSelectionId {
  const id = (activePresetId || '').trim();
  if (id === 'preset-low-pc' || id === 'smart-compact') {
    return 'preset-low-pc';
  }
  if (
    id === 'preset-balanced' ||
    id === 'smart-optimal' ||
    id === 'smart-competitive' ||
    id === 'preset-1440p-balanced'
  ) {
    return 'preset-balanced';
  }
  if (id === 'preset-max-quality' || id === 'smart-quality') {
    return 'preset-max-quality';
  }
  return 'custom';
}

/**
 * Builds the 3 simple, hardware-tuned presets (Low PC, Balanced, Max Quality).
 * The 4th option in the UI is Custom (allowing immediate manual tuning after a PC test).
 */
export function buildHardwareSmartPresets(ctx: SmartHardwareContext): SmartHardwarePreset[] {
  const { hw, isNativeDesktop, ffmpegAvailable, gpuEncoders } = ctx;
  const codec = resolveHardwareVendorAndArchiveCodec(hw, gpuEncoders);
  const useNativeGpu = isNativeDesktop && ffmpegAvailable;
  const captureMode: NonNullable<StudioSettings['recordingCaptureMode']> = useNativeGpu
    ? 'native-gpu-ffmpeg'
    : 'direct-game';
  const captureModeLabel = useNativeGpu ? 'Native GPU Engine' : 'Direct Game Capture';
  const effectiveScreenWidth =
    ctx.monitorWidth && ctx.monitorWidth > 0 ? ctx.monitorWidth : hw.screenWidth;

  const { effectiveTier, slowDisk } = computeEffectiveTier(ctx);
  const pcTestRec = recommendPresetFromPcTest(ctx);

  const hasHevc =
    gpuEncoders.some((e) => /hevc_/i.test(e)) || Boolean(!isNativeDesktop && hw.supportsHevc);
  const balancedFormat: RecordingFormatId = hasHevc ? 'hevc-mp4' : 'h264-mp4';
  const balancedNativeCodec: NonNullable<StudioSettings['nativeGpuCaptureCodec']> = hasHevc
    ? 'hevc-8bit'
    : 'h264-8bit';
  const balancedCodecLabel = hasHevc ? 'H.265 MP4' : 'H.264 MP4';

  // 1. Low PC Requirement — Smooth, light, universal H.264 MP4
  const lowRes: ResolutionId = capResolutionToDisplay(
    effectiveTier === 'ultralight' ? '1280x720' : '1920x1080',
    effectiveScreenWidth
  );
  const lowFps = 60;
  const lowBitrateMbps = lowRes === '1920x1080' ? 10 : 6;

  // 2. Balanced — Crisp 1080p / 2K 60 FPS with zero in-game lag
  let balRes: ResolutionId =
    effectiveTier === 'flagship' || effectiveTier === 'performance'
      ? '2560x1440'
      : effectiveTier === 'balanced'
        ? effectiveScreenWidth >= 2400
          ? '2560x1440'
          : '1920x1080'
        : '1280x720';
  balRes = capResolutionToDisplay(balRes, effectiveScreenWidth);
  const balFps = 60;
  let balBitrateMbps = balRes === '2560x1440' ? 24 : balRes === '1920x1080' ? 18 : 10;
  if (slowDisk) balBitrateMbps = Math.min(balBitrateMbps, 16);

  // 3. Max Quality — Maximum sharpness capped to physical display
  let maxRes: ResolutionId =
    effectiveTier === 'flagship'
      ? '3840x2160'
      : effectiveTier === 'performance'
        ? '2560x1440'
        : '1920x1080';
  maxRes = capResolutionToDisplay(maxRes, effectiveScreenWidth);
  const maxFps = effectiveTier === 'ultralight' ? 30 : 60;
  let maxBitrateMbps =
    maxRes === '3840x2160'
      ? 52
      : maxRes === '2560x1440'
        ? 36
        : maxFps === 60
          ? 24
          : 16;
  if (slowDisk) maxBitrateMbps = Math.min(maxBitrateMbps, 24);

  const makeEntry = (opts: {
    id: SmartPresetId;
    name: string;
    subtitle: string;
    summary: string;
    bestFor: string;
    fpsImpactLabel: SmartHardwarePreset['fpsImpactLabel'];
    res: ResolutionId;
    fps: number;
    bitrateMbps: number;
    format: RecordingFormatId;
    nativeCodec: NonNullable<StudioSettings['nativeGpuCaptureCodec']>;
    codecShortLabel: string;
    rateControl: StudioSettings['rateControl'];
    cqLevel: number;
    storagePreset: StudioSettings['storagePreset'];
    category: RecordingPreset['category'];
  }): SmartHardwarePreset => {
    const isRecommended = pcTestRec.recommendedId === opts.id;
    const gbPerHour = Number(((opts.bitrateMbps * 3600) / 8 / 1024).toFixed(1));
    const recordingPreset: RecordingPreset = {
      id: opts.id,
      name: opts.name,
      tagline: opts.summary,
      category: opts.category,
      resolutionId: opts.res,
      settings: {
        activePresetId: opts.id,
        resolution: opts.res,
        fps: opts.fps,
        videoBitrateKbps: Math.round(opts.bitrateMbps * 1000),
        format: opts.format,
        storagePreset: opts.storagePreset,
        rateControl: opts.rateControl,
        cqLevel: opts.cqLevel,
        downscaleFilter: opts.id === 'preset-max-quality' ? 'lanczos' : 'bilinear',
        hardwareEncoder: codec.encoderTarget,
        nvencProfile: opts.id === 'preset-max-quality' ? 'balanced' : 'safe-gaming',
        hdrToneMapping: 'off',
        recordingContainerMode:
          opts.format === 'hevc-mp4' || opts.format === 'h264-mp4'
            ? 'hybrid-mp4'
            : 'mkv-auto-remux',
        crashSafeFragmentedMp4: true,
        autoDeleteMkvAfterRemux: true,
        recordingCaptureMode: captureMode,
        nativeGpuDirectCapture: useNativeGpu,
        nativeGpuCaptureCodec: opts.nativeCodec,
        lowOverheadPreviewWhileRecording: true,
        autoPausePreviewWhileGaming: true,
        zeroCopyCapture: true,
        gameModePriority: true,
        recordSystemAudio: true,
      },
    };

    return {
      id: opts.id,
      name: opts.name,
      subtitle: opts.subtitle,
      badge: isRecommended ? 'Recommended' : opts.subtitle,
      recommended: isRecommended,
      summary: opts.summary,
      bestFor: opts.bestFor,
      fpsImpactLabel: opts.fpsImpactLabel,
      resolutionLabel: resolutionShortLabel(opts.res),
      fps: opts.fps,
      bitrateMbps: opts.bitrateMbps,
      estimatedGbPerHour: gbPerHour,
      codecShortLabel: opts.codecShortLabel,
      captureModeLabel,
      recordingPreset,
    };
  };

  return [
    makeEntry({
      id: 'preset-low-pc',
      name: 'Low PC',
      subtitle: 'Low PC Requirement',
      summary:
        'Lowest CPU & GPU usage with small MP4 files so older PCs and laptops keep full in-game FPS.',
      bestFor: 'Laptops, older GPUs & long sessions',
      fpsImpactLabel: 'Minimal PC Load',
      res: lowRes,
      fps: lowFps,
      bitrateMbps: lowBitrateMbps,
      format: 'h264-mp4',
      nativeCodec: 'h264-8bit',
      codecShortLabel: 'H.264 MP4',
      rateControl: 'CBR',
      cqLevel: 23,
      storagePreset: 'ultra-efficiency',
      category: 'streaming',
    }),
    makeEntry({
      id: 'preset-balanced',
      name: 'Balanced',
      subtitle: 'Smooth & Clear',
      summary:
        'Sharp 60 FPS video with zero in-game lag and balanced file sizes for everyday gaming.',
      bestFor: 'Everyday gaming, ranked matches & streaming',
      fpsImpactLabel: 'Low PC Load',
      res: balRes,
      fps: balFps,
      bitrateMbps: balBitrateMbps,
      format: balancedFormat,
      nativeCodec: balancedNativeCodec,
      codecShortLabel: balancedCodecLabel,
      rateControl: 'CQP',
      cqLevel: 20,
      storagePreset: 'balanced',
      category: 'gameplay',
    }),
    makeEntry({
      id: 'preset-max-quality',
      name: 'Max Quality',
      subtitle: 'Highest Sharpness',
      summary:
        'Maximum visual detail your GPU and display support for YouTube uploads and video editing.',
      bestFor: 'YouTube uploads, highlights & editing',
      fpsImpactLabel: 'High-End GPU',
      res: maxRes,
      fps: maxFps,
      bitrateMbps: maxBitrateMbps,
      format: codec.archiveFormat,
      nativeCodec: codec.archiveNativeCodec,
      codecShortLabel: codec.archiveShortLabel,
      rateControl: 'CQP',
      cqLevel: 18,
      storagePreset: 'archive-quality',
      category: 'archive',
    }),
  ];
}
