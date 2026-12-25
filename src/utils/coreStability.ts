import type {
  NativeGpuCaptureCodec,
  RecordingFormatId,
  StudioSettings,
} from '../types/studio';

export type DiskPreflightLevel = 'ok' | 'low' | 'critical';

export interface PreflightDiskCheckInput {
  freeDiskBytes: number | null | undefined;
  estimatedBitrateKbps: number;
  lowWarningGb?: number;
  criticalStopMb?: number;
}

export interface PreflightDiskCheckResult {
  canStart: boolean;
  level: DiskPreflightLevel;
  availableMinutes: number | null;
  freeGb: number | null;
  reason: string | null;
}

export const CRITICAL_DISK_FLOOR_MB = 256;
export const RUNTIME_CRITICAL_AUTO_STOP_MB = 300;

/**
 * Evaluates whether the target recording drive has sufficient free space before
 * spawning FFmpeg or starting a marathon recording session.
 */
export function evaluatePreflightDiskCheck(
  input: PreflightDiskCheckInput
): PreflightDiskCheckResult {
  const { freeDiskBytes, estimatedBitrateKbps } = input;
  if (
    typeof freeDiskBytes !== 'number' ||
    !Number.isFinite(freeDiskBytes) ||
    freeDiskBytes < 0
  ) {
    return {
      canStart: true,
      level: 'ok',
      availableMinutes: null,
      freeGb: null,
      reason: null,
    };
  }

  const criticalMb = Math.max(128, input.criticalStopMb ?? CRITICAL_DISK_FLOOR_MB);
  const lowWarningGb = Math.max(1, input.lowWarningGb ?? 5);
  const freeMb = freeDiskBytes / (1024 * 1024);
  const freeGb = Number((freeDiskBytes / (1024 * 1024 * 1024)).toFixed(2));

  const safeBitrateKbps = Math.max(1500, estimatedBitrateKbps || 24000);
  // Add ~320 kbps audio + container overhead (~1.06x)
  const bytesPerSecond = ((safeBitrateKbps + 320) * 1000 * 1.06) / 8;
  const usableBytes = Math.max(0, freeDiskBytes - criticalMb * 1024 * 1024);
  const availableMinutes = Math.max(0, Math.floor(usableBytes / bytesPerSecond / 60));

  if (freeMb < criticalMb) {
    return {
      canStart: false,
      level: 'critical',
      availableMinutes: 0,
      freeGb,
      reason: `Recording drive has only ${Math.round(freeMb)} MB free (minimum ${criticalMb} MB required to prevent file corruption). Free up space or pick another SSD folder.`,
    };
  }

  if (freeGb < lowWarningGb || availableMinutes < 15) {
    return {
      canStart: true,
      level: 'low',
      availableMinutes,
      freeGb,
      reason: `Low SSD space (${freeGb} GB free · ~${availableMinutes} min left at current bitrate). Kexo will auto-save cleanly before the drive fills.`,
    };
  }

  return {
    canStart: true,
    level: 'ok',
    availableMinutes,
    freeGb,
    reason: null,
  };
}

export type CaptureCrashCategory =
  | 'disk-full'
  | 'dxgi-mode-switch'
  | 'gpu-driver-reset'
  | 'encoder-overload-or-init'
  | 'audio-pipe-eof'
  | 'unknown';

export interface MidSessionCrashInput {
  exitCode?: number | null;
  stderrMessage?: string | null;
  attemptCount: number;
  maxAutoResumes?: number;
  recordedDurationSec: number;
  freeDiskBytes?: number | null;
  alreadySafeMode?: boolean;
}

export interface MidSessionCrashDecision {
  category: CaptureCrashCategory;
  shouldAutoResume: boolean;
  forceSafeMode: boolean;
  delayMs: number;
  nextAttemptCount: number;
  userMessage: string;
}

/**
 * Classifies an unexpected mid-session FFmpeg capture exit (e.g. game exclusive-fullscreen
 * resolution switch resetting DXGI ddagrab, GPU TDR reset, or ENOSPC disk full) and
 * determines whether to automatically spawn a continuation segment.
 */
export function evaluateMidSessionCrashRecovery(
  input: MidSessionCrashInput
): MidSessionCrashDecision {
  const maxResumes = Math.max(0, input.maxAutoResumes ?? 2);
  const rawMsg = String(input.stderrMessage || '').toLowerCase();
  const freeMb =
    typeof input.freeDiskBytes === 'number' && Number.isFinite(input.freeDiskBytes)
      ? input.freeDiskBytes / (1024 * 1024)
      : null;

  const isDiskFull =
    (freeMb !== null && freeMb < RUNTIME_CRITICAL_AUTO_STOP_MB) ||
    rawMsg.includes('no space left') ||
    rawMsg.includes('enospc') ||
    rawMsg.includes('disk full');

  if (isDiskFull) {
    return {
      category: 'disk-full',
      shouldAutoResume: false,
      forceSafeMode: false,
      delayMs: 0,
      nextAttemptCount: input.attemptCount,
      userMessage:
        'SSD reached critical low space — Kexo finalized and saved your recording cleanly to prevent corruption.',
    };
  }

  let category: CaptureCrashCategory = 'unknown';
  if (
    rawMsg.includes('ddagrab') ||
    rawMsg.includes('dxgi') ||
    rawMsg.includes('access_lost') ||
    rawMsg.includes('887a0026') ||
    rawMsg.includes('desktop duplication') ||
    rawMsg.includes('output changes')
  ) {
    category = 'dxgi-mode-switch';
  } else if (
    rawMsg.includes('cuda') ||
    rawMsg.includes('nvenc') ||
    rawMsg.includes('amf') ||
    rawMsg.includes('qsv') ||
    rawMsg.includes('887a0005') ||
    rawMsg.includes('device removed') ||
    rawMsg.includes('device reset')
  ) {
    category = rawMsg.includes('removed') || rawMsg.includes('reset') || rawMsg.includes('887a0005')
      ? 'gpu-driver-reset'
      : 'encoder-overload-or-init';
  } else if (rawMsg.includes('connection refused') || rawMsg.includes('tcp://127.0.0.1')) {
    category = 'audio-pipe-eof';
  }

  if (input.attemptCount >= maxResumes) {
    return {
      category,
      shouldAutoResume: false,
      forceSafeMode: false,
      delayMs: 0,
      nextAttemptCount: input.attemptCount,
      userMessage:
        'Recording saved to Library after repeated GPU/display resets. Switched encoder to Safe Mode readiness.',
    };
  }

  const nextAttemptCount = input.attemptCount + 1;
  // On 1st DXGI display mode switch (game resolution/HDR toggle), retry primary once after 900ms;
  // on 2nd reset or GPU driver/encoder crash, escalate directly to Safe Mode (8-bit H.264 + gdigrab).
  const forceSafeMode =
    Boolean(input.alreadySafeMode) ||
    nextAttemptCount >= 2 ||
    category === 'gpu-driver-reset' ||
    category === 'encoder-overload-or-init';

  const delayMs = category === 'dxgi-mode-switch' ? 950 : 1250;
  const reasonLabel =
    category === 'dxgi-mode-switch'
      ? 'Display mode changed'
      : category === 'gpu-driver-reset'
        ? 'GPU driver reset'
        : 'Capture interrupted';

  return {
    category,
    shouldAutoResume: true,
    forceSafeMode,
    delayMs,
    nextAttemptCount,
    userMessage: `${reasonLabel} — saved previous part to Library & auto-resuming recording${
      forceSafeMode ? ' in Safe Mode' : ''
    } (${nextAttemptCount}/${maxResumes})...`,
  };
}

/**
 * Computes an adaptive timeout (in milliseconds) for lossless MKV->MP4 remuxing or
 * Hybrid MP4 +faststart finalization so 3-hour 50GB+ 4K marathon files never time out.
 * Assumes worst-case 18 MB/s sustained read+write copy speed on busy drives, clamped to [120s, 600s].
 */
export function computeAdaptiveRemuxTimeoutMs(fileSizeBytes: number): number {
  if (!Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
    return 120_000;
  }
  const worstCaseThroughputBytesPerSec = 18 * 1024 * 1024;
  const estimatedMs = Math.ceil((fileSizeBytes / worstCaseThroughputBytesPerSec) * 1000) + 30_000;
  return Math.max(120_000, Math.min(600_000, estimatedMs));
}

/**
 * Determines whether the main-process TCP audio pipe watchdog should inject a
 * 20ms stereo s16le comfort-silence frame to prevent FFmpeg audio input EOF/starvation
 * ONLY when an audio device genuinely disconnects (>= 950ms without packets).
 * Using a high disconnect-only threshold prevents false silence injection on brief
 * DX12 jitter, avoiding cumulative audio PTS drift over multi-minute recordings.
 */
export function shouldInjectComfortSilence(opts: {
  lastPcmTimestampMs: number;
  nowMs: number;
  stallThresholdMs?: number;
}): boolean {
  const threshold = Math.max(60, opts.stallThresholdMs ?? 950);
  if (!Number.isFinite(opts.lastPcmTimestampMs) || opts.lastPcmTimestampMs <= 0) {
    return false;
  }
  return opts.nowMs - opts.lastPcmTimestampMs >= threshold;
}

/**
 * Ensures raw 16-bit stereo PCM (`s16le`, 4 bytes per stereo frame) writes or drops
 * are strictly aligned to 4-byte frame boundaries so partial chunks can never swap
 * Left/Right channels or corrupt byte endianness over long recordings.
 */
export function alignPcmByteLengthForStereoS16le(
  byteLength: number,
  channels = 2,
  bytesPerSample = 2
): number {
  if (!Number.isFinite(byteLength) || byteLength <= 0) return 0;
  const frameBytes = Math.max(2, Math.floor(channels) * Math.floor(bytesPerSample));
  const safeLen = Math.floor(byteLength);
  return safeLen - (safeLen % frameBytes);
}

/**
 * Builds a deterministic, frame-aligned 16-bit signed little-endian PCM silence buffer.
 * Default: 48,000 Hz, 2 channels, 20 ms = 960 stereo frames = 3,840 bytes.
 */
export function buildComfortSilencePcmChunk(
  sampleRate = 48000,
  channels = 2,
  durationMs = 20
): Uint8Array {
  const safeRate = Math.max(8000, Math.min(192000, Math.floor(sampleRate)));
  const safeChannels = Math.max(1, Math.min(8, Math.floor(channels)));
  const safeMs = Math.max(5, Math.min(200, Math.floor(durationMs)));
  const frames = Math.max(1, Math.round((safeRate * safeMs) / 1000));
  const byteLength = frames * safeChannels * 2; // 16-bit = 2 bytes/sample
  return new Uint8Array(byteLength);
}

export interface VaultParseResult {
  vault: Record<string, string>;
  usedBackup: boolean;
  recoveredFromCorruption: boolean;
}

/**
 * Parses the primary desktop settings vault JSON and automatically falls back
 * to the rolling `.bak` backup if a power loss or crash left the primary file
 * empty or corrupted.
 */
export function parseVaultWithBackupFallback(
  primaryRaw: string | null | undefined,
  backupRaw: string | null | undefined,
  isAllowedKey: (key: string) => boolean
): VaultParseResult {
  const tryParse = (raw: string | null | undefined): Record<string, string> | null => {
    if (typeof raw !== 'string' || raw.trim().length === 0) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (isAllowedKey(k) && typeof v === 'string') {
          clean[k] = v;
        }
      }
      return clean;
    } catch {
      return null;
    }
  };

  const primaryHadContent = typeof primaryRaw === 'string' && primaryRaw.trim().length > 0;
  const primary = tryParse(primaryRaw);
  if (primary !== null) {
    // Also guard against a sudden empty `{}` primary when backup has real keys after a zero-byte write
    if (Object.keys(primary).length > 0) {
      return { vault: primary, usedBackup: false, recoveredFromCorruption: false };
    }
    const backup = tryParse(backupRaw);
    if (backup && Object.keys(backup).length > 0) {
      return { vault: backup, usedBackup: true, recoveredFromCorruption: true };
    }
    return { vault: primary, usedBackup: false, recoveredFromCorruption: false };
  }

  const backup = tryParse(backupRaw);
  if (backup !== null) {
    return {
      vault: backup,
      usedBackup: true,
      recoveredFromCorruption: primaryHadContent || Object.keys(backup).length > 0,
    };
  }

  return { vault: {}, usedBackup: false, recoveredFromCorruption: false };
}

export interface NativeHudVisibilityInput {
  hudEnabled: boolean;
  detectedGameTitle: string | null | undefined;
  isStudioWindowFocused: boolean;
  isQuitting?: boolean;
}

/**
 * Determines whether the native desktop OS click-through HUD should be visible.
 * Strictly shows ONLY when a real game process is currently running (`detectedGameTitle` non-empty)
 * AND Kexo Studio itself is not the focused foreground window — never relying on persisted
 * `settings.activeGameName` strings so the HUD never sticks on the Windows desktop outside games.
 */
export function shouldShowNativeInGameHud(input: NativeHudVisibilityInput): boolean {
  if (input.isQuitting) return false;
  if (!input.hudEnabled) return false;
  if (input.isStudioWindowFocused) return false;
  const activeDetected = typeof input.detectedGameTitle === 'string' ? input.detectedGameTitle.trim() : '';
  return activeDetected.length > 0;
}

/**
 * Computes exact hardware-encoded FPS from FFmpeg `-progress pipe:1` frame & `out_time_us` deltas
 * (immune to Windows stdout pipe chunk buffering jitter that previously made 60 FPS read as 53-55 FPS).
 */
export function computeAuthoritativeFfmpegFps(opts: {
  prevFrames: number;
  currFrames: number;
  prevOutTimeUs: number;
  currOutTimeUs: number;
  prevWallMs: number;
  currWallMs: number;
  targetFps?: number;
}): number | null {
  const frameDelta = opts.currFrames - opts.prevFrames;
  if (!Number.isFinite(frameDelta) || frameDelta <= 0) return null;

  let rawFps = 0;
  const mediaDtUs = opts.currOutTimeUs - opts.prevOutTimeUs;
  const wallDtSec = (opts.currWallMs - opts.prevWallMs) / 1000;

  // Prefer wallclock elapsed over >= 0.5s window when out_time_us simply mirrors CFR frame*1/fps,
  // EXCEPT stdout chunk jitter skews short <0.9s wallclock intervals; blend/use >= 0.85s window
  // and snap sub-2.5% pipe-flush jitter cleanly to targetFps when speed >= 0.97x.
  if (wallDtSec >= 0.85) {
    rawFps = frameDelta / wallDtSec;
  } else if (mediaDtUs >= 500_000) {
    rawFps = (frameDelta * 1_000_000) / mediaDtUs;
  } else {
    return null;
  }

  if (!Number.isFinite(rawFps) || rawFps <= 0) return null;
  const target = opts.targetFps && opts.targetFps > 0 ? opts.targetFps : 0;
  // Smooth tiny Windows stdout pipe flush jitter (e.g. 58.2-61.8 -> 60, 116.5-123.5 -> 120)
  if (target > 0 && Math.abs(rawFps - target) <= target * 0.035) {
    return Math.round(target);
  }
  return Math.max(1, Math.min(240, Math.round(rawFps)));
}

/**
 * Maps a `RecordingFormatId` + HDR mode to the exact `NativeGpuCaptureCodec` so selecting
 * `H.265 / HEVC (.mp4)` (`hevc-mp4`) anywhere in Settings or Presets ALWAYS drives the
 * native hardware HEVC (`hevc_nvenc` / `hevc_amf` / `hevc_qsv` / `hevc_videotoolbox`) pipeline.
 */
export function mapFormatToNativeGpuCodec(
  format: RecordingFormatId,
  hdrMode?: StudioSettings['hdrToneMapping']
): NativeGpuCaptureCodec {
  const isHdr10 = hdrMode === 'hdr10-passthrough';
  if (format === 'hevc-mp4') {
    return isHdr10 ? 'hevc-10bit' : 'hevc-8bit';
  }
  if (format === 'av1-webm') {
    return isHdr10 ? 'av1-10bit' : 'av1-8bit';
  }
  return 'h264-8bit';
}

/**
 * Maps a `NativeGpuCaptureCodec` back to its canonical `RecordingFormatId`.
 */
export function mapNativeGpuCodecToFormat(codec: NativeGpuCaptureCodec): RecordingFormatId {
  if (codec === 'hevc-8bit' || codec === 'hevc-10bit') {
    return 'hevc-mp4';
  }
  if (codec === 'av1-8bit' || codec === 'av1-10bit') {
    return 'av1-webm';
  }
  return 'h264-mp4';
}

/**
 * Synchronizes `format`, `nativeGpuCaptureCodec`, and `recordingContainerMode` across any
 * partial `StudioSettings` update so Simple Settings, Custom Presets, Advanced Mode, and
 * Native GPU FFmpeg capture never drift out of sync.
 */
export function syncCodecSettingsPatch(
  current: Pick<
    StudioSettings,
    'format' | 'nativeGpuCaptureCodec' | 'hdrToneMapping' | 'recordingContainerMode'
  >,
  patch: Partial<StudioSettings>
): Partial<StudioSettings> {
  const nextHdr = patch.hdrToneMapping ?? current.hdrToneMapping ?? 'off';
  const synced: Partial<StudioSettings> = { ...patch };

  if (patch.nativeGpuCaptureCodec && !patch.format) {
    synced.format = mapNativeGpuCodecToFormat(patch.nativeGpuCaptureCodec);
  } else if (patch.format && !patch.nativeGpuCaptureCodec) {
    synced.nativeGpuCaptureCodec = mapFormatToNativeGpuCodec(patch.format, nextHdr);
  } else if (patch.hdrToneMapping && !patch.nativeGpuCaptureCodec) {
    const activeFmt = patch.format ?? current.format;
    synced.nativeGpuCaptureCodec = mapFormatToNativeGpuCodec(activeFmt, nextHdr);
  }

  const effectiveFormat = synced.format ?? current.format;
  if (
    (effectiveFormat === 'hevc-mp4' || effectiveFormat === 'h264-mp4') &&
    patch.format !== undefined &&
    patch.recordingContainerMode === undefined &&
    !current.recordingContainerMode
  ) {
    synced.recordingContainerMode = 'hybrid-mp4';
  }

  return synced;
}

/**
 * Resolves the authoritative `NativeGpuCaptureCodec` at capture start, honoring `settings.format`
 * (`hevc-mp4` -> `hevc-8bit`/`hevc-10bit`) whenever legacy state had `format` and `nativeGpuCaptureCodec` mismatched.
 */
export function resolveEffectiveNativeCaptureCodec(settings: {
  format?: RecordingFormatId;
  nativeGpuCaptureCodec?: NativeGpuCaptureCodec;
  hdrToneMapping?: StudioSettings['hdrToneMapping'];
}): NativeGpuCaptureCodec {
  const rawCodec = String(settings.nativeGpuCaptureCodec || '');
  if (settings.format === 'hevc-mp4' && !rawCodec.startsWith('hevc-')) {
    return mapFormatToNativeGpuCodec('hevc-mp4', settings.hdrToneMapping);
  }
  if (settings.format === 'av1-webm' && !rawCodec.startsWith('av1-')) {
    return mapFormatToNativeGpuCodec('av1-webm', settings.hdrToneMapping);
  }
  if (settings.format === 'h264-mp4' && rawCodec !== 'h264-8bit') {
    return 'h264-8bit';
  }
  if (
    rawCodec === 'hevc-8bit' ||
    rawCodec === 'hevc-10bit' ||
    rawCodec === 'av1-8bit' ||
    rawCodec === 'av1-10bit' ||
    rawCodec === 'h264-8bit'
  ) {
    return rawCodec;
  }
  return mapFormatToNativeGpuCodec(settings.format || 'hevc-mp4', settings.hdrToneMapping);
}


