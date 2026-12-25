import {
  HardwareEncoderTarget,
  RecordingFormatId,
  ResolutionId,
  StudioSettings,
} from '../types/studio';
import { StreamDestinationConfig } from './livestreamEngine';

type RecordingCaptureMode = NonNullable<StudioSettings['recordingCaptureMode']>;

export type AutoConfigGoalId =
  | 'competitive-fps'
  | 'cinematic-archive'
  | 'live-streaming'
  | 'record-and-stream';

export type HardwareTier = 'flagship' | 'enthusiast' | 'mainstream' | 'entry';

export interface HardwareProbeInput {
  cpuCores: number;
  deviceMemoryGb: number | null;
  gpuRenderer: string;
  isNativeDesktop: boolean;
  ffmpegAvailable: boolean;
  gpuEncoders: string[];
  ssdWriteMBps: number | null;
  uploadMbps: number;
  goal: AutoConfigGoalId;
}

export interface AutoConfigReason {
  label: string;
  value: string;
  rationale: string;
}

export interface AutoConfigRecommendation {
  tier: HardwareTier;
  tierLabel: string;
  gpuVendorLabel: string;
  preferredHardwareEncoder: HardwareEncoderTarget;
  settingsPatch: Partial<StudioSettings>;
  streamPatch: Partial<StreamDestinationConfig>;
  reasons: AutoConfigReason[];
  estimatedDiskGBPerHour: number;
}

export const AUTO_CONFIG_GOALS: Array<{
  id: AutoConfigGoalId;
  label: string;
  summary: string;
}> = [
  {
    id: 'competitive-fps',
    label: 'Competitive High-FPS',
    summary: 'Locked 60–120 FPS gameplay with near-zero frame loss.',
  },
  {
    id: 'cinematic-archive',
    label: 'Cinematic 2K / 4K Archive',
    summary: 'Crisp high-bitrate masters for YouTube editing and montages.',
  },
  {
    id: 'live-streaming',
    label: 'Twitch / YouTube Streaming',
    summary: 'Rock-solid upload bitrate, crisp motion, and zero dropped frames.',
  },
  {
    id: 'record-and-stream',
    label: 'Simultaneous Record + Stream',
    summary: 'Balanced dual-pipeline tuning for live broadcast plus clean local VOD.',
  },
];

export function detectGpuVendorAndTier(
  gpuRenderer: string,
  gpuEncoders: string[],
  cpuCores: number,
  deviceMemoryGb: number | null
): {
  vendor: HardwareEncoderTarget;
  vendorLabel: string;
  tier: HardwareTier;
} {
  const r = (gpuRenderer || '').toLowerCase();
  const enc = (gpuEncoders || []).map((e) => e.toLowerCase());

  let vendor: HardwareEncoderTarget = 'auto';
  let vendorLabel = 'Hardware GPU';

  if (r.includes('nvidia') || r.includes('geforce') || r.includes('rtx') || r.includes('gtx') || enc.some((e) => e.includes('nvenc'))) {
    vendor = 'nvenc';
    vendorLabel = 'NVIDIA NVENC';
  } else if (r.includes('amd') || r.includes('radeon') || enc.some((e) => e.includes('amf'))) {
    vendor = 'amf';
    vendorLabel = 'AMD AMF';
  } else if (r.includes('apple') || enc.some((e) => e.includes('videotoolbox'))) {
    vendor = 'videotoolbox';
    vendorLabel = 'Apple VideoToolbox';
  } else if (r.includes('intel') || r.includes('arc') || enc.some((e) => e.includes('qsv'))) {
    vendor = 'quicksync';
    vendorLabel = 'Intel QuickSync';
  } else if (enc.some((e) => e.includes('vaapi'))) {
    vendor = 'vaapi';
    vendorLabel = 'Linux VA-API';
  }

  const hasAv1Hw = enc.some((e) => e.includes('av1_'));
  const isFlagshipGpu =
    hasAv1Hw ||
    /rtx\s*(40[789]0|50[789]0|3090|3080)|rx\s*7900|rx\s*9070|apple\s*m[234]\s*(pro|max|ultra)/i.test(r);
  const isEnthusiastGpu =
    /rtx\s*(4060|3070|3060|2080|2070)|rx\s*(7800|7700|6900|6800|6700)|arc\s*a7|apple\s*m[1234]/i.test(r);
  const isEntryGpu =
    /intel\s*(uhd|hd\s*graphics)|swiftshader|llvmpipe|basic\s*render|vega\s*[368]/i.test(r);

  const cores = Math.max(2, Math.round(cpuCores || 4));
  const ram = deviceMemoryGb ?? 8;

  if (isFlagshipGpu && cores >= 8) {
    return { vendor, vendorLabel, tier: 'flagship' };
  }
  if ((isFlagshipGpu || isEnthusiastGpu) && cores >= 6 && ram >= 8) {
    return { vendor, vendorLabel, tier: 'enthusiast' };
  }
  if (isEntryGpu || cores <= 4 || ram <= 4) {
    return { vendor, vendorLabel, tier: 'entry' };
  }
  return { vendor, vendorLabel, tier: 'mainstream' };
}

export function computeAutoConfigRecommendation(
  input: HardwareProbeInput
): AutoConfigRecommendation {
  const { vendor, vendorLabel, tier } = detectGpuVendorAndTier(
    input.gpuRenderer,
    input.gpuEncoders,
    input.cpuCores,
    input.deviceMemoryGb
  );

  const encLower = input.gpuEncoders.map((e) => e.toLowerCase());
  const hasAv1Gpu = encLower.some((e) => e.includes('av1_'));
  const hasHevcGpu = encLower.some((e) => e.includes('hevc_'));
  const ssdMBps = input.ssdWriteMBps;
  const isSlowDisk = ssdMBps !== null && ssdMBps < 120;
  const uploadMbps = Math.max(2, Math.min(1000, Number.isFinite(input.uploadMbps) ? input.uploadMbps : 15));

  // Choose capture mode
  let captureMode: RecordingCaptureMode = 'direct-game';
  if (input.isNativeDesktop && input.ffmpegAvailable && (input.goal === 'competitive-fps' || input.goal === 'cinematic-archive')) {
    captureMode = 'native-gpu-ffmpeg';
  } else if (input.goal === 'live-streaming') {
    captureMode = 'scene-compositor';
  } else {
    captureMode = 'direct-game';
  }

  // Choose recording resolution, FPS, bitrate, and format
  let resolution: ResolutionId = '1920x1080';
  let fps: 30 | 60 | 120 = 60;
  let videoBitrateMbps = 24;
  let recordingFormat: RecordingFormatId = hasAv1Gpu ? 'av1-webm' : hasHevcGpu ? 'hevc-mp4' : 'h264-mp4';
  let replayBufferSeconds: 15 | 30 | 60 | 120 | 300 = 60;

  if (input.goal === 'competitive-fps') {
    if (tier === 'flagship') {
      resolution = '2560x1440';
      fps = 120;
      videoBitrateMbps = 42;
      replayBufferSeconds = 60;
    } else if (tier === 'enthusiast') {
      resolution = '1920x1080';
      fps = 120;
      videoBitrateMbps = 32;
      replayBufferSeconds = 60;
    } else if (tier === 'mainstream') {
      resolution = '1920x1080';
      fps = 60;
      videoBitrateMbps = 22;
      replayBufferSeconds = 30;
    } else {
      resolution = '1280x720';
      fps = 60;
      videoBitrateMbps = 14;
      replayBufferSeconds = 30;
    }
  } else if (input.goal === 'cinematic-archive') {
    if (tier === 'flagship') {
      resolution = '3840x2160';
      fps = 60;
      videoBitrateMbps = 60;
      replayBufferSeconds = 60;
    } else if (tier === 'enthusiast') {
      resolution = '2560x1440';
      fps = 60;
      videoBitrateMbps = 40;
      replayBufferSeconds = 60;
    } else if (tier === 'mainstream') {
      resolution = '1920x1080';
      fps = 60;
      videoBitrateMbps = 26;
      replayBufferSeconds = 30;
    } else {
      resolution = '1920x1080';
      fps = 30;
      videoBitrateMbps = 16;
      replayBufferSeconds = 30;
    }
  } else if (input.goal === 'live-streaming') {
    resolution = tier === 'entry' ? '1280x720' : '1920x1080';
    fps = 60;
    videoBitrateMbps = tier === 'entry' ? 12 : 20;
    recordingFormat = 'h264-mp4';
    replayBufferSeconds = 30;
  } else {
    // record-and-stream
    if (tier === 'flagship') {
      resolution = '2560x1440';
      fps = 60;
      videoBitrateMbps = 36;
      replayBufferSeconds = 60;
    } else if (tier === 'enthusiast' || tier === 'mainstream') {
      resolution = '1920x1080';
      fps = 60;
      videoBitrateMbps = 24;
      replayBufferSeconds = 30;
    } else {
      resolution = '1280x720';
      fps = 60;
      videoBitrateMbps = 12;
      replayBufferSeconds = 15;
    }
  }

  // Cap bitrate cleanly if SSD is slow
  if (isSlowDisk && videoBitrateMbps > 24) {
    videoBitrateMbps = 24;
    if (resolution === '3840x2160') {
      resolution = '2560x1440';
    }
  }

  // Compute safe streaming bitrate (reserve >= 30% headroom for game netcode & TCP bursts)
  const usableUploadKbps = Math.round(uploadMbps * 1000 * 0.65);
  let streamBitrateKbps = Math.min(8000, Math.max(2500, Math.round(usableUploadKbps / 500) * 500));
  let streamResolution: ResolutionId = '1920x1080';
  let streamFps: 30 | 60 = 60;

  if (streamBitrateKbps < 4000 || tier === 'entry') {
    streamResolution = '1280x720';
    streamBitrateKbps = Math.min(streamBitrateKbps, 4500);
    streamFps = streamBitrateKbps < 3000 ? 30 : 60;
  } else if (streamBitrateKbps >= 7500 && (tier === 'flagship' || tier === 'enthusiast')) {
    streamResolution = '1920x1080';
    streamBitrateKbps = Math.min(8000, streamBitrateKbps);
    streamFps = 60;
  } else {
    streamResolution = '1920x1080';
    streamBitrateKbps = Math.min(6000, streamBitrateKbps);
    streamFps = 60;
  }

  const tierLabels: Record<HardwareTier, string> = {
    flagship: 'Flagship Rig',
    enthusiast: 'Enthusiast Gaming PC',
    mainstream: 'Balanced Gaming PC',
    entry: 'Lightweight / Integrated GPU',
  };

  const estimatedDiskGBPerHour = Number(((videoBitrateMbps * 3600) / 8 / 1024).toFixed(1));

  const captureModeLabel =
    captureMode === 'native-gpu-ffmpeg'
      ? 'Native FFmpeg GPU'
      : captureMode === 'direct-game'
        ? 'Direct Game Capture (Zero-Copy)'
        : 'Studio Scene Compositor';

  const reasons: AutoConfigReason[] = [
    {
      label: 'Capture Engine',
      value: captureModeLabel,
      rationale:
        captureMode === 'native-gpu-ffmpeg'
          ? 'Runs outside Electron directly on hardware encoder for minimal FPS impact.'
          : captureMode === 'direct-game'
            ? 'Bypasses 2D canvas re-draws to lock 60/120 FPS capture.'
            : 'Composites webcam, alerts, and overlays for live broadcast.',
    },
    {
      label: 'Recording Target',
      value: `${resolution} · ${fps} FPS · ${videoBitrateMbps} Mbps`,
      rationale: isSlowDisk
        ? `Bitrate capped for ${ssdMBps} MB/s drive stability (~${estimatedDiskGBPerHour} GB/hr).`
        : `Tuned for ${tierLabels[tier]} (~${estimatedDiskGBPerHour} GB/hr on SSD).`,
    },
    {
      label: 'Hardware Codec',
      value: `${recordingFormat.toUpperCase()} (${vendorLabel})`,
      rationale: hasAv1Gpu
        ? 'Dedicated AV1 hardware encoder detected — 40% smaller files at higher clarity.'
        : hasHevcGpu
          ? 'Hardware HEVC detected — sharper motion than H.264 at equal bitrate.'
          : 'Universal H.264 GPU encoding for instant editing & zero playback friction.',
    },
    {
      label: 'Live Stream Profile',
      value: `${streamResolution} · ${streamFps} FPS · ${(streamBitrateKbps / 1000).toFixed(1)} Mbps`,
      rationale: `Leaves 35% upload headroom on your ${uploadMbps} Mbps uplink so game ping stays low.`,
    },
  ];

  const settingsPatch: Partial<StudioSettings> = {
    resolution,
    fps,
    videoBitrateKbps: Math.round(videoBitrateMbps * 1000),
    format: recordingFormat,
    recordingCaptureMode: captureMode,
    nativeGpuDirectCapture: captureMode === 'native-gpu-ffmpeg',
    nativeGpuCaptureCodec: hasAv1Gpu ? 'av1-8bit' : 'h264-8bit',
    hardwareEncoder: vendor,
    nvencProfile: 'safe-gaming',
    rateControl: input.goal === 'live-streaming' ? 'CBR' : 'CQP',
    cqLevel: tier === 'flagship' ? 21 : 22,
    downscaleFilter: 'bilinear',
    lowOverheadPreviewWhileRecording: true,
    autoPausePreviewWhileGaming: true,
    replayBufferSeconds,
    recordSystemAudio: true,
  };

  const streamPatch: Partial<StreamDestinationConfig> = {
    resolution: streamResolution,
    fps: streamFps,
    bitrateKbps: streamBitrateKbps,
    adaptiveBitrate: true,
    autoReconnect: true,
  };

  return {
    tier,
    tierLabel: tierLabels[tier],
    gpuVendorLabel: vendorLabel,
    preferredHardwareEncoder: vendor,
    settingsPatch,
    streamPatch,
    reasons,
    estimatedDiskGBPerHour,
  };
}

export function probeBrowserGpuRenderer(): string {
  if (typeof document === 'undefined') return 'Unknown GPU';
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return 'Hardware GPU';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof renderer === 'string' && renderer.trim()) {
        return renderer.trim();
      }
    }
    const fallback = gl.getParameter(gl.RENDERER);
    return typeof fallback === 'string' && fallback.trim() ? fallback.trim() : 'Hardware GPU';
  } catch {
    return 'Hardware GPU';
  }
}
