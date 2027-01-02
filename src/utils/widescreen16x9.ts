import type { ResolutionId, SourceKind, SourceTransform } from '../types/studio';

export type SourceAspectMode = 'contain' | 'cover' | 'stretch';

export type WidescreenPipPresetId =
  | 'full-16x9'
  | 'pip-top-left'
  | 'pip-top-right'
  | 'pip-bottom-left'
  | 'pip-bottom-right';

export interface AspectDrawPlan {
  /** Source crop rectangle inside the incoming video/image */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Destination draw rectangle inside the 16:9 canvas layer */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  /** True when black letterbox/pillarbox bars are needed inside dst rect */
  needsBackdropBars: boolean;
}

/**
 * Computes distortion-free 16:9 source framing for incoming game captures and webcams:
 * - `contain` ("16:9 Fit"): preserves exact source aspect ratio with centered letterbox/pillarbox bars
 *   so 21:9 Ultrawide (3440x1440) or 16:10 (2560x1600) gameplay is never squished.
 * - `cover` ("16:9 Fill"): center-crops excess edges so the frame fills 100% of the 16:9 region cleanly.
 * - `stretch` ("16:9 Stretch"): fills the entire destination rect (popular for CS2 / Valorant 4:3 -> 16:9).
 */
export function computeAspectFitRect(
  srcW: number,
  srcH: number,
  dstX: number,
  dstY: number,
  dstW: number,
  dstH: number,
  mode: SourceAspectMode = 'contain'
): AspectDrawPlan {
  const safeSrcW = Math.max(1, srcW || dstW || 1920);
  const safeSrcH = Math.max(1, srcH || dstH || 1080);
  const safeDstW = Math.max(1, dstW || 1920);
  const safeDstH = Math.max(1, dstH || 1080);

  if (mode === 'stretch') {
    return {
      sx: 0,
      sy: 0,
      sw: safeSrcW,
      sh: safeSrcH,
      dx: dstX,
      dy: dstY,
      dw: safeDstW,
      dh: safeDstH,
      needsBackdropBars: false,
    };
  }

  const srcRatio = safeSrcW / safeSrcH;
  const dstRatio = safeDstW / safeDstH;

  // Within 1.5% of exact match (e.g. 1920x1080 or 2560x1440 into 16:9): zero crop/pad needed
  if (Math.abs(srcRatio - dstRatio) / dstRatio <= 0.015) {
    return {
      sx: 0,
      sy: 0,
      sw: safeSrcW,
      sh: safeSrcH,
      dx: dstX,
      dy: dstY,
      dw: safeDstW,
      dh: safeDstH,
      needsBackdropBars: false,
    };
  }

  if (mode === 'contain') {
    if (srcRatio > dstRatio) {
      // Wider than 16:9 (e.g. 21:9 Ultrawide 3440x1440) -> fit width, letterbox top/bottom
      const fittedH = Math.max(1, Math.round(safeDstW / srcRatio));
      const offsetY = Math.round((safeDstH - fittedH) / 2);
      return {
        sx: 0,
        sy: 0,
        sw: safeSrcW,
        sh: safeSrcH,
        dx: dstX,
        dy: dstY + offsetY,
        dw: safeDstW,
        dh: fittedH,
        needsBackdropBars: true,
      };
    }
    // Taller than 16:9 (e.g. 16:10 2560x1600 or 4:3 1440x1080) -> fit height, pillarbox left/right
    const fittedW = Math.max(1, Math.round(safeDstH * srcRatio));
    const offsetX = Math.round((safeDstW - fittedW) / 2);
    return {
      sx: 0,
      sy: 0,
      sw: safeSrcW,
      sh: safeSrcH,
      dx: dstX + offsetX,
      dy: dstY,
      dw: fittedW,
      dh: safeDstH,
      needsBackdropBars: true,
    };
  }

  // mode === 'cover': center-crop source to fill 100% of 16:9 destination without distortion
  if (srcRatio > dstRatio) {
    const croppedW = Math.max(1, Math.round(safeSrcH * dstRatio));
    const cropX = Math.round((safeSrcW - croppedW) / 2);
    return {
      sx: cropX,
      sy: 0,
      sw: croppedW,
      sh: safeSrcH,
      dx: dstX,
      dy: dstY,
      dw: safeDstW,
      dh: safeDstH,
      needsBackdropBars: false,
    };
  }
  const croppedH = Math.max(1, Math.round(safeSrcW / dstRatio));
  const cropY = Math.round((safeSrcH - croppedH) / 2);
  return {
    sx: 0,
    sy: cropY,
    sw: safeSrcW,
    sh: croppedH,
    dx: dstX,
    dy: dstY,
    dw: safeDstW,
    dh: safeDstH,
    needsBackdropBars: false,
  };
}

/**
 * Computes 1-click 16:9 broadcast-safe transforms (1920x1080 base canvas) for full-bleed gameplay
 * or title-safe 16:9 Picture-in-Picture corner facecams/overlays.
 */
export function compute16x9SnapTransform(
  preset: WidescreenPipPresetId,
  sourceKind: SourceKind,
  baseWidth = 1920,
  baseHeight = 1080
): Pick<SourceTransform, 'x' | 'y' | 'width' | 'height' | 'cornerRadius'> {
  if (preset === 'full-16x9') {
    return {
      x: 0,
      y: 0,
      width: baseWidth,
      height: baseHeight,
      cornerRadius: 0,
    };
  }

  // Broadcast 5% action-safe margin on 1920x1080 = 48px horizontal / 44px vertical
  const marginX = Math.round(baseWidth * 0.025); // 48px
  const marginY = Math.round(baseHeight * 0.04); // 43px
  // Exact 16:9 PiP dimensions: 448x252 for webcam/guest, 640x360 for secondary display/browser
  const pipW =
    sourceKind === 'camera' || sourceKind === 'guest'
      ? 448
      : 640;
  const pipH = Math.round((pipW * 9) / 16);

  switch (preset) {
    case 'pip-top-left':
      return { x: marginX, y: marginY, width: pipW, height: pipH, cornerRadius: 20 };
    case 'pip-top-right':
      return {
        x: baseWidth - pipW - marginX,
        y: marginY,
        width: pipW,
        height: pipH,
        cornerRadius: 20,
      };
    case 'pip-bottom-left':
      return {
        x: marginX,
        y: baseHeight - pipH - marginY,
        width: pipW,
        height: pipH,
        cornerRadius: 20,
      };
    case 'pip-bottom-right':
    default:
      return {
        x: baseWidth - pipW - marginX,
        y: baseHeight - pipH - marginY,
        width: pipW,
        height: pipH,
        cornerRadius: 20,
      };
  }
}

export interface WidescreenComplianceInfo {
  isExact16x9: boolean;
  ratioLabel: string;
  nearest16x9: {
    resolutionId: ResolutionId;
    width: number;
    height: number;
    label: string;
  };
}

/**
 * Evaluates whether a configured output resolution is true 16:9 widescreen and identifies
 * the nearest standard 16:9 master resolution for 1-click lock/recovery.
 */
export function analyze16x9Compliance(width: number, height: number): WidescreenComplianceInfo {
  const safeW = Math.max(1, Math.round(width || 1920));
  const safeH = Math.max(1, Math.round(height || 1080));
  const ratio = safeW / safeH;
  const target16x9 = 16 / 9;
  const relDiff = Math.abs(ratio - target16x9) / target16x9;
  const isExact16x9 = relDiff <= 0.015;

  let ratioLabel = '16:9';
  if (!isExact16x9) {
    if (Math.abs(ratio - 9 / 16) <= 0.02) ratioLabel = '9:16 Vertical';
    else if (Math.abs(ratio - 16 / 10) <= 0.02) ratioLabel = '16:10';
    else if (Math.abs(ratio - 21 / 9) <= 0.04 || Math.abs(ratio - 43 / 18) <= 0.04)
      ratioLabel = '21:9 Ultrawide';
    else if (Math.abs(ratio - 32 / 9) <= 0.04) ratioLabel = '32:9 Super-Ultrawide';
    else if (Math.abs(ratio - 4 / 3) <= 0.02) ratioLabel = '4:3';
    else if (Math.abs(ratio - 1) <= 0.02) ratioLabel = '1:1';
    else ratioLabel = `${ratio.toFixed(2)}:1`;
  }

  const longEdge = Math.max(safeW, safeH);
  const nearest16x9: WidescreenComplianceInfo['nearest16x9'] =
    longEdge >= 3200
      ? { resolutionId: '3840x2160', width: 3840, height: 2160, label: '4K UHD (3840×2160)' }
      : longEdge >= 2200
        ? { resolutionId: '2560x1440', width: 2560, height: 1440, label: '1440p 2K (2560×1440)' }
        : longEdge <= 1400
          ? { resolutionId: '1280x720', width: 1280, height: 720, label: '720p HD (1280×720)' }
          : {
              resolutionId: '1920x1080',
              width: 1920,
              height: 1080,
              label: '1080p Full HD (1920×1080)',
            };

  return {
    isExact16x9,
    ratioLabel,
    nearest16x9,
  };
}

/**
 * Builds an aspect-ratio-safe FFmpeg software scale/pad expression so recording a 21:9 Ultrawide
 * or 16:10 laptop display into a 16:9 YouTube/Twitch master never stretches or squishes gameplay.
 */
export function buildFfmpeg16x9CpuScaleFilter(opts: {
  targetWidth: number;
  targetHeight: number;
  sourceWidth?: number;
  sourceHeight?: number;
  flags?: string;
}): string {
  const w = Math.max(640, Math.round(opts.targetWidth || 1920) & ~1);
  const h = Math.max(360, Math.round(opts.targetHeight || 1080) & ~1);
  const flags = opts.flags || 'fast_bilinear';

  if (opts.sourceWidth && opts.sourceHeight && opts.sourceWidth > 0 && opts.sourceHeight > 0) {
    const srcRatio = opts.sourceWidth / opts.sourceHeight;
    const dstRatio = w / h;
    if (Math.abs(srcRatio - dstRatio) / dstRatio > 0.015) {
      return `scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=${flags},pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black`;
    }
  }
  return `scale=${w}:${h}:flags=${flags}`;
}
