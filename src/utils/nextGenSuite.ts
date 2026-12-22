import type { RecordingChapter, RecordingItem } from '../types/studio';

/* =========================================================================
 * 1. 1-CLICK BUILT-IN FFMPEG ENGINE INSTALLER (SECURITY-ALLOWLISTED)
 * ========================================================================= */

export const ALLOWED_FFMPEG_DOWNLOAD_HOSTS = [
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'www.gyan.dev',
  'evermeet.cx',
  'johnvansickle.com',
] as const;

export interface FfmpegInstallSpec {
  platform: 'win32' | 'darwin' | 'linux';
  downloadUrl: string;
  archiveKind: 'zip' | 'tar.xz';
  binaryName: 'ffmpeg.exe' | 'ffmpeg';
  estimatedSizeMb: number;
  sourceLabel: string;
}

export function resolveFfmpegInstallSpec(platform: string): FfmpegInstallSpec {
  if (platform === 'darwin') {
    return {
      platform: 'darwin',
      downloadUrl: 'https://evermeet.cx/ffmpeg/getrelease/zip',
      archiveKind: 'zip',
      binaryName: 'ffmpeg',
      estimatedSizeMb: 42,
      sourceLabel: 'evermeet.cx Verified macOS Static FFmpeg',
    };
  }
  if (platform === 'linux') {
    return {
      platform: 'linux',
      downloadUrl: 'https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz',
      archiveKind: 'tar.xz',
      binaryName: 'ffmpeg',
      estimatedSizeMb: 44,
      sourceLabel: 'johnvansickle.com Verified Linux Static FFmpeg',
    };
  }
  return {
    platform: 'win32',
    downloadUrl: 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip',
    archiveKind: 'zip',
    binaryName: 'ffmpeg.exe',
    estimatedSizeMb: 86,
    sourceLabel: 'Gyan.dev Verified Windows Essentials FFmpeg (NVENC/AMF/QSV/AV1)',
  };
}

export function isAllowedFfmpegDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (ALLOWED_FFMPEG_DOWNLOAD_HOSTS as readonly string[]).includes(host);
  } catch {
    return false;
  }
}

/* =========================================================================
 * 2. AUTO-CLIPPER FOR KILLS, CLUTCHES & MATCH EVENTS
 * ========================================================================= */

export type MatchEventKind = 'kill' | 'clutch' | 'victory' | 'death' | 'hype';

export interface MatchEventSpec {
  kind: MatchEventKind;
  label: string;
  tag: string;
  color: string;
  preRollSec: number;
  postRollSec: number;
}

export const MATCH_EVENT_SPECS: Record<MatchEventKind, MatchEventSpec> = {
  kill: {
    kind: 'kill',
    label: 'Kill / Elim',
    tag: '[KILL]',
    color: '#EF4444',
    preRollSec: 12,
    postRollSec: 5,
  },
  clutch: {
    kind: 'clutch',
    label: 'Clutch Play',
    tag: '[CLUTCH]',
    color: '#F59E0B',
    preRollSec: 20,
    postRollSec: 8,
  },
  victory: {
    kind: 'victory',
    label: 'Victory / Win',
    tag: '[VICTORY]',
    color: '#10B981',
    preRollSec: 15,
    postRollSec: 10,
  },
  death: {
    kind: 'death',
    label: 'Death / Fail',
    tag: '[DEATH]',
    color: '#A855F7',
    preRollSec: 8,
    postRollSec: 4,
  },
  hype: {
    kind: 'hype',
    label: 'Hype Spike',
    tag: '[HYPE]',
    color: '#38BDF8',
    preRollSec: 12,
    postRollSec: 6,
  },
};

export function createMatchEventMarker(
  kind: MatchEventKind,
  timeSec: number,
  customNote?: string
): RecordingChapter {
  const spec = MATCH_EVENT_SPECS[kind] || MATCH_EVENT_SPECS.hype;
  const cleanNote = (customNote || '').trim().slice(0, 48);
  return {
    timeSec: Math.max(0, Math.round(timeSec)),
    label: cleanNote ? `${spec.tag} ${cleanNote}` : `${spec.tag} ${spec.label}`,
    eventKind: kind,
  };
}

export function detectMatchEventKind(chapter: RecordingChapter): MatchEventKind | null {
  if (chapter.eventKind) return chapter.eventKind;
  const upper = (chapter.label || '').toUpperCase();
  if (upper.includes('[KILL]') || upper.includes('KILL')) return 'kill';
  if (upper.includes('[CLUTCH]') || upper.includes('CLUTCH')) return 'clutch';
  if (upper.includes('[VICTORY]') || upper.includes('VICTORY') || upper.includes('WIN')) return 'victory';
  if (upper.includes('[DEATH]') || upper.includes('DEATH')) return 'death';
  if (upper.includes('[HYPE]') || upper.includes('HYPE') || upper.includes('HIGHLIGHT')) return 'hype';
  return null;
}

export interface AutoClipJob {
  id: string;
  title: string;
  eventKind: MatchEventKind;
  color: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  sourceMarkerTimeSec: number;
}

export function buildAutoClipQueue(
  chapters: RecordingChapter[],
  totalDurationSec: number
): AutoClipJob[] {
  const safeTotal = Math.max(2, Math.floor(totalDurationSec || 0));
  const rawJobs: AutoClipJob[] = [];

  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    const kind = detectMatchEventKind(ch);
    if (!kind) continue;
    const spec = MATCH_EVENT_SPECS[kind];
    const startSec = Math.max(0, Math.floor(ch.timeSec - spec.preRollSec));
    const endSec = Math.min(safeTotal, Math.ceil(ch.timeSec + spec.postRollSec));
    if (endSec - startSec < 2) continue;
    rawJobs.push({
      id: `clip-${kind}-${i}-${startSec}`,
      title: ch.label.replace(/^\[[A-Z]+\]\s*/, '') || spec.label,
      eventKind: kind,
      color: spec.color,
      startSec,
      endSec,
      durationSec: endSec - startSec,
      sourceMarkerTimeSec: ch.timeSec,
    });
  }

  rawJobs.sort((a, b) => a.startSec - b.startSec);

  // Merge overlapping rapid multi-kill windows within 3 seconds into one epic multi-kill clip
  const merged: AutoClipJob[] = [];
  for (const job of rawJobs) {
    const prev = merged[merged.length - 1];
    if (prev && job.startSec <= prev.endSec + 3) {
      prev.endSec = Math.max(prev.endSec, job.endSec);
      prev.durationSec = prev.endSec - prev.startSec;
      if (!prev.title.includes('Combo')) {
        prev.title = `${prev.title} + Combo`;
      }
      if (job.eventKind === 'clutch' || job.eventKind === 'victory') {
        prev.eventKind = job.eventKind;
        prev.color = job.color;
      }
    } else {
      merged.push({ ...job });
    }
  }
  return merged;
}

/* =========================================================================
 * 3. LIVE CONTROLLER & MOUSE/KEYBOARD INPUT OVERLAY
 * ========================================================================= */

export type InputOverlayMode = 'kbm' | 'gamepad' | 'both';
export type OverlayCorner = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';

export interface InputOverlayConfig {
  enabled: boolean;
  mode: InputOverlayMode;
  corner: OverlayCorner;
  accentColor: string;
  opacity: number; // 0.35..1
}

export const DEFAULT_INPUT_OVERLAY_CONFIG: InputOverlayConfig = {
  enabled: false,
  mode: 'both',
  corner: 'bottom-left',
  accentColor: '#E11D48',
  opacity: 0.9,
};

export interface LiveInputSnapshot {
  pressedKeys: string[];
  mouseButtons: number[]; // 0=LMB, 1=MMB, 2=RMB
  gamepadConnected: boolean;
  gamepadName: string;
  leftStick: { x: number; y: number };
  rightStick: { x: number; y: number };
  gamepadButtons: {
    a: boolean;
    b: boolean;
    x: boolean;
    y: boolean;
    lb: boolean;
    rb: boolean;
    lt: number; // 0..1
    rt: number; // 0..1
    up: boolean;
    down: boolean;
    left: boolean;
    right: boolean;
  };
}

export const EMPTY_LIVE_INPUT_SNAPSHOT: LiveInputSnapshot = {
  pressedKeys: [],
  mouseButtons: [],
  gamepadConnected: false,
  gamepadName: '',
  leftStick: { x: 0, y: 0 },
  rightStick: { x: 0, y: 0 },
  gamepadButtons: {
    a: false,
    b: false,
    x: false,
    y: false,
    lb: false,
    rb: false,
    lt: 0,
    rt: 0,
    up: false,
    down: false,
    left: false,
    right: false,
  },
};

export function applyAnalogDeadzone(value: number, deadzone = 0.12): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(-1, Math.min(1, value));
  return Math.abs(clamped) < deadzone ? 0 : clamped;
}

export function normalizeGamepadSnapshot(raw: {
  id?: string;
  axes?: readonly number[];
  buttons?: readonly { pressed?: boolean; value?: number }[];
} | null): Pick<LiveInputSnapshot, 'gamepadConnected' | 'gamepadName' | 'leftStick' | 'rightStick' | 'gamepadButtons'> {
  if (!raw) {
    return {
      gamepadConnected: false,
      gamepadName: '',
      leftStick: { x: 0, y: 0 },
      rightStick: { x: 0, y: 0 },
      gamepadButtons: { ...EMPTY_LIVE_INPUT_SNAPSHOT.gamepadButtons },
    };
  }
  const axes = raw.axes || [];
  const btn = (idx: number) => Boolean(raw.buttons?.[idx]?.pressed);
  const val = (idx: number) => Math.max(0, Math.min(1, Number(raw.buttons?.[idx]?.value ?? (btn(idx) ? 1 : 0))));
  return {
    gamepadConnected: true,
    gamepadName: (raw.id || 'Controller').slice(0, 36),
    leftStick: {
      x: applyAnalogDeadzone(axes[0] ?? 0),
      y: applyAnalogDeadzone(axes[1] ?? 0),
    },
    rightStick: {
      x: applyAnalogDeadzone(axes[2] ?? 0),
      y: applyAnalogDeadzone(axes[3] ?? 0),
    },
    gamepadButtons: {
      a: btn(0),
      b: btn(1),
      x: btn(2),
      y: btn(3),
      lb: btn(4),
      rb: btn(5),
      lt: val(6),
      rt: val(7),
      up: btn(12),
      down: btn(13),
      left: btn(14),
      right: btn(15),
    },
  };
}

/* =========================================================================
 * 4. LIVE HARDWARE TELEMETRY & FRAME-TIME GRAPH
 * ========================================================================= */

export interface HardwareTelemetryConfig {
  enabled: boolean;
  showInPrivateHud: boolean;
  showOnStreamCanvas: boolean;
  showFrameTimeGraph: boolean;
  corner: OverlayCorner;
}

export const DEFAULT_HARDWARE_TELEMETRY_CONFIG: HardwareTelemetryConfig = {
  enabled: false,
  showInPrivateHud: true,
  showOnStreamCanvas: false,
  showFrameTimeGraph: true,
  corner: 'top-right',
};

export interface HardwareTelemetrySnapshot {
  cpuLoadPct: number;
  ramUsedGb: number;
  ramTotalGb: number;
  gpuName: string;
  gpuLoadPct: number | null;
  gpuTempC: number | null;
  vramUsedMb: number | null;
  vramTotalMb: number | null;
  frameTimesMs: number[];
  avgFrameMs: number;
  p99FrameMs: number;
  source: 'desktop' | 'browser';
}

export function pushFrameTimeSample(
  history: number[],
  deltaMs: number,
  maxSamples = 48
): number[] {
  const safe = Math.max(1, Math.min(200, Number.isFinite(deltaMs) ? deltaMs : 16.67));
  const next = [...history, Number(safe.toFixed(1))];
  return next.length > maxSamples ? next.slice(next.length - maxSamples) : next;
}

export function computeFrameTimeStats(samples: number[]): {
  avgFrameMs: number;
  p99FrameMs: number;
  stutterCount: number;
} {
  if (!samples || samples.length === 0) {
    return { avgFrameMs: 16.7, p99FrameMs: 16.7, stutterCount: 0 };
  }
  const sum = samples.reduce((acc, v) => acc + v, 0);
  const avgFrameMs = Number((sum / samples.length).toFixed(1));
  const sorted = [...samples].sort((a, b) => a - b);
  const p99Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99));
  const p99FrameMs = Number(sorted[p99Idx].toFixed(1));
  const stutterCount = samples.filter((v) => v > Math.max(33.4, avgFrameMs * 1.8)).length;
  return { avgFrameMs, p99FrameMs, stutterCount };
}

export function formatHardwareTelemetryLine(snap: HardwareTelemetrySnapshot): string {
  const parts: string[] = [];
  if (snap.gpuLoadPct !== null) {
    parts.push(`GPU ${Math.round(snap.gpuLoadPct)}%${snap.gpuTempC !== null ? ` ${Math.round(snap.gpuTempC)}°C` : ''}`);
  }
  parts.push(`CPU ${Math.round(snap.cpuLoadPct)}%`);
  if (snap.ramTotalGb > 0) {
    parts.push(`RAM ${snap.ramUsedGb.toFixed(1)}/${Math.round(snap.ramTotalGb)}GB`);
  }
  parts.push(`${snap.avgFrameMs.toFixed(1)}ms`);
  return parts.join(' · ');
}

/* =========================================================================
 * 5. 1-CLICK YOUTUBE / TIKTOK THUMBNAIL STUDIO
 * ========================================================================= */

export type ThumbnailAspect = '16:9' | '9:16';
export type ThumbnailStyleId = 'esports-red' | 'neon-cyber' | 'gold-victory' | 'clean-pro';

export interface ThumbnailStylePreset {
  id: ThumbnailStyleId;
  label: string;
  accent: string;
  badgeBg: string;
  headlineColor: string;
  vignetteStrength: number;
}

export const THUMBNAIL_STYLE_PRESETS: ThumbnailStylePreset[] = [
  {
    id: 'esports-red',
    label: 'Esports Crimson',
    accent: '#E11D48',
    badgeBg: '#E11D48',
    headlineColor: '#FFFFFF',
    vignetteStrength: 0.65,
  },
  {
    id: 'gold-victory',
    label: 'Victory Gold',
    accent: '#F59E0B',
    badgeBg: '#D97706',
    headlineColor: '#FEF08A',
    vignetteStrength: 0.58,
  },
  {
    id: 'neon-cyber',
    label: 'Cyber Cyan',
    accent: '#06B6D4',
    badgeBg: '#0891B2',
    headlineColor: '#ECFEFF',
    vignetteStrength: 0.62,
  },
  {
    id: 'clean-pro',
    label: 'Minimal Pro',
    accent: '#FAFAFA',
    badgeBg: '#18181B',
    headlineColor: '#FAFAFA',
    vignetteStrength: 0.45,
  },
];

export function resolveThumbnailDimensions(aspect: ThumbnailAspect): {
  width: number;
  height: number;
} {
  return aspect === '9:16' ? { width: 1080, height: 1920 } : { width: 1280, height: 720 };
}

export function buildThumbnailFilename(title: string, aspect: ThumbnailAspect): string {
  const safe = (title || 'Kexo_Thumbnail')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const tag = aspect === '9:16' ? 'ShortCover' : 'YouTubeThumb';
  return `${safe || 'Kexo'}_${tag}.png`;
}

/* =========================================================================
 * 6. SMART SSD QUOTA & AUTO-CLEANUP MANAGER
 * ========================================================================= */

export interface DiskQuotaConfig {
  enabled: boolean;
  maxBudgetGb: number; // 10..2000 GB
  protectStarred: boolean;
  protectClips: boolean;
  autoRunAfterRecord: boolean;
}

export const DEFAULT_DISK_QUOTA_CONFIG: DiskQuotaConfig = {
  enabled: false,
  maxBudgetGb: 150,
  protectStarred: true,
  protectClips: true,
  autoRunAfterRecord: true,
};

export interface DiskCleanupPlan {
  totalBytes: number;
  budgetBytes: number;
  overBudgetBytes: number;
  protectedCount: number;
  protectedBytes: number;
  toDeleteIds: string[];
  reclaimableBytes: number;
}

export function planDiskAutoCleanup(
  recordings: RecordingItem[],
  config: DiskQuotaConfig
): DiskCleanupPlan {
  const safeMaxGb = Math.max(5, Math.min(4000, Number(config.maxBudgetGb) || 150));
  const budgetBytes = Math.round(safeMaxGb * 1024 * 1024 * 1024);

  let totalBytes = 0;
  let protectedCount = 0;
  let protectedBytes = 0;
  const prunable: RecordingItem[] = [];

  for (const rec of recordings) {
    const size = Math.max(0, Number(rec.sizeBytes) || 0);
    totalBytes += size;
    const isStarProtected = Boolean(config.protectStarred && rec.starred);
    const isClipProtected = Boolean(
      config.protectClips && (rec.isClip || rec.kind === 'replay' || rec.kind === 'screenshot')
    );
    if (isStarProtected || isClipProtected) {
      protectedCount += 1;
      protectedBytes += size;
    } else {
      prunable.push(rec);
    }
  }

  const overBudgetBytes = Math.max(0, totalBytes - budgetBytes);
  if (overBudgetBytes <= 0) {
    return {
      totalBytes,
      budgetBytes,
      overBudgetBytes: 0,
      protectedCount,
      protectedBytes,
      toDeleteIds: [],
      reclaimableBytes: 0,
    };
  }

  // Recordings are ordered newest-first in state; prune oldest raw recordings first (reverse order)
  const oldestFirst = [...prunable].reverse();
  const toDeleteIds: string[] = [];
  let reclaimableBytes = 0;
  for (const candidate of oldestFirst) {
    if (reclaimableBytes >= overBudgetBytes) break;
    toDeleteIds.push(candidate.id);
    reclaimableBytes += Math.max(0, Number(candidate.sizeBytes) || 0);
  }

  return {
    totalBytes,
    budgetBytes,
    overBudgetBytes,
    protectedCount,
    protectedBytes,
    toDeleteIds,
    reclaimableBytes,
  };
}

/* =========================================================================
 * 7. MULTI-ACTION MACRO SEQUENCER
 * ========================================================================= */

export type MultiMacroStepAction =
  | 'switch-scene'
  | 'mute-mic'
  | 'unmute-mic'
  | 'toggle-mic'
  | 'start-timer'
  | 'save-replay'
  | 'drop-event'
  | 'play-sfx'
  | 'trigger-alert'
  | 'toggle-hud'
  | 'privacy-shield';

export interface MultiMacroStep {
  id: string;
  action: MultiMacroStepAction;
  targetValue?: string; // scene name/id, pad id, event kind, timer minutes, alert text
}

export interface MultiActionMacro {
  id: string;
  name: string;
  hotkey: string;
  accent: string;
  steps: MultiMacroStep[];
}

export const DEFAULT_MULTI_MACROS: MultiActionMacro[] = [
  {
    id: 'macro-clutch',
    name: 'Clutch Clip',
    hotkey: 'Ctrl+Alt+1',
    accent: '#F59E0B',
    steps: [
      { id: 'st-1', action: 'save-replay' },
      { id: 'st-2', action: 'drop-event', targetValue: 'clutch' },
      { id: 'st-3', action: 'play-sfx', targetValue: 'pad-airhorn' },
      { id: 'st-4', action: 'trigger-alert', targetValue: 'CLUTCH PLAY SAVED!' },
    ],
  },
  {
    id: 'macro-brb',
    name: 'BRB Mode',
    hotkey: 'Ctrl+Alt+2',
    accent: '#38BDF8',
    steps: [
      { id: 'st-5', action: 'switch-scene', targetValue: 'Be Right Back' },
      { id: 'st-6', action: 'mute-mic' },
      { id: 'st-7', action: 'start-timer', targetValue: '5' },
    ],
  },
  {
    id: 'macro-back',
    name: 'Back Live',
    hotkey: 'Ctrl+Alt+3',
    accent: '#10B981',
    steps: [
      { id: 'st-8', action: 'switch-scene', targetValue: 'Desktop + Webcam' },
      { id: 'st-9', action: 'unmute-mic' },
      { id: 'st-10', action: 'trigger-alert', targetValue: 'WE ARE BACK LIVE!' },
    ],
  },
  {
    id: 'macro-victory',
    name: 'GG Victory',
    hotkey: 'Ctrl+Alt+4',
    accent: '#E11D48',
    steps: [
      { id: 'st-11', action: 'drop-event', targetValue: 'victory' },
      { id: 'st-12', action: 'play-sfx', targetValue: 'pad-victory' },
      { id: 'st-13', action: 'trigger-alert', targetValue: 'VICTORY ROYALE · GG!' },
    ],
  },
];

export function describeMacroStep(step: MultiMacroStep): string {
  switch (step.action) {
    case 'switch-scene':
      return `Scene → ${step.targetValue || 'Next'}`;
    case 'mute-mic':
      return 'Mute Mic';
    case 'unmute-mic':
      return 'Unmute Mic';
    case 'toggle-mic':
      return 'Toggle Mic';
    case 'start-timer':
      return `Start ${step.targetValue || '5'}m Timer`;
    case 'save-replay':
      return 'Save Replay Clip';
    case 'drop-event':
      return `Mark ${(step.targetValue || 'hype').toUpperCase()}`;
    case 'play-sfx':
      return `Play SFX`;
    case 'trigger-alert':
      return `Alert: ${(step.targetValue || 'Live').slice(0, 18)}`;
    case 'toggle-hud':
      return 'Toggle HUD';
    case 'privacy-shield':
      return 'Privacy Shield';
  }
}

export function validateMultiMacro(macro: MultiActionMacro): boolean {
  return Boolean(
    macro &&
      macro.id.trim().length > 0 &&
      macro.name.trim().length > 0 &&
      Array.isArray(macro.steps) &&
      macro.steps.length > 0
  );
}
