export interface CaptureSourceItem {
  id: string;
  name: string;
  isScreen: boolean;
  thumbnailDataUrl: string;
  appIconDataUrl?: string;
  detectedGameTitle?: string | null;
  processName?: string | null;
  isLikelyGame?: boolean;
}

export interface DetectedGamePayload {
  detectedGame: string | null;
  processName: string | null;
  windowTitle: string | null;
  runningGames: Array<{
    title: string;
    processName: string;
    windowTitle: string | null;
  }>;
}

/**
 * Broad map of popular PC game executables (lowercase) -> clean display title.
 * Used alongside generic Unreal Engine (*-win64-shipping.exe) and window-title detection
 * so newly launched games are recognized immediately.
 */
export const EXTENDED_GAME_PROCESS_MAP: Record<string, string> = {
  'valorant-win64-shipping.exe': 'Valorant',
  'cs2.exe': 'Counter-Strike 2',
  'csgo.exe': 'Counter-Strike',
  'fortniteclient-win64-shipping.exe': 'Fortnite',
  'r5apex.exe': 'Apex Legends',
  'r5apex_dx12.exe': 'Apex Legends',
  'league of legends.exe': 'League of Legends',
  'dota2.exe': 'Dota 2',
  'overwatch.exe': 'Overwatch 2',
  'cod.exe': 'Call of Duty',
  'sp24-cod.exe': 'Call of Duty: Black Ops 6',
  'blackops6.exe': 'Call of Duty: Black Ops 6',
  'modernwarfare.exe': 'Call of Duty: Modern Warfare',
  'iw8ship.exe': 'Call of Duty: Warzone',
  'iw9ship.exe': 'Call of Duty: Warzone',
  'gta5.exe': 'Grand Theft Auto V',
  'gta5_enhanced.exe': 'Grand Theft Auto V',
  'fivem.exe': 'FiveM',
  'fivem_gtaprocess.exe': 'FiveM',
  'rdr2.exe': 'Red Dead Redemption 2',
  'eldenring.exe': 'Elden Ring',
  'cyberpunk2077.exe': 'Cyberpunk 2077',
  'rocketleague.exe': 'Rocket League',
  'rainbowsix.exe': 'Rainbow Six Siege',
  'rainbowsix_vulkan.exe': 'Rainbow Six Siege',
  'rainbowsix_be.exe': 'Rainbow Six Siege',
  'javaw.exe': 'Minecraft',
  'minecraft.windows.exe': 'Minecraft',
  'robloxplayerbeta.exe': 'Roblox',
  'escapefromtarkov.exe': 'Escape from Tarkov',
  'escapefromtarkovarena.exe': 'Escape from Tarkov: Arena',
  'helldivers2.exe': 'Helldivers 2',
  'marvel-win64-shipping.exe': 'Marvel Rivals',
  'deadlock.exe': 'Deadlock',
  'rustclient.exe': 'Rust',
  'tslgame.exe': 'PUBG: Battlegrounds',
  'dayz_x64.exe': 'DayZ',
  'bg3.exe': "Baldur's Gate 3",
  'bg3_dx11.exe': "Baldur's Gate 3",
  'genshinimpact.exe': 'Genshin Impact',
  'starrail.exe': 'Honkai: Star Rail',
  'zenlesszonezero.exe': 'Zenless Zone Zero',
  'client-win64-shipping.exe': 'Wuthering Waves',
  'diablo iv.exe': 'Diablo IV',
  'pathofexile.exe': 'Path of Exile',
  'pathofexile_x64.exe': 'Path of Exile',
  'pathofexile2.exe': 'Path of Exile 2',
  'pathofexile2_x64.exe': 'Path of Exile 2',
  'wow.exe': 'World of Warcraft',
  'wowclassic.exe': 'World of Warcraft Classic',
  'destiny2.exe': 'Destiny 2',
  'warframe.x64.exe': 'Warframe',
  'forzahorizon5.exe': 'Forza Horizon 5',
  'forza_gaming.desktop.x64_release_final.exe': 'Forza Motorsport',
  'fc24.exe': 'EA Sports FC 24',
  'fc25.exe': 'EA Sports FC 25',
  'fc26.exe': 'EA Sports FC 26',
  'bf2042.exe': 'Battlefield 2042',
  'bfv.exe': 'Battlefield V',
  'bf1.exe': 'Battlefield 1',
  'discovery.exe': 'The Finals',
  'palworld-win64-shipping.exe': 'Palworld',
  'b1-win64-shipping.exe': 'Black Myth: Wukong',
  'deltaforceclient-win64-shipping.exe': 'Delta Force',
  'readyornot-win64-shipping.exe': 'Ready or Not',
  'huntgame.exe': 'Hunt: Showdown 1896',
  'deadbydaylight-win64-shipping.exe': 'Dead by Daylight',
  'aces.exe': 'War Thunder',
  'worldoftanks.exe': 'World of Tanks',
  'worldofwarships64.exe': 'World of Warships',
  'monsterhunterwilds.exe': 'Monster Hunter Wilds',
  'monsterhunterworld.exe': 'Monster Hunter: World',
  'stalker2-win64-shipping.exe': 'S.T.A.L.K.E.R. 2',
  'warhammer 40000 space marine 2 - retail.exe': 'Space Marine 2',
  'lethal company.exe': 'Lethal Company',
  'repo.exe': 'R.E.P.O.',
  'phasmophobia.exe': 'Phasmophobia',
  'schedule i.exe': 'Schedule I',
  'hogwartslegacy.exe': 'Hogwarts Legacy',
  'starcitizen.exe': 'Star Citizen',
  'sotgame.exe': 'Sea of Thieves',
  'haloinfinite.exe': 'Halo Infinite',
  'doometernalx64vk.exe': 'DOOM Eternal',
  'beamng.drive.x64.exe': 'BeamNG.drive',
  'acs.exe': 'Assetto Corsa',
  'ac2-win64-shipping.exe': 'Assetto Corsa Competizione',
  'iracingsim64dx11.exe': 'iRacing',
  'eurotrucks2.exe': 'Euro Truck Simulator 2',
  'amtrucks.exe': 'American Truck Simulator',
  'flightsimulator.exe': 'Microsoft Flight Simulator',
  'flightsimulator2024.exe': 'Microsoft Flight Simulator 2024',
  'osu!.exe': 'osu!',
  'geometrydash.exe': 'Geometry Dash',
  'stardew valley.exe': 'Stardew Valley',
  'terraria.exe': 'Terraria',
  'factorio.exe': 'Factorio',
  'factorygame-win64-shipping.exe': 'Satisfactory',
  'nms.exe': "No Man's Sky",
  'among us.exe': 'Among Us',
  'fallguys_client_game.exe': 'Fall Guys',
  'streetfighter6.exe': 'Street Fighter 6',
  'polaris-win64-shipping.exe': 'Tekken 8',
  'mk12.exe': 'Mortal Kombat 1',
  'squadgame.exe': 'Squad',
  'hll-win64-shipping.exe': 'Hell Let Loose',
  'armareforgersteam.exe': 'Arma Reforger',
  'chivalry2-win64-shipping.exe': 'Chivalry 2',
  'once_human.exe': 'Once Human',
  'm1-win64-shipping.exe': 'The First Descendant',
  'fragpunk.exe': 'FragPunk',
  'gzwclientsteam-win64-shipping.exe': 'Gray Zone Warfare',
  'uagame.exe': 'Arena Breakout: Infinite',
  'splitfiction.exe': 'Split Fiction',
  'left4dead2.exe': 'Left 4 Dead 2',
  'hl2.exe': 'Half-Life 2',
  'portal2.exe': 'Portal 2',
  'witcher3.exe': 'The Witcher 3',
  'skyrimse.exe': 'Skyrim Special Edition',
  'fallout4.exe': 'Fallout 4',
  'starfield.exe': 'Starfield',
  'hearthstone.exe': 'Hearthstone',
  'mtga.exe': 'MTG Arena',
  'smite2-win64-shipping.exe': 'SMITE 2',
  'helldivers.exe': 'Helldivers',
  'remnant2-win64-shipping.exe': 'Remnant II',
  'pioneergame.exe': 'ARC Raiders',
};

const IGNORED_WINDOW_TITLES = new Set([
  '',
  'n/a',
  'program manager',
  'windows input experience',
  'settings',
  'microsoft text input application',
  'kexo studio',
  'kexo studio — in-game hud',
  'kexo hud',
]);

const NON_GAME_PROCESS_PREFIXES = [
  'chrome',
  'msedge',
  'firefox',
  'brave',
  'opera',
  'discord',
  'spotify',
  'slack',
  'teams',
  'zoom',
  'code',
  'devenv',
  'explorer',
  'notepad',
  'powershell',
  'cmd',
  'windowsterminal',
  'obs64',
  'electron',
  'kexo',
  'steamwebhelper',
  'epicwebhelper',
  'battle.net',
  'riotclient',
  'eadesktop',
  'upc',
  'nvidia',
  'nvcontainer',
];

function toTitleCaseFromSlug(raw: string): string {
  return raw
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

/**
 * Infers a clean game title from a Windows/macOS/Linux process name + optional window title.
 * Recognizes 100+ known games AND automatically detects Unreal Engine (*-win64-shipping.exe)
 * or Unity/DirectX games via executable pattern + window title.
 */
export function inferGameFromProcess(
  rawProcessName: string,
  rawWindowTitle?: string | null
): string | null {
  const proc = (rawProcessName || '').trim().toLowerCase();
  if (!proc) return null;

  if (EXTENDED_GAME_PROCESS_MAP[proc]) {
    return EXTENDED_GAME_PROCESS_MAP[proc];
  }

  const baseNoExt = proc.replace(/\.exe$/i, '');
  if (NON_GAME_PROCESS_PREFIXES.some((prefix) => baseNoExt === prefix || baseNoExt.startsWith(`${prefix}.`))) {
    return null;
  }

  // Generic Unreal Engine game binary pattern: <Game>-Win64-Shipping.exe / -WinGDK-Shipping.exe
  const ueMatch = proc.match(/^([a-z0-9 _.-]+?)-(?:win64|wingdk|win32)-(?:shipping|test)(?:-[a-z0-9]+)?\.exe$/i);
  if (ueMatch) {
    const cleanWin = cleanWindowTitleForGame(rawWindowTitle);
    if (cleanWin) return cleanWin;
    const rawSlug = ueMatch[1].replace(/client$/i, '').replace(/game$/i, '').trim();
    if (rawSlug.length >= 2) {
      return toTitleCaseFromSlug(rawSlug);
    }
  }

  return null;
}

export function cleanWindowTitleForGame(rawTitle: string | null | undefined): string | null {
  if (!rawTitle) return null;
  const trimmed = rawTitle
    .replace(/\s*\((?:64-bit|32-bit|DX11|DX12|DirectX\s*\d+|Vulkan|OpenGL)[^)]*\)/gi, '')
    .replace(/\s*[-–—]\s*(?:Direct3D|DirectX|Vulkan|OpenGL)\s*\d*.*$/i, '')
    .replace(/[™®©]/g, '')
    .trim();
  if (!trimmed || trimmed.length < 2) return null;
  if (IGNORED_WINDOW_TITLES.has(trimmed.toLowerCase())) return null;
  return trimmed.slice(0, 72);
}

/**
 * Sorts and filters desktop capture sources so detected games appear first,
 * followed by other open application windows, and then monitors/displays.
 * Always filters out Kexo Studio's own windows so users don't accidentally create an infinity mirror.
 */
export function rankCaptureSources(
  sources: CaptureSourceItem[],
  detectedGameTitle?: string | null
): {
  games: CaptureSourceItem[];
  windows: CaptureSourceItem[];
  screens: CaptureSourceItem[];
} {
  const detectedLower = (detectedGameTitle || '').trim().toLowerCase();
  const games: CaptureSourceItem[] = [];
  const windows: CaptureSourceItem[] = [];
  const screens: CaptureSourceItem[] = [];

  for (const src of sources) {
    const name = (src.name || '').trim();
    const lower = name.toLowerCase();
    if (!name) continue;
    if (!src.isScreen && IGNORED_WINDOW_TITLES.has(lower)) continue;
    if (!src.isScreen && lower.startsWith('kexo studio')) continue;

    if (src.isScreen) {
      screens.push(src);
      continue;
    }

    const matchesDetected =
      Boolean(detectedLower) &&
      (lower.includes(detectedLower) ||
        (src.detectedGameTitle || '').toLowerCase().includes(detectedLower));

    if (src.isLikelyGame || matchesDetected || Boolean(src.detectedGameTitle)) {
      games.push({
        ...src,
        isLikelyGame: true,
        detectedGameTitle: src.detectedGameTitle || (matchesDetected ? detectedGameTitle : cleanWindowTitleForGame(name)),
      });
    } else {
      windows.push(src);
    }
  }

  // Sort detected active game to index 0
  games.sort((a, b) => {
    const aActive = detectedLower && a.name.toLowerCase().includes(detectedLower) ? 1 : 0;
    const bActive = detectedLower && b.name.toLowerCase().includes(detectedLower) ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return a.name.localeCompare(b.name);
  });

  windows.sort((a, b) => a.name.localeCompare(b.name));

  return { games, windows, screens };
}

export type AutoGameCaptureMatchKind =
  | 'detected-game'
  | 'running-game'
  | 'primary-screen'
  | 'none';

export interface AutoGameCaptureSelection {
  source: CaptureSourceItem | null;
  matchKind: AutoGameCaptureMatchKind;
}

/**
 * Automatically selects the best capture target when a game launches or when the user
 * clicks "Capture Game" — prioritizing the detected game window first, any other active
 * game window second, and the primary gaming monitor third (e.g. exclusive-fullscreen DX12/Vulkan games).
 */
export function selectAutoGameCaptureSource(
  sources: CaptureSourceItem[],
  detectedGameTitle?: string | null,
  allowScreenFallback = true
): AutoGameCaptureSelection {
  const ranked = rankCaptureSources(sources, detectedGameTitle);
  const needle = (detectedGameTitle || '').trim().toLowerCase();

  if (needle) {
    const exactOrContains = ranked.games.find((g) => {
      const nameLower = g.name.toLowerCase();
      const titleLower = (g.detectedGameTitle || '').toLowerCase();
      return (
        nameLower.includes(needle) ||
        needle.includes(nameLower) ||
        (titleLower && (titleLower.includes(needle) || needle.includes(titleLower)))
      );
    });
    if (exactOrContains) {
      return { source: exactOrContains, matchKind: 'detected-game' };
    }
  }

  if (ranked.games.length > 0) {
    return {
      source: ranked.games[0],
      matchKind: needle ? 'detected-game' : 'running-game',
    };
  }

  if (allowScreenFallback && ranked.screens.length > 0) {
    return {
      source: ranked.screens[0],
      matchKind: 'primary-screen',
    };
  }

  return { source: null, matchKind: 'none' };
}

