import {
  DownscaleFilter,
  HardwareEncoderTarget,
  RateControlMode,
  RecordingFormatId,
  ResolutionId,
  StoragePresetId,
  StudioSettings,
} from '../types/studio';

export type HardwareTier = 'flagship' | 'performance' | 'balanced' | 'ultralight';
export type OptimizationGoal =
  | 'ultra-2k'
  | 'esports-max-fps'
  | 'balanced-60'
  | 'cinematic-4k'
  | 'vertical-creator'
  | 'battery-ultralight';

export interface HostHardwareSnapshot {
  gpuRenderer: string;
  gpuVendor: string;
  cpuThreads: number;
  memoryGb: number;
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  supportsWebCodecs: boolean;
  supportsAv1: boolean;
  supportsHevc: boolean;
  supportsVp9: boolean;
  detectedEncoder: HardwareEncoderTarget;
  encoderLabel: string;
  tier: HardwareTier;
  readinessScore: number;
}

export interface OptimizationRecommendation {
  goal: OptimizationGoal;
  title: string;
  summary: string;
  estimatedCpuOverheadPct: number;
  estimatedGpuOverheadPct: number;
  recommendedEncoder: HardwareEncoderTarget;
  settingsPatch: Partial<StudioSettings>;
  tips: string[];
}

export interface PerformanceBudget {
  estimatedCpuPct: number;
  estimatedGpuPct: number;
  frameBudgetMs: number;
  riskLevel: 'optimal' | 'moderate' | 'heavy';
  advice: string;
}

export function classifyGpuEncoder(renderer: string, vendor = ''): {
  encoder: HardwareEncoderTarget;
  label: string;
  gpuWeight: number;
} {
  const combined = `${vendor} ${renderer}`.toLowerCase();
  if (/nvidia|geforce|rtx|gtx|quadro|tesla/.test(combined)) {
    const isRtx40Or50 = /rtx\s*(40|50)\d\d/i.test(combined);
    return {
      encoder: 'nvenc',
      label: isRtx40Or50 ? 'NVIDIA NVENC (Dual AV1 / HEVC)' : 'NVIDIA NVENC Hardware',
      gpuWeight: isRtx40Or50 ? 45 : /rtx/i.test(combined) ? 38 : 28,
    };
  }
  if (/apple|m1|m2|m3|m4/.test(combined)) {
    return {
      encoder: 'videotoolbox',
      label: 'Apple VideoToolbox (Unified Media Engine)',
      gpuWeight: 42,
    };
  }
  if (/amd|radeon|rx\s*\d|rdna/.test(combined)) {
    const isRx7000 = /rx\s*(7|8|9)\d\d\d/i.test(combined);
    return {
      encoder: 'amf',
      label: isRx7000 ? 'AMD AMF / VCN 4.0 (AV1 Ready)' : 'AMD AMF / VCN Hardware',
      gpuWeight: isRx7000 ? 40 : 30,
    };
  }
  if (/intel|arc|iris|uhd/.test(combined)) {
    const isArc = /arc/i.test(combined);
    return {
      encoder: 'quicksync',
      label: isArc ? 'Intel QuickSync Arc (AV1 Hardware)' : 'Intel QuickSync (QSV)',
      gpuWeight: isArc ? 36 : 22,
    };
  }
  if (/mesa|llvmpipe|swiftshader/.test(combined)) {
    return {
      encoder: 'vaapi',
      label: 'VA-API / Lightweight Software Fallback',
      gpuWeight: 14,
    };
  }
  return {
    encoder: 'auto',
    label: 'Auto-Detect GPU Media Engine',
    gpuWeight: 24,
  };
}

export function computeHardwareTier(
  cpuThreads: number,
  memoryGb: number,
  gpuWeight: number,
  supportsWebCodecs: boolean
): { tier: HardwareTier; readinessScore: number } {
  const cpuScore = Math.min(30, Math.round((cpuThreads / 16) * 30));
  const ramScore = Math.min(20, Math.round((memoryGb / 16) * 20));
  const codecBonus = supportsWebCodecs ? 5 : 0;
  const readinessScore = Math.max(25, Math.min(100, cpuScore + ramScore + gpuWeight + codecBonus));

  if (readinessScore >= 82) return { tier: 'flagship', readinessScore };
  if (readinessScore >= 64) return { tier: 'performance', readinessScore };
  if (readinessScore >= 46) return { tier: 'balanced', readinessScore };
  return { tier: 'ultralight', readinessScore };
}

export function probeHostHardware(): HostHardwareSnapshot {
  let gpuRenderer = 'Standard Graphics Adapter';
  let gpuVendor = 'Generic';

  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (gl && 'getExtension' in gl) {
        const webgl = gl as WebGLRenderingContext;
        const dbg = webgl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) {
          const r = webgl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
          const v = webgl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
          if (typeof r === 'string' && r.trim()) gpuRenderer = r.trim();
          if (typeof v === 'string' && v.trim()) gpuVendor = v.trim();
        }
      }
    } catch {
      // Ignore WebGL probe failures in headless environments
    }
  }

  const cpuThreads =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? Math.max(2, navigator.hardwareConcurrency)
      : 8;
  const memoryGb =
    typeof navigator !== 'undefined' &&
    typeof (navigator as Navigator & { deviceMemory?: number }).deviceMemory === 'number'
      ? Math.max(2, (navigator as Navigator & { deviceMemory?: number }).deviceMemory!)
      : 8;
  const screenWidth = typeof window !== 'undefined' ? window.screen.width : 1920;
  const screenHeight = typeof window !== 'undefined' ? window.screen.height : 1080;
  const devicePixelRatio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const supportsWebCodecs = typeof window !== 'undefined' && 'VideoEncoder' in window;

  const checkMime = (mime: string): boolean => {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
      return false;
    }
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  };

  const supportsAv1 = checkMime('video/webm;codecs=av01.0.04M.08,opus') || checkMime('video/webm;codecs=av1,opus');
  const supportsHevc = checkMime('video/mp4;codecs=hvc1.1.6.L93.B0,mp4a.40.2') || checkMime('video/mp4;codecs=hev1');
  const supportsVp9 = checkMime('video/webm;codecs=vp9,opus');

  const gpu = classifyGpuEncoder(gpuRenderer, gpuVendor);
  const { tier, readinessScore } = computeHardwareTier(
    cpuThreads,
    memoryGb,
    gpu.gpuWeight,
    supportsWebCodecs
  );

  return {
    gpuRenderer,
    gpuVendor,
    cpuThreads,
    memoryGb,
    screenWidth,
    screenHeight,
    devicePixelRatio,
    supportsWebCodecs,
    supportsAv1,
    supportsHevc,
    supportsVp9,
    detectedEncoder: gpu.encoder,
    encoderLabel: gpu.label,
    tier,
    readinessScore,
  };
}

export function computeOptimizationProfile(
  hw: HostHardwareSnapshot,
  goal: OptimizationGoal
): OptimizationRecommendation {
  const bestLowStorageFormat: RecordingFormatId = hw.supportsAv1
    ? 'av1-webm'
    : hw.supportsVp9
      ? 'vp9-mkv'
      : 'h264-mp4';
  const fastestFormat: RecordingFormatId = hw.supportsHevc
    ? 'hevc-mp4'
    : hw.supportsVp9
      ? 'vp9-mkv'
      : 'h264-mp4';

  const encoder = hw.detectedEncoder;

  switch (goal) {
    case 'ultra-2k': {
      const preferred2kFormat: RecordingFormatId = hw.supportsHevc ? 'hevc-mp4' : bestLowStorageFormat;
      return {
        goal,
        title: '2K 60fps Max Quality (1440p H.265 MP4)',
        summary:
          'Dedicated 2560×1440 @ 60 FPS H.265 (.mp4) mastering profile: crisp detail, low GPU overhead, and universal MP4 playback.',
        estimatedCpuOverheadPct: hw.tier === 'flagship' ? 1.8 : 3.2,
        estimatedGpuOverheadPct: hw.tier === 'flagship' ? 3.4 : 5.8,
        recommendedEncoder: encoder,
        settingsPatch: {
          resolution: '2560x1440',
          fps: 60,
          format: preferred2kFormat,
          nativeGpuCaptureCodec: hw.supportsHevc ? 'hevc-8bit' : 'h264-8bit',
          recordingContainerMode: 'hybrid-mp4',
          storagePreset: 'archive-quality' as StoragePresetId,
          rateControl: 'CQP' as RateControlMode,
          cqLevel: 18,
          downscaleFilter: 'bicubic' as DownscaleFilter,
          hardwareEncoder: encoder,
          videoBitrateKbps: 28000,
          gameModePriority: true,
          zeroCopyCapture: true,
          audioDuckingEnabled: true,
          autoSplitMinutes: 0,
          activePresetId: 'preset-1440p-balanced',
        },
        tips: [
          `Locks 2560×1440 @ 60 FPS H.265 (.mp4) through ${hw.encoderLabel} for crisp text, foliage, and smooth playback.`,
          'Pair with the 2K 60fps H.265 preset in Go Live for simultaneous 1440p60 streaming and recording.',
        ],
      };
    }

    case 'esports-max-fps': {
      const targetFps = 60;
      const resolution: ResolutionId =
        hw.tier === 'ultralight'
          ? '1280x720'
          : hw.tier === 'flagship' || hw.tier === 'performance'
            ? '2560x1440'
            : '1920x1080';
      return {
        goal,
        title: 'Competitive Esports (Locked 60 FPS Zero-Lag)',
        summary:
          'Prioritizes 100+ in-game FPS with minimal GPU/VRAM overhead and butter-smooth 60 FPS .mp4 playback.',
        estimatedCpuOverheadPct: hw.tier === 'flagship' ? 1.5 : 2.9,
        estimatedGpuOverheadPct: hw.tier === 'flagship' ? 2.4 : 4.2,
        recommendedEncoder: encoder,
        settingsPatch: {
          resolution,
          fps: targetFps,
          format: fastestFormat,
          nativeGpuCaptureCodec: hw.supportsHevc ? 'hevc-8bit' : 'h264-8bit',
          recordingContainerMode: 'hybrid-mp4',
          storagePreset: 'balanced' as StoragePresetId,
          rateControl: 'CQP' as RateControlMode,
          cqLevel: 20,
          downscaleFilter: 'bilinear' as DownscaleFilter,
          hardwareEncoder: encoder,
          videoBitrateKbps: resolution === '2560x1440' ? 24000 : 18000,
          gameModePriority: true,
          zeroCopyCapture: true,
          autoSplitMinutes: 0,
          activePresetId: 'custom',
        },
        tips: [
          `Routes capture through ${hw.encoderLabel} at locked 60 FPS so 100–240 FPS gameplay never stutters.`,
          'Game Mode Priority pauses background studio preview while recording fullscreen.',
          'Disable browser overlays during ranked matches to lock 1% low frame times.',
        ],
      };
    }

    case 'cinematic-4k': {
      const canDo4k = hw.tier === 'flagship' || hw.tier === 'performance';
      const resolution: ResolutionId = canDo4k ? '3840x2160' : '2560x1440';
      return {
        goal,
        title: canDo4k ? '4K60 Ultra Sharp Archive' : '1440p60 High-Detail Master',
        summary:
          'Maximizes visual clarity with Lanczos 36-sample scaling and AV1/VP9 compression that cuts file sizes by up to 42%.',
        estimatedCpuOverheadPct: canDo4k ? 4.2 : 5.5,
        estimatedGpuOverheadPct: canDo4k ? 8.5 : 10.2,
        recommendedEncoder: encoder,
        settingsPatch: {
          resolution,
          fps: 60,
          format: bestLowStorageFormat,
          storagePreset: 'ultra-efficiency' as StoragePresetId,
          rateControl: 'CQP' as RateControlMode,
          cqLevel: 17,
          downscaleFilter: 'lanczos' as DownscaleFilter,
          hardwareEncoder: encoder,
          videoBitrateKbps: canDo4k ? 52000 : 32000,
          gameModePriority: true,
          zeroCopyCapture: true,
          autoSplitMinutes: 30,
          activePresetId: 'custom',
        },
        tips: [
          'CQP 17 allocates bitrate dynamically only during fast camera pans and particle effects.',
          'Auto-Split 30m keeps long 4K sessions crash-safe and quick to scrub in editors.',
          'Keep Private HUD enabled to watch free storage space in real time.',
        ],
      };
    }

    case 'vertical-creator': {
      const resolution: ResolutionId =
        hw.tier === 'flagship' ? '2160x3840' : '1080x1920';
      return {
        goal,
        title: 'Vertical 9:16 Shorts / Reels / TikTok',
        summary:
          'Native portrait gameplay pipeline tuned for instant mobile uploads with clean voice ducking and rolling replay clips.',
        estimatedCpuOverheadPct: 3.1,
        estimatedGpuOverheadPct: 4.8,
        recommendedEncoder: encoder,
        settingsPatch: {
          resolution,
          fps: 60,
          format: bestLowStorageFormat,
          storagePreset: 'ultra-efficiency' as StoragePresetId,
          rateControl: 'CQP' as RateControlMode,
          cqLevel: 18,
          downscaleFilter: 'lanczos' as DownscaleFilter,
          hardwareEncoder: encoder,
          videoBitrateKbps: resolution === '2160x3840' ? 22000 : 10000,
          audioDuckingEnabled: true,
          gameModePriority: true,
          replayBufferSeconds: 30,
          activePresetId: 'custom',
        },
        tips: [
          'Enable the Aitum Vertical plugin for a live 9:16 framing guide on desktop scenes.',
          'Audio Ducking automatically lowers game explosions when you speak commentary.',
        ],
      };
    }

    case 'battery-ultralight': {
      return {
        goal,
        title: 'Laptop / Handheld Ultra-Light',
        summary:
          'Engineered for ultrabooks, Steam Deck, and thin gaming laptops with lowest thermal load and tiny storage footprint.',
        estimatedCpuOverheadPct: 1.6,
        estimatedGpuOverheadPct: 2.8,
        recommendedEncoder: encoder,
        settingsPatch: {
          resolution: '1280x720',
          fps: 60,
          format: hw.supportsAv1 ? 'av1-webm' : 'vp8-webm',
          storagePreset: 'ultra-efficiency' as StoragePresetId,
          rateControl: 'VBR' as RateControlMode,
          cqLevel: 23,
          downscaleFilter: 'bilinear' as DownscaleFilter,
          hardwareEncoder: encoder,
          videoBitrateKbps: 4500,
          gameModePriority: true,
          zeroCopyCapture: true,
          autoSplitMinutes: 15,
          activePresetId: 'custom',
        },
        tips: [
          'Bilinear scaling + 720p60 minimizes GPU memory bandwidth on integrated graphics.',
          'Auto-Split 15m minimizes RAM buffer usage during extended battery sessions.',
        ],
      };
    }

    case 'balanced-60':
    default: {
      const resolution: ResolutionId =
        hw.tier === 'flagship' || hw.tier === 'performance' ? '2560x1440' : '1920x1080';
      return {
        goal: 'balanced-60',
        title: 'Balanced Gameplay 60fps (Recommended)',
        summary:
          'Sweet spot for everyday gameplay recording: sharp detail, low disk consumption, and unnoticeable FPS impact.',
        estimatedCpuOverheadPct: 2.6,
        estimatedGpuOverheadPct: 4.1,
        recommendedEncoder: encoder,
        settingsPatch: {
          resolution,
          fps: 60,
          format: bestLowStorageFormat,
          storagePreset: 'ultra-efficiency' as StoragePresetId,
          rateControl: 'CQP' as RateControlMode,
          cqLevel: 18,
          downscaleFilter: 'lanczos' as DownscaleFilter,
          hardwareEncoder: encoder,
          videoBitrateKbps: resolution === '2560x1440' ? 30000 : 18000,
          gameModePriority: true,
          zeroCopyCapture: true,
          audioDuckingEnabled: true,
          autoSplitMinutes: 30,
          activePresetId: 'custom',
        },
        tips: [
          `Hardware encoder locked to ${hw.encoderLabel} for minimal frame-time jitter.`,
          'Pre-Roll 3s countdown gives you time to Alt-Tab cleanly back into fullscreen.',
        ],
      };
    }
  }
}

export function computePerformanceBudget(
  settings: StudioSettings,
  hw: HostHardwareSnapshot
): PerformanceBudget {
  const [wStr, hStr] = settings.resolution.split('x');
  const pixels = (Number(wStr) || 1920) * (Number(hStr) || 1080);
  const pixelScale = pixels / (1920 * 1080);
  const fpsScale = settings.fps / 60;
  const hwDivisor =
    hw.tier === 'flagship' ? 1.55 : hw.tier === 'performance' ? 1.25 : hw.tier === 'balanced' ? 1.0 : 0.72;

  const gameModeDiscount = settings.gameModePriority ? 0.82 : 1.0;
  const zeroCopyDiscount = settings.zeroCopyCapture ? 0.86 : 1.0;

  const estimatedCpuPct = Math.min(
    95,
    Math.max(1.2, Number(((2.8 * Math.sqrt(pixelScale) * fpsScale * gameModeDiscount) / hwDivisor).toFixed(1)))
  );
  const estimatedGpuPct = Math.min(
    95,
    Math.max(2.0, Number(((4.6 * Math.sqrt(pixelScale) * fpsScale * zeroCopyDiscount) / hwDivisor).toFixed(1)))
  );
  const frameBudgetMs = Number((1000 / settings.fps).toFixed(1));

  if (estimatedCpuPct <= 6 && estimatedGpuPct <= 12) {
    return {
      estimatedCpuPct,
      estimatedGpuPct,
      frameBudgetMs,
      riskLevel: 'optimal',
      advice: 'Optimal headroom — zero expected impact on competitive gameplay frame pacing.',
    };
  }
  if (estimatedCpuPct <= 14 && estimatedGpuPct <= 26) {
    return {
      estimatedCpuPct,
      estimatedGpuPct,
      frameBudgetMs,
      riskLevel: 'moderate',
      advice: 'Balanced load — enable Game Mode Priority if recording heavy AAA titles.',
    };
  }
  return {
    estimatedCpuPct,
    estimatedGpuPct,
    frameBudgetMs,
    riskLevel: 'heavy',
    advice: 'High encode load for current hardware — consider dropping resolution or enabling Ultra Efficiency.',
  };
}
