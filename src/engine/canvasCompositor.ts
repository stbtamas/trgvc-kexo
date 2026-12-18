import {
  BASE_HEIGHT,
  BASE_WIDTH,
  STUDIO_BACKDROP_ASSET,
  STUDIO_WEBCAM_ASSET,
} from '../data/defaultStudio';
import { Scene, SceneSource, StudioPlugin, TransitionKind } from '../types/studio';
import { PinnedChatOverlay } from '../utils/liveChat';
import { StudioMediaEngine } from './mediaEngine';
import { drawTrgvcMotionSource } from './trgvcMotionRenderer';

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
  countdownStartMs = 0
) {
  if (!source.visible) return;

  const { x, y, width: w, height: h, opacity, cornerRadius } = source.transform;
  const f = source.filters;

  const advMasks = plugins.find((p) => p.id === 'obs-advanced-masks' && p.installed && p.enabled);
  const strokeGlow = plugins.find(
    (p) => p.id === 'obs-stroke-glow-shadow' && p.installed && p.enabled
  );
  const focusZoom = plugins.find((p) => p.id === 'obs-source-clone' && p.installed && p.enabled);

  const maskShape =
    source.kind === 'camera' && advMasks ? String(advMasks.config.maskShape || 'squircle') : undefined;

  // Draw optional Stroke Glow Shadow outer accent behind floating camera sources using a
  // zero-lag translucent ring (avoids CPU-blocking Chromium software ctx.shadowBlur).
  if (strokeGlow && source.kind === 'camera') {
    const glowBlur = Number(strokeGlow.config.glowBlur ?? 18);
    const glowColor = String(strokeGlow.config.glowColor || '#3B82F6');
    if (glowBlur > 0) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(0.26, opacity * 0.26));
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = Math.min(18, Math.max(4, glowBlur * 0.65));
      drawMaskPath(ctx, x, y, w, h, cornerRadius, maskShape);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));

  // Build CSS filter chain for live source color/blur controls
  const filterParts: string[] = [];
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
        ctx.drawImage(mediaEngine.displayVideo, x, y, w, h);
      } else if (source.settings.demoMode === 'presentation') {
        drawDemoPresentation(ctx, x, y, w, h);
      } else {
        drawDemoCodeEditor(ctx, x, y, w, h, timeMs);
      }
      break;
    }

    case 'camera': {
      if (mediaEngine.isCameraLive()) {
        ctx.drawImage(mediaEngine.cameraVideo, x, y, w, h);
      } else {
        const img = getLoadedImage(STUDIO_WEBCAM_ASSET);
        if (img) {
          // Cover crop
          const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
          const sw = img.naturalWidth * scale;
          const sh = img.naturalHeight * scale;
          ctx.drawImage(img, x + (w - sw) / 2, y + (h - sh) / 2, sw, sh);
        } else {
          ctx.fillStyle = '#1E293B';
          ctx.fillRect(x, y, w, h);
          ctx.fillStyle = '#CBD5E1';
          ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
          ctx.fillText('Camera Preview', x + 28, y + h / 2);
        }
      }
      // Subtle chroma-key simulation tint cue if enabled on demo feed
      if (f.chromaKeyEnabled) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
        ctx.font = '500 14px "JetBrains Mono", monospace';
        ctx.fillText(`Chroma Key ${f.chromaKeySimilarity}%`, x + 16, y + 28);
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

  // Draw crisp source border + optional Stroke Glow Shadow accent outside clip
  const pluginStrokeW =
    strokeGlow && source.kind === 'camera' ? Number(strokeGlow.config.strokeWidth ?? 3) : 0;
  const effectiveBorderW = Math.max(f.borderWidth, pluginStrokeW);
  if (effectiveBorderW > 0) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
    ctx.strokeStyle =
      pluginStrokeW > 0
        ? String(strokeGlow?.config.glowColor || '#3B82F6')
        : f.borderColor || '#334155';
    ctx.lineWidth = effectiveBorderW * 2;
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
  } = options;

  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  ctx.save();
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
    drawSingleSource(ctx, source, mediaEngine, timeMs, audioPeak, plugins, countdownStartMs);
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
