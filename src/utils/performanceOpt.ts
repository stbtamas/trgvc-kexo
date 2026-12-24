/**
 * Pure performance & hardware pipeline utilities:
 * 1. Auto-Pause Live Preview Power State (0% background GPU while gaming/minimized)
 * 2. Instant Lossless FFmpeg Stream-Copy Trim (`-c copy`)
 * 3. Native Low-RAM Rolling Replay Buffer (segmented disk ring + lossless concat)
 * 4. Hardware Constant Quality (CQP / ICQ) tier & SSD savings estimator
 */

export type PreviewPowerMode = 'active' | 'eco' | 'paused-native-gpu' | 'paused-hidden';

export interface PreviewPowerDecision {
  mode: PreviewPowerMode;
  shouldDrawCanvas: boolean;
  shouldAnimateMeters: boolean;
  reasonLabel: string;
}

export function resolvePreviewPowerState(input: {
  documentHidden: boolean;
  isVisibleTab: boolean;
  isRecording: boolean;
  isLive: boolean;
  isNativeOrDirectPassthrough: boolean;
  autoPausePreviewWhileGaming: boolean;
  lowOverheadPreview: boolean;
}): PreviewPowerDecision {
  const canvasFeedsEncoder =
    input.isLive || (input.isRecording && !input.isNativeOrDirectPassthrough);

  // If the user switched tabs or minimized Kexo and the canvas is NOT feeding the encoder,
  // completely suspend canvas rendering & audio meter loops for ~0% background GPU/CPU load.
  if ((input.documentHidden || !input.isVisibleTab) && !canvasFeedsEncoder) {
    return {
      mode: 'paused-hidden',
      shouldDrawCanvas: false,
      shouldAnimateMeters: false,
      reasonLabel: 'Preview sleeping in background (0% GPU)',
    };
  }

  // While recording via Native FFmpeg GPU or Zero-Copy Direct Game capture,
  // auto-pausing the Studio preview frees 100% of renderer GPU time for the game.
  if (
    input.autoPausePreviewWhileGaming &&
    input.isRecording &&
    input.isNativeOrDirectPassthrough &&
    !input.isLive
  ) {
    return {
      mode: 'paused-native-gpu',
      shouldDrawCanvas: false,
      shouldAnimateMeters: false,
      reasonLabel: 'Preview paused while recording (Max Game FPS)',
    };
  }

  if (input.lowOverheadPreview) {
    return {
      mode: 'eco',
      shouldDrawCanvas: true,
      shouldAnimateMeters: true,
      reasonLabel: 'Eco preview active (12 fps UI)',
    };
  }

  return {
    mode: 'active',
    shouldDrawCanvas: true,
    shouldAnimateMeters: true,
    reasonLabel: 'Live 60fps preview',
  };
}

export interface LosslessTrimPlan {
  ok: boolean;
  args: string[];
  durationSec: number;
  error?: string;
}

function isSafePathArg(p: string): boolean {
  return typeof p === 'string' && p.trim().length > 0 && p.length < 1024 && !/[\r\n\0]/.test(p);
}

/**
 * Builds shell-free FFmpeg arguments for instant zero-reencode stream-copy trimming.
 * Preserves ALL video & multi-track audio streams (`-map 0 -c copy`).
 */
export function buildLosslessTrimArgs(opts: {
  inputPath: string;
  outputPath: string;
  startSec: number;
  endSec: number;
}): LosslessTrimPlan {
  if (!isSafePathArg(opts.inputPath) || !isSafePathArg(opts.outputPath)) {
    return { ok: false, args: [], durationSec: 0, error: 'Invalid input or output file path.' };
  }
  const start = Number.isFinite(opts.startSec) ? Math.max(0, opts.startSec) : -1;
  const end = Number.isFinite(opts.endSec) ? opts.endSec : -1;
  if (start < 0 || end <= start) {
    return {
      ok: false,
      args: [],
      durationSec: 0,
      error: 'End time must be greater than start time.',
    };
  }
  const durationSec = Math.max(0.5, Number((end - start).toFixed(3)));
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-ss',
    start.toFixed(3),
    '-i',
    opts.inputPath,
    '-t',
    durationSec.toFixed(3),
    '-map',
    '0',
    '-c',
    'copy',
    '-avoid_negative_ts',
    'make_zero',
    '-movflags',
    '+faststart',
    opts.outputPath,
  ];
  return { ok: true, args, durationSec };
}

export interface ReplaySegmentInfo {
  filePath: string;
  mtimeMs: number;
  sizeBytes?: number;
}

/**
 * Computes ring-buffer segment wrap count for a low-RAM disk-backed native replay buffer.
 */
export function computeReplayRingSlots(targetSeconds: number, segmentSeconds = 5): number {
  const safeTarget = Math.max(15, Math.min(300, Math.round(targetSeconds || 60)));
  const safeSeg = Math.max(2, Math.min(10, Math.round(segmentSeconds || 5)));
  // Add +2 safety buffer segments so the currently written segment is never overwritten mid-concat
  return Math.ceil(safeTarget / safeSeg) + 2;
}

/**
 * Selects the chronological list of completed ring-buffer segments needed to reconstruct
 * the last `targetSeconds` of gameplay without re-encoding.
 */
export function selectReplaySegmentsForWindow(
  segments: ReplaySegmentInfo[],
  targetSeconds: number,
  segmentSeconds = 5
): ReplaySegmentInfo[] {
  const valid = segments
    .filter((s) => isSafePathArg(s.filePath) && Number.isFinite(s.mtimeMs) && (s.sizeBytes ?? 1) > 0)
    .sort((a, b) => a.mtimeMs - b.mtimeMs);
  if (valid.length === 0) return [];
  const neededCount = Math.max(1, Math.ceil(Math.max(5, targetSeconds) / Math.max(2, segmentSeconds)));
  return valid.slice(-neededCount);
}

/**
 * Builds shell-free FFmpeg arguments to run a low-RAM segmented rolling replay buffer.
 */
export function buildNativeReplayBufferArgs(opts: {
  baseCaptureArgs: string[];
  segmentPatternPath: string;
  targetSeconds: number;
  segmentSeconds?: number;
}): { ok: boolean; args: string[]; segmentWrap: number; segmentSeconds: number; error?: string } {
  if (!Array.isArray(opts.baseCaptureArgs) || opts.baseCaptureArgs.length < 6) {
    return {
      ok: false,
      args: [],
      segmentWrap: 0,
      segmentSeconds: 5,
      error: 'Missing base GPU capture arguments.',
    };
  }
  if (!isSafePathArg(opts.segmentPatternPath)) {
    return {
      ok: false,
      args: [],
      segmentWrap: 0,
      segmentSeconds: 5,
      error: 'Invalid segment pattern path.',
    };
  }

  const segmentSeconds = Math.max(2, Math.min(10, Math.round(opts.segmentSeconds || 5)));
  const segmentWrap = computeReplayRingSlots(opts.targetSeconds, segmentSeconds);

  // Strip trailing `-movflags ... -f mp4 <outputPath>` from base capture plan and replace with segment muxer
  const trimmed: string[] = [];
  for (let i = 0; i < opts.baseCaptureArgs.length - 1; i++) {
    const token = opts.baseCaptureArgs[i];
    if (token === '-movflags' || token === '-f') {
      // Skip only output muxer `-f mp4` (not input `-f dshow` / `-f gdigrab`)
      if (token === '-movflags') {
        i += 1;
        continue;
      }
      if (token === '-f' && opts.baseCaptureArgs[i + 1] === 'mp4') {
        i += 1;
        continue;
      }
    }
    trimmed.push(token);
  }

  trimmed.push(
    '-f',
    'segment',
    '-segment_time',
    String(segmentSeconds),
    '-segment_wrap',
    String(segmentWrap),
    '-reset_timestamps',
    '1',
    '-segment_format',
    'mpegts',
    opts.segmentPatternPath
  );

  return { ok: true, args: trimmed, segmentWrap, segmentSeconds };
}

export interface CqpQualitySummary {
  cqLevel: number;
  tierLabel: 'Master Lossless-Like' | 'Indistinguishable' | 'High Clarity' | 'Compact Storage';
  estimatedSavingsPct: number;
  summary: string;
}

export function describeCqpQualityLevel(cqLevel: number): CqpQualitySummary {
  const clamped = Math.max(14, Math.min(30, Math.round(cqLevel || 18)));
  if (clamped <= 16) {
    return {
      cqLevel: clamped,
      tierLabel: 'Master Lossless-Like',
      estimatedSavingsPct: 22,
      summary: 'Archival mastering quality for heavy post-editing and zoom crops.',
    };
  }
  if (clamped <= 19) {
    return {
      cqLevel: clamped,
      tierLabel: 'Indistinguishable',
      estimatedSavingsPct: 38,
      summary: 'OBS-style sweet spot — visually identical to raw gameplay with ~38% smaller files.',
    };
  }
  if (clamped <= 23) {
    return {
      cqLevel: clamped,
      tierLabel: 'High Clarity',
      estimatedSavingsPct: 48,
      summary: 'Crisp YouTube/VOD quality while cutting SSD footprint nearly in half.',
    };
  }
  return {
    cqLevel: clamped,
    tierLabel: 'Compact Storage',
    estimatedSavingsPct: 58,
    summary: 'Ultra-light files for multi-hour marathon sessions on smaller SSDs.',
  };
}
