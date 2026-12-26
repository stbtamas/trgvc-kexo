import { ResolutionId, StudioSettings } from '../types/studio';

export type GameProfileCategory =
  | 'competitive-fps'
  | 'aaa-cinematic'
  | 'sim-racing'
  | 'coop-indie';

export interface GameRecordingProfile {
  id: string;
  gameName: string;
  category: GameProfileCategory;
  resolution: ResolutionId;
  fps: 30 | 60 | 120;
  recordingCaptureMode: 'direct-game' | 'scene-compositor' | 'native-gpu-ffmpeg';
  videoBitrateKbps: number;
  replayBufferSeconds: number;
  autoRecord: boolean;
  recordSystemAudio: boolean;
  recordMicAudio: boolean;
  lowOverheadPreview: boolean;
  linkedSceneId?: string;
  isCustom?: boolean;
}

const STORAGE_KEY = 'kexo-studio-game-profiles-v1';

export const GAME_PROFILE_CATEGORY_LABELS: Record<GameProfileCategory, string> = {
  'competitive-fps': 'Competitive FPS',
  'aaa-cinematic': 'AAA Cinematic',
  'sim-racing': 'Sim & Racing',
  'coop-indie': 'Co-op & Indie',
};

export const DEFAULT_GAME_PROFILES: GameRecordingProfile[] = [
  {
    id: 'gp-warzone',
    gameName: 'Call of Duty: Warzone',
    category: 'competitive-fps',
    resolution: '2560x1440',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 30000,
    replayBufferSeconds: 60,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: true,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-valorant',
    gameName: 'Valorant',
    category: 'competitive-fps',
    resolution: '2560x1440',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 28000,
    replayBufferSeconds: 45,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: true,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-cs2',
    gameName: 'Counter-Strike 2',
    category: 'competitive-fps',
    resolution: '2560x1440',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 28000,
    replayBufferSeconds: 45,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: true,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-apex',
    gameName: 'Apex Legends',
    category: 'competitive-fps',
    resolution: '2560x1440',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 30000,
    replayBufferSeconds: 60,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: true,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-fortnite',
    gameName: 'Fortnite',
    category: 'competitive-fps',
    resolution: '2560x1440',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 28000,
    replayBufferSeconds: 45,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: true,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-marvel-rivals',
    gameName: 'Marvel Rivals',
    category: 'competitive-fps',
    resolution: '2560x1440',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 30000,
    replayBufferSeconds: 45,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: true,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-cyberpunk',
    gameName: 'Cyberpunk 2077',
    category: 'aaa-cinematic',
    resolution: '2560x1440',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 45000,
    replayBufferSeconds: 60,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: false,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-elden-ring',
    gameName: 'Elden Ring',
    category: 'aaa-cinematic',
    resolution: '2560x1440',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 40000,
    replayBufferSeconds: 60,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: false,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-gtav',
    gameName: 'Grand Theft Auto V',
    category: 'aaa-cinematic',
    resolution: '2560x1440',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 36000,
    replayBufferSeconds: 60,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: true,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-acc',
    gameName: 'Assetto Corsa Competizione',
    category: 'sim-racing',
    resolution: '2560x1440',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 38000,
    replayBufferSeconds: 90,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: false,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-minecraft',
    gameName: 'Minecraft',
    category: 'coop-indie',
    resolution: '1920x1080',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 22000,
    replayBufferSeconds: 45,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: true,
    lowOverheadPreview: true,
  },
  {
    id: 'gp-lethal-company',
    gameName: 'Lethal Company',
    category: 'coop-indie',
    resolution: '1920x1080',
    fps: 60,
    recordingCaptureMode: 'native-gpu-ffmpeg',
    videoBitrateKbps: 20000,
    replayBufferSeconds: 60,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: true,
    lowOverheadPreview: true,
  },
];

const FPS_REGEX =
  /call of duty|warzone|valorant|counter-strike|cs2|apex|fortnite|overwatch|rainbow six|finals|delta force|battlefield|pubg|tarkov|marvel rivals|halo|destiny|hunt:|deadlock|fragpunk|arena breakout|squad|hell let loose|arma|rust|arc raiders/i;
const SIM_REGEX =
  /assetto|iracing|forza|flight simulator|truck simulator|beamng|f1 |gran turismo|dirt |rally|wrc/i;
const COOP_REGEX =
  /minecraft|roblox|lethal company|r\.e\.p\.o|phasmophobia|stardew|terraria|among us|fall guys|factorio|satisfactory|schedule i|palworld|split fiction/i;

export function classifyGameCategory(gameName: string): GameProfileCategory {
  const clean = (gameName || '').trim();
  if (!clean) return 'competitive-fps';
  if (FPS_REGEX.test(clean)) return 'competitive-fps';
  if (SIM_REGEX.test(clean)) return 'sim-racing';
  if (COOP_REGEX.test(clean)) return 'coop-indie';
  return 'aaa-cinematic';
}

export function normalizeGameKey(gameName: string): string {
  return (gameName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildCategoryTemplateProfile(gameName: string): GameRecordingProfile {
  const cleanName = gameName.trim() || 'Untitled Game';
  const category = classifyGameCategory(cleanName);
  const slug = normalizeGameKey(cleanName).replace(/\s+/g, '-') || 'game';

  switch (category) {
    case 'competitive-fps':
      return {
        id: `gp-auto-${slug}`,
        gameName: cleanName,
        category,
        resolution: '2560x1440',
        fps: 60,
        recordingCaptureMode: 'native-gpu-ffmpeg',
        videoBitrateKbps: 30000,
        replayBufferSeconds: 60,
        autoRecord: false,
        recordSystemAudio: true,
        recordMicAudio: true,
        lowOverheadPreview: true,
      };
    case 'sim-racing':
      return {
        id: `gp-auto-${slug}`,
        gameName: cleanName,
        category,
        resolution: '2560x1440',
        fps: 60,
        recordingCaptureMode: 'native-gpu-ffmpeg',
        videoBitrateKbps: 34000,
        replayBufferSeconds: 90,
        autoRecord: false,
        recordSystemAudio: true,
        recordMicAudio: false,
        lowOverheadPreview: true,
      };
    case 'coop-indie':
      return {
        id: `gp-auto-${slug}`,
        gameName: cleanName,
        category,
        resolution: '1920x1080',
        fps: 60,
        recordingCaptureMode: 'native-gpu-ffmpeg',
        videoBitrateKbps: 22000,
        replayBufferSeconds: 60,
        autoRecord: false,
        recordSystemAudio: true,
        recordMicAudio: true,
        lowOverheadPreview: true,
      };
    case 'aaa-cinematic':
    default:
      return {
        id: `gp-auto-${slug}`,
        gameName: cleanName,
        category: 'aaa-cinematic',
        resolution: '2560x1440',
        fps: 60,
        recordingCaptureMode: 'native-gpu-ffmpeg',
        videoBitrateKbps: 42000,
        replayBufferSeconds: 60,
        autoRecord: false,
        recordSystemAudio: true,
        recordMicAudio: false,
        lowOverheadPreview: true,
      };
  }
}

export function resolveGameProfileForTitle(
  gameName: string,
  profiles: GameRecordingProfile[]
): { profile: GameRecordingProfile; matchedExisting: boolean } {
  const targetKey = normalizeGameKey(gameName);
  if (!targetKey) {
    return { profile: buildCategoryTemplateProfile('Gameplay'), matchedExisting: false };
  }

  // Exact match first (custom overrides take precedence over defaults)
  const exactCustom = profiles.find(
    (p) => p.isCustom && normalizeGameKey(p.gameName) === targetKey
  );
  if (exactCustom) return { profile: exactCustom, matchedExisting: true };

  const exactAny = profiles.find((p) => normalizeGameKey(p.gameName) === targetKey);
  if (exactAny) return { profile: exactAny, matchedExisting: true };

  // Partial title match (e.g. "Call of Duty" -> "Call of Duty: Warzone")
  const partial = profiles.find((p) => {
    const key = normalizeGameKey(p.gameName);
    return key.length >= 4 && (targetKey.includes(key) || key.includes(targetKey));
  });
  if (partial) return { profile: partial, matchedExisting: true };

  return { profile: buildCategoryTemplateProfile(gameName), matchedExisting: false };
}

const ALLOWED_REPLAY_SECONDS: ReadonlyArray<15 | 30 | 60 | 120 | 300> = [15, 30, 60, 120, 300];

function snapReplaySeconds(sec: number): 15 | 30 | 60 | 120 | 300 {
  const clamped = Math.min(300, Math.max(15, Math.round(sec || 30)));
  let best: 15 | 30 | 60 | 120 | 300 = 30;
  let bestDiff = Infinity;
  for (const cand of ALLOWED_REPLAY_SECONDS) {
    const diff = Math.abs(cand - clamped);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = cand;
    }
  }
  return best;
}

export function profileToSettingsPatch(profile: GameRecordingProfile): Partial<StudioSettings> {
  const patch: Partial<StudioSettings> = {
    activeGameName: profile.gameName,
    resolution: profile.resolution,
    fps: profile.fps,
    recordingCaptureMode: profile.recordingCaptureMode,
    zeroCopyCapture: profile.recordingCaptureMode === 'direct-game',
    nativeGpuDirectCapture: profile.recordingCaptureMode === 'native-gpu-ffmpeg',
    videoBitrateKbps: Math.min(120000, Math.max(6000, Math.round(profile.videoBitrateKbps))),
    replayBufferSeconds: snapReplaySeconds(profile.replayBufferSeconds),
    recordSystemAudio: profile.recordSystemAudio,
    recordMicAudio: profile.recordMicAudio,
    lowOverheadPreviewWhileRecording: profile.lowOverheadPreview,
    gameModePriority: true,
  };
  if (profile.autoRecord) {
    patch.autoRecordOnGameLaunch = true;
  }
  return patch;
}

export function upsertGameProfile(
  profiles: GameRecordingProfile[],
  next: GameRecordingProfile
): GameRecordingProfile[] {
  const cleanName = next.gameName.trim();
  if (!cleanName) return profiles;
  const normalized = normalizeGameKey(cleanName);
  const sanitized: GameRecordingProfile = {
    ...next,
    gameName: cleanName,
    videoBitrateKbps: Math.min(120000, Math.max(6000, Math.round(next.videoBitrateKbps || 28000))),
    replayBufferSeconds: Math.min(300, Math.max(15, Math.round(next.replayBufferSeconds || 45))),
    isCustom: true,
  };

  const existingIdx = profiles.findIndex(
    (p) => p.id === sanitized.id || normalizeGameKey(p.gameName) === normalized
  );
  if (existingIdx >= 0) {
    const updated = [...profiles];
    updated[existingIdx] = sanitized;
    return updated;
  }
  return [sanitized, ...profiles];
}

export function deleteGameProfile(
  profiles: GameRecordingProfile[],
  id: string
): GameRecordingProfile[] {
  const defaultMatch = DEFAULT_GAME_PROFILES.find((p) => p.id === id);
  if (defaultMatch) {
    // Reset built-in profile back to factory defaults rather than deleting permanently
    return profiles.map((p) => (p.id === id ? { ...defaultMatch } : p));
  }
  return profiles.filter((p) => p.id !== id);
}

export function loadSavedGameProfiles(): GameRecordingProfile[] {
  if (typeof window === 'undefined') return DEFAULT_GAME_PROFILES.map((p) => ({ ...p }));
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_GAME_PROFILES.map((p) => ({ ...p }));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_GAME_PROFILES.map((p) => ({ ...p }));

    const merged: GameRecordingProfile[] = [];
    const seenKeys = new Set<string>();
    for (const item of parsed) {
      if (item && typeof item.gameName === 'string' && item.gameName.trim()) {
        const key = normalizeGameKey(item.gameName);
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          const loaded = item as GameRecordingProfile;
          const matchingDefault = !loaded.isCustom
            ? DEFAULT_GAME_PROFILES.find((d) => normalizeGameKey(d.gameName) === key)
            : null;
          merged.push(
            matchingDefault
              ? { ...matchingDefault }
              : {
                  ...loaded,
                  recordingCaptureMode: loaded.isCustom
                    ? loaded.recordingCaptureMode
                    : 'native-gpu-ffmpeg',
                }
          );
        }
      }
    }
    for (const def of DEFAULT_GAME_PROFILES) {
      const key = normalizeGameKey(def.gameName);
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        merged.push({ ...def });
      }
    }
    return merged;
  } catch {
    return DEFAULT_GAME_PROFILES.map((p) => ({ ...p }));
  }
}

export function saveGameProfiles(profiles: GameRecordingProfile[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    // ignore quota errors
  }
}
