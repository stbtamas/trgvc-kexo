export const KEXO_COMPANION_PORT = 4466;
export const KEXO_COMPANION_BASE_URL = `http://127.0.0.1:${KEXO_COMPANION_PORT}`;

export type CompanionHotkeyAction =
  | 'toggle_record'
  | 'start_record'
  | 'pause_resume'
  | 'stop_record'
  | 'toggle_hud'
  | 'privacy_shield'
  | 'save_replay'
  | 'screenshot'
  | 'toggle_mute_mic'
  | 'transition';

export interface CompanionEvent {
  id: number;
  action: CompanionHotkeyAction;
  ts: number;
}

export interface CompanionStatusPayload {
  ok: boolean;
  version: string;
  detectedGame: string | null;
  processName: string | null;
  windowTitle: string | null;
  hotkeysRegistered: boolean;
  sharingBarHiddenCount: number;
  events: CompanionEvent[];
}

export interface CompanionStateSyncPayload {
  isRecording: boolean;
  isPaused: boolean;
  isLive: boolean;
  recordDurationSec: number;
  liveFps: number;
  gameName: string;
  hudEnabled: boolean;
  hudCorner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  privacyShieldActive: boolean;
  hotkeys: {
    startRecord: string;
    pauseResume: string;
    stopRecord: string;
    toggleHud: string;
  };
}

/**
 * Canonical mapping from Windows game executable process names (lowercased, without .exe)
 * to crisp human-readable titles. Shared with the Windows Companion script.
 */
export const KNOWN_GAME_PROCESSES: Record<string, string> = {
  cyberpunk2077: 'Cyberpunk 2077',
  cs2: 'Counter-Strike 2',
  csgo: 'Counter-Strike 2',
  'valorant-win64-shipping': 'Valorant',
  valorant: 'Valorant',
  r5apex: 'Apex Legends',
  r5apex_dx12: 'Apex Legends',
  'fortniteclient-win64-shipping': 'Fortnite',
  'league of legends': 'League of Legends',
  leagueoflegends: 'League of Legends',
  eldenring: 'Elden Ring',
  minecraft: 'Minecraft',
  'minecraft.windows': 'Minecraft',
  javaw: 'Minecraft',
  gta5: 'Grand Theft Auto V',
  gta5_enhanced: 'Grand Theft Auto V',
  gta6: 'Grand Theft Auto VI',
  rdr2: 'Red Dead Redemption 2',
  helldivers2: 'Helldivers 2',
  bg3: "Baldur's Gate 3",
  bg3_dx11: "Baldur's Gate 3",
  dota2: 'Dota 2',
  overwatch: 'Overwatch 2',
  cod: 'Call of Duty: Warzone',
  'modernwarfare': 'Call of Duty: Warzone',
  rocketleague: 'Rocket League',
  forzahorizon5: 'Forza Horizon 5',
  pubg: 'PUBG: Battlegrounds',
  tslgame: 'PUBG: Battlegrounds',
  rainbowsix: 'Rainbow Six Siege',
  rainbowsix_vulkan: 'Rainbow Six Siege',
  destiny2: 'Destiny 2',
  rustclient: 'Rust',
  escapefromtarkov: 'Escape from Tarkov',
  pathofexile: 'Path of Exile',
  pathofexile2: 'Path of Exile 2',
  'diablo iv': 'Diablo IV',
  wow: 'World of Warcraft',
  wowclassic: 'World of Warcraft Classic',
  ffxiv_dx11: 'Final Fantasy XIV',
  genshinimpact: 'Genshin Impact',
  starrail: 'Honkai: Star Rail',
  marvelrivals: 'Marvel Rivals',
  'marvel-win64-shipping': 'Marvel Rivals',
  deadlock: 'Deadlock',
  project8: 'Deadlock',
  witcher3: 'The Witcher 3',
  starfield: 'Starfield',
  'palworld-win64-shipping': 'Palworld',
  valheim: 'Valheim',
  terraria: 'Terraria',
  stardewvalley: 'Stardew Valley',
  hades2: 'Hades II',
  silksong: 'Hollow Knight: Silksong',
};

const IGNORED_SYSTEM_PROCESSES = new Set([
  'explorer',
  'chrome',
  'msedge',
  'brave',
  'firefox',
  'opera',
  'code',
  'devenv',
  'powershell',
  'pwsh',
  'cmd',
  'windowsterminal',
  'discord',
  'spotify',
  'obs64',
  'taskmgr',
  'searchhost',
  'shellexperiencehost',
  'applicationframehost',
  'dwm',
  'idle',
  'system',
]);

export function normalizeDetectedProcessToGame(
  processName: string | null | undefined,
  windowTitle?: string | null
): string | null {
  const proc = (processName || '').trim().toLowerCase().replace(/\.exe$/i, '');
  if (!proc || IGNORED_SYSTEM_PROCESSES.has(proc)) return null;
  if (KNOWN_GAME_PROCESSES[proc]) {
    return KNOWN_GAME_PROCESSES[proc];
  }
  const title = (windowTitle || '').trim();
  if (title.length >= 2 && !/^(program manager|settings|kexo)/i.test(title)) {
    return title
      .replace(/\s*[-–—|]\s*(?:Direct3D|DirectX|DX11|DX12|Vulkan|OpenGL).*$/i, '')
      .replace(/\s*\((?:64-bit|32-bit|Win64|Shipping)\)/gi, '')
      .trim();
  }
  return null;
}

/**
 * Computes optimal compositor frame interval (ms) to guarantee smooth 60fps preview during
 * active capture/recording/streaming while keeping idle/modal CPU load ultra-low.
 */
export function computeCompositorFrameIntervalMs(opts: {
  targetFps: number;
  isRecording: boolean;
  isLive: boolean;
  displayLive: boolean;
  cameraLive: boolean;
  hasAnimatedMotion: boolean;
  isDraggingOrTransitioning: boolean;
  lowOverheadPreview: boolean;
  modalOpen?: boolean;
}): number {
  if (opts.modalOpen && !opts.isRecording && !opts.isLive) {
    return 320;
  }
  const activeCapture =
    opts.isRecording ||
    opts.isLive ||
    opts.displayLive ||
    opts.cameraLive ||
    opts.isDraggingOrTransitioning;

  if (activeCapture) {
    if (opts.lowOverheadPreview && !opts.isRecording && !opts.isLive) {
      return 33; // 30fps eco preview when just previewing
    }
    const fps = Math.min(120, Math.max(24, opts.targetFps || 60));
    return Math.max(7, Math.floor(1000 / fps));
  }
  if (opts.hasAnimatedMotion) {
    return opts.lowOverheadPreview ? 66 : 33;
  }
  // Static idle demo scene — gentle 4fps update for clock without wasting CPU/GPU
  return 250;
}

export function computePreviewBackingSize(
  isVertical: boolean,
  lowOverheadPreview: boolean
): { width: number; height: number } {
  if (lowOverheadPreview) {
    return isVertical ? { width: 540, height: 960 } : { width: 960, height: 540 };
  }
  return isVertical ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}

let cachedSoftwareCanvasRenderer: boolean | null = null;

/**
 * Detects once whether the browser has no hardware GPU (e.g. SwiftShader / llvmpipe / disabled
 * browser graphics acceleration). Real NVIDIA, AMD, Intel, and Apple GPUs always return `false`.
 */
export function detectSoftwareCanvasRenderer(): boolean {
  if (cachedSoftwareCanvasRenderer !== null) return cachedSoftwareCanvasRenderer;
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const gl =
      (probe.getContext('webgl') as WebGLRenderingContext | null) ||
      (probe.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) {
      cachedSoftwareCanvasRenderer = true;
      return true;
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(
      dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || ''
    ).toLowerCase();
    cachedSoftwareCanvasRenderer = /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(
      renderer
    );
    return cachedSoftwareCanvasRenderer;
  } catch {
    cachedSoftwareCanvasRenderer = false;
    return false;
  }
}

export interface ProgramBackingSizeOptions {
  targetWidth: number;
  targetHeight: number;
  isRecording: boolean;
  isLive: boolean;
  replayBufferActive?: boolean;
  lowOverheadPreview?: boolean;
  isSoftwareCanvasRenderer?: boolean;
}

/**
 * Computes the true Program canvas backing pixel buffer dimensions.
 * On hardware GPUs, recording, live streaming, and replay buffering ALWAYS render at the exact
 * user-configured target resolution (1080p, 1440p 2K, 4K, 8K, vertical, or custom).
 * If browser hardware GPU acceleration is disabled (SwiftShader/CPU software rasterizer), caps
 * 2D canvas backing to 720p so CPU software rendering never stalls frame rate.
 */
export function computeProgramBackingSize(
  opts: ProgramBackingSizeOptions
): { width: number; height: number } {
  const safeW = Math.min(7680, Math.max(320, Math.round(opts.targetWidth || 1920)));
  const safeH = Math.min(7680, Math.max(320, Math.round(opts.targetHeight || 1080)));
  const evenW = safeW % 2 === 0 ? safeW : safeW - 1;
  const evenH = safeH % 2 === 0 ? safeH : safeH - 1;

  if (opts.isSoftwareCanvasRenderer) {
    const maxSwLongEdge = 1280;
    const longEdge = Math.max(evenW, evenH);
    if (longEdge <= maxSwLongEdge) {
      return { width: evenW, height: evenH };
    }
    const scale = maxSwLongEdge / longEdge;
    return {
      width: Math.max(320, Math.round((evenW * scale) / 2) * 2),
      height: Math.max(320, Math.round((evenH * scale) / 2) * 2),
    };
  }

  const mustRenderFullRes = Boolean(opts.isRecording || opts.isLive || opts.replayBufferActive);
  if (mustRenderFullRes || !opts.lowOverheadPreview) {
    return { width: evenW, height: evenH };
  }

  // Idle Eco Preview mode: scale proportionally down to ~720p long-edge while preserving aspect ratio
  const maxIdleLongEdge = 1280;
  const longEdge = Math.max(evenW, evenH);
  if (longEdge <= maxIdleLongEdge) {
    return { width: evenW, height: evenH };
  }
  const scale = maxIdleLongEdge / longEdge;
  const scaledW = Math.max(320, Math.round((evenW * scale) / 2) * 2);
  const scaledH = Math.max(320, Math.round((evenH * scale) / 2) * 2);
  return { width: scaledW, height: scaledH };
}

export const STUDIO_AUDIO_SAMPLE_RATE = 48000;
export const STUDIO_AUDIO_BITRATE_BPS = 320_000;

/**
 * Returns clean broadcast-grade Web Audio capture constraints:
 * - Desktop game audio: disables WebRTC voice processing (echoCancellation, AGC, noiseSuppression)
 *   so stereo music, footsteps, and game sound stay crisp and unprocessed.
 * - Microphone: disables echoCancellation & autoGainControl (prevents pumping/muffling)
 *   while honoring user's noiseSuppression toggle.
 */
export function buildStudioAudioConstraints(
  kind: 'desktop' | 'mic',
  noiseSuppressionEnabled = true
): MediaTrackConstraints {
  if (kind === 'desktop') {
    return {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 2,
      sampleRate: STUDIO_AUDIO_SAMPLE_RATE,
    };
  }
  return {
    echoCancellation: false,
    noiseSuppression: noiseSuppressionEnabled,
    autoGainControl: false,
    channelCount: 2,
    sampleRate: STUDIO_AUDIO_SAMPLE_RATE,
  };
}
