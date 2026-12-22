import {
  BASE_HEIGHT,
  BASE_WIDTH,
  STUDIO_BACKDROP_ASSET,
  STUDIO_WEBCAM_ASSET,
} from '../data/defaultStudio';
import {
  LiveCaptionsConfig,
  Scene,
  SceneSource,
  StreamAlertEvent,
  StreamWidgetsConfig,
  StudioPlugin,
  TransitionKind,
} from '../types/studio';
import {
  HdrToneMappingMode,
  resolveHdrToneMappingFilter,
} from '../utils/broadcastEnginePro';
import {
  computeAlertBannerProgress,
  computeInstantReplayProgress,
  computeVirtualCamFraming,
} from '../utils/broadcastFx';
import { PinnedChatOverlay } from '../utils/liveChat';
import {
  computeGoalProgress,
  computeKdRatio,
  computePollBreakdown,
  wrapCaptionLines,
} from '../utils/studioProFeatures';
import {
  computeChromaKeyAlpha,
  formatCountdownTimer,
  parseHexRgb,
} from '../utils/studioV26Features';
import {
  formatHardwareTelemetryLine,
  HardwareTelemetryConfig,
  HardwareTelemetrySnapshot,
  InputOverlayConfig,
  LiveInputSnapshot,
} from '../utils/nextGenSuite';
import { StudioMediaEngine } from './mediaEngine';
import { drawTrgvcMotionSource } from './trgvcMotionRenderer';

// Reusable offscreen buffer for zero-GC 60fps real-time Chroma Key pixel alpha removal
let chromaCanvas: HTMLCanvasElement | null = null;
let chromaCtx: CanvasRenderingContext2D | null = null;

function drawWithRealChromaKey(
  ctx: CanvasRenderingContext2D,
  media: CanvasImageSource,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  keyColorHex: string,
  similarityPct: number,
  smoothnessPct = 18
) {
  if (typeof document === 'undefined' || dw <= 0 || dh <= 0) {
    ctx.drawImage(media, dx, dy, dw, dh);
    return;
  }
  const aspect = dw / Math.max(1, dh);
  const procW = Math.max(64, Math.min(360, Math.round(dw)));
  const procH = Math.max(64, Math.min(240, Math.round(procW / Math.max(0.25, aspect))));

  if (!chromaCanvas) {
    chromaCanvas = document.createElement('canvas');
    chromaCtx = chromaCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!chromaCanvas || !chromaCtx) {
    ctx.drawImage(media, dx, dy, dw, dh);
    return;
  }
  if (chromaCanvas.width !== procW || chromaCanvas.height !== procH) {
    chromaCanvas.width = procW;
    chromaCanvas.height = procH;
  }

  try {
    chromaCtx.clearRect(0, 0, procW, procH);
    chromaCtx.drawImage(media, 0, 0, procW, procH);
    const frame = chromaCtx.getImageData(0, 0, procW, procH);
    const data = frame.data;
    const [kr, kg, kb] = parseHexRgb(keyColorHex);
    for (let i = 0; i < data.length; i += 4) {
      const a = computeChromaKeyAlpha(
        data[i],
        data[i + 1],
        data[i + 2],
        kr,
        kg,
        kb,
        similarityPct,
        smoothnessPct
      );
      if (a < data[i + 3]) {
        data[i + 3] = a;
      }
    }
    chromaCtx.putImageData(frame, 0, 0);
    ctx.drawImage(chromaCanvas, dx, dy, dw, dh);
  } catch {
    // Graceful fallback if cross-origin image taints getImageData
    ctx.drawImage(media, dx, dy, dw, dh);
  }
}

export interface LiveInstantReplayFeed {
  video: HTMLVideoElement;
  slowMo: boolean;
  durationSec: number;
}

export interface RenderSceneOptions {
  ctx: CanvasRenderingContext2D;
  scene: Scene;
  mediaEngine: StudioMediaEngine;
  plugins: StudioPlugin[];
  timeMs: number;
  selectedSourceId?: string | null;
  showSelection?: boolean;
  snapGuides?: { x?: number; y?: number };
  showSafeMargins?: boolean;
  countdownStartMs?: number;
  audioPeak?: number;
  privacyShieldActive?: boolean;
  pinnedChat?: PinnedChatOverlay | null;
  activeAlert?: StreamAlertEvent | null;
  instantReplay?: LiveInstantReplayFeed | null;
  widgets?: StreamWidgetsConfig | null;
  captionsConfig?: LiveCaptionsConfig | null;
  liveCaptionText?: string;
  hdrToneMapping?: HdrToneMappingMode;
  inputOverlayConfig?: InputOverlayConfig | null;
  liveInputSnapshot?: LiveInputSnapshot | null;
  hardwareTelemetryConfig?: HardwareTelemetryConfig | null;
  hardwareTelemetrySnapshot?: HardwareTelemetrySnapshot | null;
}

export interface TransitionState {
  fromScene: Scene;
  toScene: Scene;
  kind: TransitionKind;
  progress: number; // 0..1
}

const imageCache = new Map<string, HTMLImageElement>();

function getLoadedImage(url: string): HTMLImageElement | null {
  if (!url) return null;
  let img = imageCache.get(url);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    imageCache.set(url, img);
  }
  if (img.complete && img.naturalWidth > 0) {
    return img;
  }
  return null;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawDemoCodeEditor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, timeMs: number) {
  // Clean modern dark IDE mockup rendered natively onto canvas
  ctx.fillStyle = '#0D1017';
  ctx.fillRect(x, y, w, h);

  // Top title bar
  ctx.fillStyle = '#131722';
  ctx.fillRect(x, y, w, 46);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(x, y + 46, w, 1);

  // Traffic light dots
  const dotColors = ['#E11D48', '#D97706', '#16A34A'];
  dotColors.forEach((c, idx) => {
    ctx.beginPath();
    ctx.arc(x + 26 + idx * 22, y + 23, 6, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.78;
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  // Tabs
  ctx.fillStyle = '#1B2130';
  ctx.fillRect(x + 120, y + 8, 220, 38);
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText('compositor.ts', x + 144, y + 32);

  ctx.fillStyle = '#64748B';
  ctx.fillText('obsBridge.ts', x + 372, y + 32);
  ctx.fillText('audioGraph.ts', x + 556, y + 32);

  // Left sidebar explorer
  const sideW = Math.min(280, w * 0.17);
  ctx.fillStyle = '#10141E';
  ctx.fillRect(x, y + 47, sideW, h - 47);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(x + sideW, y + 47, 1, h - 47);

  const files = [
    'src/',
    '  engine/',
    '    compositor.ts',
    '    mediaEngine.ts',
    '    replayBuffer.ts',
    '  plugins/',
    '    obsCompat.ts',
    '    moveTransition.ts',
    '    streamFxLut.ts',
    '  App.tsx',
  ];
  ctx.font = '400 17px "JetBrains Mono", monospace';
  files.forEach((f, idx) => {
    const fy = y + 92 + idx * 36;
    if (f.includes('compositor.ts')) {
      ctx.fillStyle = 'rgba(59, 130, 246, 0.16)';
      ctx.fillRect(x + 10, fy - 22, sideW - 20, 30);
      ctx.fillStyle = '#93C5FD';
    } else {
      ctx.fillStyle = f.endsWith('/') ? '#94A3B8' : '#64748B';
    }
    ctx.fillText(f, x + 24, fy);
  });

  // Code lines
  const codeX = x + sideW + 44;
  const codeLines = [
    { n: '01', parts: [{ t: 'export function ', c: '#93C5FD' }, { t: 'composeFrame', c: '#F8FAFC' }, { t: '(ctx, scene, plugins) {', c: '#94A3B8' }] },
    { n: '02', parts: [{ t: '  const ', c: '#93C5FD' }, { t: 'layers = scene.sources.filter(s => s.visible);', c: '#CBD5E1' }] },
    { n: '03', parts: [{ t: '  for (', c: '#93C5FD' }, { t: 'const ', c: '#93C5FD' }, { t: 'source of layers) {', c: '#CBD5E1' }] },
    { n: '04', parts: [{ t: '    ctx.save();', c: '#E2E8F0' }] },
    { n: '05', parts: [{ t: '    applyTransformAndClip(ctx, source.transform);', c: '#A7F3D0' }] },
    { n: '06', parts: [{ t: '    applyObsFilterStack(ctx, source.filters);', c: '#FDE68A' }] },
    { n: '07', parts: [{ t: '    renderSourceFeed(ctx, source);', c: '#E2E8F0' }] },
    { n: '08', parts: [{ t: '    ctx.restore();', c: '#E2E8F0' }] },
    { n: '09', parts: [{ t: '  }', c: '#94A3B8' }] },
    { n: '10', parts: [{ t: '  return ', c: '#93C5FD' }, { t: 'runPluginPostPass(ctx, plugins);', c: '#A7F3D0' }] },
    { n: '11', parts: [{ t: '}', c: '#94A3B8' }] },
  ];

  ctx.font = '400 22px "JetBrains Mono", monospace';
  codeLines.forEach((line, idx) => {
    const ly = y + 118 + idx * 44;
    if (ly > y + h - 220) return;
    ctx.fillStyle = '#475569';
    ctx.fillText(line.n, codeX, ly);
    let cursorX = codeX + 52;
    line.parts.forEach((p) => {
      ctx.fillStyle = p.c;
      ctx.fillText(p.t, cursorX, ly);
      cursorX += ctx.measureText(p.t).width;
    });
  });

  // Blinking editor cursor
  if (Math.floor(timeMs / 550) % 2 === 0) {
    ctx.fillStyle = '#3B82F6';
    ctx.fillRect(codeX + 540, y + 118 + 9 * 44 - 22, 3, 26);
  }

  // Bottom terminal panel
  const termH = 220;
  const termY = y + h - termH;
  ctx.fillStyle = '#0A0D13';
  ctx.fillRect(x + sideW + 1, termY, w - sideW - 1, termH);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(x + sideW + 1, termY, w - sideW - 1, 1);

  const termLogX = x + Math.max(sideW + 44, 620);
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('TERMINAL · STUDIO PIPELINE', termLogX, termY + 38);
  ctx.fillStyle = '#4ADE80';
  ctx.fillText('✓ MediaRecorder WebM encoder ready', termLogX, termY + 80);
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText('✓ OBS WebSocket v5 bridge ready on port 4455', termLogX, termY + 114);
  ctx.fillStyle = '#93C5FD';
  ctx.fillText('→ Click "Capture Screen" below for live display feed', termLogX, termY + 150);
}

function drawDemoPresentation(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, '#111827');
  grad.addColorStop(1, '#1E293B');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  ctx.fillStyle = '#60A5FA';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Q4 ARCHITECTURE REVIEW', x + 76, y + 110);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 58px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Zero-Latency Compositing', x + 76, y + 190);
  ctx.fillText('for Lightweight Broadcasts', x + 76, y + 260);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '400 26px "DM Sans", sans-serif';
  ctx.fillText('Multi-layer 60fps canvas pipeline with hardware-friendly encoding,', x + 76, y + 332);
  ctx.fillText('native Web Audio mixing, and OBS Scene Collection portability.', x + 76, y + 372);

  // Clean 3-column metrics strip inside the slide
  const metrics = [
    { label: 'Frame Budget', value: '16.6 ms' },
    { label: 'Audio Pipeline', value: '48 kHz' },
    { label: 'OBS Protocol', value: 'v5.5 Ready' },
  ];
  metrics.forEach((m, i) => {
    const mx = x + 76 + i * 370;
    const my = y + 480;
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    drawRoundedRectPath(ctx, mx, my, 336, 176, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 20px "DM Sans", sans-serif';
    ctx.fillText(m.label, mx + 30, my + 56);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 44px "JetBrains Mono", monospace';
    ctx.fillText(m.value, mx + 30, my + 124);
  });
}

function drawBrowserWidget(
  ctx: CanvasRenderingContext2D,
  source: SceneSource,
  timeMs: number,
  audioPeak: number
) {
  const { x, y, width: w, height: h } = source.transform;
  const widget = source.settings.browserWidget || 'clock';

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

  if (widget === 'clock') {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 30px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(timeStr, x + w / 2, y + h / 2 + 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  } else if (widget === 'waveform') {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 18px "DM Sans", sans-serif';
    ctx.fillText('Studio Audio Spectrum', x + 24, y + 36);

    const bars = 24;
    const barGap = 8;
    const usableW = w - 48;
    const barW = Math.max(4, (usableW - (bars - 1) * barGap) / bars);
    for (let i = 0; i < bars; i++) {
      const wave = Math.abs(Math.sin(timeMs * 0.004 + i * 0.48)) * 0.65 + 0.15;
      const amp = Math.min(1, wave * (0.55 + audioPeak * 0.9));
      const bh = Math.max(12, amp * (h - 76));
      const bx = x + 24 + i * (barW + barGap);
      const by = y + h - 22 - bh;
      ctx.fillStyle = i > 19 ? '#60A5FA' : '#3B82F6';
      drawRoundedRectPath(ctx, bx, by, barW, bh, 4);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#3B82F6';
    ctx.fillRect(x, y, 6, h);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 16px "JetBrains Mono", monospace';
    ctx.fillText(source.settings.url || 'Browser Source Overlay', x + 24, y + 38);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(source.name, x + 24, y + 78);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '400 18px "DM Sans", sans-serif';
    ctx.fillText('Live OBS-compatible HTML overlay active', x + 24, y + 110);
  }
}

function drawMaskPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cornerRadius: number,
  maskShape?: string
) {
  if (maskShape === 'circle') {
    const r = Math.min(w, h) / 2;
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }
  if (maskShape === 'hex') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rx = w / 2;
    const ry = h / 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i - Math.PI / 6;
      const px = cx + rx * Math.cos(angle);
      const py = cy + ry * Math.sin(angle);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    return;
  }
  if (maskShape === 'squircle') {
    drawRoundedRectPath(ctx, x, y, w, h, Math.min(w, h) * 0.24);
    return;
  }
  if (maskShape === 'pill') {
    drawRoundedRectPath(ctx, x, y, w, h, Math.min(w, h) * 0.48);
    return;
  }
  if (cornerRadius > 0) {
    drawRoundedRectPath(ctx, x, y, w, h, cornerRadius);
  } else {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
  }
}

function drawSingleSource(
  ctx: CanvasRenderingContext2D,
  source: SceneSource,
  mediaEngine: StudioMediaEngine,
  timeMs: number,
  audioPeak: number,
  plugins: StudioPlugin[] = [],
  countdownStartMs = 0,
  hdrToneMapping: HdrToneMappingMode = 'off'
) {
  if (!source.visible) return;

  const { x, y, width: w, height: h, opacity, cornerRadius } = source.transform;
  const f = source.filters;

  const advMasks = plugins.find((p) => p.id === 'obs-advanced-masks' && p.installed && p.enabled);
  const strokeGlow = plugins.find(
    (p) => p.id === 'obs-stroke-glow-shadow' && p.installed && p.enabled
  );
  const focusZoom = plugins.find((p) => p.id === 'obs-source-clone' && p.installed && p.enabled);

  const isCamLike = source.kind === 'camera' || source.kind === 'guest';
  const explicitShape =
    isCamLike && source.settings.cameraShape && source.settings.cameraShape !== 'rect'
      ? source.settings.cameraShape
      : undefined;
  const maskShape =
    explicitShape ||
    (isCamLike && advMasks ? String(advMasks.config.maskShape || 'squircle') : undefined);

  // Draw optional Stroke Glow Shadow outer accent behind floating camera/guest sources using a
  // zero-lag translucent ring (avoids CPU-blocking Chromium software ctx.shadowBlur).
  if ((strokeGlow || source.settings.cameraBorderStyle === 'neon-ring') && isCamLike) {
    const glowBlur =
      source.settings.cameraBorderStyle === 'neon-ring'
        ? 22
        : Number(strokeGlow?.config.glowBlur ?? 18);
    const glowColor =
      source.settings.cameraBorderStyle === 'neon-ring'
        ? source.settings.cameraBorderColor || '#E11D48'
        : String(strokeGlow?.config.glowColor || '#3B82F6');
    if (glowBlur > 0) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(0.28, opacity * 0.28));
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = Math.min(20, Math.max(5, glowBlur * 0.7));
      drawMaskPath(ctx, x, y, w, h, cornerRadius, maskShape);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));

  // Build CSS filter chain for live source color/blur controls + HDR-to-SDR tone mapping
  const filterParts: string[] = [];
  if (source.kind === 'display' && hdrToneMapping !== 'off') {
    const hdrFilter = resolveHdrToneMappingFilter(hdrToneMapping);
    if (hdrFilter) filterParts.push(hdrFilter);
  }
  if (f.brightness !== 100) filterParts.push(`brightness(${f.brightness}%)`);
  if (f.contrast !== 100) filterParts.push(`contrast(${f.contrast}%)`);
  if (f.saturation !== 100) filterParts.push(`saturate(${f.saturation}%)`);
  if (f.blur > 0) filterParts.push(`blur(${f.blur}px)`);
  if (filterParts.length > 0) {
    ctx.filter = filterParts.join(' ');
  }

  // Clip rounded rect or Advanced Mask shape
  drawMaskPath(ctx, x, y, w, h, cornerRadius, maskShape);
  ctx.clip();

  switch (source.kind) {
    case 'display': {
      const zoomPct = focusZoom ? Number(focusZoom.config.focusZoomPercent ?? 100) : 100;
      const zoomFactor = Math.max(1, zoomPct / 100);
      if (zoomFactor > 1) {
        const cx = x + w / 2;
        const cy = y + h / 2;
        ctx.translate(cx, cy);
        ctx.scale(zoomFactor, zoomFactor);
        ctx.translate(-cx, -cy);
      }
      if (mediaEngine.isDisplayLive()) {
        if (f.chromaKeyEnabled) {
          drawWithRealChromaKey(
            ctx,
            mediaEngine.displayVideo,
            x,
            y,
            w,
            h,
            f.chromaKeyColor,
            f.chromaKeySimilarity,
            f.chromaKeySmoothness ?? 18
          );
        } else {
          ctx.drawImage(mediaEngine.displayVideo, x, y, w, h);
        }
      } else if (source.settings.demoMode === 'presentation') {
        drawDemoPresentation(ctx, x, y, w, h);
      } else {
        drawDemoCodeEditor(ctx, x, y, w, h, timeMs);
      }
      break;
    }

    case 'guest': {
      if (mediaEngine.isGuestLive()) {
        if (f.chromaKeyEnabled) {
          drawWithRealChromaKey(
            ctx,
            mediaEngine.guestVideo,
            x,
            y,
            w,
            h,
            f.chromaKeyColor,
            f.chromaKeySimilarity,
            f.chromaKeySmoothness ?? 18
          );
        } else {
          ctx.drawImage(mediaEngine.guestVideo, x, y, w, h);
        }
      } else {
        const gGrad = ctx.createLinearGradient(x, y, x + w, y + h);
        gGrad.addColorStop(0, '#12131A');
        gGrad.addColorStop(1, '#1B1424');
        ctx.fillStyle = gGrad;
        ctx.fillRect(x, y, w, h);

        const pulse = 0.55 + 0.45 * Math.sin(timeMs * 0.004);
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2 - 22, 34, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(225, 29, 72, ${0.14 + pulse * 0.14})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(251, 113, 133, ${0.4 + pulse * 0.4})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = '#FAFAFA';
        ctx.font = '700 22px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(source.settings.guestLabel || source.name || 'Co-Stream Guest', x + w / 2, y + h / 2 + 42);
        ctx.fillStyle = '#A1A1AA';
        ctx.font = '500 14px "JetBrains Mono", monospace';
        ctx.fillText('WAITING FOR GUEST LINK · WEBRTC', x + w / 2, y + h / 2 + 68);
        ctx.textAlign = 'left';
      }
      break;
    }

    case 'camera': {
      const isSecondary = source.settings.cameraSlot === 'secondary';
      const drawCamFeed = (dx: number, dy: number, dw: number, dh: number) => {
        if (isSecondary) {
          if (mediaEngine.isSecondaryCameraLive()) {
            if (f.chromaKeyEnabled) {
              drawWithRealChromaKey(
                ctx,
                mediaEngine.secondaryCameraVideo,
                dx,
                dy,
                dw,
                dh,
                f.chromaKeyColor,
                f.chromaKeySimilarity,
                f.chromaKeySmoothness ?? 18
              );
            } else {
              ctx.drawImage(mediaEngine.secondaryCameraVideo, dx, dy, dw, dh);
            }
            return;
          }
          // Clean Hand / Controller Cam standby visual
          const sGrad = ctx.createLinearGradient(dx, dy, dx + dw, dy + dh);
          sGrad.addColorStop(0, '#0E121A');
          sGrad.addColorStop(1, '#181C26');
          ctx.fillStyle = sGrad;
          ctx.fillRect(dx, dy, dw, dh);
          ctx.fillStyle = '#38BDF8';
          ctx.font = '700 14px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('DUAL-CAM SLOT 2 · HAND / CONTROLLER CAM', dx + dw / 2, dy + dh / 2 - 10);
          ctx.fillStyle = '#94A3B8';
          ctx.font = '500 15px "Manrope", sans-serif';
          ctx.fillText('Click "Start 2nd Cam" in Source Inspector', dx + dw / 2, dy + dh / 2 + 18);
          ctx.textAlign = 'left';
          return;
        }

        if (mediaEngine.isCameraLive()) {
          if (f.chromaKeyEnabled) {
            drawWithRealChromaKey(
              ctx,
              mediaEngine.cameraVideo,
              dx,
              dy,
              dw,
              dh,
              f.chromaKeyColor,
              f.chromaKeySimilarity,
              f.chromaKeySmoothness ?? 18
            );
          } else {
            ctx.drawImage(mediaEngine.cameraVideo, dx, dy, dw, dh);
          }
        } else {
          const img = getLoadedImage(STUDIO_WEBCAM_ASSET);
          if (img) {
            const scale = Math.max(dw / img.naturalWidth, dh / img.naturalHeight);
            const sw = img.naturalWidth * scale;
            const sh = img.naturalHeight * scale;
            if (f.chromaKeyEnabled) {
              drawWithRealChromaKey(
                ctx,
                img,
                dx + (dw - sw) / 2,
                dy + (dh - sh) / 2,
                sw,
                sh,
                f.chromaKeyColor,
                f.chromaKeySimilarity,
                f.chromaKeySmoothness ?? 18
              );
            } else {
              ctx.drawImage(img, dx + (dw - sw) / 2, dy + (dh - sh) / 2, sw, sh);
            }
          } else {
            ctx.fillStyle = '#1E293B';
            ctx.fillRect(dx, dy, dw, dh);
            ctx.fillStyle = '#CBD5E1';
            ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
            ctx.fillText('Camera Preview', dx + 28, dy + dh / 2);
          }
        }
      };

      const vcam = computeVirtualCamFraming(x, y, w, h, {
        mode: f.virtualBgMode,
        blurPx: f.virtualBgBlurPx,
        featherPct: f.virtualBgFeather,
        autoFaceCenter: f.autoFaceCenter,
      });

      if (vcam.mode === 'blur') {
        // Pass 1: Soft studio bokeh blurred backdrop
        ctx.save();
        ctx.filter = `${filterParts.join(' ')} blur(${vcam.blurPx}px)`.trim();
        drawCamFeed(vcam.drawX - 12, vcam.drawY - 12, vcam.drawW + 24, vcam.drawH + 24);
        ctx.restore();

        // Pass 2: Sharp centered portrait region
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(
          vcam.portraitCenterX,
          vcam.portraitCenterY,
          vcam.portraitRx,
          vcam.portraitRy,
          0,
          0,
          Math.PI * 2
        );
        ctx.clip();
        drawCamFeed(vcam.drawX, vcam.drawY, vcam.drawW, vcam.drawH);
        ctx.restore();

        // Soft optical vignette rim to blend portrait seamlessly into bokeh backdrop
        const rimGrad = ctx.createRadialGradient(
          vcam.portraitCenterX,
          vcam.portraitCenterY,
          Math.min(vcam.portraitRx, vcam.portraitRy) * (1 - vcam.featherRatio),
          vcam.portraitCenterX,
          vcam.portraitCenterY,
          Math.max(w, h) * 0.65
        );
        rimGrad.addColorStop(0, 'rgba(9, 9, 11, 0)');
        rimGrad.addColorStop(1, 'rgba(9, 9, 11, 0.36)');
        ctx.fillStyle = rimGrad;
        ctx.fillRect(x, y, w, h);
      } else if (vcam.mode === 'spotlight') {
        drawCamFeed(vcam.drawX, vcam.drawY, vcam.drawW, vcam.drawH);
        const spotGrad = ctx.createRadialGradient(
          vcam.portraitCenterX,
          vcam.portraitCenterY,
          Math.min(vcam.portraitRx, vcam.portraitRy) * (0.92 - vcam.featherRatio * 0.5),
          vcam.portraitCenterX,
          vcam.portraitCenterY,
          Math.max(w, h) * 0.62
        );
        spotGrad.addColorStop(0, 'rgba(7, 9, 14, 0)');
        spotGrad.addColorStop(0.65, 'rgba(7, 9, 14, 0.58)');
        spotGrad.addColorStop(1, 'rgba(7, 9, 14, 0.92)');
        ctx.fillStyle = spotGrad;
        ctx.fillRect(x, y, w, h);
      } else if (vcam.mode === 'cutout') {
        const bgColor = f.virtualBgColor || '#111827';
        const bgGrad = ctx.createLinearGradient(x, y, x + w, y + h);
        bgGrad.addColorStop(0, bgColor);
        bgGrad.addColorStop(1, '#09090B');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(x, y, w, h);

        ctx.save();
        ctx.beginPath();
        ctx.ellipse(
          vcam.portraitCenterX,
          vcam.portraitCenterY,
          vcam.portraitRx * 1.06,
          vcam.portraitRy * 1.04,
          0,
          0,
          Math.PI * 2
        );
        ctx.clip();
        drawCamFeed(vcam.drawX, vcam.drawY, vcam.drawW, vcam.drawH);
        ctx.restore();

        // Feathered edge transition into the virtual backdrop color
        const edgeGrad = ctx.createRadialGradient(
          vcam.portraitCenterX,
          vcam.portraitCenterY,
          Math.min(vcam.portraitRx, vcam.portraitRy) * (0.85 - vcam.featherRatio * 0.45),
          vcam.portraitCenterX,
          vcam.portraitCenterY,
          Math.max(vcam.portraitRx, vcam.portraitRy) * 1.12
        );
        edgeGrad.addColorStop(0, 'rgba(9, 9, 11, 0)');
        edgeGrad.addColorStop(1, bgColor);
        ctx.fillStyle = edgeGrad;
        ctx.fillRect(x, y, w, h);
      } else {
        drawCamFeed(vcam.drawX, vcam.drawY, vcam.drawW, vcam.drawH);
      }

      // Subtle Chroma Key active HUD pill in bottom-left when keying is on
      if (f.chromaKeyEnabled) {
        ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
        drawRoundedRectPath(ctx, x + 12, y + 12, 166, 26, 6);
        ctx.fill();
        ctx.fillStyle = '#4ADE80';
        ctx.font = '600 12px "JetBrains Mono", monospace';
        ctx.fillText(`KEY ${f.chromaKeySimilarity}% · LIVE`, x + 22, y + 29);
      }
      break;
    }

    case 'image': {
      const url = source.settings.imageUrl || STUDIO_BACKDROP_ASSET;
      const img = getLoadedImage(url);
      if (img) {
        const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
        const sw = img.naturalWidth * scale;
        const sh = img.naturalHeight * scale;
        ctx.drawImage(img, x + (w - sw) / 2, y + (h - sh) / 2, sw, sh);
      } else {
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, '#151A24');
        g.addColorStop(1, '#242E42');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#94A3B8';
        ctx.font = '500 22px "DM Sans", sans-serif';
        ctx.fillText(source.name, x + 32, y + h / 2);
      }
      break;
    }

    case 'color': {
      const c1 = source.settings.color || '#111827';
      const c2 = source.settings.gradientTo || c1;
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, c1);
      grad.addColorStop(1, c2);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
      break;
    }

    case 'browser': {
      drawBrowserWidget(ctx, source, timeMs, audioPeak);
      break;
    }

    case 'text': {
      ctx.fillStyle = source.settings.bgColor || 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

      const align = source.settings.align || 'left';
      const fontSize = source.settings.fontSize || 32;
      const title = source.settings.text || source.name;
      const subtitle = source.settings.subtitle || '';

      ctx.fillStyle = source.settings.textColor || '#F8FAFC';
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = align;
      const textX = align === 'center' ? x + w / 2 : align === 'right' ? x + w - 28 : x + 28;
      const titleY = subtitle ? y + h * 0.47 : y + h * 0.56;
      ctx.fillText(title, textX, titleY);

      if (subtitle) {
        ctx.fillStyle = '#94A3B8';
        ctx.font = `400 ${Math.max(16, Math.round(fontSize * 0.55))}px "DM Sans", sans-serif`;
        ctx.fillText(subtitle, textX, titleY + Math.max(26, fontSize * 0.85));
      }
      ctx.textAlign = 'left';
      break;
    }

    case 'motion': {
      drawTrgvcMotionSource(ctx, source, timeMs, audioPeak, countdownStartMs);
      break;
    }
  }

  ctx.restore();

  // Draw Pro Facecam Border (None / Solid / Animated Rotating Neon Ring) or Stroke Glow Shadow
  const camBorderStyle = isCamLike ? source.settings.cameraBorderStyle : undefined;
  const pluginStrokeW =
    strokeGlow && isCamLike ? Number(strokeGlow.config.strokeWidth ?? 3) : 0;
  const explicitBorderW =
    camBorderStyle === 'neon-ring' ? 5 : camBorderStyle === 'solid' ? Math.max(4, f.borderWidth) : 0;
  const effectiveBorderW =
    camBorderStyle === 'none' ? 0 : Math.max(f.borderWidth, pluginStrokeW, explicitBorderW);

  if (effectiveBorderW > 0) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
    if (camBorderStyle === 'neon-ring') {
      const baseColor = source.settings.cameraBorderColor || '#E11D48';
      const angle = (timeMs * 0.0018) % (Math.PI * 2);
      const cx = x + w / 2;
      const cy = y + h / 2;
      const rad = Math.max(w, h) * 0.6;
      const grad = ctx.createLinearGradient(
        cx + Math.cos(angle) * rad,
        cy + Math.sin(angle) * rad,
        cx - Math.cos(angle) * rad,
        cy - Math.sin(angle) * rad
      );
      grad.addColorStop(0, baseColor);
      grad.addColorStop(0.5, '#38BDF8');
      grad.addColorStop(1, '#F472B6');
      ctx.strokeStyle = grad;
      ctx.lineWidth = effectiveBorderW * 2;
    } else {
      ctx.strokeStyle =
        camBorderStyle === 'solid'
          ? source.settings.cameraBorderColor || f.borderColor || '#E11D48'
          : pluginStrokeW > 0
            ? String(strokeGlow?.config.glowColor || '#3B82F6')
            : f.borderColor || '#334155';
      ctx.lineWidth = effectiveBorderW * 2;
    }
    drawMaskPath(ctx, x, y, w, h, cornerRadius, maskShape);
    ctx.stroke();
    ctx.restore();
  }
}

function renderPluginPostPass(
  ctx: CanvasRenderingContext2D,
  plugins: StudioPlugin[],
  timeMs: number,
  countdownStartMs: number
) {
  for (const plugin of plugins) {
    if (!plugin.installed || !plugin.enabled) continue;

    // 1. StreamFX Color LUT & Vignette
    if (plugin.id === 'obs-streamfx-grade') {
      const lut = String(plugin.config.lutPreset || 'broadcast-neutral');
      const vignette = Number(plugin.config.vignette ?? 28);
      const warmth = Number(plugin.config.warmth ?? 0);

      if (lut === 'cinema-slate') {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 35, 68, 0.14)';
        ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
        ctx.restore();
      } else if (lut === 'warm-studio') {
        ctx.save();
        ctx.fillStyle = 'rgba(180, 95, 30, 0.11)';
        ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
        ctx.restore();
      } else if (lut === 'monochrome') {
        ctx.save();
        ctx.globalCompositeOperation = 'saturation';
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
        ctx.restore();
      }

      if (warmth !== 0) {
        ctx.save();
        ctx.fillStyle =
          warmth > 0
            ? `rgba(255, 160, 60, ${Math.abs(warmth) * 0.004})`
            : `rgba(60, 140, 255, ${Math.abs(warmth) * 0.004})`;
        ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
        ctx.restore();
      }

      if (vignette > 0) {
        ctx.save();
        const grad = ctx.createRadialGradient(
          BASE_WIDTH / 2,
          BASE_HEIGHT / 2,
          BASE_HEIGHT * 0.35,
          BASE_WIDTH / 2,
          BASE_HEIGHT / 2,
          BASE_WIDTH * 0.68
        );
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(0,0,0,${(vignette / 100) * 0.85})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
        ctx.restore();
      }
    }

    // 2. OBS Countdown Lua Script overlay
    if (plugin.id === 'obs-countdown-lua') {
      const minutes = Number(plugin.config.minutes ?? 5);
      const label = String(plugin.config.label || 'Starting in');
      const pos = String(plugin.config.position || 'top-left');
      const accent = String(plugin.config.accentColor || '#3B82F6');

      const elapsedSec = Math.floor((timeMs - countdownStartMs) / 1000);
      const remaining = Math.max(0, minutes * 60 - elapsedSec);
      const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
      const ss = String(remaining % 60).padStart(2, '0');

      const boxW = 320;
      const boxH = 82;
      let bx = 48;
      let by = 44;
      if (pos === 'top-right') {
        bx = BASE_WIDTH - boxW - 48;
        by = 44;
      } else if (pos === 'bottom-right') {
        bx = BASE_WIDTH - boxW - 48;
        by = BASE_HEIGHT - boxH - 44;
      }

      ctx.save();
      drawRoundedRectPath(ctx, bx, by, boxW, boxH, 12);
      ctx.fillStyle = 'rgba(11, 13, 17, 0.9)';
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 17px "DM Sans", sans-serif';
      ctx.fillText(label, bx + 22, by + 32);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '600 32px "JetBrains Mono", monospace';
      ctx.fillText(`${mm}:${ss}`, bx + 22, by + 68);
      ctx.restore();
    }

    // 3. Broadcast Safe Title Guides
    if (plugin.id === 'obs-safe-broadcast-frame') {
      const opacity = Number(plugin.config.guideOpacity ?? 35) / 100;
      const showThirds = Boolean(plugin.config.showThirds);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${opacity})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      // Action safe 90%
      ctx.strokeRect(BASE_WIDTH * 0.05, BASE_HEIGHT * 0.05, BASE_WIDTH * 0.9, BASE_HEIGHT * 0.9);
      // Title safe 80%
      ctx.strokeRect(BASE_WIDTH * 0.1, BASE_HEIGHT * 0.1, BASE_WIDTH * 0.8, BASE_HEIGHT * 0.8);
      if (showThirds) {
        ctx.setLineDash([]);
        ctx.strokeStyle = `rgba(59, 130, 246, ${opacity * 0.7})`;
        ctx.beginPath();
        ctx.moveTo(BASE_WIDTH / 3, 0);
        ctx.lineTo(BASE_WIDTH / 3, BASE_HEIGHT);
        ctx.moveTo((BASE_WIDTH * 2) / 3, 0);
        ctx.lineTo((BASE_WIDTH * 2) / 3, BASE_HEIGHT);
        ctx.moveTo(0, BASE_HEIGHT / 3);
        ctx.lineTo(BASE_WIDTH, BASE_HEIGHT / 3);
        ctx.moveTo(0, (BASE_HEIGHT * 2) / 3);
        ctx.lineTo(BASE_WIDTH, (BASE_HEIGHT * 2) / 3);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3b. Aitum Vertical 9:16 Safe Crop Frame (on landscape canvases)
    if (plugin.id === 'obs-aitum-vertical' && ctx.canvas.width >= ctx.canvas.height) {
      const showFrame = Boolean(plugin.config.showVerticalFrame ?? true);
      if (showFrame) {
        const dim = Number(plugin.config.dimOutside ?? 45) / 100;
        const frameColor = String(plugin.config.frameColor || '#3B82F6');
        const vWidth = Math.round((BASE_HEIGHT * 9) / 16); // 608px centered in 1920x1080
        const vx = Math.round((BASE_WIDTH - vWidth) / 2);

        ctx.save();
        if (dim > 0) {
          ctx.fillStyle = `rgba(6, 8, 12, ${dim})`;
          ctx.fillRect(0, 0, vx, BASE_HEIGHT);
          ctx.fillRect(vx + vWidth, 0, BASE_WIDTH - (vx + vWidth), BASE_HEIGHT);
        }
        ctx.strokeStyle = frameColor;
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(vx, 8, vWidth, BASE_HEIGHT - 16);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(11, 13, 17, 0.85)';
        drawRoundedRectPath(ctx, vx + 16, 20, 210, 34, 8);
        ctx.fill();
        ctx.fillStyle = '#E2E8F0';
        ctx.font = '600 15px "JetBrains Mono", monospace';
        ctx.fillText('9:16 AITUM VERTICAL', vx + 28, 42);
        ctx.restore();
      }
    }

    // 4. Custom user-installed scripts/plugins
    if (plugin.isCustom && plugin.customHook) {
      const intensity = Number(plugin.config.intensity ?? plugin.customHook.intensity ?? 35) / 100;
      const color = String(plugin.config.color || plugin.customHook.color || '#3B82F6');
      const label = String(plugin.config.label || plugin.customHook.label || plugin.name);

      ctx.save();
      if (plugin.customHook.effect === 'frame') {
        ctx.strokeStyle = color;
        ctx.globalAlpha = Math.max(0.25, intensity);
        ctx.lineWidth = 10;
        ctx.strokeRect(20, 20, BASE_WIDTH - 40, BASE_HEIGHT - 40);
      } else if (plugin.customHook.effect === 'tint') {
        ctx.fillStyle = color;
        ctx.globalAlpha = intensity * 0.28;
        ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
      } else if (plugin.customHook.effect === 'vignette') {
        const g = ctx.createRadialGradient(
          BASE_WIDTH / 2,
          BASE_HEIGHT / 2,
          BASE_HEIGHT * 0.3,
          BASE_WIDTH / 2,
          BASE_HEIGHT / 2,
          BASE_WIDTH * 0.65
        );
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, color);
        ctx.globalAlpha = intensity * 0.65;
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
      } else if (plugin.customHook.effect === 'scanlines') {
        ctx.fillStyle = '#000000';
        ctx.globalAlpha = intensity * 0.25;
        for (let sy = 0; sy < BASE_HEIGHT; sy += 6) {
          ctx.fillRect(0, sy, BASE_WIDTH, 2);
        }
      } else {
        // watermark
        ctx.globalAlpha = Math.max(0.3, intensity);
        ctx.fillStyle = color;
        ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(label, 48, BASE_HEIGHT - 42);
      }
      ctx.restore();
    }
  }
}

export function renderSceneToCanvas(options: RenderSceneOptions) {
  const {
    ctx,
    scene,
    mediaEngine,
    plugins,
    timeMs,
    selectedSourceId,
    showSelection,
    snapGuides,
    showSafeMargins,
    countdownStartMs = 0,
    audioPeak = 0.25,
    privacyShieldActive = false,
    pinnedChat = null,
    activeAlert = null,
    instantReplay = null,
    widgets = null,
    captionsConfig = null,
    liveCaptionText = '',
    hdrToneMapping = 'off',
    inputOverlayConfig = null,
    liveInputSnapshot = null,
    hardwareTelemetryConfig = null,
    hardwareTelemetrySnapshot = null,
  } = options;

  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) {
    ctx.imageSmoothingQuality = 'medium';
  }
  if (ch > cw) {
    // Vertical 9:16 output: scale proportionally by height and center horizontally (no stretching)
    const scale = ch / BASE_HEIGHT;
    const offsetX = (cw - BASE_WIDTH * scale) / 2;
    ctx.setTransform(scale, 0, 0, scale, offsetX, 0);
  } else {
    const scaleX = cw / BASE_WIDTH;
    const scaleY = ch / BASE_HEIGHT;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  }

  const hasFullLiveDisplay =
    !privacyShieldActive &&
    mediaEngine.isDisplayLive() &&
    scene.sources.some(
      (s) =>
        s.visible &&
        s.kind === 'display' &&
        s.transform.x <= 0 &&
        s.transform.y <= 0 &&
        s.transform.width >= BASE_WIDTH &&
        s.transform.height >= BASE_HEIGHT &&
        s.transform.opacity >= 1 &&
        s.transform.cornerRadius === 0
    );

  if (!hasFullLiveDisplay) {
    ctx.fillStyle = '#080A0F';
    ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
  }

  if (privacyShieldActive) {
    // Hard-blank program output so DMs, keys, or desktop windows can never leak to recordings or livestreams
    const bgGrad = ctx.createLinearGradient(0, 0, BASE_WIDTH, BASE_HEIGHT);
    bgGrad.addColorStop(0, '#09090B');
    bgGrad.addColorStop(1, '#141418');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);

    // Subtle geometric border frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 3;
    drawRoundedRectPath(ctx, 180, 180, BASE_WIDTH - 360, BASE_HEIGHT - 360, 28);
    ctx.stroke();

    // Shield emblem ring
    ctx.save();
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.65)';
    ctx.fillStyle = 'rgba(225, 29, 72, 0.12)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(BASE_WIDTH / 2, BASE_HEIGHT / 2 - 110, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Lock body inside ring
    ctx.fillStyle = '#FAFAFA';
    drawRoundedRectPath(ctx, BASE_WIDTH / 2 - 20, BASE_HEIGHT / 2 - 114, 40, 30, 6);
    ctx.fill();
    ctx.strokeStyle = '#FAFAFA';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(BASE_WIDTH / 2, BASE_HEIGHT / 2 - 116, 13, Math.PI, 0);
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FAFAFA';
    ctx.font = '700 54px "Outfit", "Plus Jakarta Sans", sans-serif';
    ctx.fillText('PRIVACY SHIELD ACTIVE', BASE_WIDTH / 2, BASE_HEIGHT / 2 + 24);

    ctx.fillStyle = '#A1A1AA';
    ctx.font = '400 26px "Manrope", "DM Sans", sans-serif';
    ctx.fillText(
      'Video capture & microphone muted · Stream and recording output protected',
      BASE_WIDTH / 2,
      BASE_HEIGHT / 2 + 78
    );

    ctx.fillStyle = '#52525B';
    ctx.font = '500 18px "JetBrains Mono", monospace';
    ctx.fillText('KEXO BROADCAST GUARD · PRESS F7 TO RESUME', BASE_WIDTH / 2, BASE_HEIGHT / 2 + 136);
    ctx.textAlign = 'left';
    ctx.restore();
    return;
  }

  for (const source of scene.sources) {
    drawSingleSource(ctx, source, mediaEngine, timeMs, audioPeak, plugins, countdownStartMs, hdrToneMapping);
  }

  renderPluginPostPass(ctx, plugins, timeMs, countdownStartMs);

  // Optional pinned real-time viewer chat highlight lower-third (baked into recording & livestream!)
  if (pinnedChat) {
    ctx.save();
    const cardW = 760;
    const cardH = 128;
    const cardX = 56;
    const cardY = BASE_HEIGHT - cardH - 56;

    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 16);
    ctx.fillStyle = 'rgba(9, 9, 11, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Accent left bar
    drawRoundedRectPath(ctx, cardX, cardY, 8, cardH, 4);
    ctx.fillStyle = pinnedChat.accentColor || '#E11D48';
    ctx.fill();

    // Header: platform + badge + author
    ctx.font = '700 22px "Outfit", "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = pinnedChat.accentColor || '#FAFAFA';
    const tagPrefix = pinnedChat.badge ? `[${pinnedChat.badge}] ` : '';
    ctx.fillText(`${tagPrefix}${pinnedChat.author}`, cardX + 28, cardY + 42);

    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillStyle = '#71717A';
    ctx.textAlign = 'right';
    ctx.fillText(
      pinnedChat.platform === 'twitch' ? 'TWITCH LIVE' : 'KEXO LIVE CHAT',
      cardX + cardW - 24,
      cardY + 40
    );
    ctx.textAlign = 'left';

    // Message text (truncated cleanly to fit card width)
    ctx.font = '500 24px "Manrope", "DM Sans", sans-serif';
    ctx.fillStyle = '#FAFAFA';
    const maxChars = 62;
    const displayMsg =
      pinnedChat.text.length > maxChars
        ? `${pinnedChat.text.slice(0, maxChars - 1)}…`
        : pinnedChat.text;
    ctx.fillText(displayMsg, cardX + 28, cardY + 92);
    ctx.restore();
  }

  // On-Stream Instant Replay PiP frame (plays rolling replay buffer right on top of the live scene)
  if (instantReplay && instantReplay.video.readyState >= 2) {
    ctx.save();
    const rw = 640;
    const rh = 360;
    const rx = BASE_WIDTH - rw - 48;
    const ry = 48;
    const info = computeInstantReplayProgress(
      instantReplay.video.currentTime,
      instantReplay.video.duration || instantReplay.durationSec,
      instantReplay.slowMo ? 0.5 : 1.0
    );

    // Subtle crimson outer broadcast frame
    drawRoundedRectPath(ctx, rx - 4, ry - 4, rw + 8, rh + 8, 18);
    ctx.fillStyle = 'rgba(225, 29, 72, 0.35)';
    ctx.fill();

    ctx.save();
    drawRoundedRectPath(ctx, rx, ry, rw, rh, 14);
    ctx.clip();
    ctx.fillStyle = '#09090B';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.drawImage(instantReplay.video, rx, ry, rw, rh);

    // Top badge bar
    ctx.fillStyle = 'rgba(9, 9, 11, 0.86)';
    drawRoundedRectPath(ctx, rx + 16, ry + 16, 268, 36, 8);
    ctx.fill();
    ctx.fillStyle = '#E11D48';
    ctx.beginPath();
    ctx.arc(rx + 34, ry + 34, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FAFAFA';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText(`INSTANT REPLAY · ${info.speedLabel}`, rx + 48, ry + 39);

    // Bottom progress bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(rx, ry + rh - 8, rw, 8);
    ctx.fillStyle = '#E11D48';
    ctx.fillRect(rx, ry + rh - 8, Math.round(rw * info.progress), 8);
    ctx.restore();

    drawRoundedRectPath(ctx, rx, ry, rw, rh, 14);
    ctx.strokeStyle = '#FB7185';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // Animated Stream Alert Banner (slide-in/hold/slide-out rendered directly onto Program canvas)
  if (activeAlert) {
    const anim = computeAlertBannerProgress(activeAlert, Date.now());
    if (anim.visible) {
      ctx.save();
      ctx.globalAlpha = anim.alpha;
      const aw = 700;
      const ah = 112;
      const ax = Math.round((BASE_WIDTH - aw) / 2);
      const ay = 44 + anim.slideOffsetY;

      drawRoundedRectPath(ctx, ax, ay, aw, ah, 18);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.94)';
      ctx.fill();
      ctx.strokeStyle = activeAlert.accent || '#E11D48';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Left accent emblem bar
      drawRoundedRectPath(ctx, ax + 14, ay + 16, 84, ah - 32, 12);
      ctx.fillStyle = activeAlert.accent || '#E11D48';
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(activeAlert.badgeText || 'ALERT', ax + 56, ay + ah / 2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      // Headline & Subtext
      ctx.fillStyle = '#FAFAFA';
      ctx.font = '700 28px "Outfit", "Plus Jakarta Sans", sans-serif';
      ctx.fillText(activeAlert.headline, ax + 118, ay + 50);

      ctx.fillStyle = '#D4D4D8';
      ctx.font = '500 20px "Manrope", "DM Sans", sans-serif';
      ctx.fillText(activeAlert.subtext, ax + 118, ay + 84);

      // Remaining duration bar
      const barW = Math.max(0, Math.round((aw - 36) * (1 - anim.progress)));
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(ax + 18, ay + ah - 8, aw - 36, 4);
      ctx.fillStyle = activeAlert.accent || '#E11D48';
      ctx.fillRect(ax + 18, ay + ah - 8, barW, 4);
      ctx.restore();
    }
  }

  // Built-In Stream Widgets (Goal Bar, Session K/D Win Counter, Live Poll — baked onto canvas!)
  if (widgets) {
    let leftStackY = 44;

    if (widgets.goal.enabled) {
      ctx.save();
      const gw = 430;
      const gh = 72;
      const gx = 56;
      const gy = leftStackY;
      const goalInfo = computeGoalProgress(widgets.goal.current, widgets.goal.target);

      drawRoundedRectPath(ctx, gx, gy, gw, gh, 14);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#FAFAFA';
      ctx.font = '700 20px "Outfit", sans-serif';
      ctx.fillText(widgets.goal.label.slice(0, 26), gx + 18, gy + 30);

      ctx.fillStyle = '#D4D4D8';
      ctx.font = '700 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(goalInfo.label, gx + gw - 18, gy + 30);
      ctx.textAlign = 'left';

      // Progress track
      const trackX = gx + 18;
      const trackY = gy + 45;
      const trackW = gw - 36;
      drawRoundedRectPath(ctx, trackX, trackY, trackW, 12, 6);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fill();

      const fillW = Math.max(12, Math.round(trackW * goalInfo.ratio));
      drawRoundedRectPath(ctx, trackX, trackY, fillW, 12, 6);
      ctx.fillStyle = widgets.goal.accent || '#E11D48';
      ctx.fill();
      ctx.restore();

      leftStackY += gh + 14;
    }

    if (widgets.counter.enabled) {
      ctx.save();
      const cw2 = 430;
      const ch2 = 74;
      const cx2 = 56;
      const cy2 = leftStackY;
      const kd = computeKdRatio(widgets.counter.kills, widgets.counter.deaths);

      drawRoundedRectPath(ctx, cx2, cy2, cw2, ch2, 14);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Left accent stripe
      drawRoundedRectPath(ctx, cx2, cy2, 7, ch2, 3);
      ctx.fillStyle = widgets.counter.accent || '#10B981';
      ctx.fill();

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText((widgets.counter.label || 'SESSION').toUpperCase().slice(0, 22), cx2 + 20, cy2 + 23);

      const cols = [
        { k: 'WINS', v: String(widgets.counter.wins), color: '#34D399' },
        { k: 'KILLS', v: String(widgets.counter.kills), color: '#FAFAFA' },
        { k: 'DEATHS', v: String(widgets.counter.deaths), color: '#FB7185' },
        { k: 'K/D', v: kd, color: '#FDE047' },
      ];
      cols.forEach((col, i) => {
        const bx = cx2 + 20 + i * 100;
        ctx.fillStyle = col.color;
        ctx.font = '800 22px "JetBrains Mono", monospace';
        ctx.fillText(col.v, bx, cy2 + 54);
        ctx.fillStyle = '#71717A';
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillText(col.k, bx + 48, cy2 + 52);
      });
      ctx.restore();
    }

    if (widgets.poll.enabled && widgets.poll.options.length > 0) {
      ctx.save();
      const breakdown = computePollBreakdown(widgets.poll.options);
      const pw = 410;
      const rowH = 44;
      const ph = 66 + breakdown.length * rowH;
      const px = BASE_WIDTH - pw - 56;
      const py = 126;

      drawRoundedRectPath(ctx, px, py, pw, ph, 16);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = widgets.poll.accent || '#3B82F6';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText('LIVE POLL', px + 18, py + 24);

      ctx.fillStyle = '#FAFAFA';
      ctx.font = '700 20px "Outfit", sans-serif';
      ctx.fillText(widgets.poll.question.slice(0, 32), px + 18, py + 50);

      breakdown.forEach((opt, idx) => {
        const oy = py + 62 + idx * rowH;
        const barW = pw - 36;
        drawRoundedRectPath(ctx, px + 18, oy, barW, 34, 8);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fill();

        const filled = Math.max(opt.pct > 0 ? 12 : 0, Math.round((barW * opt.pct) / 100));
        if (filled > 0) {
          drawRoundedRectPath(ctx, px + 18, oy, filled, 34, 8);
          ctx.fillStyle = opt.isLeader
            ? (widgets.poll.accent || '#3B82F6')
            : 'rgba(255, 255, 255, 0.18)';
          ctx.fill();
        }

        ctx.fillStyle = '#FAFAFA';
        ctx.font = '600 16px "Manrope", sans-serif';
        ctx.fillText(opt.label.slice(0, 22), px + 30, oy + 22);

        ctx.textAlign = 'right';
        ctx.font = '700 15px "JetBrains Mono", monospace';
        ctx.fillText(`${opt.pct}%`, px + pw - 28, oy + 22);
        ctx.textAlign = 'left';
      });
      ctx.restore();
    }

    // Interactive Countdown / Break Timer Widget
    if (widgets.timer?.enabled) {
      ctx.save();
      const tw = 340;
      const th = 96;
      const tx = Math.round((BASE_WIDTH - tw) / 2);
      const ty = widgets.ticker?.enabled && widgets.ticker.position === 'top' ? 62 : 34;
      const done = widgets.timer.remainingSec <= 0;
      const accent = widgets.timer.accent || '#3B82F6';

      drawRoundedRectPath(ctx, tx, ty, tw, th, 16);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.92)';
      ctx.fill();
      ctx.strokeStyle = done ? '#10B981' : accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Accent left indicator bar
      drawRoundedRectPath(ctx, tx, ty, 8, th, 4);
      ctx.fillStyle = done ? '#10B981' : accent;
      ctx.fill();

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.fillText(
        (widgets.timer.label || 'COUNTDOWN').toUpperCase().slice(0, 24),
        tx + 24,
        ty + 30
      );

      // Live/Paused dot
      ctx.beginPath();
      ctx.arc(tx + tw - 24, ty + 24, 5, 0, Math.PI * 2);
      ctx.fillStyle = done ? '#10B981' : widgets.timer.running ? '#E11D48' : '#71717A';
      ctx.fill();

      ctx.fillStyle = done ? '#34D399' : '#FAFAFA';
      ctx.font = done
        ? '800 28px "Outfit", sans-serif'
        : '800 42px "JetBrains Mono", monospace';
      ctx.fillText(
        done
          ? (widgets.timer.endMessage || 'WE ARE LIVE!').slice(0, 18)
          : formatCountdownTimer(widgets.timer.remainingSec),
        tx + 24,
        ty + 76
      );
      ctx.restore();
    }

    // Smooth Scrolling Socials & Sponsor Ticker Bar
    if (widgets.ticker?.enabled && widgets.ticker.items.length > 0) {
      const validItems = widgets.ticker.items.filter((i) => i.handle.trim().length > 0);
      if (validItems.length > 0) {
        ctx.save();
        const barH = 48;
        const barY = widgets.ticker.position === 'top' ? 0 : BASE_HEIGHT - barH;
        const accent = widgets.ticker.accent || '#E11D48';

        ctx.fillStyle = 'rgba(9, 9, 11, 0.92)';
        ctx.fillRect(0, barY, BASE_WIDTH, barH);
        ctx.fillStyle = accent;
        ctx.fillRect(0, widgets.ticker.position === 'top' ? barH - 3 : barY, BASE_WIDTH, 3);

        // Clip scrolling lane
        ctx.beginPath();
        ctx.rect(0, barY, BASE_WIDTH, barH);
        ctx.clip();

        ctx.font = '700 20px "Outfit", "Manrope", sans-serif';
        const segments = validItems.map((item) => {
          const badge =
            item.network === 'youtube'
              ? 'YT'
              : item.network === 'twitch'
                ? 'TWITCH'
                : item.network === 'discord'
                  ? 'DISCORD'
                  : item.network === 'x'
                    ? 'X'
                    : 'SPONSOR';
          const badgeColor =
            item.network === 'youtube'
              ? '#EF4444'
              : item.network === 'twitch'
                ? '#A855F7'
                : item.network === 'discord'
                  ? '#6366F1'
                  : item.network === 'x'
                    ? '#38BDF8'
                    : '#F59E0B';
          const handleText = item.handle.trim();
          const badgeW = Math.ceil(ctx.measureText(badge).width) + 22;
          const handleW = Math.ceil(ctx.measureText(handleText).width);
          return { badge, badgeColor, handleText, badgeW, totalW: badgeW + handleW + 58 };
        });

        const loopW = Math.max(
          BASE_WIDTH * 0.6,
          segments.reduce((acc, s) => acc + s.totalW, 0)
        );
        const speed = Math.max(30, Math.min(240, widgets.ticker.speedPxPerSec || 90));
        const offset = ((timeMs / 1000) * speed) % loopW;

        for (let repeat = -1; repeat <= Math.ceil(BASE_WIDTH / loopW) + 1; repeat++) {
          let cursorX = repeat * loopW - offset;
          for (const seg of segments) {
            if (cursorX + seg.totalW >= -40 && cursorX <= BASE_WIDTH + 40) {
              // Network badge pill
              drawRoundedRectPath(ctx, cursorX, barY + 11, seg.badgeW, 26, 6);
              ctx.fillStyle = seg.badgeColor;
              ctx.fill();

              ctx.fillStyle = '#FFFFFF';
              ctx.font = '800 13px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText(seg.badge, cursorX + seg.badgeW / 2, barY + 29);
              ctx.textAlign = 'left';

              ctx.fillStyle = '#F4F4F5';
              ctx.font = '600 20px "Manrope", sans-serif';
              ctx.fillText(seg.handleText, cursorX + seg.badgeW + 12, barY + 31);
            }
            cursorX += seg.totalW;
          }
        }
        ctx.restore();
      }
    }
  }

  // Real-Time Live Captions / Subtitles Overlay (burned into streams, 16:9 & 9:16 Dual Shorts!)
  if (captionsConfig?.enabled && liveCaptionText.trim()) {
    const isShortsPop = captionsConfig.style === 'shorts-pop';
    const fontSize = Math.max(24, Math.min(54, captionsConfig.fontSize || 34));
    const lines = wrapCaptionLines(
      isShortsPop ? liveCaptionText.toUpperCase() : liveCaptionText,
      isShortsPop ? 26 : 48,
      2
    );

    if (lines.length > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${isShortsPop ? 900 : 700} ${fontSize}px "Outfit", "Manrope", sans-serif`;

      const lineHeight = Math.round(fontSize * 1.28);
      const maxLineW = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
      const boxW = Math.min(BASE_WIDTH - 160, Math.ceil(maxLineW) + 56);
      const boxH = lines.length * lineHeight + 26;
      const boxX = Math.round((BASE_WIDTH - boxW) / 2);
      const boxY = isShortsPop ? BASE_HEIGHT - boxH - 180 : BASE_HEIGHT - boxH - 54;

      if (captionsConfig.style === 'cinematic') {
        drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 12);
        ctx.fillStyle = 'rgba(9, 9, 11, 0.86)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (captionsConfig.style === 'minimal-pill') {
        drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 999);
        ctx.fillStyle = 'rgba(9, 9, 11, 0.78)';
        ctx.fill();
      }

      lines.forEach((line, idx) => {
        const ty = boxY + 13 + lineHeight * (idx + 0.5);
        if (isShortsPop) {
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.95)';
          ctx.lineWidth = 10;
          ctx.strokeText(line, BASE_WIDTH / 2, ty);
          ctx.fillStyle = idx === lines.length - 1 ? '#FDE047' : '#FFFFFF';
          ctx.fillText(line, BASE_WIDTH / 2, ty);
        } else {
          ctx.fillStyle = '#FAFAFA';
          ctx.fillText(line, BASE_WIDTH / 2, ty);
        }
      });
      ctx.restore();
    }
  }

  // Live Controller & Keyboard/Mouse Input Overlay (burned into stream/recording when enabled)
  if (inputOverlayConfig?.enabled && liveInputSnapshot) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.35, Math.min(1, inputOverlayConfig.opacity ?? 0.9));
    const accent = inputOverlayConfig.accentColor || '#E11D48';
    const showKbm = inputOverlayConfig.mode === 'kbm' || inputOverlayConfig.mode === 'both';
    const showPad =
      inputOverlayConfig.mode === 'gamepad' ||
      (inputOverlayConfig.mode === 'both' && liveInputSnapshot.gamepadConnected);

    const kbmW = showKbm ? 296 : 0;
    const padW = showPad ? 248 : 0;
    const gapW = showKbm && showPad ? 16 : 0;
    const totalW = Math.max(220, kbmW + padW + gapW);
    const totalH = 152;
    const margin = 36;
    const ox =
      inputOverlayConfig.corner === 'top-right' || inputOverlayConfig.corner === 'bottom-right'
        ? BASE_WIDTH - totalW - margin
        : margin;
    const oy =
      inputOverlayConfig.corner === 'top-left' || inputOverlayConfig.corner === 'top-right'
        ? margin
        : BASE_HEIGHT - totalH - margin;

    const pressed = new Set(liveInputSnapshot.pressedKeys);
    const mouseSet = new Set(liveInputSnapshot.mouseButtons);

    const drawKeyCap = (kx: number, ky: number, kw: number, kh: number, label: string, active: boolean) => {
      drawRoundedRectPath(ctx, kx, ky, kw, kh, 8);
      ctx.fillStyle = active ? accent : 'rgba(12, 12, 16, 0.84)';
      ctx.fill();
      ctx.strokeStyle = active ? '#FFFFFF' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = active ? 2.5 : 1.5;
      ctx.stroke();
      ctx.fillStyle = active ? '#FFFFFF' : '#E4E4E7';
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, kx + kw / 2, ky + kh / 2 + 1);
    };

    let cursorX = ox;
    if (showKbm) {
      drawRoundedRectPath(ctx, cursorX, oy, kbmW, totalH, 14);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.74)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // WASD + E/R + Shift/Space
      drawKeyCap(cursorX + 64, oy + 14, 44, 38, 'W', pressed.has('W'));
      drawKeyCap(cursorX + 114, oy + 14, 38, 38, 'E', pressed.has('E'));
      drawKeyCap(cursorX + 158, oy + 14, 38, 38, 'R', pressed.has('R'));
      drawKeyCap(cursorX + 14, oy + 58, 44, 38, 'A', pressed.has('A'));
      drawKeyCap(cursorX + 64, oy + 58, 44, 38, 'S', pressed.has('S'));
      drawKeyCap(cursorX + 114, oy + 58, 44, 38, 'D', pressed.has('D'));
      drawKeyCap(cursorX + 14, oy + 102, 66, 36, 'SHFT', pressed.has('SHIFT'));
      drawKeyCap(cursorX + 86, oy + 102, 110, 36, 'SPACE', pressed.has('SPACE'));

      // Mouse Silhouette (LMB + RMB)
      const mx = cursorX + 214;
      const my = oy + 16;
      const mw = 68;
      const mh = 120;
      drawRoundedRectPath(ctx, mx, my, mw, mh, 26);
      ctx.fillStyle = 'rgba(18, 18, 23, 0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // LMB
      ctx.save();
      drawRoundedRectPath(ctx, mx + 4, my + 4, mw / 2 - 5, 48, 18);
      ctx.fillStyle = mouseSet.has(0) ? accent : 'rgba(39, 39, 42, 0.85)';
      ctx.fill();
      // RMB
      drawRoundedRectPath(ctx, mx + mw / 2 + 1, my + 4, mw / 2 - 5, 48, 18);
      ctx.fillStyle = mouseSet.has(2) ? accent : 'rgba(39, 39, 42, 0.85)';
      ctx.fill();
      ctx.fillStyle = '#E4E4E7';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('L', mx + mw * 0.26, my + 29);
      ctx.fillText('R', mx + mw * 0.74, my + 29);
      ctx.restore();

      cursorX += kbmW + gapW;
    }

    if (showPad) {
      drawRoundedRectPath(ctx, cursorX, oy, padW, totalH, 14);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.74)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const gb = liveInputSnapshot.gamepadButtons;
      // Trigger bars (LT / RT)
      drawRoundedRectPath(ctx, cursorX + 16, oy + 14, 96, 12, 6);
      ctx.fillStyle = 'rgba(39, 39, 42, 0.9)';
      ctx.fill();
      if (gb.lt > 0.02) {
        drawRoundedRectPath(ctx, cursorX + 16, oy + 14, Math.max(8, 96 * gb.lt), 12, 6);
        ctx.fillStyle = accent;
        ctx.fill();
      }
      drawRoundedRectPath(ctx, cursorX + 136, oy + 14, 96, 12, 6);
      ctx.fillStyle = 'rgba(39, 39, 42, 0.9)';
      ctx.fill();
      if (gb.rt > 0.02) {
        drawRoundedRectPath(ctx, cursorX + 136, oy + 14, Math.max(8, 96 * gb.rt), 12, 6);
        ctx.fillStyle = accent;
        ctx.fill();
      }

      // Left & Right Analog Sticks
      const drawStick = (sx: number, sy: number, stick: { x: number; y: number }, tag: string) => {
        ctx.beginPath();
        ctx.arc(sx, sy, 28, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(24, 24, 27, 0.9)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(sx + stick.x * 16, sy + stick.y * 16, 12, 0, Math.PI * 2);
        ctx.fillStyle = Math.abs(stick.x) + Math.abs(stick.y) > 0.15 ? accent : '#D4D4D8';
        ctx.fill();

        ctx.fillStyle = '#A1A1AA';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(tag, sx, sy + 42);
      };
      drawStick(cursorX + 52, oy + 76, liveInputSnapshot.leftStick, 'LS');
      drawStick(cursorX + 124, oy + 76, liveInputSnapshot.rightStick, 'RS');

      // Face buttons (A/B/X/Y)
      const drawFaceBtn = (bx: number, by: number, lbl: string, active: boolean, activeCol: string) => {
        ctx.beginPath();
        ctx.arc(bx, by, 13, 0, Math.PI * 2);
        ctx.fillStyle = active ? activeCol : 'rgba(39, 39, 42, 0.92)';
        ctx.fill();
        ctx.strokeStyle = active ? '#FFFFFF' : 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, bx, by + 1);
      };
      drawFaceBtn(cursorX + 198, oy + 52, 'Y', gb.y, '#F59E0B');
      drawFaceBtn(cursorX + 174, oy + 76, 'X', gb.x, '#38BDF8');
      drawFaceBtn(cursorX + 222, oy + 76, 'B', gb.b, '#EF4444');
      drawFaceBtn(cursorX + 198, oy + 100, 'A', gb.a, '#10B981');
    }

    ctx.restore();
  }

  // Live Hardware Telemetry & Frame-Time Sparkline Graph (optional benchmark corner on stream canvas)
  if (
    hardwareTelemetryConfig?.enabled &&
    hardwareTelemetryConfig.showOnStreamCanvas &&
    hardwareTelemetrySnapshot
  ) {
    ctx.save();
    const boxW = 368;
    const boxH = hardwareTelemetryConfig.showFrameTimeGraph ? 114 : 62;
    const margin = 36;
    const bx =
      hardwareTelemetryConfig.corner === 'top-right' || hardwareTelemetryConfig.corner === 'bottom-right'
        ? BASE_WIDTH - boxW - margin
        : margin;
    const by =
      hardwareTelemetryConfig.corner === 'top-left' || hardwareTelemetryConfig.corner === 'top-right'
        ? margin
        : BASE_HEIGHT - boxH - margin;

    drawRoundedRectPath(ctx, bx, by, boxW, boxH, 12);
    ctx.fillStyle = 'rgba(9, 9, 11, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#38BDF8';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('LIVE BENCHMARK', bx + 14, by + 23);

    ctx.fillStyle = '#A1A1AA';
    ctx.textAlign = 'right';
    ctx.fillText(`P99 ${hardwareTelemetrySnapshot.p99FrameMs.toFixed(1)}ms`, bx + boxW - 14, by + 23);

    ctx.fillStyle = '#FAFAFA';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(formatHardwareTelemetryLine(hardwareTelemetrySnapshot), bx + 14, by + 46);

    if (hardwareTelemetryConfig.showFrameTimeGraph && hardwareTelemetrySnapshot.frameTimesMs.length > 1) {
      const gx = bx + 14;
      const gy = by + 58;
      const gw = boxW - 28;
      const gh = 42;
      ctx.fillStyle = 'rgba(24, 24, 27, 0.85)';
      drawRoundedRectPath(ctx, gx, gy, gw, gh, 6);
      ctx.fill();

      const samples = hardwareTelemetrySnapshot.frameTimesMs;
      ctx.beginPath();
      samples.forEach((ms, idx) => {
        const px = gx + (idx / Math.max(1, samples.length - 1)) * gw;
        const norm = Math.min(1, Math.max(0, ms / 45));
        const py = gy + gh - norm * (gh - 6) - 3;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  }

  // Optional settings safe margins
  if (showSafeMargins) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.strokeRect(BASE_WIDTH * 0.05, BASE_HEIGHT * 0.05, BASE_WIDTH * 0.9, BASE_HEIGHT * 0.9);
    ctx.restore();
  }

  // Snap guides during drag/resize
  if (snapGuides && (snapGuides.x !== undefined || snapGuides.y !== undefined)) {
    ctx.save();
    ctx.strokeStyle = '#3B82F6';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    if (snapGuides.x !== undefined) {
      ctx.beginPath();
      ctx.moveTo(snapGuides.x, 0);
      ctx.lineTo(snapGuides.x, BASE_HEIGHT);
      ctx.stroke();
    }
    if (snapGuides.y !== undefined) {
      ctx.beginPath();
      ctx.moveTo(0, snapGuides.y);
      ctx.lineTo(BASE_WIDTH, snapGuides.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Selection bounding box & corner resize handles (skip on full-bleed motion backdrops for clean edge framing)
  if (showSelection && selectedSourceId) {
    const selected = scene.sources.find((s) => s.id === selectedSourceId && s.visible);
    const isFullCanvasMotion =
      selected?.kind === 'motion' &&
      selected.transform.x === 0 &&
      selected.transform.y === 0 &&
      selected.transform.width === BASE_WIDTH &&
      selected.transform.height === BASE_HEIGHT;
    if (selected && !isFullCanvasMotion) {
      const { x, y, width: w, height: h } = selected.transform;
      ctx.save();
      ctx.strokeStyle = selected.locked ? '#D97706' : '#3B82F6';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, w, h);

      if (!selected.locked) {
        const handles = [
          [x, y],
          [x + w, y],
          [x, y + h],
          [x + w, y + h],
        ];
        handles.forEach(([hx, hy]) => {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#3B82F6';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.rect(hx - 9, hy - 9, 18, 18);
          ctx.fill();
          ctx.stroke();
        });
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

export function renderTransitionToCanvas(
  ctx: CanvasRenderingContext2D,
  transition: TransitionState,
  mediaEngine: StudioMediaEngine,
  plugins: StudioPlugin[],
  timeMs: number,
  countdownStartMs: number,
  audioPeak: number
) {
  const t = Math.max(0, Math.min(1, transition.progress));
  const easeOut = 1 - Math.pow(1 - t, 3);

  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  ctx.save();
  if (ch > cw) {
    const scale = ch / BASE_HEIGHT;
    const offsetX = (cw - BASE_WIDTH * scale) / 2;
    ctx.setTransform(scale, 0, 0, scale, offsetX, 0);
  } else {
    const scaleX = cw / BASE_WIDTH;
    const scaleY = ch / BASE_HEIGHT;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  }

  ctx.clearRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
  ctx.fillStyle = '#080A0F';
  ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);

  if (transition.kind === 'cut') {
    ctx.restore();
    renderSceneToCanvas({
      ctx,
      scene: transition.toScene,
      mediaEngine,
      plugins,
      timeMs,
      countdownStartMs,
      audioPeak,
    });
    return;
  }

  if (transition.kind === 'slide') {
    const offset = Math.round(BASE_WIDTH * easeOut);
    ctx.save();
    ctx.translate(-offset, 0);
    for (const s of transition.fromScene.sources) {
      drawSingleSource(ctx, s, mediaEngine, timeMs, audioPeak, plugins, countdownStartMs);
    }
    ctx.restore();

    ctx.save();
    ctx.translate(BASE_WIDTH - offset, 0);
    for (const s of transition.toScene.sources) {
      drawSingleSource(ctx, s, mediaEngine, timeMs, audioPeak, plugins, countdownStartMs);
    }
    ctx.restore();
    renderPluginPostPass(ctx, plugins, timeMs, countdownStartMs);
    ctx.restore();
    return;
  }

  // Fade or Move Transition
  if (transition.kind === 'move') {
    // Interpolate matching sources by kind between fromScene and toScene
    for (const toSrc of transition.toScene.sources) {
      const match = transition.fromScene.sources.find((f) => f.kind === toSrc.kind);
      if (match) {
        const lerped: SceneSource = {
          ...toSrc,
          transform: {
            ...toSrc.transform,
            x: match.transform.x + (toSrc.transform.x - match.transform.x) * easeOut,
            y: match.transform.y + (toSrc.transform.y - match.transform.y) * easeOut,
            width: match.transform.width + (toSrc.transform.width - match.transform.width) * easeOut,
            height: match.transform.height + (toSrc.transform.height - match.transform.height) * easeOut,
            opacity: match.transform.opacity + (toSrc.transform.opacity - match.transform.opacity) * easeOut,
          },
        };
        drawSingleSource(ctx, lerped, mediaEngine, timeMs, audioPeak, plugins, countdownStartMs);
      } else {
        const fadingIn: SceneSource = {
          ...toSrc,
          transform: { ...toSrc.transform, opacity: toSrc.transform.opacity * easeOut },
        };
        drawSingleSource(ctx, fadingIn, mediaEngine, timeMs, audioPeak, plugins, countdownStartMs);
      }
    }
    renderPluginPostPass(ctx, plugins, timeMs, countdownStartMs);
    ctx.restore();
    return;
  }

  // Default Fade
  for (const s of transition.fromScene.sources) {
    drawSingleSource(ctx, s, mediaEngine, timeMs, audioPeak, plugins, countdownStartMs);
  }
  ctx.save();
  ctx.globalAlpha = easeOut;
  for (const s of transition.toScene.sources) {
    drawSingleSource(ctx, s, mediaEngine, timeMs, audioPeak, plugins, countdownStartMs);
  }
  ctx.restore();
  renderPluginPostPass(ctx, plugins, timeMs, countdownStartMs);
  ctx.restore();
}

export type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

export function hitTestCanvas(
  scene: Scene,
  canvasX: number,
  canvasY: number,
  selectedSourceId: string | null
): { sourceId: string; handle: DragHandle } | null {
  const handleRadius = 24;

  // Check handles of currently selected source first
  if (selectedSourceId) {
    const sel = scene.sources.find((s) => s.id === selectedSourceId && s.visible && !s.locked);
    if (sel) {
      const { x, y, width: w, height: h } = sel.transform;
      const corners: [DragHandle, number, number][] = [
        ['nw', x, y],
        ['ne', x + w, y],
        ['sw', x, y + h],
        ['se', x + w, y + h],
      ];
      for (const [handle, cx, cy] of corners) {
        if (Math.abs(canvasX - cx) <= handleRadius && Math.abs(canvasY - cy) <= handleRadius) {
          return { sourceId: sel.id, handle };
        }
      }
    }
  }

  // Check sources from top-most to bottom-most
  for (let i = scene.sources.length - 1; i >= 0; i--) {
    const src = scene.sources[i];
    if (!src.visible) continue;
    const { x, y, width: w, height: h } = src.transform;
    if (canvasX >= x && canvasX <= x + w && canvasY >= y && canvasY <= y + h) {
      return { sourceId: src.id, handle: 'move' };
    }
  }

  return null;
}
