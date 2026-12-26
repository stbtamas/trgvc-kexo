import {
  CaptionCue,
  CaptionStyleId,
  LiveCaptionsConfig,
  StreamWidgetsConfig,
  StudioState,
} from '../types/studio';

import {
  DEFAULT_STREAM_TICKER,
  DEFAULT_STREAM_TIMER,
} from './studioV26Features';

export type RemoteCommandType =
  | 'idle'
  | 'toggle_record'
  | 'toggle_pause'
  | 'save_replay'
  | 'instant_replay'
  | 'toggle_mic_mute'
  | 'toggle_privacy'
  | 'screenshot'
  | 'switch_scene'
  | 'play_sfx'
  | 'trigger_alert'
  | 'inc_win'
  | 'inc_kill'
  | 'inc_death'
  | 'toggle_timer'
  | 'reset_timer';

export interface RemoteDeckCommandMessage {
  type: 'command';
  sessionId: string;
  command: RemoteCommandType;
  arg: string;
  nonce: number;
}

export interface RemoteDeckStateSnapshot {
  isRecording: boolean;
  isPaused: boolean;
  micMuted: boolean;
  privacyShield: boolean;
  replayBufferActive: boolean;
  activeSceneId: string;
  activeSceneName: string;
  recordDurationSec: number;
  scenes: { id: string; name: string }[];
  soundPads: { id: string; label: string; accent: string }[];
  wins: number;
  kills: number;
  deaths: number;
  timerRunning?: boolean;
  timerRemainingSec?: number;
}

export const DEFAULT_LIVE_CAPTIONS: LiveCaptionsConfig = {
  enabled: false,
  style: 'cinematic',
  language: 'en-US',
  fontSize: 34,
  autoExportSrt: true,
};

export const DEFAULT_STREAM_WIDGETS: StreamWidgetsConfig = {
  goal: {
    enabled: false,
    label: 'Follower Goal',
    current: 84,
    target: 100,
    accent: '#E11D48',
  },
  poll: {
    enabled: false,
    question: 'Next Ranked Match Map?',
    accent: '#3B82F6',
    options: [
      { id: 'opt-1', label: 'Ascent', votes: 14 },
      { id: 'opt-2', label: 'Bind', votes: 9 },
      { id: 'opt-3', label: 'Split', votes: 6 },
    ],
  },
  counter: {
    enabled: false,
    label: 'Ranked Session',
    wins: 3,
    kills: 24,
    deaths: 8,
    accent: '#10B981',
  },
  ticker: {
    ...DEFAULT_STREAM_TICKER,
    items: DEFAULT_STREAM_TICKER.items.map((item) => ({ ...item })),
  },
  timer: {
    ...DEFAULT_STREAM_TIMER,
  },
};

/**
 * Formats seconds into standard SubRip (.srt) timestamp format `HH:MM:SS,mmm`.
 */
export function formatSrtTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Number.isFinite(totalSeconds) ? totalSeconds : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalWholeSec = Math.floor(totalMs / 1000);
  const secs = totalWholeSec % 60;
  const mins = Math.floor(totalWholeSec / 60) % 60;
  const hrs = Math.floor(totalWholeSec / 3600);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Converts recorded live caption cues into a clean, standards-compliant `.srt` subtitle file.
 */
export function buildSrtDocument(cues: CaptionCue[]): string {
  const cleaned = cues
    .map((c) => ({
      ...c,
      text: (c.text || '').replace(/\r?\n+/g, ' ').trim(),
      startSec: Math.max(0, Number.isFinite(c.startSec) ? c.startSec : 0),
      endSec: Math.max(0, Number.isFinite(c.endSec) ? c.endSec : 0),
    }))
    .filter((c) => c.text.length > 0);

  if (cleaned.length === 0) return '';

  return (
    cleaned
      .map((cue, idx) => {
        const end = Math.max(cue.startSec + 0.6, cue.endSec);
        return `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(end)}\n${cue.text}`;
      })
      .join('\n\n') + '\n'
  );
}

/**
 * Wraps live caption text cleanly into at most `maxLines` lines (tail-preserving for live speech).
 */
export function wrapCaptionLines(
  text: string,
  maxCharsPerLine = 46,
  maxLines = 2
): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(-Math.max(1, maxLines));
}

export function computeGoalProgress(
  current: number,
  target: number
): { pct: number; ratio: number; label: string } {
  const safeTarget = Math.max(1, Math.round(Number(target) || 1));
  const safeCurrent = Math.max(0, Math.round(Number(current) || 0));
  const ratio = Math.min(1, safeCurrent / safeTarget);
  const pct = Math.round(ratio * 100);
  return {
    pct,
    ratio,
    label: `${safeCurrent} / ${safeTarget} (${pct}%)`,
  };
}

export function computePollBreakdown(
  options: { id: string; label: string; votes: number }[]
): { id: string; label: string; votes: number; pct: number; isLeader: boolean }[] {
  const safeOpts = options.map((o) => ({
    ...o,
    votes: Math.max(0, Math.round(Number(o.votes) || 0)),
  }));
  const total = safeOpts.reduce((acc, o) => acc + o.votes, 0);
  const maxVotes = safeOpts.reduce((m, o) => Math.max(m, o.votes), 0);
  return safeOpts.map((o) => ({
    ...o,
    pct: total > 0 ? Math.round((o.votes / total) * 100) : 0,
    isLeader: total > 0 && o.votes === maxVotes,
  }));
}

export function computeKdRatio(kills: number, deaths: number): string {
  const k = Math.max(0, Math.round(Number(kills) || 0));
  const d = Math.max(0, Math.round(Number(deaths) || 0));
  if (d === 0) return k.toFixed(2);
  return (k / d).toFixed(2);
}

export function generateRemoteSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36).slice(-4);
  return `kexo_${time}${rand}`;
}

export function buildRemoteDeckUrl(
  origin: string,
  sessionId: string,
  uid?: string | null
): string {
  const base = (origin || 'https://kexo.trgvc.club').replace(/\/+$/, '');
  const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, '') || 'kexo_local';
  const params = new URLSearchParams({ remote: '1', session: safeSession });
  if (uid && /^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    params.set('uid', uid);
  }
  return `${base}/?${params.toString()}`;
}

export function parseRemoteRouteParams(search: string): {
  isRemote: boolean;
  sessionId: string;
  uid: string | null;
} {
  const params = new URLSearchParams(search || '');
  const isRemote = params.get('remote') === '1';
  const rawSession = (params.get('session') || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const rawUid = (params.get('uid') || '').trim();
  const uid = rawUid && /^[a-zA-Z0-9_-]{1,128}$/.test(rawUid) ? rawUid : null;
  return {
    isRemote,
    sessionId: rawSession || 'kexo_local',
    uid,
  };
}

export type ThumbnailLayoutId = 'impact-left' | 'bold-bottom' | 'esports-split';

export interface ThumbnailStyleConfig {
  headline: string;
  badgeText: string;
  subtext: string;
  accent: string;
  layout: ThumbnailLayoutId;
  glowIntensity: number; // 0..100
  darkenBg: number; // 0..70
}

export const DEFAULT_THUMBNAIL_STYLE: ThumbnailStyleConfig = {
  headline: 'INSANE 1V5 CLUTCH!',
  badgeText: '2K 60FPS',
  subtext: 'RANKED HIGHLIGHTS',
  accent: '#E11D48',
  layout: 'impact-left',
  glowIntensity: 60,
  darkenBg: 32,
};

/**
 * Renders a high-impact 1280x720 YouTube thumbnail directly onto a 2D canvas.
 */
export function renderThumbnailToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  media: HTMLVideoElement | HTMLImageElement | null,
  config: ThumbnailStyleConfig
): void {
  ctx.save();
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, width, height);

  if (media) {
    const mw = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
    const mh = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
    if (mw > 0 && mh > 0) {
      const scale = Math.max(width / mw, height / mh);
      const dw = mw * scale;
      const dh = mh * scale;
      ctx.drawImage(media, (width - dw) / 2, (height - dh) / 2, dw, dh);
    }
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#18181D');
    bgGrad.addColorStop(1, '#09090B');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // Contrast gradient overlay for legible typography
  const darkAlpha = Math.max(0, Math.min(0.75, config.darkenBg / 100));
  if (config.layout === 'impact-left') {
    const g = ctx.createLinearGradient(0, 0, width * 0.72, 0);
    g.addColorStop(0, `rgba(9, 9, 11, ${Math.min(0.92, darkAlpha + 0.45)})`);
    g.addColorStop(0.65, `rgba(9, 9, 11, ${darkAlpha})`);
    g.addColorStop(1, 'rgba(9, 9, 11, 0.08)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  } else {
    const g = ctx.createLinearGradient(0, height * 0.25, 0, height);
    g.addColorStop(0, `rgba(9, 9, 11, ${darkAlpha * 0.4})`);
    g.addColorStop(1, `rgba(9, 9, 11, ${Math.min(0.94, darkAlpha + 0.52)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  // Accent edge glow
  const glowRatio = Math.max(0, Math.min(1, config.glowIntensity / 100));
  if (glowRatio > 0.05) {
    ctx.strokeStyle = config.accent;
    ctx.lineWidth = 10;
    ctx.shadowColor = config.accent;
    ctx.shadowBlur = 32 * glowRatio;
    ctx.strokeRect(5, 5, width - 10, height - 10);
    ctx.shadowBlur = 0;
  }

  // Badge pill
  const badge = (config.badgeText || '').trim().toUpperCase().slice(0, 22);
  if (badge) {
    ctx.font = '800 26px "JetBrains Mono", monospace';
    const bw = Math.ceil(ctx.measureText(badge).width) + 36;
    const bx = config.layout === 'bold-bottom' ? (width - bw) / 2 : 56;
    const by = config.layout === 'bold-bottom' ? height - 246 : 64;
    ctx.fillStyle = config.accent;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, 48, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, bx + bw / 2, by + 25);
  }

  // Bold Headline (wrapped cleanly up to 3 lines)
  const headline = (config.headline || '').trim().toUpperCase().slice(0, 56);
  const maxChars = config.layout === 'impact-left' ? 14 : 24;
  const lines = wrapCaptionLines(headline, maxChars, 3);
  const fontSize = config.layout === 'impact-left' ? 92 : 84;
  ctx.font = `900 ${fontSize}px "Outfit", sans-serif`;
  ctx.textAlign = config.layout === 'bold-bottom' ? 'center' : 'left';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';

  const startX = config.layout === 'bold-bottom' ? width / 2 : 56;
  const totalTextH = lines.length * (fontSize * 1.05);
  const startY =
    config.layout === 'bold-bottom'
      ? height - totalTextH - 96
      : config.layout === 'esports-split'
        ? height - totalTextH - 110
        : 146;

  lines.forEach((line, idx) => {
    const ly = startY + idx * (fontSize * 1.04);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.lineWidth = 14;
    ctx.strokeText(line, startX, ly);
    ctx.fillStyle = idx === lines.length - 1 && lines.length > 1 ? '#FDE047' : '#FFFFFF';
    ctx.fillText(line, startX, ly);
  });

  // Subtitle / Game Tag
  const sub = (config.subtext || '').trim().toUpperCase().slice(0, 44);
  if (sub) {
    ctx.font = '700 28px "JetBrains Mono", monospace';
    ctx.fillStyle = '#E4E4E7';
    ctx.textAlign = config.layout === 'bold-bottom' ? 'center' : 'left';
    const subY = startY + totalTextH + 18;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.lineWidth = 7;
    ctx.strokeText(sub, startX, subY);
    ctx.fillText(sub, startX, subY);
  }

  ctx.restore();
}

/**
 * Native Firestore Map/List schema for Cloud Studio Backup (`/users/{userId}/studioBackups/{profileId}`).
 * Strictly avoids JSON strings per Firestore security rules architecture.
 */
export interface StudioCloudBackupPayload {
  ownerUid: string;
  profileName: string;
  appVersion: string;
  sceneCount: number;
  sceneNames: string[];
  settings: {
    resolution: string;
    fps: number;
    format: string;
    rateControl: string;
    studioLayout: string;
    dualCanvasVerticalEnabled: boolean;
    autoHighlightOnAudioSpike: boolean;
    audioDuckingEnabled: boolean;
    audioDuckingAmountDb: number;
    hotkeysEnabled: boolean;
    activeGameName: string;
    videoBitrateKbps?: number;
    customWidth?: number;
    customHeight?: number;
    cqLevel?: number;
    downscaleFilter?: 'lanczos' | 'bicubic' | 'bilinear';
    hardwareEncoder?: 'auto' | 'nvenc' | 'amf' | 'videotoolbox' | 'vaapi' | 'quicksync';
    storagePreset?: 'ultra-efficiency' | 'balanced' | 'archive-quality';
    hudEnabled?: boolean;
    hudCorner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  };
  hotkeys: {
    startRecord: string;
    pauseResume: string;
    stopRecord: string;
    toggleHud: string;
    privacyShield: string;
    screenshot: string;
    saveReplay: string;
    toggleMuteMic: string;
    transition: string;
  };
  audioLevels: {
    micDb: number;
    desktopDb: number;
    mediaDb: number;
  };
  widgets: {
    goalLabel: string;
    goalCurrent: number;
    goalTarget: number;
    wins: number;
    kills: number;
    deaths: number;
  };
  captionsEnabled: boolean;
  captionsStyle: CaptionStyleId;
  /** Full serialized snapshot of all settings, hotkeys, HUD prefs, custom presets, audio mixer & macros */
  fullSettingsJson?: string;
}

const MAX_FULL_SETTINGS_JSON_CHARS = 48000;

function serializeFullCloudSettings(state: StudioState): string {
  const snapshot = {
    settings: state.settings,
    audioChannels: state.audioChannels,
    customPresets: state.customPresets.slice(0, 24),
    macros: state.macros.slice(0, 32),
    soundboardHotkeys: state.soundboardPads.slice(0, 24).map((p) => ({
      id: p.id,
      hotkey: p.hotkey,
      volume: p.volume,
    })),
    transitionKind: state.transitionKind,
    transitionDurationMs: state.transitionDurationMs,
    studioMode: state.studioMode,
    captions: state.captions,
    widgets: state.widgets,
  };
  const encoded = JSON.stringify(snapshot);
  if (encoded.length <= MAX_FULL_SETTINGS_JSON_CHARS) {
    return encoded;
  }
  // Fallback: prioritize complete settings, hotkeys, HUD, audioChannels, and customPresets
  const compact = JSON.stringify({
    settings: state.settings,
    audioChannels: state.audioChannels,
    customPresets: state.customPresets.slice(0, 12),
    transitionKind: state.transitionKind,
    transitionDurationMs: state.transitionDurationMs,
    captions: state.captions,
  });
  return compact.length <= MAX_FULL_SETTINGS_JSON_CHARS ? compact : '';
}

export function buildCloudBackupPayload(
  state: StudioState,
  ownerUid: string,
  profileName: string,
  appVersion: string
): StudioCloudBackupPayload {
  const mic = state.audioChannels.find((c) => c.id === 'ch-mic');
  const desktop = state.audioChannels.find((c) => c.id === 'ch-desktop');
  const media = state.audioChannels.find((c) => c.id === 'ch-media');

  const safeSceneNames = state.scenes
    .map((s) => s.name.trim().slice(0, 48))
    .filter(Boolean)
    .slice(0, 24);
  if (safeSceneNames.length === 0) safeSceneNames.push('Desktop + Webcam');

  const clampedFps = Math.max(15, Math.min(240, Math.round(Number(state.settings.fps) || 60)));
  const clampedBitrate = Math.max(
    1000,
    Math.min(250000, Math.round(Number(state.settings.videoBitrateKbps) || 16000))
  );
  const clampedCustomW = Math.max(
    320,
    Math.min(7680, Math.round(Number(state.settings.customWidth) || 2560))
  );
  const clampedCustomH = Math.max(
    320,
    Math.min(7680, Math.round(Number(state.settings.customHeight) || 1080))
  );
  const clampedCq = Math.max(14, Math.min(28, Math.round(Number(state.settings.cqLevel) || 18)));

  return {
    ownerUid: ownerUid.trim().slice(0, 128),
    profileName: (profileName || 'Main Studio').trim().slice(0, 48) || 'Main Studio',
    appVersion: (appVersion || '2.17.0').trim().slice(0, 24),
    sceneCount: Math.max(1, Math.min(32, state.scenes.length)),
    sceneNames: safeSceneNames,
    settings: {
      resolution: state.settings.resolution,
      fps: clampedFps,
      format: state.settings.format,
      rateControl: state.settings.rateControl,
      studioLayout: state.settings.studioLayout,
      dualCanvasVerticalEnabled: Boolean(state.settings.dualCanvasVerticalEnabled),
      autoHighlightOnAudioSpike: Boolean(state.settings.autoHighlightOnAudioSpike),
      audioDuckingEnabled: Boolean(state.settings.audioDuckingEnabled),
      audioDuckingAmountDb: Math.max(-24, Math.min(0, Math.round(state.settings.audioDuckingAmountDb))),
      hotkeysEnabled: Boolean(state.settings.hotkeysEnabled),
      activeGameName: (state.settings.activeGameName || '').trim().slice(0, 60),
      videoBitrateKbps: clampedBitrate,
      customWidth: clampedCustomW,
      customHeight: clampedCustomH,
      cqLevel: clampedCq,
      downscaleFilter: state.settings.downscaleFilter,
      hardwareEncoder: state.settings.hardwareEncoder,
      storagePreset: state.settings.storagePreset,
      hudEnabled: Boolean(state.settings.privateHud.enabled),
      hudCorner: state.settings.privateHud.corner,
    },
    hotkeys: {
      startRecord: state.settings.hotkeys.startRecord.slice(0, 32),
      pauseResume: state.settings.hotkeys.pauseResume.slice(0, 32),
      stopRecord: state.settings.hotkeys.stopRecord.slice(0, 32),
      toggleHud: state.settings.hotkeys.toggleHud.slice(0, 32),
      privacyShield: state.settings.hotkeys.privacyShield.slice(0, 32),
      screenshot: state.settings.hotkeys.screenshot.slice(0, 32),
      saveReplay: state.settings.hotkeys.saveReplay.slice(0, 32),
      toggleMuteMic: state.settings.hotkeys.toggleMuteMic.slice(0, 32),
      transition: state.settings.hotkeys.transition.slice(0, 32),
    },
    audioLevels: {
      micDb: Math.max(-60, Math.min(6, Number(mic?.volumeDb ?? 0))),
      desktopDb: Math.max(-60, Math.min(6, Number(desktop?.volumeDb ?? -4))),
      mediaDb: Math.max(-60, Math.min(6, Number(media?.volumeDb ?? -10))),
    },
    widgets: {
      goalLabel: (state.widgets.goal.label || 'Follower Goal').slice(0, 48),
      goalCurrent: Math.max(0, Math.round(state.widgets.goal.current)),
      goalTarget: Math.max(1, Math.round(state.widgets.goal.target)),
      wins: Math.max(0, Math.round(state.widgets.counter.wins)),
      kills: Math.max(0, Math.round(state.widgets.counter.kills)),
      deaths: Math.max(0, Math.round(state.widgets.counter.deaths)),
    },
    captionsEnabled: Boolean(state.captions.enabled),
    captionsStyle: state.captions.style,
    fullSettingsJson: serializeFullCloudSettings(state),
  };
}

/**
 * Computes a stable signature of synced user settings so auto-sync skips no-op writes.
 */
export function computeCloudBackupSignature(payload: StudioCloudBackupPayload): string {
  return JSON.stringify({
    sceneNames: payload.sceneNames,
    settings: payload.settings,
    hotkeys: payload.hotkeys,
    audioLevels: payload.audioLevels,
    widgets: payload.widgets,
    captionsEnabled: payload.captionsEnabled,
    captionsStyle: payload.captionsStyle,
    fullSettingsJson: payload.fullSettingsJson || '',
  });
}

export function applyCloudBackupToState(
  current: StudioState,
  backup: StudioCloudBackupPayload
): StudioState {
  let fullSnapshot: {
    settings?: Partial<StudioState['settings']>;
    audioChannels?: StudioState['audioChannels'];
    customPresets?: StudioState['customPresets'];
    macros?: StudioState['macros'];
    soundboardHotkeys?: Array<{ id: string; hotkey: string; volume: number }>;
    transitionKind?: StudioState['transitionKind'];
    transitionDurationMs?: number;
    studioMode?: boolean;
    captions?: Partial<StudioState['captions']>;
    widgets?: Partial<StudioState['widgets']>;
  } | null = null;

  if (typeof backup.fullSettingsJson === 'string' && backup.fullSettingsJson.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(backup.fullSettingsJson);
      if (parsed && typeof parsed === 'object') {
        fullSnapshot = parsed;
      }
    } catch {
      fullSnapshot = null;
    }
  }

  const rawVer = String(backup.appVersion || '').trim().replace(/^v/i, '');
  const verParts = rawVer.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const isLegacyPre2174Backup =
    !rawVer ||
    verParts[0] < 2 ||
    (verParts[0] === 2 && verParts[1] < 17) ||
    (verParts[0] === 2 && verParts[1] === 17 && (verParts[2] || 0) < 4);

  const rawBackupFps = Math.max(
    15,
    Math.min(240, Math.round(Number(backup.settings.fps) || current.settings.fps))
  );
  // Prevent stale pre-2.17.4 cloud backups with forced 120 FPS or nativeOnlyMode: true from reverting 2K 60 FPS
  // or blocking Hybrid WebCodecs fallback when signed in.
  const hadLegacyForced120 = isLegacyPre2174Backup && rawBackupFps === 120;
  const safeFps = hadLegacyForced120 ? 60 : rawBackupFps;
  const effectiveFormat: StudioState['settings']['format'] = hadLegacyForced120
    ? 'hevc-mp4'
    : (backup.settings.format as StudioState['settings']['format']);
  const effectiveResolution: StudioState['settings']['resolution'] =
    hadLegacyForced120 && backup.settings.resolution !== 'custom'
      ? '2560x1440'
      : (backup.settings.resolution as StudioState['settings']['resolution']);

  const mergedSettings: StudioState['settings'] = {
    ...current.settings,
    ...(fullSnapshot?.settings || {}),
    ...(isLegacyPre2174Backup
      ? {
          nativeOnlyMode: false,
          preRollCountdownSec: 0,
        }
      : {}),
    resolution: effectiveResolution,
    fps: safeFps,
    format: effectiveFormat,
    ...(hadLegacyForced120
      ? {
          nativeGpuCaptureCodec: 'hevc-8bit' as const,
          recordingContainerMode: 'hybrid-mp4' as const,
        }
      : {}),
    rateControl: backup.settings.rateControl as StudioState['settings']['rateControl'],
    studioLayout: backup.settings.studioLayout as StudioState['settings']['studioLayout'],
    dualCanvasVerticalEnabled: backup.settings.dualCanvasVerticalEnabled,
    autoHighlightOnAudioSpike: backup.settings.autoHighlightOnAudioSpike,
    audioDuckingEnabled: backup.settings.audioDuckingEnabled,
    audioDuckingAmountDb: backup.settings.audioDuckingAmountDb,
    hotkeysEnabled: isLegacyPre2174Backup ? true : backup.settings.hotkeysEnabled,
    activeGameName: backup.settings.activeGameName,
    videoBitrateKbps:
      typeof backup.settings.videoBitrateKbps === 'number'
        ? Math.max(2000, Math.min(250000, Math.round(backup.settings.videoBitrateKbps)))
        : current.settings.videoBitrateKbps,
    customWidth:
      typeof backup.settings.customWidth === 'number'
        ? Math.max(320, Math.min(7680, Math.round(backup.settings.customWidth)))
        : current.settings.customWidth,
    customHeight:
      typeof backup.settings.customHeight === 'number'
        ? Math.max(320, Math.min(7680, Math.round(backup.settings.customHeight)))
        : current.settings.customHeight,
    cqLevel:
      typeof backup.settings.cqLevel === 'number'
        ? Math.max(14, Math.min(28, Math.round(backup.settings.cqLevel)))
        : current.settings.cqLevel,
    downscaleFilter: backup.settings.downscaleFilter ?? current.settings.downscaleFilter,
    hardwareEncoder: backup.settings.hardwareEncoder ?? current.settings.hardwareEncoder,
    storagePreset: backup.settings.storagePreset ?? current.settings.storagePreset,
    privateHud: {
      ...current.settings.privateHud,
      ...(fullSnapshot?.settings?.privateHud || {}),
      enabled:
        typeof backup.settings.hudEnabled === 'boolean'
          ? backup.settings.hudEnabled
          : current.settings.privateHud.enabled,
      corner: backup.settings.hudCorner ?? current.settings.privateHud.corner,
    },
    hotkeys: {
      ...current.settings.hotkeys,
      ...(fullSnapshot?.settings?.hotkeys || {}),
      ...backup.hotkeys,
    },
  };

  const restoredAudioChannels =
    Array.isArray(fullSnapshot?.audioChannels) && fullSnapshot.audioChannels.length > 0
      ? current.audioChannels.map((ch) => {
          const saved = fullSnapshot!.audioChannels!.find((s) => s.id === ch.id);
          if (!saved) return ch;
          return {
            ...ch,
            volumeDb: Math.max(-60, Math.min(6, Number(saved.volumeDb ?? ch.volumeDb))),
            muted: Boolean(saved.muted),
            monitoring: Boolean(saved.monitoring),
            filters: {
              ...ch.filters,
              ...(saved.filters || {}),
            },
          };
        })
      : current.audioChannels.map((ch) => {
          if (ch.id === 'ch-mic') return { ...ch, volumeDb: backup.audioLevels.micDb };
          if (ch.id === 'ch-desktop') return { ...ch, volumeDb: backup.audioLevels.desktopDb };
          if (ch.id === 'ch-media') return { ...ch, volumeDb: backup.audioLevels.mediaDb };
          return ch;
        });

  const restoredSoundboard =
    Array.isArray(fullSnapshot?.soundboardHotkeys) && fullSnapshot.soundboardHotkeys.length > 0
      ? current.soundboardPads.map((pad) => {
          const saved = fullSnapshot!.soundboardHotkeys!.find((s) => s.id === pad.id);
          return saved
            ? {
                ...pad,
                hotkey: typeof saved.hotkey === 'string' ? saved.hotkey : pad.hotkey,
                volume: typeof saved.volume === 'number' ? saved.volume : pad.volume,
              }
            : pad;
        })
      : current.soundboardPads;

  return {
    ...current,
    studioMode:
      typeof fullSnapshot?.studioMode === 'boolean' ? fullSnapshot.studioMode : current.studioMode,
    transitionKind: fullSnapshot?.transitionKind ?? current.transitionKind,
    transitionDurationMs:
      typeof fullSnapshot?.transitionDurationMs === 'number'
        ? Math.max(100, Math.min(2000, Math.round(fullSnapshot.transitionDurationMs)))
        : current.transitionDurationMs,
    customPresets: Array.isArray(fullSnapshot?.customPresets)
      ? fullSnapshot.customPresets
      : current.customPresets,
    macros: Array.isArray(fullSnapshot?.macros) ? fullSnapshot.macros : current.macros,
    soundboardPads: restoredSoundboard,
    settings: mergedSettings,
    audioChannels: restoredAudioChannels,
    widgets: {
      ...current.widgets,
      ...(fullSnapshot?.widgets || {}),
      goal: {
        ...current.widgets.goal,
        ...(fullSnapshot?.widgets?.goal || {}),
        label: backup.widgets.goalLabel,
        current: backup.widgets.goalCurrent,
        target: backup.widgets.goalTarget,
      },
      counter: {
        ...current.widgets.counter,
        ...(fullSnapshot?.widgets?.counter || {}),
        wins: backup.widgets.wins,
        kills: backup.widgets.kills,
        deaths: backup.widgets.deaths,
      },
    },
    captions: {
      ...current.captions,
      ...(fullSnapshot?.captions || {}),
      enabled: backup.captionsEnabled,
      style: backup.captionsStyle,
    },
  };
}

export function validateLocalBackupJson(
  raw: string
): { ok: true; state: Partial<StudioState> } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw) as Partial<StudioState>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Backup file is empty or malformed.' };
    }
    if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
      return { ok: false, error: 'Backup file is missing Kexo scenes.' };
    }
    if (!parsed.settings || typeof parsed.settings !== 'object') {
      return { ok: false, error: 'Backup file is missing studio settings.' };
    }
    return { ok: true, state: parsed };
  } catch {
    return { ok: false, error: 'Invalid JSON file. Choose a Kexo Studio backup (.json).' };
  }
}
