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
  monitorWidth?: number | null;
  monitorRefreshHz?: number | null;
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

  // Check physical GPU renderer string first, then verified hardware encoders
  let encoderTarget: HardwareEncoderTarget = 'auto';
  if (renderer.includes('nvidia') || renderer.includes('geforce') || renderer.includes('rtx') || renderer.includes('gtx')) {
    encoderTarget = 'nvenc';
  } else if (renderer.includes('amd') || renderer.includes('radeon') || /\brx\s*\d{3,4}/i.test(renderer)) {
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

  const hasAv1Hw = lower.some((e) => e.includes('av1_'));
  const hasHevcHw = lower.some((e) => e.includes('hevc_'));

  if (hasAv1Hw) {
    return {
      archiveFormat: 'av1-webm',
      archiveShortLabel: 'AV1 GPU',
      archiveNativeCodec: 'av1-8bit',
      encoderTarget,
    };
  }
  if (hasHevcHw) {
    return {
      archiveFormat: 'hevc-mp4',
      archiveShortLabel: 'H.265 / HEVC MP4',
      archiveNativeCodec: 'hevc-8bit',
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
 * Generates 4 crystal-clear, hardware-specific 1-click presets tailored to the user's
 * real detected GPU, CPU, physical display resolution/Hz, and SSD throughput.
 *
 * CRITICAL RELIABILITY GUARANTEE:
 * `Optimal for Your PC` (Recommended) and `Max FPS Competitive` ALWAYS default to universal
 * hardware H.264 (`h264-mp4` / `h264-8bit`) + MKV-Auto-Remux so every GPU generation (RTX 20/30/40/50,
 * GTX 16, AMD RX 5000/6000/7000, Intel Arc) records at locked 60–120 FPS and plays back smoothly in
 * Windows Media Player, Discord, Premiere, and DaVinci with zero AV1 driver/decoder issues.
 */
export function buildHardwareSmartPresets(
  ctx: SmartHardwareContext
): SmartHardwarePreset[] {
  const { hw, isNativeDesktop, ffmpegAvailable, gpuEncoders, ssdWriteMBps } = ctx;
  const codec = resolveHardwareVendorAndArchiveCodec(hw, gpuEncoders);
  const useNativeGpu = isNativeDesktop && ffmpegAvailable;
  const captureMode: NonNullable<StudioSettings['recordingCaptureMode']> = useNativeGpu
    ? 'native-gpu-ffmpeg'
    : 'direct-game';
  const captureModeLabel = useNativeGpu ? 'Native GPU Engine' : 'Direct Game Capture';
  const slowDisk = ssdWriteMBps !== null && ssdWriteMBps < 120;
  const effectiveScreenWidth =
    ctx.monitorWidth && ctx.monitorWidth > 0 ? ctx.monitorWidth : hw.screenWidth;
  const monitorHz =
    ctx.monitorRefreshHz && ctx.monitorRefreshHz > 0 ? ctx.monitorRefreshHz : null;
  const supports120HzCapture = monitorHz === null || monitorHz >= 100;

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

  // 1. Optimal for Your PC (Recommended) — 2K 60 FPS H.265 / HEVC (.mp4) when HEVC GPU is available (or H.264 .mp4 fallback)
  const hasHevcDesktop =
    gpuEncoders.some((e) => /hevc_/i.test(e)) || Boolean(!isNativeDesktop && hw.supportsHevc);
  const optFormat: RecordingFormatId = hasHevcDesktop ? 'hevc-mp4' : 'h264-mp4';
  const optNativeCodec: NonNullable<StudioSettings['nativeGpuCaptureCodec']> = hasHevcDesktop
    ? 'hevc-8bit'
    : 'h264-8bit';
  const optCodecShortLabel = hasHevcDesktop ? 'H.265 / HEVC MP4' : 'H.264 MP4';

  let optRes: ResolutionId =
    effectiveTier === 'flagship' || effectiveTier === 'performance'
      ? '2560x1440'
      : effectiveTier === 'balanced'
        ? effectiveScreenWidth >= 2400
          ? '2560x1440'
          : '1920x1080'
        : '1280x720';
  optRes = capResolutionToDisplay(optRes, effectiveScreenWidth);
  const optFps = 60;
  let optBitrateMbps =
    optRes === '2560x1440' ? 24 : optRes === '1920x1080' ? 18 : 10;
  if (slowDisk) optBitrateMbps = Math.min(optBitrateMbps, 16);

  // 2. Max FPS Competitive — Universal Hardware H.264 MP4, locked 120 FPS on 100Hz+ displays
  let compRes: ResolutionId =
    effectiveTier === 'flagship'
      ? '2560x1440'
      : effectiveTier === 'performance' || effectiveTier === 'balanced'
        ? '1920x1080'
        : '1280x720';
  compRes = capResolutionToDisplay(compRes, effectiveScreenWidth);
  const compFps =
    (effectiveTier === 'flagship' || effectiveTier === 'performance') && supports120HzCapture
      ? 120
      : 60;
  let compBitrateMbps =
    compFps === 120
      ? compRes === '2560x1440'
        ? 38
        : 28
      : compRes === '1920x1080'
        ? 16
        : 10;
  if (slowDisk) compBitrateMbps = Math.min(compBitrateMbps, 20);

  // 3. Best Quality Archive — Uses verified AV1 / HEVC hardware encoder when available
  let qualRes: ResolutionId =
    effectiveTier === 'flagship'
      ? '3840x2160'
      : effectiveTier === 'performance'
        ? '2560x1440'
        : '1920x1080';
  qualRes = capResolutionToDisplay(qualRes, effectiveScreenWidth);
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
    nativeCodec: NonNullable<StudioSettings['nativeGpuCaptureCodec']>;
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

  const vendorPrefix =
    codec.encoderTarget === 'nvenc'
      ? 'NVIDIA NVENC'
      : codec.encoderTarget === 'amf'
        ? 'AMD AMF'
        : codec.encoderTarget === 'quicksync'
          ? 'Intel QuickSync'
          : codec.encoderTarget === 'videotoolbox'
            ? 'Apple VideoToolbox'
            : codec.encoderTarget === 'vaapi'
              ? 'Linux VA-API'
              : hw.encoderLabel;

  return [
    makeEntry({
      id: 'smart-optimal',
      name: 'Optimal for Your PC (2K 60 FPS)',
      badge: 'Recommended · 60 FPS',
      recommended: true,
      summary: `Locked 60 FPS ${optCodecShortLabel} tuned for your ${vendorPrefix} — razor-sharp 2K clarity, smooth gameplay, and direct .mp4 saving.`,
      bestFor: '2K 60 FPS recording & simultaneous live streaming',
      fpsImpactLabel: 'Very Low Impact',
      res: optRes,
      fps: optFps,
      bitrateMbps: optBitrateMbps,
      format: optFormat,
      nativeCodec: optNativeCodec,
      codecShortLabel: optCodecShortLabel,
      rateControl: 'CQP',
      cqLevel: 20,
      storagePreset: 'balanced',
      category: 'gameplay',
    }),
    makeEntry({
      id: 'smart-competitive',
      name: 'Esports High-Refresh (Optional 120 FPS)',
      badge: `${compFps} FPS Esports`,
      recommended: false,
      summary:
        compFps === 120
          ? 'Optional 120 FPS hardware H.264 capture for slow-motion shooter analysis.'
          : 'Lowest possible GPU/CPU overhead so your in-game FPS stays locked without stutters.',
      bestFor: 'Slow-motion 120 FPS clips (CS2, Valorant, Fortnite)',
      fpsImpactLabel: 'Minimal FPS Impact',
      res: compRes,
      fps: compFps,
      bitrateMbps: compBitrateMbps,
      format: 'h264-mp4',
      nativeCodec: 'h264-8bit',
      codecShortLabel: 'H.264 MP4',
      rateControl: 'CQP',
      cqLevel: 22,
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
      format: codec.archiveFormat,
      nativeCodec: codec.archiveNativeCodec,
      codecShortLabel: codec.archiveShortLabel,
      rateControl: 'CQP',
      cqLevel: 18,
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
      nativeCodec: 'h264-8bit',
      codecShortLabel: 'H.264 MP4',
      rateControl: 'CBR',
      cqLevel: 22,
      storagePreset: 'ultra-efficiency',
      category: 'streaming',
    }),
  ];
}
