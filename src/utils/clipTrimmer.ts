export type ClipAspectMode = 'landscape-16-9' | 'vertical-9-16';
export type VerticalFramingMode = 'center' | 'split-cam' | 'gameplay-focus';

export interface TrimRange {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export interface VerticalDrawPlan {
  outputWidth: number;
  outputHeight: number;
  layers: CropRect[];
}

export const SHORTS_MAX_SECONDS = 60;

/**
 * Clamps trim In/Out points safely within [0, totalDurationSec] while guaranteeing
 * a minimum clip length.
 */
export function clampTrimRange(
  startSec: number,
  endSec: number,
  totalDurationSec: number,
  minLengthSec = 1
): TrimRange {
  const safeTotal = Math.max(1, Number.isFinite(totalDurationSec) ? totalDurationSec : 1);
  const safeMin = Math.min(safeTotal, Math.max(0.5, minLengthSec));
  let s = Number.isFinite(startSec) ? Math.max(0, Math.min(safeTotal - safeMin, startSec)) : 0;
  let e = Number.isFinite(endSec) ? Math.max(s + safeMin, Math.min(safeTotal, endSec)) : safeTotal;
  if (e - s < safeMin) {
    s = Math.max(0, e - safeMin);
  }
  return {
    startSec: Number(s.toFixed(2)),
    endSec: Number(e.toFixed(2)),
    durationSec: Number(Math.max(0.5, e - s).toFixed(2)),
  };
}

/**
 * Computes a clean trim window centered around a saved Chapter Marker so creators
 * can jump straight to a highlight and cut a Short in one click.
 */
export function jumpToChapterTrimWindow(
  chapterTimeSec: number,
  totalDurationSec: number,
  leadInSec = 5,
  clipLengthSec = 30
): TrimRange {
  const safeTotal = Math.max(1, totalDurationSec);
  const start = Math.max(0, chapterTimeSec - Math.max(0, leadInSec));
  const end = Math.min(safeTotal, start + Math.max(5, clipLengthSec));
  return clampTrimRange(start, end, safeTotal, 1);
}

/**
 * Computes exact source-to-destination draw rectangles for exporting a 16:9 clip
 * or a 9:16 Vertical Short (Center Crop, Split Facecam Top + Gameplay Bottom, or Gameplay Focus).
 */
export function computeClipDrawPlan(
  sourceWidth: number,
  sourceHeight: number,
  aspect: ClipAspectMode,
  verticalFraming: VerticalFramingMode = 'center'
): VerticalDrawPlan {
  const sw = Math.max(16, Math.round(sourceWidth || 1280));
  const sh = Math.max(16, Math.round(sourceHeight || 720));

  if (aspect === 'landscape-16-9') {
    const outW = 1280;
    const outH = 720;
    return {
      outputWidth: outW,
      outputHeight: outH,
      layers: [{ sx: 0, sy: 0, sw, sh, dx: 0, dy: 0, dw: outW, dh: outH }],
    };
  }

  const outW = 720;
  const outH = 1280;

  if (verticalFraming === 'split-cam') {
    // Top 36% of 9:16 canvas shows the bottom-right webcam PiP region; bottom 64% shows centered gameplay
    const topH = Math.round(outH * 0.36);
    const botH = outH - topH;

    const camW = Math.round(sw * 0.32);
    const camH = Math.round(sh * 0.38);
    const camX = Math.max(0, sw - camW - Math.round(sw * 0.02));
    const camY = Math.max(0, sh - camH - Math.round(sh * 0.03));

    const gameTargetRatio = outW / botH;
    const gameCropW = Math.min(sw, Math.round(sh * gameTargetRatio));
    const gameCropX = Math.round((sw - gameCropW) / 2);

    return {
      outputWidth: outW,
      outputHeight: outH,
      layers: [
        { sx: camX, sy: camY, sw: camW, sh: camH, dx: 0, dy: 0, dw: outW, dh: topH },
        { sx: gameCropX, sy: 0, sw: gameCropW, sh, dx: 0, dy: topH, dw: outW, dh: botH },
      ],
    };
  }

  // Center or Gameplay Focus (slightly tighter zoom on crosshair/action center)
  const targetRatio = outW / outH; // 9/16 = 0.5625
  const zoom = verticalFraming === 'gameplay-focus' ? 0.86 : 1.0;
  const cropH = Math.round(sh * zoom);
  const cropW = Math.min(sw, Math.round(cropH * targetRatio));
  const cropX = Math.max(0, Math.round((sw - cropW) / 2));
  const cropY = Math.max(0, Math.round((sh - cropH) / 2));

  return {
    outputWidth: outW,
    outputHeight: outH,
    layers: [{ sx: cropX, sy: cropY, sw: cropW, sh: cropH, dx: 0, dy: 0, dw: outW, dh: outH }],
  };
}

export function buildClipFilename(
  baseTitle: string,
  aspect: ClipAspectMode,
  startSec: number,
  endSec: number,
  extension = 'webm'
): string {
  const slug =
    baseTitle
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'Kexo_Clip';
  const tag = aspect === 'vertical-9-16' ? 'Short9x16' : 'Clip16x9';
  const s = Math.max(0, Math.round(startSec));
  const e = Math.max(s + 1, Math.round(endSec));
  const ext = extension.replace(/^\./, '').toLowerCase() || 'webm';
  return `${slug}_${tag}_${s}s-${e}s.${ext}`;
}

export function estimateClipSizeBytes(durationSec: number, videoBitrateKbps = 8000): number {
  const safeSec = Math.max(1, durationSec);
  const totalKbps = Math.max(500, videoBitrateKbps) + 320; // include 320kbps studio audio
  return Math.round((totalKbps * 1000 * safeSec) / 8);
}
