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
  const isDiscreteNvidia = /nvidia|geforce|rtx|gtx|quadro/i.test(renderer);
  const isDiscreteAmd = /radeon\s+rx|\brx\s*\d{3,4}|radeon\s+(pro|vii)/i.test(renderer);
  const isDiscreteArc = /intel.*arc\s*[ab]\d{3}/i.test(renderer);
  const isAppleSilicon = renderer.includes('apple') || /apple\s*m[1-9]/i.test(renderer);

  if (isDiscreteNvidia) {
    encoderTarget = 'nvenc';
  } else if (isDiscreteAmd) {
    encoderTarget = 'amf';
  } else if (isAppleSilicon) {
    encoderTarget = 'videotoolbox';
  } else if (isDiscreteArc) {
    encoderTarget = 'quicksync';
  } else if (lower.some((e) => e.includes('nvenc'))) {
    encoderTarget = 'nvenc';
  } else if (lower.some((e) => e.includes('amf'))) {
    encoderTarget = 'amf';
  } else if (lower.some((e) => e.includes('videotoolbox'))) {
    encoderTarget = 'videotoolbox';
  } else if (renderer.includes('amd') || renderer.includes('radeon')) {
    encoderTarget = 'amf';
  } else if (renderer.includes('intel') || lower.some((e) => e.includes('qsv'))) {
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
  if (screenWidth <= 0) return desired;
  if (desired === '3840x2160' && screenWidth < 2400) {
    return screenWidth >= 1360 ? '1920x1080' : '1280x720';
  }
  if (desired === '2560x1440' && screenWidth < 2400) {
    return screenWidth >= 1360 ? '1920x1080' : '1280x720';
  }
  return desired;
}

/**
 * Formats remaining recording duration on disk (accounting for Kexo's 300 MB marathon safety floor)
 * into a concise tabular string such as "~7h 20m left" or "~44m left".
 */
export function computeRemainingRecordingTimeLabel(
  availableBytes: number | null | undefined,
  mbPerMinute: number
): string | null {
  if (
    availableBytes === null ||
    availableBytes === undefined ||
    !Number.isFinite(availableBytes) ||
    availableBytes <= 0 ||
    !Number.isFinite(mbPerMinute) ||
    mbPerMinute <= 0
  ) {
    return null;
  }
  const safetyReserveBytes = 300 * 1024 * 1024;
  const usableBytes = Math.max(0, availableBytes - safetyReserveBytes);
  const bytesPerMinute = mbPerMinute * 1024 * 1024;
  const totalMinutes = Math.floor(usableBytes / bytesPerMinute);

  if (totalMinutes <= 0) return '<1m left';
  if (totalMinutes < 60) return `~${totalMinutes}m left`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours >= 99) return '99h+ left';
  return mins > 0 ? `~${hours}h ${mins}m left` : `~${hours}h left`;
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
  const hasDiscreteEncoder =
    gpuEncoders.some((e) => /nvenc|amf|videotoolbox/i.test(e)) || hasDedicatedGpuString;

  const effectiveTier: HostHardwareSnapshot['tier'] =
    hasAv1Desktop && hw.cpuThreads >= 8
      ? 'flagship'
      : hasDiscreteEncoder && (hw.tier === 'ultralight' || hw.tier === 'balanced') && hw.cpuThreads >= 8
        ? 'performance'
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
  const physicalHwWidth = Math.round(hw.screenWidth * Math.max(1, hw.devicePixelRatio || 1));
  const effectiveScreenWidth =
    ctx.monitorWidth && ctx.monitorWidth > 0 ? ctx.monitorWidth : physicalHwWidth;

  const { effectiveTier, slowDisk } = computeEffectiveTier(ctx);
  const pcTestRec = recommendPresetFromPcTest(ctx);

  // 1. Low PC Requirement — Smooth, light, universal H.264 MP4 (Safe Gaming P2/P3)
  const lowRes: ResolutionId = capResolutionToDisplay(
    effectiveTier === 'ultralight' ? '1280x720' : '1920x1080',
    effectiveScreenWidth
  );
  const lowFps = 60;
  const lowBitrateMbps = lowRes === '1920x1080' ? 20 : 12;

  // 2. Balanced — Universal hardware-decoded H.264 High MP4 + pure dedicated NVENC ASIC P4 (zero CUDA 3D-core contention!)
  let balRes: ResolutionId =
    effectiveTier === 'flagship' || effectiveTier === 'performance'
      ? '2560x1440'
      : effectiveTier === 'balanced'
        ? effectiveScreenWidth >= 2400
          ? '2560x1440'
          : '1920x1080'
        : effectiveScreenWidth >= 1360
          ? '1920x1080'
          : '1280x720';
  balRes = capResolutionToDisplay(balRes, effectiveScreenWidth);
  const balFps = 60;
  let balBitrateMbps = balRes === '2560x1440' ? 42 : balRes === '1920x1080' ? 30 : 16;
  if (slowDisk) balBitrateMbps = Math.min(balBitrateMbps, 22);

  // 3. Max Quality — CQP 16 razor-sharp master capped to physical display at locked 60 FPS using dedicated NVENC ASIC
  let maxRes: ResolutionId =
    effectiveTier === 'flagship'
      ? '3840x2160'
      : effectiveTier === 'performance'
        ? '2560x1440'
        : '1920x1080';
  maxRes = capResolutionToDisplay(maxRes, effectiveScreenWidth);
  const maxFps = 60;
  let maxBitrateMbps =
    maxRes === '3840x2160'
      ? 75
      : maxRes === '2560x1440'
        ? 50
        : 36;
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
    nvencProfile: NonNullable<StudioSettings['nvencProfile']>;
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
        downscaleFilter: opts.id === 'preset-max-quality' ? 'lanczos' : 'bicubic',
        hardwareEncoder: codec.encoderTarget,
        nvencProfile: opts.nvencProfile,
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
        splitAudioTracksEnabled: false,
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
        'Lowest CPU & GPU usage with universal H.264 MP4 files so older PCs and laptops keep full in-game FPS.',
      bestFor: 'Laptops, older GPUs & long sessions',
      fpsImpactLabel: 'Minimal PC Load',
      res: lowRes,
      fps: lowFps,
      bitrateMbps: lowBitrateMbps,
      format: 'h264-mp4',
      nativeCodec: 'h264-8bit',
      codecShortLabel: 'H.264 MP4',
      nvencProfile: 'safe-gaming',
      rateControl: 'CQP',
      cqLevel: 20,
      storagePreset: 'ultra-efficiency',
      category: 'streaming',
    }),
    makeEntry({
      id: 'preset-balanced',
      name: 'Balanced',
      subtitle: 'High-FPS Gaming · Smooth & Sharp',
      summary:
        'Dedicated hardware NVENC/AMF CQP 18 MP4 with zero 3D-shader contention for razor-sharp 60 FPS capture during 100–240 FPS gameplay.',
      bestFor: 'Everyday gaming, ranked matches & instant Windows playback',
      fpsImpactLabel: 'Low PC Load',
      res: balRes,
      fps: balFps,
      bitrateMbps: balBitrateMbps,
      format: 'h264-mp4',
      nativeCodec: 'h264-8bit',
      codecShortLabel: 'H.264 MP4',
      nvencProfile: 'balanced',
      rateControl: 'CQP',
      cqLevel: 18,
      storagePreset: 'balanced',
      category: 'gameplay',
    }),
    makeEntry({
      id: 'preset-max-quality',
      name: 'Max Quality',
      subtitle: 'CQP 16 Master Sharpness',
      summary:
        'Near-lossless CQP 16 hardware encoding on dedicated media silicon so >100 FPS games stay smooth and recordings look razor-sharp.',
      bestFor: 'YouTube uploads, highlights & editing',
      fpsImpactLabel: 'High-End GPU',
      res: maxRes,
      fps: maxFps,
      bitrateMbps: maxBitrateMbps,
      format: codec.archiveFormat,
      nativeCodec: codec.archiveNativeCodec,
      codecShortLabel: codec.archiveShortLabel,
      nvencProfile: 'balanced',
      rateControl: 'CQP',
      cqLevel: 16,
      storagePreset: 'archive-quality',
      category: 'archive',
    }),
  ];
}
