import { SceneSource, TrgvcMotionVariant } from '../types/studio';
import { formatCountdownDisplay, hexToRgba } from '../utils/trgvcScenes';

function drawRoundedRect(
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

/**
 * Draws the geometric TRGVC hex-monogram emblem centered at (cx, cy).
 */
function drawTrgvcEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  accent: string,
  tSec: number,
  pulse = 1
) {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle ambient halo behind emblem
  const halo = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius * 1.9);
  halo.addColorStop(0, hexToRgba(accent, 0.26 * pulse));
  halo.addColorStop(0.55, hexToRgba(accent, 0.08 * pulse));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.9, 0, Math.PI * 2);
  ctx.fill();

  // Outer hexagonal chassis
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(13, 14, 19, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.stroke();

  // Animated orbiting accent arc on the outer hex circle
  ctx.save();
  ctx.rotate(tSec * 0.65);
  ctx.beginPath();
  ctx.arc(0, 0, radius + 10, -0.5, 0.85);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius + 10, Math.PI - 0.35, Math.PI + 0.55);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Precision inner V-chevron / Kexo aperture mark
  const s = radius * 0.48;
  ctx.beginPath();
  ctx.moveTo(-s * 0.85, -s * 0.55);
  ctx.lineTo(s * 0.85, -s * 0.55);
  ctx.lineTo(0, s * 0.85);
  ctx.closePath();
  ctx.strokeStyle = '#FAFAFA';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Accent keystone dot inside chevron
  ctx.beginPath();
  ctx.arc(0, -s * 0.08, Math.max(4, radius * 0.12), 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.restore();
}

/**
 * Draws architectural obsidian frame lines & precision broadcast corner brackets.
 */
function drawBroadcastFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
  badgeLeft: string,
  badgeRight: string,
  socialText: string,
  tSec: number
) {
  const pad = 48;
  const cornerLen = 34;

  // Hairline outer inset frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + pad, y + pad, w - pad * 2, h - pad * 2);

  // Corner L-brackets
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 3;
  const corners: [number, number, number, number][] = [
    [x + pad, y + pad, 1, 1],
    [x + w - pad, y + pad, -1, 1],
    [x + pad, y + h - pad, 1, -1],
    [x + w - pad, y + h - pad, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * cornerLen, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * cornerLen);
    ctx.stroke();
  }

  // Bottom-left TRGVC brand wordmark + live accent bar (keeps top-left clear for user's Private HUD)
  ctx.fillStyle = accent;
  ctx.fillRect(x + pad + 26, y + h - pad - 44, 9, 26);

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '700 24px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('TRGVC', x + pad + 46, y + h - pad - 31);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(x + pad + 142, y + h - pad - 42, 1.5, 22);

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillText(badgeLeft, x + pad + 160, y + h - pad - 31);

  // Top-right broadcast telemetry indicator (animated subtle breath)
  const breath = 0.55 + 0.45 * Math.sin(tSec * 3.2);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#D4D4D8';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText(badgeRight, x + w - pad - 28, y + pad + 37);

  const rightTextW = ctx.measureText(badgeRight).width;
  ctx.beginPath();
  ctx.arc(x + w - pad - 46 - rightTextW, y + pad + 37, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(accent, breath);
  ctx.fill();

  // Bottom-right social / schedule handle
  if (socialText) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '500 16px "JetBrains Mono", monospace';
    ctx.fillText(socialText, x + w - pad - 28, y + h - pad - 31);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/**
 * Draws an animated symmetric audio equalizer ribbon along the lower band.
 */
function drawSpectrumRibbon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  maxBarH: number,
  accent: string,
  tSec: number,
  audioPeak: number,
  bars = 44
) {
  const gap = 8;
  const barW = Math.max(4, (width - (bars - 1) * gap) / bars);
  const startX = cx - width / 2;

  const grad = ctx.createLinearGradient(0, baseY - maxBarH, 0, baseY);
  grad.addColorStop(0, '#FAFAFA');
  grad.addColorStop(0.35, accent);
  grad.addColorStop(1, hexToRgba(accent, 0.22));
  ctx.fillStyle = grad;

  for (let i = 0; i < bars; i++) {
    const normCenter = 1 - Math.abs((i / (bars - 1)) * 2 - 1);
    const wave1 = Math.sin(tSec * 3.4 + i * 0.42);
    const wave2 = Math.cos(tSec * 2.1 - i * 0.27);
    const energy = (0.35 + 0.65 * Math.abs(wave1 * 0.65 + wave2 * 0.35)) * (0.35 + normCenter * 0.65);
    const boost = 0.65 + Math.min(0.8, audioPeak * 0.9);
    const bh = Math.max(6, Math.min(maxBarH, energy * boost * maxBarH));
    const bx = startX + i * (barW + gap);
    const by = baseY - bh;

    drawRoundedRect(ctx, bx, by, barW, bh, 3);
    ctx.fill();
  }
}

/**
 * Deterministic floating depth embers/particles (zero allocations per frame).
 */
function drawFloatingParticles(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
  tSec: number,
  count: number,
  direction: 'up' | 'drift'
) {
  for (let i = 0; i < count; i++) {
    const seedA = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const seedB = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const rx = seedA - Math.floor(seedA);
    const ry = seedB - Math.floor(seedB);
    const depth = 0.35 + (i % 5) * 0.16;

    let px: number;
    let py: number;
    if (direction === 'up') {
      px = x + ((rx * w + Math.sin(tSec * 0.6 * depth + i) * 38) % w + w) % w;
      py = y + ((ry * h - tSec * 42 * depth) % h + h) % h;
    } else {
      px = x + ((rx * w + tSec * 24 * depth) % w + w) % w;
      py = y + ((ry * h + Math.sin(tSec * 0.7 + i * 1.4) * 28) % h + h) % h;
    }

    const r = 1.6 + depth * 2.8;
    const alpha = (0.16 + 0.32 * Math.abs(Math.sin(tSec * 1.4 + i))) * depth;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = i % 3 === 0 ? hexToRgba(accent, alpha * 1.25) : `rgba(250, 250, 250, ${alpha})`;
    ctx.fill();
  }
}

function renderStartingSoon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  source: SceneSource,
  tSec: number,
  timeMs: number,
  countdownStartMs: number,
  audioPeak: number
) {
  const accent = source.settings.motionAccent || '#E11D48';
  const headline = source.settings.text || 'STARTING SOON';
  const subtitle = source.settings.subtitle || '2K 60fps Master Feed · Preparing gameplay & audio';
  const social = source.settings.motionSocial || 'TRGVC.CLUB  ·  @TRGVC  ·  KEXO LIVE';
  const countdownMins = source.settings.countdownMinutes ?? 5;
  const showGrid = source.settings.showGrid !== false;
  const showBars = source.settings.showAudioBars !== false;

  // 1. Deep Obsidian Carbon backdrop with atmospheric top/horizon glow
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, '#07080C');
  bg.addColorStop(0.55, '#0B0C12');
  bg.addColorStop(1, '#110C13');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // Horizon atmospheric glow
  const horizonY = y + h * 0.62;
  const glow = ctx.createRadialGradient(
    x + w / 2,
    horizonY,
    20,
    x + w / 2,
    horizonY,
    w * 0.56
  );
  glow.addColorStop(0, hexToRgba(accent, 0.24));
  glow.addColorStop(0.45, hexToRgba(accent, 0.08));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);

  // 2. Animated 3D Perspective Synth-Horizon Grid
  if (showGrid) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, horizonY, w, h - (horizonY - y));
    ctx.clip();

    // Horizon laser hairline
    const hLine = ctx.createLinearGradient(x, horizonY, x + w, horizonY);
    hLine.addColorStop(0, 'rgba(255,255,255,0)');
    hLine.addColorStop(0.5, hexToRgba(accent, 0.72));
    hLine.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hLine;
    ctx.fillRect(x, horizonY, w, 2);

    // Radiating vertical perspective lines
    const vpX = x + w / 2;
    const cols = 18;
    ctx.strokeStyle = hexToRgba(accent, 0.22);
    ctx.lineWidth = 1.5;
    for (let i = -cols; i <= cols; i++) {
      const bottomX = vpX + i * 165;
      ctx.beginPath();
      ctx.moveTo(vpX + i * 18, horizonY);
      ctx.lineTo(bottomX, y + h);
      ctx.stroke();
    }

    // Moving horizontal depth lines accelerating toward camera
    const rows = 12;
    const scroll = (tSec * 0.55) % 1;
    for (let r = 0; r < rows; r++) {
      const p = (r + scroll) / rows;
      const depth = p * p; // exponential perspective spacing
      const ly = horizonY + depth * (y + h - horizonY);
      ctx.strokeStyle = hexToRgba(accent, 0.08 + depth * 0.34);
      ctx.lineWidth = 1 + depth * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, ly);
      ctx.lineTo(x + w, ly);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Precision Orbital Radar Rings behind centerpiece
  const cx = x + w / 2;
  const cy = y + h * 0.45;
  ctx.save();
  ctx.translate(cx, cy);

  // Outer dashed precision ring
  ctx.save();
  ctx.rotate(tSec * 0.14);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 18]);
  ctx.beginPath();
  ctx.arc(0, 0, 345, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Counter-rotating inner telemetry ring
  ctx.save();
  ctx.rotate(-tSec * 0.28);
  ctx.strokeStyle = hexToRgba(accent, 0.35);
  ctx.lineWidth = 2.5;
  ctx.setLineDash([42, 26, 8, 26]);
  ctx.beginPath();
  ctx.arc(0, 0, 290, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Sweeping radar cone
  ctx.save();
  ctx.rotate(tSec * 0.85);
  const sweepGrad = ctx.createLinearGradient(0, 0, 290, 0);
  sweepGrad.addColorStop(0, hexToRgba(accent, 0.14));
  sweepGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sweepGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 288, -0.35, 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();

  // 4. Floating embers
  drawFloatingParticles(ctx, x, y, w, h, accent, tSec, 34, 'up');

  // 5. TRGVC Emblem top-center
  const pulse = 0.85 + 0.15 * Math.sin(tSec * 3.1);
  drawTrgvcEmblem(ctx, cx, y + 255, 58, accent, tSec, pulse);

  // 6. Hero Kinetic Headline with animated light shimmer (zero shadowBlur overhead)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 108px "Outfit", "Plus Jakarta Sans", sans-serif';
  const shimmerPos = ((tSec * 0.45) % 1.6) - 0.3;
  const textGrad = ctx.createLinearGradient(cx - 560, 0, cx + 560, 0);
  textGrad.addColorStop(0, '#E4E4E7');
  textGrad.addColorStop(Math.max(0.01, Math.min(0.99, shimmerPos - 0.12)), '#FAFAFA');
  textGrad.addColorStop(Math.max(0.02, Math.min(0.99, shimmerPos)), '#FFFFFF');
  textGrad.addColorStop(Math.max(0.03, Math.min(0.99, shimmerPos + 0.12)), '#D4D4D8');
  textGrad.addColorStop(1, '#A1A1AA');

  // Subtle offset glow pass behind title without expensive CPU blur
  ctx.fillStyle = hexToRgba(accent, 0.22);
  ctx.fillText(headline, cx, y + 426);
  ctx.fillStyle = textGrad;
  ctx.fillText(headline, cx, y + 422);

  // Crisp subtitle
  ctx.fillStyle = '#D4D4D8';
  ctx.font = '500 28px "Manrope", "DM Sans", sans-serif';
  ctx.fillText(subtitle, cx, y + 500);

  // 7. Live Countdown Module (Glass Slate + Animated Progress Rail)
  if (countdownMins > 0) {
    const startOrigin = source.settings.countdownResetAt ?? countdownStartMs;
    const elapsed = Math.max(0, timeMs - startOrigin);
    const cd = formatCountdownDisplay(countdownMins, elapsed);

    const boxW = 390;
    const boxH = 122;
    const bx = cx - boxW / 2;
    const by = y + 566;

    drawRoundedRect(ctx, bx, by, boxW, boxH, 18);
    ctx.fillStyle = 'rgba(13, 14, 19, 0.88)';
    ctx.fill();
    ctx.strokeStyle = hexToRgba(accent, 0.48);
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#A1A1AA';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText('GOING LIVE IN', cx, by + 30);

    ctx.fillStyle = '#FAFAFA';
    ctx.font = '700 54px "JetBrains Mono", monospace';
    ctx.fillText(cd.formatted, cx, by + 76);

    // Progress rail along bottom of countdown card
    const railX = bx + 28;
    const railY = by + boxH - 16;
    const railW = boxW - 56;
    drawRoundedRect(ctx, railX, railY, railW, 5, 3);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fill();
    const fillW = Math.max(8, railW * (1 - cd.progress));
    drawRoundedRect(ctx, railX, railY, fillW, 5, 3);
    ctx.fillStyle = accent;
    ctx.fill();
  }

  // 8. Live Audio Equalizer Ribbon
  if (showBars) {
    drawSpectrumRibbon(ctx, cx, y + h - 122, 760, 68, accent, tSec, audioPeak, 42);
  }

  // 9. Broadcast Frame
  drawBroadcastFrame(ctx, x, y, w, h, accent, 'PRE-SHOW · 2K60', 'STANDBY LIVE', social, tSec);
}

function renderBrbScene(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  source: SceneSource,
  tSec: number,
  audioPeak: number
) {
  const accent = source.settings.motionAccent || '#F59E0B';
  const headline = source.settings.text || 'BE RIGHT BACK';
  const subtitle = source.settings.subtitle || 'Quick intermission · Back in action momentarily';
  const social = source.settings.motionSocial || 'TRGVC.CLUB  ·  STAY TUNED  ·  LIVE STANDBY';
  const showGrid = source.settings.showGrid !== false;
  const showBars = source.settings.showAudioBars !== false;

  // 1. Deep Obsidian Metallic Backdrop
  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, '#09090C');
  bg.addColorStop(0.5, '#0F0E12');
  bg.addColorStop(1, '#120F0B');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // Diagonal architectural light beams sweeping gently
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const sweep = ((tSec * (0.08 + i * 0.03) + i * 0.35) % 1.4) - 0.2;
    const beamX = x + sweep * w;
    const beamGrad = ctx.createLinearGradient(beamX - 180, y, beamX + 180, y + h);
    beamGrad.addColorStop(0, 'rgba(0,0,0,0)');
    beamGrad.addColorStop(0.5, hexToRgba(accent, 0.065));
    beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(beamX - 80, y);
    ctx.lineTo(beamX + 160, y);
    ctx.lineTo(beamX - 120, y + h);
    ctx.lineTo(beamX - 360, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 2. Flowing Multi-Layer Kinetic Contour Wave Ribbons
  if (showGrid) {
    ctx.save();
    for (let layer = 0; layer < 5; layer++) {
      ctx.beginPath();
      const baseY = y + h * 0.54 + (layer - 2) * 36;
      const amp = 32 + layer * 10;
      const freq = 0.0024 + layer * 0.00045;
      const phase = tSec * (0.9 + layer * 0.22) + layer * 1.1;
      for (let px = 0; px <= w; px += 24) {
        const wy =
          baseY +
          Math.sin(px * freq + phase) * amp +
          Math.cos(px * freq * 1.7 - phase * 0.7) * (amp * 0.45);
        if (px === 0) ctx.moveTo(x + px, wy);
        else ctx.lineTo(x + px, wy);
      }
      ctx.strokeStyle =
        layer === 2 ? hexToRgba(accent, 0.42) : hexToRgba(accent, 0.14 + layer * 0.03);
      ctx.lineWidth = layer === 2 ? 2.8 : 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Drifting particles
  drawFloatingParticles(ctx, x, y, w, h, accent, tSec, 28, 'drift');

  // 4. Centerpiece Glass Architectural Panel
  const cx = x + w / 2;
  const cy = y + h * 0.48;
  const cardW = 1140;
  const cardH = 440;
  drawRoundedRect(ctx, cx - cardW / 2, cy - cardH / 2, cardW, cardH, 28);
  ctx.fillStyle = 'rgba(11, 11, 15, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Orbiting satellites + TRGVC crest at top of card
  const embY = cy - 118;
  drawTrgvcEmblem(ctx, cx, embY, 48, accent, tSec, 0.9);
  for (let s = 0; s < 2; s++) {
    const angle = tSec * 1.15 + s * Math.PI;
    const ox = cx + Math.cos(angle) * 96;
    const oy = embY + Math.sin(angle) * 24;
    ctx.beginPath();
    ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = s === 0 ? accent : '#FAFAFA';
    ctx.fill();
  }

  // Bold BRB headline
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FAFAFA';
  ctx.font = '800 94px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(headline, cx, cy + 10);

  // Subtitle
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 26px "Manrope", "DM Sans", sans-serif';
  ctx.fillText(subtitle, cx, cy + 84);

  // Animated smooth standby rail (indeterminate laser glider)
  const railW = 540;
  const railX = cx - railW / 2;
  const railY = cy + 142;
  drawRoundedRect(ctx, railX, railY, railW, 6, 3);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.fill();

  const gliderW = 150;
  const gliderProgress = (Math.sin(tSec * 1.8) + 1) / 2;
  const gliderX = railX + gliderProgress * (railW - gliderW);
  const gGrad = ctx.createLinearGradient(gliderX, railY, gliderX + gliderW, railY);
  gGrad.addColorStop(0, hexToRgba(accent, 0));
  gGrad.addColorStop(0.5, accent);
  gGrad.addColorStop(1, hexToRgba(accent, 0));
  ctx.fillStyle = gGrad;
  drawRoundedRect(ctx, gliderX, railY, gliderW, 6, 3);
  ctx.fill();

  // Live Studio Time readout below card
  const clockStr = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  ctx.fillStyle = '#E4E4E7';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(`LOCAL STUDIO TIME · ${clockStr}`, cx, cy + cardH / 2 + 48);

  if (showBars) {
    drawSpectrumRibbon(ctx, cx, y + h - 118, 620, 48, accent, tSec, audioPeak * 0.85, 34);
  }

  drawBroadcastFrame(ctx, x, y, w, h, accent, 'INTERMISSION · BRB', 'STREAM PAUSED', social, tSec);
}

function renderStreamEnding(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  source: SceneSource,
  tSec: number,
  audioPeak: number
) {
  const accent = source.settings.motionAccent || '#3B82F6';
  const headline = source.settings.text || 'THANKS FOR WATCHING';
  const subtitle = source.settings.subtitle || 'Stream Ending · Follow for next 2K60 live session';
  const social = source.settings.motionSocial || 'TRGVC.CLUB  ·  @TRGVC  ·  SEE YOU NEXT STREAM';
  const showGrid = source.settings.showGrid !== false;
  const showBars = source.settings.showAudioBars !== false;

  // 1. Deep Sapphire-Obsidian Night Sky Gradient
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, '#06080E');
  bg.addColorStop(0.6, '#0A0D16');
  bg.addColorStop(1, '#0F1524');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // 2. Ascending Cinema Aurora Light Curtains (single shared vertical gradient for fast compositing)
  if (showGrid) {
    const auroraGrad = ctx.createLinearGradient(0, y + h, 0, y + h * 0.14);
    auroraGrad.addColorStop(0, hexToRgba(accent, 0.17));
    auroraGrad.addColorStop(0.5, hexToRgba(accent, 0.05));
    auroraGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = auroraGrad;
    for (let i = 0; i < 4; i++) {
      const cxBeam = x + w * (0.2 + i * 0.2) + Math.sin(tSec * 0.45 + i * 1.7) * 85;
      const beamW = 220 + (i % 2) * 70;
      ctx.fillRect(cxBeam - beamW / 2, y + h * 0.14, beamW, h * 0.86);
    }
  }

  // 3. Expanding Concentric Ripple Rings from center
  const cx = x + w / 2;
  const cy = y + h * 0.44;
  ctx.save();
  for (let r = 0; r < 3; r++) {
    const p = (tSec * 0.22 + r * 0.33) % 1;
    const rad = 95 + p * 440;
    const alpha = (1 - p) * 0.28;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(accent, alpha);
    ctx.lineWidth = 2 * (1 - p) + 0.5;
    ctx.stroke();
  }
  ctx.restore();

  // 4. Gently rising starlight bokeh particles
  drawFloatingParticles(ctx, x, y, w, h, accent, tSec, 24, 'up');

  // 5. TRGVC Crest
  drawTrgvcEmblem(ctx, cx, y + 286, 58, accent, tSec, 0.85);

  // 6. Cinematic Outro Lockup
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = hexToRgba(accent, 0.95);
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('BROADCAST CONCLUDING', cx, y + 394);

  ctx.fillStyle = hexToRgba(accent, 0.22);
  ctx.font = '800 88px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(headline, cx, y + 478);
  ctx.fillStyle = '#FAFAFA';
  ctx.fillText(headline, cx, y + 474);

  // Accent divider rule
  const ruleGrad = ctx.createLinearGradient(cx - 260, 0, cx + 260, 0);
  ruleGrad.addColorStop(0, 'rgba(255,255,255,0)');
  ruleGrad.addColorStop(0.5, accent);
  ruleGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = ruleGrad;
  ctx.fillRect(cx - 260, y + 538, 520, 2);

  ctx.fillStyle = '#D4D4D8';
  ctx.font = '500 28px "Manrope", "DM Sans", sans-serif';
  ctx.fillText(subtitle, cx, y + 594);

  // Subtle closing social/highlight cards strip
  const highlights = [
    { k: 'ECOSYSTEM', v: 'TRGVC' },
    { k: 'CAPTURE ENGINE', v: 'KEXO 2K60' },
    { k: 'VOD ARCHIVE', v: 'SAVED LOCALLY' },
  ];
  highlights.forEach((item, idx) => {
    const cw = 260;
    const gap = 24;
    const totalW = highlights.length * cw + (highlights.length - 1) * gap;
    const hx = cx - totalW / 2 + idx * (cw + gap);
    const hy = y + 662;
    drawRoundedRect(ctx, hx, hy, cw, 82, 14);
    ctx.fillStyle = 'rgba(14, 16, 24, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#71717A';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.fillText(item.k, hx + cw / 2, hy + 28);
    ctx.fillStyle = '#FAFAFA';
    ctx.font = '600 20px "Outfit", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(item.v, hx + cw / 2, hy + 56);
  });

  if (showBars) {
    drawSpectrumRibbon(ctx, cx, y + h - 118, 680, 44, accent, tSec, audioPeak * 0.6, 38);
  }

  drawBroadcastFrame(ctx, x, y, w, h, accent, 'OUTRO · SIGNING OFF', 'END OF STREAM', social, tSec);
}

function renderJustChatting(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  source: SceneSource,
  tSec: number
) {
  const accent = source.settings.motionAccent || '#10B981';
  const headline = source.settings.text || 'LIVE LOUNGE';
  const subtitle = source.settings.subtitle || 'Just Chatting · Q&A & Post-Match Breakdown';
  const social = source.settings.motionSocial || 'TRGVC.CLUB  ·  @TRGVC';
  const showGrid = source.settings.showGrid !== false;

  // 1. Clean Obsidian Matte Backdrop
  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, '#08090C');
  bg.addColorStop(1, '#101218');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // Subtle corner atmospheric glow
  const g1 = ctx.createRadialGradient(x + w * 0.85, y + h * 0.2, 10, x + w * 0.85, y + h * 0.2, 560);
  g1.addColorStop(0, hexToRgba(accent, 0.16));
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(x, y, w, h);

  // Subtle slow-drifting architectural dot/grid matrix
  if (showGrid) {
    ctx.save();
    const spacing = 64;
    const driftX = (tSec * 10) % spacing;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    for (let gx = x - spacing; gx < x + w + spacing; gx += spacing) {
      for (let gy = y; gy < y + h; gy += spacing) {
        ctx.fillRect(gx + driftX, gy, 2, 2);
      }
    }
    ctx.restore();
  }

  drawFloatingParticles(ctx, x, y, w, h, accent, tSec, 20, 'drift');

  // Right-side TRGVC Lounge Info Card (sits neatly beside the 1180x740 camera frame!)
  const panelX = x + 1336;
  const panelY = y + 128;
  const panelW = 472;
  const panelH = 486;
  drawRoundedRect(ctx, panelX, panelY, panelW, panelH, 22);
  ctx.fillStyle = 'rgba(13, 14, 19, 0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawTrgvcEmblem(ctx, panelX + 78, panelY + 86, 36, accent, tSec, 0.85);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('TRGVC BROADCAST', panelX + 136, panelY + 70);

  ctx.fillStyle = '#FAFAFA';
  ctx.font = '700 34px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(headline, panelX + 136, panelY + 106);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(panelX + 32, panelY + 162, panelW - 64, 1.5);

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 20px "Manrope", "DM Sans", sans-serif';
  // Simple two-line wrap for subtitle inside panel
  const words = subtitle.split(' ');
  let line = '';
  let lineY = panelY + 208;
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > panelW - 68 && line) {
      ctx.fillText(line, panelX + 34, lineY);
      line = word;
      lineY += 32;
    } else {
      line = testLine;
    }
  }
  if (line) ctx.fillText(line, panelX + 34, lineY);

  // Live Studio Clock inside lobby panel
  const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  ctx.fillStyle = '#71717A';
  ctx.font = '500 14px "JetBrains Mono", monospace';
  ctx.fillText('LIVE STUDIO CLOCK', panelX + 34, panelY + 370);
  ctx.fillStyle = '#FAFAFA';
  ctx.font = '700 38px "JetBrains Mono", monospace';
  ctx.fillText(nowStr, panelX + 34, panelY + 414);

  // Bottom ticker strip beneath camera
  const barY = y + 904;
  drawRoundedRect(ctx, x + 112, barY, 1696, 76, 16);
  ctx.fillStyle = 'rgba(13, 14, 19, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.fillRect(x + 138, barY + 26, 8, 24);
  ctx.fillStyle = '#FAFAFA';
  ctx.font = '600 22px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TRGVC LIVE LOUNGE', x + 162, barY + 38);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText(social, x + 1776, barY + 38);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

export function drawTrgvcMotionSource(
  ctx: CanvasRenderingContext2D,
  source: SceneSource,
  timeMs: number,
  audioPeak: number,
  countdownStartMs: number
) {
  const { x, y, width: w, height: h } = source.transform;
  const variant: TrgvcMotionVariant = source.settings.motionVariant || 'starting-soon';
  const speed = Math.max(0.25, Math.min(2.5, source.settings.motionSpeed ?? 1));
  const tSec = (timeMs / 1000) * speed;

  switch (variant) {
    case 'starting-soon':
      renderStartingSoon(ctx, x, y, w, h, source, tSec, timeMs, countdownStartMs, audioPeak);
      break;
    case 'brb':
      renderBrbScene(ctx, x, y, w, h, source, tSec, audioPeak);
      break;
    case 'stream-ending':
      renderStreamEnding(ctx, x, y, w, h, source, tSec, audioPeak);
      break;
    case 'just-chatting':
      renderJustChatting(ctx, x, y, w, h, source, tSec);
      break;
  }
}
