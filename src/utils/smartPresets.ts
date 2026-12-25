import {
  HardwareEncoderTarget,
  RecordingFormatId,
  RecordingPreset,
  ResolutionId,
  StudioSettings,
} from '../types/studio';
import { HostHardwareSnapshot } from './hardwareOptimizer';

export type SmartPresetId =
  | 'smart-optimal'
  | 'smart-competitive'
  | 'smart-quality'
  | 'smart-compact';

export interface SmartHardwarePreset {
  id: SmartPresetId;
  name: string;
  badge: string;
  recommended: boolean;
  summary: string;
  bestFor: string;
  fpsImpactLabel: 'Minimal FPS Impact' | 'Very Low Impact' | 'Low Impact' | 'Moderate Impact';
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
}

function resolveBestHardwareCodec(
  hw: HostHardwareSnapshot,
  gpuEncoders: string[]
): {
  format: RecordingFormatId;
  shortLabel: string;
  nativeCodec: StudioSettings['nativeGpuCaptureCodec'];
  encoderTarget: HardwareEncoderTarget;
} {
  const lower = gpuEncoders.map((e) => e.toLowerCase());
  const renderer = (hw.gpuRenderer || '').toLowerCase();

  let encoderTarget: HardwareEncoderTarget = 'auto';
  if (lower.some((e) => e.includes('nvenc')) || renderer.includes('nvidia') || renderer.includes('rtx') || renderer.includes('gtx')) {
    encoderTarget = 'nvenc';
  } else if (lower.some((e) => e.includes('amf')) || renderer.includes('amd') || renderer.includes('radeon')) {
    encoderTarget = 'amf';
  } else if (lower.some((e) => e.includes('videotoolbox')) || renderer.includes('apple')) {
    encoderTarget = 'videotoolbox';
  } else if (lower.some((e) => e.includes('qsv')) || renderer.includes('intel') || renderer.includes('arc')) {
    encoderTarget = 'quicksync';
  } else if (lower.some((e) => e.includes('vaapi'))) {
    encoderTarget = 'vaapi';
  }

  const hasAv1Hw = lower.some((e) => e.includes('av1_'));
  const hasHevcHw = lower.some((e) => e.includes('hevc_'));

  if (hasAv1Hw) {
    return {
      format: 'av1-webm',
      shortLabel: 'AV1 GPU',
      nativeCodec: 'av1-8bit',
      encoderTarget,
    };
  }
  if (hasHevcHw) {
    return {
      format: 'hevc-mp4',
      shortLabel: 'HEVC GPU',
      nativeCodec: 'h264-8bit',
      encoderTarget,
    };
  }
  return {
    format: 'h264-mp4',
    shortLabel: 'H.264 GPU',
    nativeCodec: 'h264-8bit',
    encoderTarget,
  };
}

function resolutionShortLabel(res: ResolutionId): string {
  switch (res) {
    case '1280x720':
      return '720p HD';
    case '1920x1080':
      return '1080p Full HD';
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

function capResolutionToDisplay(
  desired: ResolutionId,
  screenWidth: number
): ResolutionId {
  // Never force 4K or 1440p upscaling if user's monitor is strictly 1080p or 720p
  if (desired === '3840x2160' && screenWidth > 0 && screenWidth < 2560) {
    return screenWidth >= 1920 ? '1920x1080' : '1280x720';
  }
  if (desired === '2560x1440' && screenWidth > 0 && screenWidth < 1920) {
    return '1280x720';
  }
  return desired;
}

/**
 * Generates exactly 4 crystal-clear, hardware-specific 1-click presets tailored to the user's
 * real detected GPU, CPU, display, and SSD throughput.
 */
export function buildHardwareSmartPresets(
  ctx: SmartHardwareContext
): SmartHardwarePreset[] {
  const { hw, isNativeDesktop, ffmpegAvailable, gpuEncoders, ssdWriteMBps } = ctx;
  const codec = resolveBestHardwareCodec(hw, gpuEncoders);
  const useNativeGpu = isNativeDesktop && ffmpegAvailable;
  const captureMode: NonNullable<StudioSettings['recordingCaptureMode']> = useNativeGpu
    ? 'native-gpu-ffmpeg'
    : 'direct-game';
  const captureModeLabel = useNativeGpu ? 'Native GPU Engine' : 'Direct Game Capture';
  const slowDisk = ssdWriteMBps !== null && ssdWriteMBps < 120;

  // Determine effective hardware tier (upgrade tier if real desktop NVENC/AMF/AV1 encoder detected)
  const hasDedicatedHwEncoder = gpuEncoders.some(
    (e) => /nvenc|amf|videotoolbox|qsv/i.test(e)
  );
  const hasAv1Desktop = gpuEncoders.some((e) => /av1_/i.test(e));

  const effectiveTier: HostHardwareSnapshot['tier'] =
    hasAv1Desktop && hw.cpuThreads >= 8
      ? 'flagship'
      : hasDedicatedHwEncoder && hw.tier === 'ultralight'
        ? 'balanced'
        : hasDedicatedHwEncoder && hw.tier === 'balanced' && hw.cpuThreads >= 8
          ? 'performance'
          : hw.tier;

  // 1. Optimal for Your PC (Recommended)
  let optRes: ResolutionId =
    effectiveTier === 'flagship'
      ? '2560x1440'
      : effectiveTier === 'performance'
        ? '2560x1440'
        : effectiveTier === 'balanced'
          ? '1920x1080'
          : '1280x720';
  optRes = capResolutionToDisplay(optRes, hw.screenWidth);
  const optFps = 60;
  let optBitrateMbps =
    optRes === '2560x1440' ? 24 : optRes === '1920x1080' ? 16 : 10;
  if (slowDisk) optBitrateMbps = Math.min(optBitrateMbps, 16);

  // 2. Max FPS Competitive
  let compRes: ResolutionId =
    effectiveTier === 'flagship'
      ? '2560x1440'
      : effectiveTier === 'performance' || effectiveTier === 'balanced'
        ? '1920x1080'
        : '1280x720';
  compRes = capResolutionToDisplay(compRes, hw.screenWidth);
  const compFps =
    effectiveTier === 'flagship' || effectiveTier === 'performance' ? 120 : 60;
  let compBitrateMbps =
    compFps === 120
      ? compRes === '2560x1440'
        ? 38
        : 28
      : compRes === '1920x1080'
        ? 14
        : 8;
  if (slowDisk) compBitrateMbps = Math.min(compBitrateMbps, 20);

  // 3. Best Quality Archive
  let qualRes: ResolutionId =
    effectiveTier === 'flagship'
      ? '3840x2160'
      : effectiveTier === 'performance'
        ? '2560x1440'
        : '1920x1080';
  qualRes = capResolutionToDisplay(qualRes, hw.screenWidth);
  const qualFps = effectiveTier === 'ultralight' ? 30 : 60;
  let qualBitrateMbps =
    qualRes === '3840x2160'
      ? 52
      : qualRes === '2560x1440'
        ? 38
        : qualFps === 60
          ? 24
          : 16;
  if (slowDisk) qualBitrateMbps = Math.min(qualBitrateMbps, 24);

  // 4. Compact & Stream-Ready
  const compactRes: ResolutionId =
    effectiveTier === 'ultralight' ? '1280x720' : '1920x1080';
  const compactFps = 60;
  const compactBitrateMbps = compactRes === '1920x1080' ? 10 : 6;

  const makeEntry = (opts: {
    id: SmartPresetId;
    name: string;
    badge: string;
    recommended: boolean;
    summary: string;
    bestFor: string;
    fpsImpactLabel: SmartHardwarePreset['fpsImpactLabel'];
    res: ResolutionId;
    fps: number;
    bitrateMbps: number;
    format: RecordingFormatId;
    codecShortLabel: string;
    rateControl: StudioSettings['rateControl'];
    cqLevel: number;
    storagePreset: StudioSettings['storagePreset'];
    category: RecordingPreset['category'];
  }): SmartHardwarePreset => {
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
        downscaleFilter:
          opts.id === 'smart-quality'
            ? 'lanczos'
            : opts.id === 'smart-optimal' || opts.id === 'smart-competitive'
              ? 'bilinear'
              : 'bicubic',
        hardwareEncoder: codec.encoderTarget,
        nvencProfile: opts.id === 'smart-quality' ? 'balanced' : 'safe-gaming',
        recordingCaptureMode: captureMode,
        nativeGpuDirectCapture: useNativeGpu,
        nativeGpuCaptureCodec:
          opts.id === 'smart-compact' ? 'h264-8bit' : codec.nativeCodec,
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
      badge: opts.badge,
      recommended: opts.recommended,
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

  const friendlyEncoderLabel =
    codec.encoderTarget === 'nvenc'
      ? `NVIDIA NVENC (${codec.shortLabel})`
      : codec.encoderTarget === 'amf'
        ? `AMD AMF (${codec.shortLabel})`
        : codec.encoderTarget === 'quicksync'
          ? `Intel QuickSync (${codec.shortLabel})`
          : codec.encoderTarget === 'videotoolbox'
            ? `Apple VideoToolbox (${codec.shortLabel})`
            : codec.encoderTarget === 'vaapi'
              ? `Linux VA-API (${codec.shortLabel})`
              : hw.encoderLabel;

  return [
    makeEntry({
      id: 'smart-optimal',
      name: 'Optimal for Your PC',
      badge: 'Recommended',
      recommended: true,
      summary: `Tuned automatically for your ${friendlyEncoderLabel} so gameplay stays silky-smooth with crisp detail.`,
      bestFor: 'Everyday gaming, highlights & zero-hassle recording',
      fpsImpactLabel: 'Very Low Impact',
      res: optRes,
      fps: optFps,
      bitrateMbps: optBitrateMbps,
      format: codec.format,
      codecShortLabel: codec.shortLabel,
      rateControl: 'CQP',
      cqLevel: 22,
      storagePreset: 'balanced',
      category: 'gameplay',
    }),
    makeEntry({
      id: 'smart-competitive',
      name: 'Max FPS Competitive',
      badge: `${compFps} FPS`,
      recommended: false,
      summary:
        compFps === 120
          ? 'Locked 120 FPS capture with minimal GPU load for shooters and fast-paced ranked matches.'
          : 'Lowest possible GPU/CPU overhead so your in-game FPS stays locked without stutters.',
      bestFor: 'Warzone, Valorant, CS2, Fortnite, Apex',
      fpsImpactLabel: 'Minimal FPS Impact',
      res: compRes,
      fps: compFps,
      bitrateMbps: compBitrateMbps,
      format: codec.format,
      codecShortLabel: codec.shortLabel,
      rateControl: 'CQP',
      cqLevel: 23,
      storagePreset: 'balanced',
      category: 'gameplay',
    }),
    makeEntry({
      id: 'smart-quality',
      name: 'Best Quality Archive',
      badge: 'YouTube Master',
      recommended: false,
      summary: 'Highest sharpness your hardware can sustain smoothly for cinematic uploads and editing.',
      bestFor: 'YouTube videos, montages & story games',
      fpsImpactLabel: effectiveTier === 'flagship' ? 'Low Impact' : 'Moderate Impact',
      res: qualRes,
      fps: qualFps,
      bitrateMbps: qualBitrateMbps,
      format: codec.format,
      codecShortLabel: codec.shortLabel,
      rateControl: 'CQP',
      cqLevel: 17,
      storagePreset: 'archive-quality',
      category: 'archive',
    }),
    makeEntry({
      id: 'smart-compact',
      name: 'Compact & Stream-Ready',
      badge: 'Small Files',
      recommended: false,
      summary: 'Universal H.264 MP4 with small file sizes that upload fast to Discord, Twitch, and YouTube.',
      bestFor: 'Long sessions, smaller SSDs & live streaming',
      fpsImpactLabel: 'Minimal FPS Impact',
      res: compactRes,
      fps: compactFps,
      bitrateMbps: compactBitrateMbps,
      format: 'h264-mp4',
      codecShortLabel: 'H.264 MP4',
      rateControl: 'CBR',
      cqLevel: 22,
      storagePreset: 'ultra-efficiency',
      category: 'streaming',
    }),
  ];
}
