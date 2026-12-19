import {
  SoundboardPad,
  SoundboardSynthPreset,
  StreamAlertEvent,
  StreamAlertKind,
  VirtualBgMode,
} from '../types/studio';

export const AUDIO_SPIKE_COOLDOWN_MS = 12_000;
export const SQUAD_CLIP_MAX_POSTER_CHARS = 65_000;

export interface AudioSpikeCheckInput {
  enabled: boolean;
  isRecording: boolean;
  isPaused: boolean;
  micPeak: number; // 0..1
  threshold: number; // 0.35..0.95
  nowMs: number;
  lastTriggeredMs: number;
  cooldownMs?: number;
}

/**
 * Pure check deciding whether a live microphone peak should automatically stamp a
 * timestamped Hype Highlight chapter marker without spamming.
 */
export function shouldTriggerAudioSpikeHighlight(input: AudioSpikeCheckInput): boolean {
  if (!input.enabled || !input.isRecording || input.isPaused) return false;
  if (!Number.isFinite(input.micPeak) || input.micPeak <= 0) return false;
  const clampedThreshold = Math.min(0.98, Math.max(0.35, input.threshold));
  if (input.micPeak < clampedThreshold) return false;
  const cooldown = Math.max(2000, input.cooldownMs ?? AUDIO_SPIKE_COOLDOWN_MS);
  if (input.lastTriggeredMs > 0 && input.nowMs - input.lastTriggeredMs < cooldown) {
    return false;
  }
  return true;
}

export interface InstantReplayProgress {
  active: boolean;
  progress: number; // 0..1
  remainingSec: number;
  speedLabel: string;
}

/**
 * Computes playback progress and clean HUD labels for an On-Stream Instant Replay PiP frame.
 */
export function computeInstantReplayProgress(
  currentTimeSec: number,
  durationSec: number,
  playbackRate: number
): InstantReplayProgress {
  const safeDur = Math.max(0.5, Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 8);
  const safeCur = Math.max(0, Math.min(safeDur, Number.isFinite(currentTimeSec) ? currentTimeSec : 0));
  const rate = playbackRate <= 0.6 ? 0.5 : 1.0;
  const progress = Math.max(0, Math.min(1, safeCur / safeDur));
  const remainingSec = Math.max(0, (safeDur - safeCur) / rate);
  return {
    active: true,
    progress,
    remainingSec: Number(remainingSec.toFixed(1)),
    speedLabel: rate === 0.5 ? '0.5x SLOW-MO' : '1.0x LIVE',
  };
}

export const DEFAULT_SOUNDBOARD_PADS: SoundboardPad[] = [
  {
    id: 'sfx-airhorn',
    label: 'Hype Airhorn',
    hotkey: 'Shift+1',
    accent: '#E11D48',
    volume: 0.78,
    synthPreset: 'airhorn',
  },
  {
    id: 'sfx-clutch',
    label: 'Clutch Fanfare',
    hotkey: 'Shift+2',
    accent: '#10B981',
    volume: 0.8,
    synthPreset: 'clutch-fanfare',
  },
  {
    id: 'sfx-victory',
    label: 'Victory Chime',
    hotkey: 'Shift+3',
    accent: '#3B82F6',
    volume: 0.75,
    synthPreset: 'victory-chime',
  },
  {
    id: 'sfx-bassdrop',
    label: 'Dramatic Bass',
    hotkey: 'Shift+4',
    accent: '#8B5CF6',
    volume: 0.82,
    synthPreset: 'bass-drop',
  },
  {
    id: 'sfx-glitch',
    label: 'Glitch Stinger',
    hotkey: 'Shift+5',
    accent: '#F59E0B',
    volume: 0.72,
    synthPreset: 'glitch-stinger',
  },
  {
    id: 'sfx-applause',
    label: 'Crowd Cheer',
    hotkey: 'Shift+6',
    accent: '#EC4899',
    volume: 0.76,
    synthPreset: 'crowd-cheer',
  },
];

export function createCustomSoundboardPad(
  label: string,
  audioDataUrl: string,
  existingCount: number
): SoundboardPad {
  const cleanLabel = label.replace(/\.[^.]+$/, '').trim().slice(0, 28) || `Custom SFX ${existingCount + 1}`;
  const slotNum = existingCount + 1;
  return {
    id: `sfx-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: cleanLabel,
    hotkey: slotNum <= 9 ? `Shift+${slotNum}` : '',
    accent: '#38BDF8',
    volume: 0.85,
    synthPreset: 'custom',
    customAudioUrl: audioDataUrl,
  };
}

export interface KeyEventLike {
  key: string;
  code?: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/**
 * Matches Shift+1..Shift+9 hotkeys reliably even when Shift transforms digit keys into !@#$%^&*(.
 */
export function matchSoundboardHotkey(
  event: KeyEventLike,
  pads: SoundboardPad[]
): SoundboardPad | null {
  if (!event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) {
    return null;
  }
  const shiftedSymbolMap: Record<string, string> = {
    '!': '1',
    '@': '2',
    '#': '3',
    '$': '4',
    '%': '5',
    '^': '6',
    '&': '7',
    '*': '8',
    '(': '9',
  };
  let digit = '';
  if (event.code && /^Digit[1-9]$/.test(event.code)) {
    digit = event.code.slice(5);
  } else if (/^[1-9]$/.test(event.key)) {
    digit = event.key;
  } else if (shiftedSymbolMap[event.key]) {
    digit = shiftedSymbolMap[event.key];
  }
  if (!digit) return null;
  const target = `Shift+${digit}`;
  return pads.find((p) => p.hotkey.toLowerCase() === target.toLowerCase()) ?? null;
}

export interface StreamAlertTemplate {
  kind: StreamAlertKind;
  label: string;
  defaultHeadline: string;
  defaultSubtext: string;
  accent: string;
  badgeText: string;
  defaultSynth: SoundboardSynthPreset;
}

export const STREAM_ALERT_TEMPLATES: StreamAlertTemplate[] = [
  {
    kind: 'follower',
    label: 'New Follower',
    defaultHeadline: 'NEW FOLLOWER',
    defaultSubtext: 'NovaStrike99 just joined the squad!',
    accent: '#3B82F6',
    badgeText: 'FOLLOW',
    defaultSynth: 'victory-chime',
  },
  {
    kind: 'subscriber',
    label: 'New Subscriber',
    defaultHeadline: 'TIER 1 SUBSCRIBER',
    defaultSubtext: 'VexShadow subscribed for 6 months!',
    accent: '#E11D48',
    badgeText: 'SUB',
    defaultSynth: 'clutch-fanfare',
  },
  {
    kind: 'donation',
    label: 'Donation / Tip',
    defaultHeadline: '$25.00 SUPER TIP',
    defaultSubtext: 'Kairo: "Insane clutch on match point!"',
    accent: '#10B981',
    badgeText: 'TIP',
    defaultSynth: 'crowd-cheer',
  },
  {
    kind: 'raid',
    label: 'Incoming Raid',
    defaultHeadline: 'INCOMING RAID · 142 VIEWERS',
    defaultSubtext: 'TRGVC_Live brought the whole party!',
    accent: '#8B5CF6',
    badgeText: 'RAID',
    defaultSynth: 'airhorn',
  },
  {
    kind: 'clutch',
    label: 'Clutch / Highlight',
    defaultHeadline: 'CLUTCH MOMENT DETECTED',
    defaultSubtext: 'Auto-marked highlight on timeline!',
    accent: '#F59E0B',
    badgeText: 'HYPE',
    defaultSynth: 'bass-drop',
  },
];

export function createStreamAlertEvent(
  kind: StreamAlertKind,
  headline?: string,
  subtext?: string,
  accent?: string,
  durationMs = 4600,
  nowMs = Date.now()
): StreamAlertEvent {
  const tpl = STREAM_ALERT_TEMPLATES.find((t) => t.kind === kind) ?? STREAM_ALERT_TEMPLATES[0];
  return {
    id: `alert-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    kind: tpl.kind,
    badgeText: tpl.badgeText,
    headline: (headline ?? '').trim().slice(0, 48) || tpl.defaultHeadline,
    subtext: (subtext ?? '').trim().slice(0, 84) || tpl.defaultSubtext,
    accent: accent || tpl.accent,
    createdAtMs: nowMs,
    durationMs: Math.max(2200, Math.min(10_000, durationMs)),
  };
}

export interface AlertBannerAnimation {
  visible: boolean;
  alpha: number; // 0..1
  slideOffsetY: number; // px offset above final resting position
  progress: number; // 0..1 elapsed
}

/**
 * Pure ease-out slide-in / hold / ease-in slide-out animation math for live canvas stream alerts.
 */
export function computeAlertBannerProgress(
  alert: StreamAlertEvent | null,
  nowMs: number
): AlertBannerAnimation {
  if (!alert) {
    return { visible: false, alpha: 0, slideOffsetY: -80, progress: 1 };
  }
  const elapsed = nowMs - alert.createdAtMs;
  if (elapsed < 0 || elapsed >= alert.durationMs) {
    return { visible: false, alpha: 0, slideOffsetY: -80, progress: 1 };
  }
  const enterMs = 360;
  const exitMs = 420;
  const progress = Math.max(0, Math.min(1, elapsed / alert.durationMs));

  if (elapsed < enterMs) {
    const t = elapsed / enterMs;
    const easeOut = 1 - Math.pow(1 - t, 3);
    return {
      visible: true,
      alpha: easeOut,
      slideOffsetY: Math.round(-72 * (1 - easeOut)),
      progress,
    };
  }
  if (elapsed > alert.durationMs - exitMs) {
    const t = (alert.durationMs - elapsed) / exitMs;
    const easeIn = Math.max(0, Math.min(1, t * t));
    return {
      visible: true,
      alpha: easeIn,
      slideOffsetY: Math.round(-56 * (1 - easeIn)),
      progress,
    };
  }
  return {
    visible: true,
    alpha: 1,
    slideOffsetY: 0,
    progress,
  };
}

export interface VirtualCamFraming {
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  portraitCenterX: number;
  portraitCenterY: number;
  portraitRx: number;
  portraitRy: number;
  blurPx: number;
  featherRatio: number;
  mode: VirtualBgMode;
}

/**
 * Computes zero-green-screen Virtual Camera portrait framing and soft feathered ellipse radii
 * for blur, spotlight, or studio color-backdrop cutout modes.
 */
export function computeVirtualCamFraming(
  x: number,
  y: number,
  w: number,
  h: number,
  options: {
    mode?: VirtualBgMode;
    blurPx?: number;
    featherPct?: number;
    autoFaceCenter?: boolean;
  }
): VirtualCamFraming {
  const mode: VirtualBgMode = options.mode || 'off';
  const blurPx = Math.max(2, Math.min(24, Number(options.blurPx ?? 12)));
  const featherRatio = Math.max(0.1, Math.min(0.65, Number(options.featherPct ?? 28) / 100));

  // Auto face-center applies a clean 1.18x studio zoom shifted slightly upward for balanced headroom
  const zoom = options.autoFaceCenter ? 1.18 : 1.0;
  const drawW = w * zoom;
  const drawH = h * zoom;
  const drawX = x - (drawW - w) / 2;
  const drawY = y - (drawH - h) * (options.autoFaceCenter ? 0.34 : 0.5);

  return {
    drawX,
    drawY,
    drawW,
    drawH,
    portraitCenterX: x + w * 0.5,
    portraitCenterY: y + h * 0.54,
    portraitRx: w * 0.34,
    portraitRy: h * 0.44,
    blurPx,
    featherRatio,
    mode,
  };
}

export interface SquadClipSanitizeInput {
  authorUid: string;
  authorName: string;
  authorTag: string;
  title: string;
  gameName: string;
  durationSec: number;
  aspect: '16:9' | '9:16';
  resolution: string;
  posterDataUrl?: string;
  shareUrl?: string;
}

export interface SanitizedSquadClipPayload {
  authorUid: string;
  authorName: string;
  authorTag: string;
  title: string;
  gameName: string;
  durationSec: number;
  aspect: '16:9' | '9:16';
  resolution: string;
  posterDataUrl: string;
  shareUrl: string;
  likesCount: number;
  visibility: 'squad';
}

/**
 * Validates and sanitizes a Squad Clip Vault document strictly matching
 * `firebase-blueprint.json` and `firestore.rules` (never exceeds 65 KB poster budget).
 */
export function sanitizeSquadClipInput(
  input: SquadClipSanitizeInput
): { ok: true; payload: SanitizedSquadClipPayload } | { ok: false; error: string } {
  const authorUid = (input.authorUid || '').trim();
  if (!authorUid || authorUid.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(authorUid)) {
    return { ok: false, error: 'Sign in with a verified account to share clips with your squad.' };
  }

  const authorName = (input.authorName || 'Creator').trim().slice(0, 40) || 'Creator';
  const authorTag = (input.authorTag || 'kexo#0001').trim().slice(0, 40) || 'kexo#0001';
  const title = (input.title || '').trim().slice(0, 80);
  if (!title) {
    return { ok: false, error: 'Clip title cannot be empty.' };
  }
  const gameName = (input.gameName || 'Gameplay').trim().slice(0, 60) || 'Gameplay';
  const durationSec = Math.max(1, Math.min(86_400, Math.round(Number(input.durationSec) || 1)));
  const aspect: '16:9' | '9:16' = input.aspect === '9:16' ? '9:16' : '16:9';
  const resolution = (input.resolution || (aspect === '9:16' ? '720x1280' : '1920x1080'))
    .trim()
    .slice(0, 24);

  let posterDataUrl = (input.posterDataUrl || '').trim();
  if (posterDataUrl) {
    const validImgPrefix =
      posterDataUrl.startsWith('data:image/jpeg;base64,') ||
      posterDataUrl.startsWith('data:image/webp;base64,') ||
      posterDataUrl.startsWith('data:image/png;base64,');
    if (!validImgPrefix || posterDataUrl.length > SQUAD_CLIP_MAX_POSTER_CHARS) {
      posterDataUrl = '';
    }
  }

  let shareUrl = (input.shareUrl || '').trim().slice(0, 300);
  if (shareUrl && !/^https:\/\/.+/i.test(shareUrl)) {
    shareUrl = '';
  }

  return {
    ok: true,
    payload: {
      authorUid,
      authorName,
      authorTag,
      title,
      gameName,
      durationSec,
      aspect,
      resolution,
      posterDataUrl,
      shareUrl,
      likesCount: 0,
      visibility: 'squad',
    },
  };
}
