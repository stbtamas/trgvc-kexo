export const KEXO_COMPANION_PORT = 4466;
export const KEXO_COMPANION_BASE_URL = `http://127.0.0.1:${KEXO_COMPANION_PORT}`;

export type CompanionHotkeyAction =
  | 'toggle_record'
  | 'start_record'
  | 'pause_resume'
  | 'stop_record'
  | 'toggle_hud'
  | 'privacy_shield'
  | 'save_replay';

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
    const fps = Math.min(60, Math.max(24, opts.targetFps || 60));
    return Math.max(15, Math.floor(1000 / fps));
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
