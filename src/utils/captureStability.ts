/**
 * OBS-grade Game Capture Stability & Bit-Exact Native Audio Helpers.
 *
 * Pure, deterministic helpers that eliminate:
 * 1. WebRTC voice-processing destruction of native Windows/macOS game audio
 * 2. Overlapping / drifting AudioData timestamps that cause crackling & metallic buzzing
 * 3. False "GPU Encoder Overload" alarms caused by throttled/paused Studio preview FPS
 * 4. Cascading keyframe-drop overload spirals in WebCodecs VideoEncoder
 * 5. Unparsed FFmpeg native GPU capture telemetry (-progress pipe:1)
 */

export interface RawDesktopAudioConstraints extends MediaTrackConstraints {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  // Chromium / Electron non-standard WebRTC APM bypass flags (critical on Windows WASAPI loopback!)
  googEchoCancellation?: boolean;
  googAutoGainControl?: boolean;
  googNoiseSuppression?: boolean;
  googHighpassFilter?: boolean;
  googTypingNoiseDetection?: boolean;
  googAudioMirroring?: boolean;
}

/**
 * Returns strictly unprocessed desktop/game audio constraints for getDisplayMedia.
 *
 * CRITICAL: Passing `audio: true` in Electron/Chromium enables WebRTC's Audio Processing
 * Module (echoCancellation + noiseSuppression + AGC), which turns stereo game sound into
 * muffled, underwater, pumping audio. At the same time, passing rigid `sampleRate` or
 * `channelCount` constraints can trigger OverconstrainedError on Electron WASAPI loopback.
 * This constraint set disables every voice-processing filter while staying 100% compatible
 * with Electron WASAPI loopback and browser getDisplayMedia.
 */
export function buildRawDesktopAudioConstraints(isNativeDesktop: boolean): RawDesktopAudioConstraints {
  const base: RawDesktopAudioConstraints = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    googEchoCancellation: false,
    googAutoGainControl: false,
    googNoiseSuppression: false,
    googHighpassFilter: false,
    googTypingNoiseDetection: false,
    googAudioMirroring: false,
  };

  if (!isNativeDesktop) {
    return {
      ...base,
      channelCount: { ideal: 2 },
      sampleRate: { ideal: 48000 },
    };
  }
  return base;
}

/**
 * Determines when Kexo can bypass the Web Audio API mixer completely and feed the raw
 * native OS WASAPI loopback MediaStreamTrack straight into WebCodecs AudioEncoder.
 *
 * Bypassing Web Audio when only clean game audio is needed eliminates AudioContext
 * resampling, compressor lookahead coloration, ducking pumping, and main-thread buffer underruns.
 */
export function shouldBypassWebAudioForGameTrack(opts: {
  hasLiveDisplayAudioTrack: boolean;
  recordSystemAudio: boolean;
  micActive: boolean;
  recordMicAudio: boolean;
  desktopMuted: boolean;
  desktopVolumeDb: number;
  desktopHasFilters: boolean;
  desktopSyncOffsetMs: number;
  mediaChannelActive: boolean;
}): boolean {
  if (!opts.hasLiveDisplayAudioTrack) return false;
  if (!opts.recordSystemAudio) return false;
  if (opts.micActive || opts.recordMicAudio) return false;
  if (opts.desktopMuted) return false;
  if (opts.desktopHasFilters) return false;
  if (Math.abs(opts.desktopSyncOffsetMs || 0) >= 1) return false;
  if (opts.mediaChannelActive) return false;
  // Allow bypass when desktop volume is effectively unity (within +/- 0.3 dB of 0 dB)
  if (Math.abs(opts.desktopVolumeDb) > 0.3) return false;
  return true;
}

export interface SampleAccurateAudioClockState {
  totalFramesEncoded: number;
  sampleRate: number;
}

/**
 * Computes a strictly monotonic, sample-accurate microsecond timestamp for the next
 * AudioData frame based on exact PCM sample count.
 *
 * Never uses jittery wall-clock deltas or +1000us hacks (which overlap 10ms/20ms frames
 * and produce metallic buzzing / clicks in AAC encoders).
 */
export function computeNextAudioTimestampUs(
  state: SampleAccurateAudioClockState,
  numberOfFrames: number,
  frameSampleRate: number
): { timestampUs: number; nextState: SampleAccurateAudioClockState } {
  const safeRate = Math.max(8000, Math.round(frameSampleRate || state.sampleRate || 48000));
  const safeFrames = Math.max(1, Math.round(numberOfFrames || 0));
  const timestampUs = Math.round((state.totalFramesEncoded / safeRate) * 1_000_000);
  return {
    timestampUs,
    nextState: {
      totalFramesEncoded: state.totalFramesEncoded + safeFrames,
      sampleRate: safeRate,
    },
  };
}

export interface BackpressureDecision {
  shouldDrop: boolean;
  shouldForceKeyframeNext: boolean;
  nextConsecutiveDrops: number;
}

/**
 * OBS-grade encoder queue backpressure policy.
 *
 * Key difference from naive recorders:
 * - Generous queue ceiling (24 frames = ~400ms at 60fps) absorbs transient DX12 GPU spikes
 *   without dropping frames.
 * - NEVER forces a massive I-frame after a single dropped frame (which triggers a cascading
 *   overload spiral). Only requests a recovery keyframe after 12+ consecutive drops or if the
 *   regular 2s GOP timer expires naturally.
 */
export function evaluateEncodeBackpressure(opts: {
  encodeQueueSize: number;
  maxQueueSize?: number;
  consecutiveDrops: number;
}): BackpressureDecision {
  const limit = Math.max(8, Math.round(opts.maxQueueSize ?? 24));
  if (opts.encodeQueueSize <= limit) {
    return {
      shouldDrop: false,
      shouldForceKeyframeNext: false,
      nextConsecutiveDrops: 0,
    };
  }
  const nextDrops = opts.consecutiveDrops + 1;
  return {
    shouldDrop: true,
    // Only force a clean IDR keyframe once a severe burst (>=12 dropped frames) finishes
    shouldForceKeyframeNext: nextDrops >= 12,
    nextConsecutiveDrops: nextDrops,
  };
}

export interface FfmpegProgressTelemetry {
  fps: number;
  frames: number;
  droppedFrames: number;
  totalBytes: number;
  speed: number;
  bitrateKbps: number;
  outTimeMs: number;
}

/**
 * Parses FFmpeg `-progress pipe:1` key=value output chunks into structured live telemetry.
 * Enables Kexo's Native GPU Capture engine to report REAL hardware encoder FPS, dropped frames,
 * and SSD bytes written instead of falling back to the throttled 4 FPS preview canvas!
 */
export function parseFfmpegProgressBlock(
  rawText: string,
  prev: FfmpegProgressTelemetry
): FfmpegProgressTelemetry {
  const next: FfmpegProgressTelemetry = { ...prev };
  const lines = String(rawText || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const eq = rawLine.indexOf('=');
    if (eq <= 0) continue;
    const key = rawLine.slice(0, eq).trim();
    const val = rawLine.slice(eq + 1).trim();
    if (!val || val === 'N/A') continue;

    switch (key) {
      case 'fps': {
        const parsed = Number.parseFloat(val);
        if (Number.isFinite(parsed) && parsed >= 0) {
          next.fps = Math.round(parsed);
        }
        break;
      }
      case 'frame': {
        const parsed = Number.parseInt(val, 10);
        if (Number.isFinite(parsed) && parsed >= 0) {
          next.frames = parsed;
        }
        break;
      }
      case 'drop_frames': {
        const parsed = Number.parseInt(val, 10);
        if (Number.isFinite(parsed) && parsed >= 0) {
          next.droppedFrames = parsed;
        }
        break;
      }
      case 'total_size': {
        const parsed = Number.parseInt(val, 10);
        if (Number.isFinite(parsed) && parsed >= 0) {
          next.totalBytes = parsed;
        }
        break;
      }
      case 'speed': {
        const cleaned = val.replace(/x$/i, '').trim();
        const parsed = Number.parseFloat(cleaned);
        if (Number.isFinite(parsed) && parsed >= 0) {
          next.speed = Number(parsed.toFixed(2));
        }
        break;
      }
      case 'bitrate': {
        const cleaned = val.replace(/kbits\/s$/i, '').trim();
        const parsed = Number.parseFloat(cleaned);
        if (Number.isFinite(parsed) && parsed >= 0) {
          next.bitrateKbps = Math.round(parsed);
        }
        break;
      }
      case 'out_time_us':
      case 'out_time_ms': {
        const parsed = Number.parseInt(val, 10);
        if (Number.isFinite(parsed) && parsed >= 0) {
          // FFmpeg emits microseconds for both out_time_us and out_time_ms!
          next.outTimeMs = Math.round(parsed / 1000);
        }
        break;
      }
      default:
        break;
    }
  }
  return next;
}

/**
 * Resolves the authoritative live FPS to display and feed into Session Health.
 *
 * CRITICAL FIX: Never uses the throttled/paused 1–4 FPS preview canvas rate while recording
 * in Direct GPU Passthrough or Native FFmpeg mode (which previously triggered false
 * "GPU Encoder Overload" warnings on beast PCs!).
 */
export function resolveAuthoritativeRecordingFps(opts: {
  isRecording: boolean;
  targetFps: number;
  webCodecsEncodedFps: number;
  nativeFfmpegFps: number;
  previewCanvasFps: number;
  isDirectOrNativeCapture: boolean;
  recordDurationSec: number;
  liveCaptureStreamFps?: number;
  hasLiveVideoSource?: boolean;
}): number {
  const safeTarget = Math.max(24, Math.min(360, Math.round(opts.targetFps || 60)));
  const captureFps = Math.max(0, Math.round(opts.liveCaptureStreamFps || 0));
  if (!opts.isRecording) {
    if (captureFps > 0) return Math.min(360, captureFps);
    return safeTarget;
  }
  if (opts.nativeFfmpegFps > 0) {
    return Math.min(safeTarget, Math.round(opts.nativeFfmpegFps));
  }
  if (opts.webCodecsEncodedFps > 0) {
    return Math.min(safeTarget, Math.round(opts.webCodecsEncodedFps));
  }
  if (captureFps > 0) {
    return Math.min(safeTarget, captureFps);
  }
  // During encoder warmup, Direct/Native capture, or MediaRecorder / static scenes without a live capture feed,
  // never report a throttled 1-12 FPS preview redraw interval as the recording FPS.
  if (opts.isDirectOrNativeCapture || opts.recordDurationSec < 3 || !opts.hasLiveVideoSource) {
    return safeTarget;
  }
  if (opts.previewCanvasFps >= 15) {
    return Math.min(safeTarget, Math.round(opts.previewCanvasFps));
  }
  return safeTarget;
}

export interface HudFpsTelemetry {
  /** Primary FPS readout shown prominently on the HUD (real Game FPS if uncapped stream is active, else live Rec/Target FPS) */
  displayFps: number;
  /** Real measured incoming game stream FPS (uncapped up to 360 Hz) when a live capture feed is active */
  gameFps: number | null;
  /** Real measured hardware encoder output FPS while recording or live streaming */
  recFps: number | null;
  /** Configured recording target FPS */
  targetFps: number;
  /** Real-time frame interval in milliseconds corresponding to displayFps */
  frameTimeMs: number;
  /** True when displayFps comes from real live frame measurements rather than an idle static cap */
  isLiveMeasured: boolean;
  /** Human-readable HUD FPS string (e.g. "144 FPS · 60 REC", "144 FPS", "59 FPS REC", or "60 FPS Cap") */
  badgeLabel: string;
  /** Short compact HUD FPS string */
  compactLabel: string;
  /** Health indicator for color-coding without relying on color alone */
  statusTone: 'healthy' | 'warn' | 'critical' | 'idle';
}

export interface ResolveHudFpsOptions {
  isRecording: boolean;
  isPaused?: boolean;
  isLive: boolean;
  targetFps: number;
  webCodecsEncodedFps: number;
  webCodecsSourceFps?: number;
  nativeFfmpegFps: number;
  liveStreamFps?: number;
  liveCaptureStreamFps?: number;
  previewCanvasFps: number;
  isDirectOrNativeCapture: boolean;
  hasLiveVideoSource: boolean;
  recordDurationSec: number;
}

/**
 * Resolves full real-time In-Game & Recording FPS telemetry for all HUDs:
 * - Never masks real high-refresh gameplay (e.g. 120 / 144 / 165 / 240 FPS) behind a static 60 FPS cap.
 * - Reports both live In-Game FPS and Recording Encoder FPS when gaming above the recording target rate.
 * - Clearly marks idle state ("60 FPS Cap") when no game capture stream is active so static targets are never mistaken for live FPS.
 */
export function resolveHudFpsTelemetry(opts: ResolveHudFpsOptions): HudFpsTelemetry {
  const safeTarget = Math.max(24, Math.min(360, Math.round(opts.targetFps || 60)));
  const rawSourceFps = Math.max(
    0,
    Math.round(opts.webCodecsSourceFps || 0),
    opts.hasLiveVideoSource ? Math.round(opts.liveCaptureStreamFps || 0) : 0
  );
  const gameFps = rawSourceFps > 0 ? Math.min(360, rawSourceFps) : null;
  const activeRecording = Boolean(opts.isRecording && !opts.isPaused);

  if (activeRecording) {
    const measuredEncoderFps =
      opts.nativeFfmpegFps > 0
        ? Math.min(360, Math.round(opts.nativeFfmpegFps))
        : opts.webCodecsEncodedFps > 0
          ? Math.min(360, Math.round(opts.webCodecsEncodedFps))
          : 0;

    const recFps =
      measuredEncoderFps > 0
        ? measuredEncoderFps
        : resolveAuthoritativeRecordingFps({
            isRecording: true,
            targetFps: safeTarget,
            webCodecsEncodedFps: opts.webCodecsEncodedFps,
            nativeFfmpegFps: opts.nativeFfmpegFps,
            previewCanvasFps: opts.previewCanvasFps,
            isDirectOrNativeCapture: opts.isDirectOrNativeCapture,
            recordDurationSec: opts.recordDurationSec,
            liveCaptureStreamFps: opts.liveCaptureStreamFps,
            hasLiveVideoSource: opts.hasLiveVideoSource,
          });

    const isLiveMeasured = measuredEncoderFps > 0 || gameFps !== null;
    const hasDistinctHighHzGame = gameFps !== null && Math.abs(gameFps - recFps) >= 4;
    const displayFps = hasDistinctHighHzGame && gameFps !== null ? gameFps : recFps;
    const frameTimeMs = Number((1000 / Math.max(1, displayFps)).toFixed(1));
    const ratio = recFps / Math.max(1, safeTarget);
    const statusTone: HudFpsTelemetry['statusTone'] =
      ratio >= 0.88 ? 'healthy' : ratio >= 0.65 ? 'warn' : 'critical';

    const badgeLabel = hasDistinctHighHzGame
      ? `${gameFps} GAME · ${recFps} REC`
      : `${recFps} REC FPS`;
    const compactLabel = hasDistinctHighHzGame ? `${gameFps}G/${recFps}R` : `${recFps} REC`;

    return {
      displayFps,
      gameFps,
      recFps,
      targetFps: safeTarget,
      frameTimeMs,
      isLiveMeasured,
      badgeLabel,
      compactLabel,
      statusTone,
    };
  }

  if (opts.isRecording && opts.isPaused) {
    const displayFps = gameFps ?? safeTarget;
    const isLiveMeasured = gameFps !== null;
    return {
      displayFps,
      gameFps,
      recFps: 0,
      targetFps: safeTarget,
      frameTimeMs: Number((1000 / Math.max(1, displayFps)).toFixed(1)),
      isLiveMeasured,
      badgeLabel: isLiveMeasured ? `${displayFps} GAME · PAUSED` : `PAUSED · ${safeTarget} REC`,
      compactLabel: isLiveMeasured ? `${displayFps} GAME` : `${safeTarget} Cap`,
      statusTone: isLiveMeasured ? 'healthy' : 'idle',
    };
  }

  if (opts.isLive) {
    const streamFps = Math.round(opts.liveStreamFps || 0);
    const recFps = streamFps > 0 ? Math.min(360, streamFps) : safeTarget;
    const hasDistinctGame = gameFps !== null && Math.abs(gameFps - recFps) >= 4;
    const displayFps = hasDistinctGame && gameFps !== null ? gameFps : recFps;
    const ratio = recFps / Math.max(1, safeTarget);
    return {
      displayFps,
      gameFps,
      recFps,
      targetFps: safeTarget,
      frameTimeMs: Number((1000 / Math.max(1, displayFps)).toFixed(1)),
      isLiveMeasured: streamFps > 0 || gameFps !== null,
      badgeLabel: hasDistinctGame ? `${gameFps} GAME · ${recFps} LIVE` : `${recFps} LIVE FPS`,
      compactLabel: hasDistinctGame ? `${gameFps}G/${recFps}L` : `${recFps} LIVE`,
      statusTone: ratio >= 0.88 ? 'healthy' : ratio >= 0.65 ? 'warn' : 'critical',
    };
  }

  if (gameFps !== null) {
    const ratio = gameFps / Math.max(1, Math.min(60, safeTarget));
    return {
      displayFps: gameFps,
      gameFps,
      recFps: null,
      targetFps: safeTarget,
      frameTimeMs: Number((1000 / Math.max(1, gameFps)).toFixed(1)),
      isLiveMeasured: true,
      badgeLabel: `${gameFps} GAME FPS`,
      compactLabel: `${gameFps} GAME`,
      statusTone: ratio >= 0.85 ? 'healthy' : ratio >= 0.55 ? 'warn' : 'critical',
    };
  }

  return {
    displayFps: safeTarget,
    gameFps: null,
    recFps: null,
    targetFps: safeTarget,
    frameTimeMs: Number((1000 / Math.max(1, safeTarget)).toFixed(1)),
    isLiveMeasured: false,
    badgeLabel: `${safeTarget} REC READY`,
    compactLabel: `${safeTarget} Cap`,
    statusTone: 'idle',
  };
}

/**
 * Resolves the live numeric FPS value across HUD consumers.
 */
export function resolveAuthoritativeHudFps(opts: ResolveHudFpsOptions): number {
  const safeTarget = Math.max(24, Math.min(360, Math.round(opts.targetFps || 60)));
  if (opts.isRecording) {
    return resolveAuthoritativeRecordingFps({
      isRecording: true,
      targetFps: safeTarget,
      webCodecsEncodedFps: opts.webCodecsEncodedFps,
      nativeFfmpegFps: opts.nativeFfmpegFps,
      previewCanvasFps: opts.previewCanvasFps,
      isDirectOrNativeCapture: opts.isDirectOrNativeCapture,
      recordDurationSec: opts.recordDurationSec,
      liveCaptureStreamFps: opts.liveCaptureStreamFps,
      hasLiveVideoSource: opts.hasLiveVideoSource,
    });
  }
  if (opts.isLive) {
    const streamFps = Math.round(opts.liveStreamFps || 0);
    return streamFps > 0 ? Math.min(360, streamFps) : safeTarget;
  }
  const captureFps = Math.round(opts.liveCaptureStreamFps || 0);
  if (opts.hasLiveVideoSource && captureFps > 0) {
    return Math.min(360, captureFps);
  }
  return safeTarget;
}


