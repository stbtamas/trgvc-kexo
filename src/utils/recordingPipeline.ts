import { RecordingFormatId, StoragePresetId } from '../types/studio';

export type Mp4MuxerVideoCodec = 'avc' | 'hevc' | 'av1' | 'vp9';

export interface VideoEncoderCodecCandidate {
  codec: string;
  muxerCodec: Mp4MuxerVideoCodec;
  label: string;
  hardwareAcceleration: 'prefer-hardware' | 'no-preference';
}

export interface ProBitrateInput {
  width: number;
  height: number;
  fps: number;
  requestedBitrateKbps?: number;
  formatId: RecordingFormatId;
  storagePreset: StoragePresetId;
}

/**
 * Computes OBS-grade target video bitrate in bits/sec so fast-motion AAA gameplay
 * (e.g. Call of Duty: Warzone at 1440p60/120 or 4K60) stays razor-sharp without
 * H.264 macroblock smearing or muddiness.
 *
 * Honors higher user-configured slider values while enforcing sensible per-resolution
 * quality floors so presets never accidentally starve high-motion games.
 */
export function computeProVideoBitrateBps(input: ProBitrateInput): number {
  const safeW = Math.max(640, Math.round(input.width || 1920));
  const safeH = Math.max(360, Math.round(input.height || 1080));
  const safeFps = Math.min(120, Math.max(24, Math.round(input.fps || 60)));
  const pixels = safeW * safeH;

  // Resolution-scaled 60fps H.264 baseline quality floors (in Kbps) for razor-sharp high-motion gameplay
  let baseFloorKbps: number;
  if (pixels >= 7680 * 4320 * 0.85) {
    baseFloorKbps = 110_000; // 8K60
  } else if (pixels >= 3840 * 2160 * 0.85) {
    baseFloorKbps = 72_000; // 4K60
  } else if (pixels >= 2560 * 1440 * 0.85) {
    baseFloorKbps = 45_000; // 1440p60 (2K AAA high-motion clarity floor)
  } else if (pixels >= 1920 * 1080 * 0.85) {
    baseFloorKbps = 30_000; // 1080p60
  } else {
    baseFloorKbps = 16_000; // 720p60
  }

  // Scale smoothly for 120fps high-refresh capture (~1.45x bitrate for double frame rate)
  const fpsMultiplier = safeFps > 60 ? 1 + ((safeFps - 60) / 60) * 0.45 : safeFps < 45 ? 0.78 : 1.0;

  // Modern codecs (AV1 / HEVC / VP9) achieve the same visual clarity with ~15-20% fewer bits than H.264
  const codecFactor =
    input.formatId === 'av1-webm'
      ? 0.78
      : input.formatId === 'hevc-mp4'
        ? 0.85
        : input.formatId === 'vp9-mkv'
          ? 0.86
          : 1.0;

  const presetFactor =
    input.storagePreset === 'archive-quality'
      ? 1.25
      : input.storagePreset === 'ultra-efficiency'
        ? 0.85
        : 1.0;

  const qualityFloorKbps = Math.round(baseFloorKbps * fpsMultiplier * codecFactor * presetFactor);
  const requestedKbps = Math.round(input.requestedBitrateKbps || 0);
  const chosenKbps = Math.max(qualityFloorKbps, requestedKbps);
  const clampedKbps = Math.min(160_000, Math.max(8_000, chosenKbps));
  return clampedKbps * 1000;
}

/**
 * Selects the optimal ordered list of WebCodecs VideoEncoder codec strings
 * compatible with mp4-muxer for crisp hardware-accelerated MP4 output.
 */
export function buildVideoEncoderCodecCandidates(
  formatId: RecordingFormatId,
  width: number,
  height: number,
  fps: number
): VideoEncoderCodecCandidate[] {
  const pixels = Math.max(1, width * height);
  const highLoad = pixels > 1920 * 1080 || fps > 60;

  // H.264 High Profile Level 5.2 (supports up to 4K60 / 1440p120) & Level 5.1 (up to 4K30 / 1440p60) & Main Profile fallback
  const avcCandidates: VideoEncoderCodecCandidate[] = [
    {
      codec: highLoad ? 'avc1.640034' : 'avc1.640033',
      muxerCodec: 'avc',
      label: 'H.264 High GPU (NVENC/AMF/QSV)',
      hardwareAcceleration: 'prefer-hardware',
    },
    {
      codec: 'avc1.640033',
      muxerCodec: 'avc',
      label: 'H.264 High L5.1 GPU',
      hardwareAcceleration: 'prefer-hardware',
    },
    {
      codec: 'avc1.4d0033',
      muxerCodec: 'avc',
      label: 'H.264 Main L5.1 GPU',
      hardwareAcceleration: 'prefer-hardware',
    },
    {
      codec: 'avc1.64002a',
      muxerCodec: 'avc',
      label: 'H.264 High L4.2 GPU',
      hardwareAcceleration: 'prefer-hardware',
    },
    {
      codec: 'avc1.420033',
      muxerCodec: 'avc',
      label: 'H.264 Baseline Fallback',
      hardwareAcceleration: 'no-preference',
    },
  ];

  // HEVC Main Profile Level 5.0 / 5.1 / 4.1 (MP4 hvc1 tag for universal VLC / Premiere / QuickTime / Windows playback)
  const hevcCandidates: VideoEncoderCodecCandidate[] = [
    {
      codec: pixels > 2560 * 1440 ? 'hvc1.1.6.L153.B0' : 'hvc1.1.6.L150.B0',
      muxerCodec: 'hevc',
      label: 'HEVC H.265 GPU (NVENC/AMF/QSV)',
      hardwareAcceleration: 'prefer-hardware',
    },
    {
      codec: 'hvc1.1.6.L153.B0',
      muxerCodec: 'hevc',
      label: 'HEVC H.265 L5.1 GPU',
      hardwareAcceleration: 'prefer-hardware',
    },
    {
      codec: 'hvc1.1.6.L123.B0',
      muxerCodec: 'hevc',
      label: 'HEVC H.265 L4.1 GPU',
      hardwareAcceleration: 'prefer-hardware',
    },
    {
      codec: 'hev1.1.6.L150.B0',
      muxerCodec: 'hevc',
      label: 'HEVC H.265 L5.0 GPU',
      hardwareAcceleration: 'prefer-hardware',
    },
  ];

  // AV1 Main Profile Level 5.1 (RTX 40/50, RX 7000+, Intel Arc)
  const av1Candidates: VideoEncoderCodecCandidate[] = [
    {
      codec: 'av01.0.13M.08',
      muxerCodec: 'av1',
      label: 'AV1 Hardware GPU',
      hardwareAcceleration: 'prefer-hardware',
    },
    {
      codec: 'av01.0.09M.08',
      muxerCodec: 'av1',
      label: 'AV1 L4.1 GPU',
      hardwareAcceleration: 'prefer-hardware',
    },
  ];

  // VP9 Profile 0 inside MP4
  const vp9Candidates: VideoEncoderCodecCandidate[] = [
    {
      codec: 'vp09.00.51.08',
      muxerCodec: 'vp9',
      label: 'VP9 GPU',
      hardwareAcceleration: 'prefer-hardware',
    },
  ];

  let ordered: VideoEncoderCodecCandidate[];
  switch (formatId) {
    case 'hevc-mp4':
      ordered = [...hevcCandidates, ...avcCandidates];
      break;
    case 'av1-webm':
      ordered = [...av1Candidates, ...hevcCandidates, ...avcCandidates];
      break;
    case 'vp9-mkv':
      ordered = [...avcCandidates, ...vp9Candidates];
      break;
    case 'h264-mp4':
    case 'vp8-webm':
    default:
      ordered = [...avcCandidates, ...hevcCandidates];
      break;
  }

  // Deduplicate by codec string while preserving priority order
  const seen = new Set<string>();
  return ordered.filter((c) => {
    const key = `${c.codec}:${c.hardwareAcceleration}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface DirectPassthroughCheckInput {
  displayLive: boolean;
  zeroCopyCapture: boolean;
  recordingCaptureMode?: 'direct-game' | 'scene-compositor' | 'native-gpu-ffmpeg';
  privacyShieldActive: boolean;
  cameraLive: boolean;
  secondaryCameraLive: boolean;
  guestLive: boolean;
  hasVisibleOverlaySources: boolean;
  hasActiveWidgetsOrCaptions: boolean;
  hasActiveAlertsOrReplay: boolean;
  isVerticalOutput: boolean;
}

/**
 * Determines when Kexo can route the raw OS/WGC display capture track directly into
 * the hardware VideoEncoder (ZERO 2D canvas redraws, ZERO rAF throttling behind fullscreen DX12 games).
 *
 * When recordingCaptureMode === 'direct-game' (default OBS-grade Gameplay Mode), zero-copy direct
 * capture stays active even if the default studio scene contains demo lower-thirds or clock widgets.
 */
export function shouldUseDirectDisplayPassthrough(input: DirectPassthroughCheckInput): boolean {
  if (!input.displayLive) return false;
  if (!input.zeroCopyCapture) return false;
  if (input.privacyShieldActive) return false;
  if (input.isVerticalOutput) return false;

  if (input.recordingCaptureMode === 'direct-game') {
    return true;
  }

  if (input.recordingCaptureMode === 'scene-compositor') {
    return false;
  }

  if (input.cameraLive || input.secondaryCameraLive || input.guestLive) return false;
  if (input.hasActiveWidgetsOrCaptions) return false;
  if (input.hasActiveAlertsOrReplay) return false;

  if (input.recordingCaptureMode === 'native-gpu-ffmpeg') {
    return true;
  }

  if (input.hasVisibleOverlaySources) return false;
  return true;
}

/**
 * Computes the preview canvas redraw interval (ms) so Studio stops burning GPU/CPU
 * drawing a hidden 60fps 1440p/4K preview while recording gameplay with zero-copy or FFmpeg.
 */
export function computePreviewThrottleIntervalMs(opts: {
  isRecording: boolean;
  isDirectPassthrough: boolean;
  isNativeGpuCapture: boolean;
  isLive: boolean;
  lowOverheadPreview: boolean;
  isWindowHidden: boolean;
  targetFps: number;
}): number {
  const safeFps = Math.min(120, Math.max(24, Math.round(opts.targetFps || 60)));
  const normalMs = Math.max(8, Math.floor(1000 / safeFps));

  // If the preview isn't feeding the encoder (Direct Passthrough / Native FFmpeg GPU) and not streaming,
  // drop preview redraw rate to 1 FPS when hidden/behind game or 4 FPS when visible — matching OBS Game Mode.
  const previewFeedsEncoder = (opts.isRecording && !opts.isDirectPassthrough && !opts.isNativeGpuCapture) || opts.isLive;
  if (previewFeedsEncoder) {
    return normalMs;
  }
  if (opts.isWindowHidden) {
    return 1000;
  }
  if (opts.isRecording && opts.lowOverheadPreview) {
    return 250;
  }
  return normalMs;
}

export interface HardenedMediaRecorderConfig {
  mimeType: string;
  videoBitsPerSecond: number;
  audioBitsPerSecond: number;
  videoKeyFrameIntervalDuration: number;
  extension: string;
}

/**
 * Hardened MediaRecorder fallback (used only when WebCodecs VideoEncoder is unavailable).
 * Deliberately prefers stable WebM H.264 / VP9 over Chromium's glitchy fragmented-MP4
 * MediaRecorder muxer (which causes severe macroblock datamoshing under game load),
 * and sets a strict 2-second keyframe interval.
 */
export function buildHardenedMediaRecorderFallback(
  formatId: RecordingFormatId,
  videoBitsPerSecond: number,
  audioBitsPerSecond: number,
  isTypeSupported: (mime: string) => boolean
): HardenedMediaRecorderConfig {
  const candidates =
    formatId === 'av1-webm'
      ? [
          'video/webm;codecs=av01.0.08M.08,opus',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=h264,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ]
      : formatId === 'h264-mp4' || formatId === 'hevc-mp4'
        ? [
            // Prefer WebM H.264 over Chromium's broken MediaRecorder fMP4 muxer when WebCodecs isn't active
            'video/webm;codecs=h264,opus',
            'video/webm;codecs=vp9,opus',
            'video/mp4;codecs=avc1.640033,mp4a.40.2',
            'video/mp4;codecs=avc1.4d0033,mp4a.40.2',
            'video/webm;codecs=vp8,opus',
            'video/webm',
          ]
        : [
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=h264,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm',
          ];

  const resolvedMime = candidates.find((m) => {
    try {
      return isTypeSupported(m);
    } catch {
      return false;
    }
  }) || 'video/webm';

  const extension = resolvedMime.startsWith('video/mp4') ? 'mp4' : 'webm';
  return {
    mimeType: resolvedMime,
    videoBitsPerSecond,
    audioBitsPerSecond,
    videoKeyFrameIntervalDuration: 2000,
    extension,
  };
}

/**
 * Builds the local HTTP Range-streaming URL for instant zero-RAM playback of a file
 * stored directly on the user's SSD in the Native Desktop App.
 */
export function buildNativeRecordingPlaybackUrl(origin: string, nativeFilePath: string): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const cleanPath = (nativeFilePath || '').trim();
  if (!cleanOrigin || !cleanPath) return '';
  return `${cleanOrigin}/api/recording-file?path=${encodeURIComponent(cleanPath)}`;
}

/**
 * Guarantees even dimensions required by H.264 / HEVC / AV1 hardware encoders (NVENC/AMF/QSV).
 */
export function alignEncoderDimensions(width: number, height: number): { width: number; height: number } {
  const clampedW = Math.min(7680, Math.max(320, Math.round(width || 1920)));
  const clampedH = Math.min(4320, Math.max(240, Math.round(height || 1080)));
  return {
    width: clampedW - (clampedW % 2),
    height: clampedH - (clampedH % 2),
  };
}
