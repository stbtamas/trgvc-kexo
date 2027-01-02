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
  monitorWidth?: number | null;
  monitorHeight?: number | null;
  monitorRefreshHz?: number | null;
  primaryMonitorIndex?: number | null;
  preferredFps?: 60 | 120;
  preferredCodec?: 'hevc-mp4' | 'h264-mp4' | 'auto';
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
    id: 'record-and-stream',
    label: '2K 60 FPS Record + Stream (Recommended)',
    summary: 'Sharp 2560×1440 @ 60 FPS local MP4 recording plus smooth 60 FPS live broadcast.',
  },
  {
    id: 'cinematic-archive',
    label: 'Cinematic 2K / 4K Master (.mp4)',
    summary: 'High-bitrate H.265 / HEVC (.mp4) masters for YouTube editing and montages.',
  },
  {
    id: 'live-streaming',
    label: 'Twitch / YouTube 2K60 Streaming',
    summary: 'Rock-solid upload bitrate, Enhanced RTMP HEVC 2K60, and zero dropped frames.',
  },
  {
    id: 'competitive-fps',
    label: 'Competitive Esports (60 / 120 FPS)',
    summary: 'Ultra-low encoder latency for ranked shooters (60 FPS default, optional 120 FPS).',
  },
];

function capResolutionToNativeMonitor(
  desired: ResolutionId,
  monitorWidth?: number | null
): ResolutionId {
  if (!monitorWidth || monitorWidth <= 0) return desired;
  if (desired === '3840x2160' && monitorWidth < 3200) {
    return monitorWidth >= 2400 ? '2560x1440' : monitorWidth >= 1800 ? '1920x1080' : '1280x720';
  }
  if (desired === '2560x1440' && monitorWidth < 2400) {
    return monitorWidth >= 1800 ? '1920x1080' : '1280x720';
  }
  if (desired === '1920x1080' && monitorWidth < 1600) {
    return '1280x720';
  }
  return desired;
}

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

  const isExplicitDiscreteNvidia = /nvidia|geforce|rtx|gtx|quadro/i.test(r);
  const isExplicitDiscreteAmd = /radeon\s*rx|\brx\s*\d{3,4}|radeon\s*(pro|vii)/i.test(r);
  const isExplicitDiscreteArc = /intel.*arc\s*[ab]\d{3}/i.test(r);
  const isExplicitAppleSilicon = /apple\s*m[1-9]/i.test(r) || r.includes('apple');

  // Hybrid iGPU + dGPU protection (Optimus laptops & Intel/Ryzen desktops where Chromium WebGL runs on Intel UHD / Radeon iGPU):
  // Only trust gpuRenderer directly when it names a discrete GPU; otherwise prefer verified discrete FFmpeg encoders (NVENC / AMF) first!
  if (isExplicitDiscreteNvidia) {
    vendor = 'nvenc';
    vendorLabel = 'NVIDIA NVENC';
  } else if (isExplicitDiscreteAmd) {
    vendor = 'amf';
    vendorLabel = 'AMD AMF';
  } else if (isExplicitAppleSilicon) {
    vendor = 'videotoolbox';
    vendorLabel = 'Apple VideoToolbox';
  } else if (isExplicitDiscreteArc) {
    vendor = 'quicksync';
    vendorLabel = 'Intel Arc QuickSync';
  } else if (enc.some((e) => e.includes('nvenc'))) {
    vendor = 'nvenc';
    vendorLabel = 'NVIDIA NVENC';
  } else if (enc.some((e) => e.includes('amf'))) {
    vendor = 'amf';
    vendorLabel = 'AMD AMF';
  } else if (enc.some((e) => e.includes('videotoolbox'))) {
    vendor = 'videotoolbox';
    vendorLabel = 'Apple VideoToolbox';
  } else if (r.includes('amd') || r.includes('radeon')) {
    vendor = 'amf';
    vendorLabel = 'AMD AMF';
  } else if (r.includes('intel') || enc.some((e) => e.includes('qsv'))) {
    vendor = 'quicksync';
    vendorLabel = 'Intel QuickSync';
  } else if (enc.some((e) => e.includes('vaapi'))) {
    vendor = 'vaapi';
    vendorLabel = 'Linux VA-API';
  }

  const hasAv1Hw = enc.some((e) => e.includes('av1_'));
  const hasDiscreteHw =
    vendor === 'nvenc' ||
    vendor === 'amf' ||
    vendor === 'videotoolbox' ||
    isExplicitDiscreteArc ||
    enc.some((e) => /nvenc|amf|videotoolbox/i.test(e));
  const hasDedicatedHw = enc.some((e) => /nvenc|amf|qsv|videotoolbox/i.test(e)) || vendor !== 'auto';
  const isFlagshipGpu =
    hasAv1Hw ||
    /rtx\s*(40[789]0|50[6789]0|3090|3080)|rx\s*(7900|9070)|apple\s*m[234]\s*(pro|max|ultra)/i.test(r);
  const isEnthusiastGpu =
    hasDiscreteHw ||
    /rtx\s*(4060|4050|3070|3060|2080|2070|2060)|gtx\s*1660|rx\s*(7800|7700|7600|6950|6900|6800|6750|6700|6600)|arc\s*[ab][57]|apple\s*m[1234]/i.test(
      r
    );
  // Never downgrade a hybrid gaming PC with verified discrete NVENC/AMF to 'entry' just because WebGL reported the CPU's Intel UHD / Vega iGPU!
  const isEntryGpu =
    !hasDiscreteHw &&
    /intel\s*(uhd|hd\s*graphics)|swiftshader|llvmpipe|basic\s*render|vega\s*[368]/i.test(r);

  const cores = Math.max(2, Math.round(cpuCores || 8));
  // Chromium caps navigator.deviceMemory at 8 GB even on 32/64 GB PCs, so treat 8 GB as full desktop class
  const ram = deviceMemoryGb ?? 16;

  if (isFlagshipGpu && cores >= 8) {
    return { vendor, vendorLabel, tier: 'flagship' };
  }
  if ((isFlagshipGpu || isEnthusiastGpu || (hasDedicatedHw && !isEntryGpu && cores >= 12)) && cores >= 6 && ram >= 8) {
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
  const monitorHz = input.monitorRefreshHz && input.monitorRefreshHz > 0 ? input.monitorRefreshHz : null;
  const canCapture120Fps = monitorHz === null || monitorHz >= 100;

  // Choose capture mode: always prefer Native GPU FFmpeg (DXGI ddagrab) on Windows/Desktop for recording
  let captureMode: RecordingCaptureMode = 'direct-game';
  if (input.isNativeDesktop && input.ffmpegAvailable && input.goal !== 'live-streaming') {
    captureMode = 'native-gpu-ffmpeg';
  } else if (input.goal === 'live-streaming') {
    captureMode = 'scene-compositor';
  } else {
    captureMode = 'direct-game';
  }

  // Choose recording resolution, FPS, bitrate, and codec.
  // Respect user's explicit `preferredFps` (60 vs 120) and `preferredCodec` (`hevc-mp4` H.265 .mp4 vs `h264-mp4`).
  let resolution: ResolutionId = '1920x1080';
  let fps: 30 | 60 | 120 = 60;
  let videoBitrateMbps = 24;
  let recordingFormat: RecordingFormatId = 'h264-mp4';
  let nativeCodec: NonNullable<StudioSettings['nativeGpuCaptureCodec']> = 'h264-8bit';
  let containerMode: NonNullable<StudioSettings['recordingContainerMode']> = 'hybrid-mp4';
  let replayBufferSeconds: 15 | 30 | 60 | 120 | 300 = 60;

  // Never jump to 120 FPS automatically after hardware detection — only use 120 FPS if the user explicitly opted in (`preferredFps === 120`)
  const wants120Fps = input.preferredFps === 120 && canCapture120Fps;

  if (input.goal === 'competitive-fps') {
    if (tier === 'flagship') {
      resolution = '2560x1440';
      fps = wants120Fps ? 120 : 60;
      videoBitrateMbps = fps === 120 ? 64 : 45;
      replayBufferSeconds = 60;
    } else if (tier === 'enthusiast') {
      const is2kMonitor = Boolean(!input.monitorWidth || input.monitorWidth >= 2400);
      resolution = is2kMonitor ? '2560x1440' : '1920x1080';
      fps = wants120Fps ? 120 : 60;
      videoBitrateMbps = fps === 120 ? (is2kMonitor ? 58 : 44) : is2kMonitor ? 42 : 30;
      replayBufferSeconds = 60;
    } else if (tier === 'mainstream') {
      resolution = input.monitorWidth && input.monitorWidth >= 2400 ? '2560x1440' : '1920x1080';
      fps = 60;
      videoBitrateMbps = resolution === '2560x1440' ? 38 : 28;
      replayBufferSeconds = 30;
    } else {
      resolution = '1280x720';
      fps = 60;
      videoBitrateMbps = 16;
      replayBufferSeconds = 30;
    }
  } else if (input.goal === 'cinematic-archive') {
    if (hasHevcGpu) {
      recordingFormat = 'hevc-mp4';
      nativeCodec = 'hevc-8bit';
      containerMode = 'hybrid-mp4';
    } else if (hasAv1Gpu) {
      recordingFormat = 'av1-webm';
      nativeCodec = 'av1-8bit';
      containerMode = 'mkv-auto-remux';
    }
    if (tier === 'flagship') {
      resolution = '3840x2160';
      fps = wants120Fps ? 120 : 60;
      videoBitrateMbps = 78;
      replayBufferSeconds = 60;
    } else if (tier === 'enthusiast') {
      resolution = '2560x1440';
      fps = wants120Fps ? 120 : 60;
      videoBitrateMbps = 50;
      replayBufferSeconds = 60;
    } else if (tier === 'mainstream') {
      resolution = input.monitorWidth && input.monitorWidth >= 2400 ? '2560x1440' : '1920x1080';
      fps = 60;
      videoBitrateMbps = resolution === '2560x1440' ? 42 : 32;
      replayBufferSeconds = 30;
    } else {
      resolution = '1920x1080';
      fps = 30;
      videoBitrateMbps = 20;
      replayBufferSeconds = 30;
    }
  } else if (input.goal === 'live-streaming') {
    resolution =
      tier === 'entry'
        ? '1280x720'
        : tier === 'flagship' || tier === 'enthusiast'
          ? '2560x1440'
          : '1920x1080';
    fps = 60;
    videoBitrateMbps = resolution === '2560x1440' ? 40 : tier === 'entry' ? 16 : 28;
    if (hasHevcGpu) {
      recordingFormat = 'hevc-mp4';
      nativeCodec = 'hevc-8bit';
    }
    replayBufferSeconds = 30;
  } else {
    // record-and-stream (2K 60 FPS Record + Stream default!)
    if (tier === 'flagship' || tier === 'enthusiast') {
      resolution = '2560x1440';
      fps = wants120Fps ? 120 : 60;
      videoBitrateMbps = fps === 120 ? 62 : 45;
      replayBufferSeconds = 60;
    } else if (tier === 'mainstream') {
      resolution = input.monitorWidth && input.monitorWidth >= 2400 ? '2560x1440' : '1920x1080';
      fps = 60;
      videoBitrateMbps = resolution === '2560x1440' ? 38 : 30;
      replayBufferSeconds = 30;
    } else {
      resolution = '1280x720';
      fps = 60;
      videoBitrateMbps = 16;
      replayBufferSeconds = 15;
    }
    if (hasHevcGpu) {
      recordingFormat = 'hevc-mp4';
      nativeCodec = 'hevc-8bit';
      containerMode = 'hybrid-mp4';
    }
  }

  // Apply explicit user codec choice (`hevc-mp4` H.265 .mp4 vs `h264-mp4` H.264 .mp4)
  if (input.preferredCodec === 'hevc-mp4') {
    recordingFormat = 'hevc-mp4';
    nativeCodec = 'hevc-8bit';
    containerMode = 'hybrid-mp4';
  } else if (input.preferredCodec === 'h264-mp4') {
    recordingFormat = 'h264-mp4';
    nativeCodec = 'h264-8bit';
    containerMode = 'hybrid-mp4';
  } else if (hasHevcGpu || !input.isNativeDesktop) {
    recordingFormat = 'hevc-mp4';
    nativeCodec = 'hevc-8bit';
    containerMode = 'hybrid-mp4';
  } else {
    recordingFormat = 'h264-mp4';
    nativeCodec = 'h264-8bit';
    containerMode = 'hybrid-mp4';
  }

  // Never upscale above the user's physical display resolution
  resolution = capResolutionToNativeMonitor(resolution, input.monitorWidth);
  if (resolution === '1920x1080' && videoBitrateMbps > 45) {
    videoBitrateMbps = fps === 120 ? 44 : 32;
  } else if (resolution === '2560x1440' && videoBitrateMbps > 68) {
    videoBitrateMbps = fps === 120 ? 64 : 48;
  }

  // Cap bitrate cleanly if SSD is slow
  if (isSlowDisk && videoBitrateMbps > 22) {
    videoBitrateMbps = 22;
    if (resolution === '3840x2160') {
      resolution = '2560x1440';
    }
  }

  // Compute safe streaming bitrate (reserve >= 35% headroom for game netcode & TCP bursts)
  // Unlock true 2K 60 FPS (2560x1440 @ 60 FPS, 14-18 Mbps HEVC Enhanced RTMP) when upload >= 22 Mbps & HEVC is active!
  const usableUploadKbps = Math.round(uploadMbps * 1000 * 0.65);
  const useHevcForStream =
    recordingFormat === 'hevc-mp4' || hasHevcGpu || input.preferredCodec === 'hevc-mp4';
  const wants2kStream =
    (input.goal === 'record-and-stream' || input.goal === 'live-streaming') &&
    useHevcForStream &&
    usableUploadKbps >= 13500 &&
    tier !== 'entry' &&
    (!input.monitorWidth || input.monitorWidth >= 2400);

  let streamBitrateKbps = Math.min(
    wants2kStream ? 18000 : 8000,
    Math.max(2500, Math.round(usableUploadKbps / 500) * 500)
  );
  let streamResolution: ResolutionId = wants2kStream ? '2560x1440' : '1920x1080';
  let streamFps: 30 | 60 = 60;
  let streamVideoCodec: StreamDestinationConfig['streamVideoCodec'] = wants2kStream
    ? 'hevc'
    : useHevcForStream && input.goal !== 'competitive-fps'
      ? 'hevc'
      : 'h264';

  if (streamBitrateKbps < 4000 || tier === 'entry') {
    streamResolution = '1280x720';
    streamBitrateKbps = Math.min(streamBitrateKbps, 4500);
    streamFps = streamBitrateKbps < 3000 ? 30 : 60;
    streamVideoCodec = 'h264';
  } else if (wants2kStream) {
    streamResolution = '2560x1440';
    streamBitrateKbps = Math.min(18000, Math.max(14000, streamBitrateKbps));
    streamFps = 60;
    streamVideoCodec = 'hevc';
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
      ? 'Native DXGI GPU Engine'
      : captureMode === 'direct-game'
        ? 'Direct Game Capture (Zero-Copy)'
        : 'Studio Scene Compositor';

  const codecDisplay =
    nativeCodec === 'hevc-8bit'
      ? `H.265 / HEVC MP4 (${vendorLabel})`
      : `H.264 Hardware MP4 (${vendorLabel})`;

  const reasons: AutoConfigReason[] = [
    {
      label: 'Capture Engine',
      value: captureModeLabel,
      rationale:
        captureMode === 'native-gpu-ffmpeg'
          ? 'Captures directly in GPU VRAM via DXGI Desktop Duplication for locked 60–120 FPS.'
          : captureMode === 'direct-game'
            ? 'Bypasses 2D canvas re-draws to lock 60/120 FPS capture.'
            : 'Composites webcam, alerts, and overlays for live broadcast.',
    },
    {
      label: 'Recording Target',
      value: `${resolution} · ${fps} FPS · ${videoBitrateMbps} Mbps`,
      rationale: isSlowDisk
        ? `Bitrate capped for ${ssdMBps} MB/s drive stability (~${estimatedDiskGBPerHour} GB/hr).`
        : `Matched to ${tierLabels[tier]}${monitorHz ? ` & ${monitorHz}Hz display` : ''} (~${estimatedDiskGBPerHour} GB/hr on SSD).`,
    },
    {
      label: 'Hardware Codec',
      value: codecDisplay,
      rationale:
        nativeCodec === 'h264-8bit'
          ? 'Lowest GPU encode overhead & 100% instant hardware playback in every Windows player & editor.'
          : 'Native H.265 / HEVC (.mp4) hardware GPU encoding — 40% sharper 2K60 quality & smaller MP4 files.',
    },
    {
      label: 'Live Stream Profile',
      value: `${streamResolution} · ${streamFps} FPS · ${(streamBitrateKbps / 1000).toFixed(1)} Mbps (${streamVideoCodec === 'hevc' ? 'H.265' : 'H.264'})`,
      rationale: `Leaves 35% upload headroom on your ${uploadMbps} Mbps uplink so game ping stays low.`,
    },
  ];

  const settingsPatch: Partial<StudioSettings> = {
    activePresetId: 'custom',
    resolution,
    fps,
    videoBitrateKbps: Math.round(videoBitrateMbps * 1000),
    format: recordingFormat,
    recordingCaptureMode: captureMode,
    nativeGpuDirectCapture: captureMode === 'native-gpu-ffmpeg',
    nativeGpuCaptureCodec: nativeCodec,
    recordingContainerMode: containerMode,
    crashSafeFragmentedMp4: true,
    autoDeleteMkvAfterRemux: true,
    hardwareEncoder: vendor,
    nvencProfile:
      tier === 'entry' || (input.goal === 'competitive-fps' && fps === 120)
        ? 'safe-gaming'
        : 'balanced',
    hdrToneMapping: 'off',
    rateControl: input.goal === 'live-streaming' ? 'CBR' : 'CQP',
    cqLevel: tier === 'flagship' ? 16 : tier === 'enthusiast' ? 17 : 18,
    downscaleFilter: 'bicubic',
    zeroCopyCapture: true,
    gameModePriority: true,
    lowOverheadPreviewWhileRecording: true,
    autoPausePreviewWhileGaming: true,
    replayBufferSeconds,
    recordSystemAudio: true,
    splitAudioTracksEnabled: false,
    ...(typeof input.primaryMonitorIndex === 'number' && input.primaryMonitorIndex >= 0
      ? { selectedMonitorIndex: input.primaryMonitorIndex }
      : {}),
  };

  const streamPatch: Partial<StreamDestinationConfig> = {
    resolution: streamResolution,
    fps: streamFps,
    bitrateKbps: streamBitrateKbps,
    streamVideoCodec,
    useNativeGpuStream: captureMode === 'native-gpu-ffmpeg',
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
