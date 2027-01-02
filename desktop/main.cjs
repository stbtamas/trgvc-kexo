'use strict';

const {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  powerSaveBlocker,
  screen,
  session,
  shell,
  Tray,
} = require('electron');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { pipeline } = require('node:stream/promises');
const { execFile, spawn } = require('node:child_process');

const APP_VERSION = '2.22.0';
const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const DEV_URL = process.env.KEXO_DEV_URL || '';
const FIXED_DESKTOP_PORTS = [41731, 41732, 41733, 41734, 41735];

// Pin app name and permanent userData directory BEFORE ready so NSIS updates,
// portable launches, and version bumps always share the exact same login & settings profile.
try {
  app.setName('Kexo Studio');
  const stableUserData = path.join(app.getPath('appData'), 'Kexo Studio');
  app.setPath('userData', stableUserData);
} catch {
  // ignore if restricted
}

// Safe hardware video encoding & anti-throttling flags (no ignore-gpu-blocklist or enable-zero-copy to avoid DXGI driver crashes during DX12/Vulkan gaming)
try {
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  // Prevents Windows 10/11 from throttling Electron when covered by a fullscreen game
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch(
    'enable-features',
    'MediaRecorderUseHardwareEncoder,MediaFoundationVideoEncoding,PlatformHEVCEncoderSupport,D3D11VideoDecoder,PlatformHEVCDecoderSupport'
  );
} catch {
  // ignore if unsupported
}

// Keep Electron main process alive if a background IPC socket, child process pipe, or OS query ever throws asynchronously
process.on('uncaughtException', (err) => {
  try {
    console.error('[Kexo Main] Caught unexpected exception:', err?.message || err);
  } catch {
    // ignore logging failure
  }
});

process.on('unhandledRejection', (reason) => {
  try {
    console.error('[Kexo Main] Caught unhandled promise rejection:', reason);
  } catch {
    // ignore logging failure
  }
});

function queryDiskFreeBytes(targetDirPath) {
  try {
    if (typeof fs.statfsSync !== 'function') return null;
    const resolved = targetDirPath && fs.existsSync(targetDirPath)
      ? targetDirPath
      : path.dirname(targetDirPath || os.homedir());
    const st = fs.statfsSync(resolved);
    const bavail = Number(st.bavail);
    const bsize = Number(st.bsize);
    if (Number.isFinite(bavail) && Number.isFinite(bsize) && bavail >= 0 && bsize > 0) {
      return Math.floor(bavail * bsize);
    }
  } catch {
    // statfsSync unsupported on older runtimes or restricted network shares
  }
  return null;
}

function computeAdaptiveRemuxTimeoutMs(fileSizeBytes) {
  if (!Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) return 120000;
  const worstCaseBytesPerSec = 18 * 1024 * 1024;
  const est = Math.ceil((fileSizeBytes / worstCaseBytesPerSec) * 1000) + 30000;
  return Math.max(120000, Math.min(600000, est));
}

function loadReleaseConfig() {
  try {
    const cfgPath = path.join(__dirname, 'release-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      return {
        githubRepo: typeof parsed.githubRepo === 'string' ? parsed.githubRepo.trim() : '',
        version: typeof parsed.version === 'string' ? parsed.version.trim() : APP_VERSION,
        builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : '',
      };
    }
  } catch {
    // ignore invalid config
  }
  return { githubRepo: '', version: APP_VERSION, builtAt: '' };
}

const RELEASE_CONFIG = loadReleaseConfig();

let mainWindow = null;
let hudWindow = null;
let hudTopmostTimer = null;
let gameDetectTimer = null;
let detectedGameTitle = '';
let detectedGameProcess = '';
let detectedGameWindowTitle = '';
let detectedRunningGames = [];
let pendingCaptureSourceId = null;
let pendingAudioLoopbackOnly = false;
let tray = null;
let lastTrayMenuSignature = '';
let staticServer = null;
let localAppOrigin = '';
let localServerPort = 0;
let isQuitting = false;
let lastCrashRecovery = null;
let latestNativeUpdate = null;
let updateDownloadInProgress = false;
let activePowerBlockerId = null;

function syncRecordingOsBoost(active) {
  try {
    // Keep display awake while recording without raising process priority above games
    // (PRIORITY_ABOVE_NORMAL starves DX12/Vulkan render threads and can crash games).
    if (active) {
      if (activePowerBlockerId === null || !powerSaveBlocker.isStarted(activePowerBlockerId)) {
        activePowerBlockerId = powerSaveBlocker.start('prevent-display-sleep');
      }
    } else {
      if (activePowerBlockerId !== null && powerSaveBlocker.isStarted(activePowerBlockerId)) {
        powerSaveBlocker.stop(activePowerBlockerId);
      }
      activePowerBlockerId = null;
    }
  } catch {
    // Non-fatal if OS restricts power blocker
  }
}

const GAME_PROCESS_MAP = {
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
  'remnant2-win64-shipping.exe': 'Remnant II',
  'pioneergame.exe': 'ARC Raiders',
};

const KNOWN_GAME_TITLE_KEYWORDS = Object.values(GAME_PROCESS_MAP)
  .map((title) => ({ title, lower: title.toLowerCase() }))
  .filter((item, idx, arr) => arr.findIndex((x) => x.lower === item.lower) === idx);

function cleanDesktopWindowTitle(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/\s*\((?:64-bit|32-bit|DX11|DX12|DirectX\s*\d+|Vulkan|OpenGL)[^)]*\)/gi, '')
    .replace(/\s*[-–—]\s*(?:Direct3D|DirectX|Vulkan|OpenGL)\s*\d*.*$/i, '')
    .replace(/[™®©]/g, '')
    .trim();
  const lower = cleaned.toLowerCase();
  if (
    !cleaned ||
    cleaned.length < 2 ||
    lower === 'n/a' ||
    lower === 'program manager' ||
    lower === 'settings' ||
    lower === 'windows input experience' ||
    lower.startsWith('kexo studio')
  ) {
    return '';
  }
  return cleaned.slice(0, 72);
}

function inferDesktopGameFromProcess(rawProc, rawWinTitle) {
  const proc = String(rawProc || '').trim().toLowerCase();
  if (!proc) return null;
  // Require window title confirmation for javaw.exe so background Java IDEs/daemons never falsely trigger Minecraft on desktop
  if (proc === 'javaw.exe') {
    return /minecraft/i.test(String(rawWinTitle || '')) ? 'Minecraft' : null;
  }
  if (GAME_PROCESS_MAP[proc]) return GAME_PROCESS_MAP[proc];
  const ueMatch = proc.match(/^([a-z0-9 _.-]+?)-(?:win64|wingdk|win32)-(?:shipping|test)(?:-[a-z0-9]+)?\.exe$/i);
  if (ueMatch) {
    const cleanWin = cleanDesktopWindowTitle(rawWinTitle);
    if (cleanWin) return cleanWin;
    const slug = ueMatch[1].replace(/client$/i, '').replace(/game$/i, '').replace(/[-_]+/g, ' ').trim();
    if (slug.length >= 2) {
      return slug
        .split(/\s+/)
        .map((w) => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
        .join(' ');
    }
  }
  return null;
}

function matchWindowTitleToGame(rawName) {
  const clean = cleanDesktopWindowTitle(rawName);
  if (!clean) return null;
  const lower = clean.toLowerCase();
  for (let i = 0; i < KNOWN_GAME_TITLE_KEYWORDS.length; i++) {
    const entry = KNOWN_GAME_TITLE_KEYWORDS[i];
    if (lower === entry.lower || lower.includes(entry.lower)) {
      return entry.title;
    }
  }
  if (/(?:directx|direct3d|vulkan|dx11|dx12|opengl|64-bit)/i.test(String(rawName || ''))) {
    return clean;
  }
  return null;
}

function parseCsvLine(line) {
  const fields = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

/** Active native Node.js FileHandle disk writers for 100GB+ zero-RAM crash-proof recording */
const activeDiskStreams = new Map();
let diskStreamCounter = 0;
/** Strict allowlist of files/folders recorded by Kexo for safe local HTTP Range playback */
const recordedFilePaths = new Set();
const allowedRecordingDirs = new Set();

/** Active Native Desktop RTMPS / Simulcast FFmpeg relay process */
let activeRtmpProcess = null;
let activeRtmpBytesPiped = 0;
let activeGpuCaptureProcess = null;
let activeGpuCaptureFilePath = null;
let activeGpuCaptureAutoRemux = false;
let activeGpuCaptureHybridFaststart = false;
let activeGpuCaptureDeleteMkv = true;
let activeGpuCaptureExitPromise = null;
let activeGpuCaptureIntentionalStop = false;
let activeGpuCaptureFpsTracker = { lastFrames: 0, lastTs: 0, lastOutTimeUs: 0, startedAtMs: 0, instFps: 0 };
let activeGpuCaptureStats = {
  active: false,
  fps: 0,
  frames: 0,
  droppedFrames: 0,
  totalBytes: 0,
  speed: 0,
  bitrateKbps: 0,
};
/** Active Direct Native GPU Live Stream process (ddagrab + NVENC/AMF/QSV -> RTMPS/SRT) */
let activeGpuStreamProcess = null;
let activeGpuStreamLocalMasterPath = null;
let activeGpuStreamIntentionalStop = false;
let activeGpuStreamFpsTracker = { lastFrames: 0, lastTs: 0, instFps: 0 };
let activeGpuStreamStats = {
  active: false,
  fps: 0,
  frames: 0,
  droppedFrames: 0,
  totalBytes: 0,
  speed: 0,
  bitrateKbps: 0,
};
/** Zero-setup local loopback TCP sockets streaming raw 48kHz stereo PCM from WASAPI to FFmpeg */
const nativeAudioPipes = new Map();
let activeReplayProcess = null;
let activeReplayDir = null;
let activeReplaySegmentSec = 5;
let cachedFfmpegProbe = null;

function resolveFfmpegCandidates() {
  const candidates = [];
  if (process.env.KEXO_FFMPEG_PATH) {
    candidates.push(process.env.KEXO_FFMPEG_PATH);
  }
  try {
    candidates.push(path.join(app.getPath('userData'), 'bin', IS_WIN ? 'ffmpeg.exe' : 'ffmpeg'));
  } catch {
    // ignore before app ready
  }
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'ffmpeg', IS_WIN ? 'ffmpeg.exe' : 'ffmpeg'));
  }
  candidates.push(IS_WIN ? 'ffmpeg.exe' : 'ffmpeg');
  if (IS_MAC) {
    candidates.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg');
  }
  return candidates;
}

const ALLOWED_FFMPEG_HOSTS = new Set([
  'www.gyan.dev',
  'gyan.dev',
  'johnvansickle.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

let ffmpegInstallInProgress = false;
let prevCpuTotals = null;

function sampleCpuPercent() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  if (!prevCpuTotals) {
    prevCpuTotals = { idle, total };
    return 0;
  }
  const diffIdle = idle - prevCpuTotals.idle;
  const diffTotal = total - prevCpuTotals.total;
  prevCpuTotals = { idle, total };
  if (diffTotal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - diffIdle / diffTotal) * 100)));
}

let cachedNvidiaTelemetry = null;
let lastNvidiaTelemetryTs = 0;
let inFlightNvidiaPromise = null;

function queryNvidiaGpuTelemetry() {
  const now = Date.now();
  // Throttle nvidia-smi spawns aggressively while recording/streaming (12s TTL vs 5s idle)
  // because spawning nvidia-smi.exe every 1.5s wakes NVML kernel locks and causes DX12 micro-stutters!
  const isCapturingNow = Boolean(
    activeGpuCaptureStats.active ||
      activeGpuStreamStats.active ||
      (typeof liveState === 'object' && liveState && (liveState.isRecording || liveState.isLive))
  );
  const minIntervalMs = isCapturingNow ? 12000 : 5000;
  if (lastNvidiaTelemetryTs > 0 && now - lastNvidiaTelemetryTs < minIntervalMs) {
    return Promise.resolve(cachedNvidiaTelemetry);
  }
  if (inFlightNvidiaPromise) {
    return inFlightNvidiaPromise;
  }
  inFlightNvidiaPromise = new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      [
        '--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total',
        '--format=csv,noheader,nounits',
      ],
      { windowsHide: true, timeout: 1200 },
      (err, stdout) => {
        lastNvidiaTelemetryTs = Date.now();
        inFlightNvidiaPromise = null;
        if (err || !stdout) {
          resolve(cachedNvidiaTelemetry);
          return;
        }
        const firstLine = stdout.trim().split(/\r?\n/)[0] || '';
        const parts = firstLine.split(',').map((s) => s.trim());
        if (parts.length < 5) {
          resolve(cachedNvidiaTelemetry);
          return;
        }
        const gpuName = parts[0] || '';
        const gpuLoadPct = Number(parts[1]);
        const gpuTempC = Number(parts[2]);
        const vramUsedMb = Number(parts[3]);
        const vramTotalMb = Number(parts[4]);
        cachedNvidiaTelemetry = {
          gpuName,
          gpuLoadPct: Number.isFinite(gpuLoadPct) ? Math.round(gpuLoadPct) : null,
          gpuTempC: Number.isFinite(gpuTempC) ? Math.round(gpuTempC) : null,
          vramUsedGb: Number.isFinite(vramUsedMb) ? Math.round((vramUsedMb / 1024) * 10) / 10 : null,
          vramTotalGb: Number.isFinite(vramTotalMb) ? Math.round((vramTotalMb / 1024) * 10) / 10 : null,
        };
        resolve(cachedNvidiaTelemetry);
      }
    );
  });
  return inFlightNvidiaPromise;
}

function isAllowedFfmpegUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_FFMPEG_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function downloadHttpsToFile(urlStr, destPath, onProgress, redirectDepth = 0) {
  return new Promise((resolve, reject) => {
    if (redirectDepth > 6) {
      reject(new Error('Too many redirects while downloading FFmpeg.'));
      return;
    }
    if (!isAllowedFfmpegUrl(urlStr)) {
      reject(new Error('Blocked non-allowlisted FFmpeg download URL.'));
      return;
    }
    const req = https.get(
      urlStr,
      { headers: { 'User-Agent': `KexoStudio/${APP_VERSION}` }, timeout: 30000 },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, urlStr).toString();
          downloadHttpsToFile(nextUrl, destPath, onProgress, redirectDepth + 1)
            .then(resolve)
            .catch(reject);
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`FFmpeg server returned HTTP ${status}.`));
          return;
        }
        const totalBytes = Number(res.headers['content-length']) || 0;
        let receivedBytes = 0;
        const fileStream = fs.createWriteStream(destPath);
        res.on('data', (chunk) => {
          receivedBytes += chunk.length;
          if (typeof onProgress === 'function') {
            const pct = totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 35;
            onProgress(pct, receivedBytes, totalBytes);
          }
        });
        res.pipe(fileStream);
        fileStream.on('finish', () => {
          fileStream.close(() => resolve({ receivedBytes, totalBytes }));
        });
        fileStream.on('error', (err) => {
          try {
            fs.unlinkSync(destPath);
          } catch {
            // ignore
          }
          reject(err);
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('FFmpeg download timed out.'));
    });
  });
}

function findFileRecursive(dirPath, targetName, maxDepth = 5) {
  if (maxDepth < 0 || !fs.existsSync(dirPath)) return null;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === targetName.toLowerCase()) {
      return fullPath;
    }
    if (entry.isDirectory()) {
      const found = findFileRecursive(fullPath, targetName, maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
}

function verifyHardwareEncoderWorks(bin, encoderName) {
  return new Promise((resolve) => {
    execFile(
      bin,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=256x256:r=30:d=0.04',
        '-frames:v',
        '1',
        '-pix_fmt',
        'nv12',
        '-c:v',
        encoderName,
        '-f',
        'null',
        '-',
      ],
      { timeout: 1200, windowsHide: true },
      (err) => {
        resolve(!err);
      }
    );
  });
}

function probeFfmpegCapabilities() {
  if (cachedFfmpegProbe) return Promise.resolve(cachedFfmpegProbe);
  const candidates = resolveFfmpegCandidates();
  return new Promise((resolve) => {
    let idx = 0;
    const tryNext = () => {
      if (idx >= candidates.length) {
        cachedFfmpegProbe = {
          available: false,
          ffmpegPath: '',
          preferredEncoder: 'libx264',
          encoders: [],
          supportsAv1Gpu: false,
          supportsHevc10Bit: false,
          supportsDdagrab: false,
        };
        resolve(cachedFfmpegProbe);
        return;
      }
      const bin = candidates[idx++];
      execFile(bin, ['-hide_banner', '-encoders'], { timeout: 3500, windowsHide: true }, async (err, stdout) => {
        if (err || !stdout) {
          tryNext();
          return;
        }
        const hwCandidates = [
          'av1_nvenc',
          'av1_amf',
          'av1_qsv',
          'hevc_nvenc',
          'hevc_amf',
          'hevc_qsv',
          'hevc_videotoolbox',
          'h264_nvenc',
          'h264_amf',
          'h264_qsv',
          'h264_videotoolbox',
        ];
        const compiledHw = hwCandidates.filter((enc) => new RegExp(`\\b${enc}\\b`).test(stdout));
        // CRITICAL: Static FFmpeg builds list ALL compiled-in encoder wrappers (e.g. av1_nvenc on RTX 30-series
        // or AMD GPUs!). Smoke-test 1 frame on actual GPU silicon so Kexo only reports physically working encoders.
        const verifyResults = await Promise.all(
          compiledHw.map(async (enc) => ({
            enc,
            ok: await verifyHardwareEncoderWorks(bin, enc),
          }))
        );
        const encoders = verifyResults.filter((r) => r.ok).map((r) => r.enc);
        if (/\blibx264\b/.test(stdout)) {
          encoders.push('libx264');
        }

        const preferredEncoder =
          (IS_MAC && encoders.includes('h264_videotoolbox') && 'h264_videotoolbox') ||
          (encoders.includes('h264_nvenc') && 'h264_nvenc') ||
          (encoders.includes('h264_amf') && 'h264_amf') ||
          (encoders.includes('h264_qsv') && 'h264_qsv') ||
          'libx264';

        const supportsAv1Gpu =
          encoders.includes('av1_nvenc') ||
          encoders.includes('av1_amf') ||
          encoders.includes('av1_qsv');
        const supportsHevc10Bit =
          encoders.includes('hevc_nvenc') ||
          encoders.includes('hevc_amf') ||
          encoders.includes('hevc_qsv') ||
          encoders.includes('hevc_videotoolbox');

        // Probe Windows DirectX Desktop Duplication (ddagrab) & GPU VRAM scaling filter support
        execFile(bin, ['-hide_banner', '-filters'], { timeout: 2500, windowsHide: true }, (_fErr, fOut) => {
          const filtersText = String(fOut || '');
          const supportsDdagrab = Boolean(IS_WIN && /\bddagrab\b/.test(filtersText));
          const supportsScaleCuda = Boolean(
            encoders.some((e) => e.endsWith('_nvenc')) && /\bscale_cuda\b/.test(filtersText)
          );
          const supportsScaleD3d11 = Boolean(/\bscale_d3d11\b/.test(filtersText));
          const finalizeProbe = (supportsDdagrabDupFrames) => {
            cachedFfmpegProbe = {
              available: true,
              ffmpegPath: bin,
              preferredEncoder,
              encoders,
              supportsAv1Gpu,
              supportsHevc10Bit,
              supportsDdagrab,
              supportsDdagrabDupFrames: Boolean(supportsDdagrabDupFrames),
              supportsScaleCuda,
              supportsScaleD3d11,
            };
            resolve(cachedFfmpegProbe);
          };
          if (!supportsDdagrab) {
            finalizeProbe(false);
            return;
          }
          execFile(
            bin,
            ['-hide_banner', '-h', 'filter=ddagrab'],
            { timeout: 2000, windowsHide: true },
            (_ddaErr, ddaOut) => {
              finalizeProbe(/\bdup_frames\b/.test(String(ddaOut || '')));
            }
          );
        });
      });
    };
    tryNext();
  });
}

function closeAllNativeAudioPipes() {
  for (const [, entry] of nativeAudioPipes.entries()) {
    try {
      if (entry.keepaliveTimer) {
        clearInterval(entry.keepaliveTimer);
        entry.keepaliveTimer = null;
      }
    } catch {
      // ignore
    }
    try {
      if (entry.socket && !entry.socket.destroyed) {
        entry.socket.end();
        entry.socket.destroy();
      }
    } catch {
      // ignore
    }
    try {
      entry.server?.close();
    } catch {
      // ignore
    }
  }
  nativeAudioPipes.clear();
}

function stopActiveGpuStreamProcess(intentional = true) {
  const proc = activeGpuStreamProcess;
  const masterPath = activeGpuStreamLocalMasterPath;
  activeGpuStreamIntentionalStop = intentional;
  activeGpuStreamProcess = null;
  activeGpuStreamLocalMasterPath = null;
  activeGpuStreamFpsTracker = { lastFrames: 0, lastTs: 0, instFps: 0 };
  activeGpuStreamStats = {
    active: false,
    fps: 0,
    frames: 0,
    droppedFrames: 0,
    totalBytes: 0,
    speed: 0,
    bitrateKbps: 0,
  };
  if (!proc) return { ok: true, localMasterPath: masterPath };
  try {
    if (proc.stdin && !proc.stdin.destroyed) {
      proc.stdin.write('q\n');
      proc.stdin.end();
    }
  } catch {
    // ignore
  }
  setTimeout(() => {
    try {
      if (!proc.killed) proc.kill('SIGTERM');
    } catch {
      // ignore
    }
  }, 1500);
  return { ok: true, localMasterPath: masterPath };
}

function stopActiveGpuCaptureProcess(intentional = true) {
  const proc = activeGpuCaptureProcess;
  activeGpuCaptureIntentionalStop = intentional;
  activeGpuCaptureProcess = null;
  const outPath = activeGpuCaptureFilePath;
  const autoRemux = activeGpuCaptureAutoRemux;
  const hybridFaststart = activeGpuCaptureHybridFaststart;
  const deleteMkv = activeGpuCaptureDeleteMkv;
  const exitPromise = activeGpuCaptureExitPromise;
  const prevStats = { ...activeGpuCaptureStats };
  const prevTracker = { ...activeGpuCaptureFpsTracker };
  const mediaDurationSec = prevTracker.lastOutTimeUs > 0 ? prevTracker.lastOutTimeUs / 1_000_000 : 0;
  const wallDurationSec = prevTracker.startedAtMs > 0 ? (Date.now() - prevTracker.startedAtMs) / 1000 : 0;
  const effectiveDurationSec = mediaDurationSec >= 0.4 ? mediaDurationSec : wallDurationSec;
  const averageFps =
    prevStats.frames > 0 && effectiveDurationSec >= 0.5
      ? Math.max(1, Math.min(360, Math.round(prevStats.frames / effectiveDurationSec)))
      : prevStats.fps || 0;

  activeGpuCaptureFilePath = null;
  activeGpuCaptureAutoRemux = false;
  activeGpuCaptureHybridFaststart = false;
  activeGpuCaptureExitPromise = null;
  activeGpuCaptureFpsTracker = { lastFrames: 0, lastTs: 0, lastOutTimeUs: 0, startedAtMs: 0, instFps: 0 };
  activeGpuCaptureStats = {
    active: false,
    fps: 0,
    frames: 0,
    droppedFrames: 0,
    totalBytes: 0,
    speed: 0,
    bitrateKbps: 0,
  };
  if (!proc) {
    return {
      ok: true,
      filePath: outPath,
      autoRemux,
      hybridFaststart,
      deleteMkv,
      frames: prevStats.frames || 0,
      droppedFrames: prevStats.droppedFrames || 0,
      averageFps,
      bitrateKbps: prevStats.bitrateKbps || 0,
      exitPromise: Promise.resolve(),
    };
  }
  try {
    if (proc.stdin && !proc.stdin.destroyed) {
      proc.stdin.write('q\n');
      proc.stdin.end();
    }
  } catch {
    // ignore
  }
  setTimeout(() => {
    try {
      if (!proc.killed) proc.kill('SIGTERM');
    } catch {
      // ignore
    }
  }, 2400);
  return {
    ok: true,
    filePath: outPath,
    autoRemux,
    hybridFaststart,
    deleteMkv,
    frames: prevStats.frames || 0,
    droppedFrames: prevStats.droppedFrames || 0,
    averageFps,
    bitrateKbps: prevStats.bitrateKbps || 0,
    exitPromise: exitPromise || Promise.resolve(),
  };
}

function remuxMkvToMp4Lossless(ffmpegPath, inputMkvPath, deleteSourceMkv = false, preferHevcTag = false) {
  return new Promise((resolve) => {
    if (!ffmpegPath || !inputMkvPath || !fs.existsSync(inputMkvPath)) {
      resolve({ ok: false, error: 'Source MKV not found for remuxing.' });
      return;
    }
    let inputSizeBytes = 0;
    try {
      inputSizeBytes = fs.statSync(inputMkvPath).size;
    } catch {
      inputSizeBytes = 0;
    }
    const timeoutMs = computeAdaptiveRemuxTimeoutMs(inputSizeBytes);
    const outputMp4Path = inputMkvPath.replace(/\.mkv$/i, '.mp4');
    const startedAt = Date.now();
    const buildArgs = (withHvc1) => [
      '-hide_banner',
      '-loglevel',
      'warning',
      '-y',
      '-i',
      inputMkvPath,
      '-map',
      '0',
      '-c',
      'copy',
      ...(withHvc1 ? ['-tag:v', 'hvc1'] : []),
      '-movflags',
      '+faststart',
      outputMp4Path,
    ];
    const finishRemux = (err, stderr) => {
      if (err || !fs.existsSync(outputMp4Path)) {
        resolve({
          ok: false,
          filePath: inputMkvPath,
          error: String(stderr || err?.message || 'Lossless remux failed.').slice(-200),
        });
        return;
      }
      recordedFilePaths.add(outputMp4Path);
      let sizeBytes = 0;
      try {
        sizeBytes = fs.statSync(outputMp4Path).size;
      } catch {
        // ignore
      }
      if (deleteSourceMkv && sizeBytes > 1024 && outputMp4Path !== inputMkvPath) {
        try {
          fs.unlinkSync(inputMkvPath);
        } catch {
          // keep MKV if locked
        }
      }
      resolve({
        ok: true,
        filePath: outputMp4Path,
        mkvPath: inputMkvPath,
        totalBytes: sizeBytes,
        remuxMs: Math.max(1, Date.now() - startedAt),
      });
    };
    execFile(ffmpegPath, buildArgs(preferHevcTag), { windowsHide: true, timeout: timeoutMs }, (err, _stdout, stderr) => {
      if ((err || !fs.existsSync(outputMp4Path)) && preferHevcTag) {
        execFile(ffmpegPath, buildArgs(false), { windowsHide: true, timeout: timeoutMs }, (err2, _s2, stderr2) => {
          finishRemux(err2, stderr2);
        });
        return;
      }
      finishRemux(err, stderr);
    });
  });
}

function finalizeHybridMp4Faststart(ffmpegPath, inputMp4Path, preferHevcTag = false) {
  return new Promise((resolve) => {
    if (!ffmpegPath || !inputMp4Path || !fs.existsSync(inputMp4Path)) {
      resolve({ ok: false, filePath: inputMp4Path });
      return;
    }
    let inputSizeBytes = 0;
    try {
      inputSizeBytes = fs.statSync(inputMp4Path).size;
    } catch {
      inputSizeBytes = 0;
    }
    if (inputSizeBytes < 4096) {
      resolve({ ok: false, filePath: inputMp4Path });
      return;
    }
    const timeoutMs = computeAdaptiveRemuxTimeoutMs(inputSizeBytes);
    const cleanDestPath = /\.frag\.mp4$/i.test(inputMp4Path)
      ? inputMp4Path.replace(/\.frag\.mp4$/i, '.mp4')
      : inputMp4Path;
    const tmpOutPath = cleanDestPath.replace(/\.mp4$/i, `.faststart-${process.pid}.mp4`);
    const startedAt = Date.now();
    const buildArgs = (withHvc1) => [
      '-hide_banner',
      '-loglevel',
      'warning',
      '-y',
      '-i',
      inputMp4Path,
      '-map',
      '0',
      '-c',
      'copy',
      ...(withHvc1 ? ['-tag:v', 'hvc1'] : []),
      '-movflags',
      '+faststart',
      tmpOutPath,
    ];
    const onDone = (err) => {
      if (err || !fs.existsSync(tmpOutPath)) {
        try {
          if (fs.existsSync(tmpOutPath)) fs.unlinkSync(tmpOutPath);
        } catch {
          // ignore
        }
        resolve({ ok: false, filePath: inputMp4Path });
        return;
      }
      try {
        const finalSize = fs.statSync(tmpOutPath).size;
        if (finalSize > 1024) {
          fs.renameSync(tmpOutPath, cleanDestPath);
          if (cleanDestPath !== inputMp4Path && fs.existsSync(inputMp4Path)) {
            try {
              fs.unlinkSync(inputMp4Path);
            } catch {
              // ignore if locked
            }
          }
          recordedFilePaths.add(cleanDestPath);
          resolve({
            ok: true,
            filePath: cleanDestPath,
            totalBytes: finalSize,
            remuxMs: Math.max(1, Date.now() - startedAt),
          });
          return;
        }
      } catch {
        // keep original crash-safe fragmented MP4 if locked
      }
      try {
        if (fs.existsSync(tmpOutPath)) fs.unlinkSync(tmpOutPath);
      } catch {
        // ignore
      }
      resolve({ ok: false, filePath: inputMp4Path });
    };
    execFile(ffmpegPath, buildArgs(preferHevcTag), { windowsHide: true, timeout: timeoutMs }, (err) => {
      if ((err || !fs.existsSync(tmpOutPath)) && preferHevcTag) {
        execFile(ffmpegPath, buildArgs(false), { windowsHide: true, timeout: timeoutMs }, (err2) => {
          onDone(err2);
        });
        return;
      }
      onDone(err);
    });
  });
}

function stopActiveReplayProcess(cleanupDir = false) {
  const proc = activeReplayProcess;
  activeReplayProcess = null;
  const ringDir = activeReplayDir;
  if (cleanupDir) {
    activeReplayDir = null;
  }
  if (proc) {
    try {
      if (proc.stdin && !proc.stdin.destroyed) {
        proc.stdin.write('q\n');
        proc.stdin.end();
      }
    } catch {
      // ignore
    }
    setTimeout(() => {
      try {
        if (!proc.killed) proc.kill('SIGTERM');
      } catch {
        // ignore
      }
    }, 1000);
  }
  if (cleanupDir && ringDir && fs.existsSync(ringDir)) {
    setTimeout(() => {
      try {
        fs.rmSync(ringDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup race
      }
    }, 1200);
  }
  return { ok: true };
}

function stopActiveRtmpProcess() {
  const proc = activeRtmpProcess;
  activeRtmpProcess = null;
  activeRtmpBytesPiped = 0;
  if (!proc) return;
  try {
    if (proc.stdin && !proc.stdin.destroyed) {
      proc.stdin.end();
    }
  } catch {
    // ignore
  }
  try {
    proc.kill('SIGTERM');
  } catch {
    // ignore
  }
}

function validateSafeRtmpFfmpegArgs(args) {
  if (!Array.isArray(args) || args.length < 8 || args.length > 96) return false;
  if (args[0] !== '-hide_banner') return false;
  const pipeIdx = args.indexOf('pipe:0');
  if (pipeIdx === -1) return false;
  const isSafeIngest = (val) =>
    typeof val === 'string' &&
    (/^(rtmps?|srt):\/\/[^\s"'`;$&<>]+$/i.test(val) ||
      /^(\[f=(flv|mpegts):onfail=ignore\](rtmps?|srt):\/\/[^\s"'`;$&<>]+\|?)+$/i.test(val));
  const outArg = args[args.length - 1];
  if (typeof outArg !== 'string') return false;
  const isSingleIngest = isSafeIngest(outArg);
  const isTeeIngest = args[args.length - 2] === 'tee' && isSafeIngest(outArg);
  // Dual-Encode mode: ends with an allowed local .mp4 recording path and also contains a valid rtmps/srt target
  const isDualEncode =
    outArg.toLowerCase().endsWith('.mp4') &&
    isAllowedRecordingFile(outArg) &&
    args.some((a) => isSafeIngest(a));
  if (!isSingleIngest && !isTeeIngest && !isDualEncode) return false;
  return args.every((a) => typeof a === 'string' && a.length < 2048 && !/[\r\n\0]/.test(a));
}

function isAllowedRecordingFile(candidatePath) {
  if (!candidatePath || typeof candidatePath !== 'string') return false;
  const resolved = path.resolve(candidatePath);
  if (recordedFilePaths.has(resolved)) return true;
  const defaultDir = path.resolve(path.join(app.getPath('videos'), 'Kexo Recordings'));
  if (resolved.startsWith(defaultDir + path.sep)) return true;
  for (const dir of allowedRecordingDirs) {
    if (resolved.startsWith(dir + path.sep)) return true;
  }
  return false;
}

/** In-memory LAN Phone Remote Deck relay (zero-login, works 100% offline over Wi-Fi) */
const remoteSessions = new Map();
const VALID_REMOTE_COMMANDS = new Set([
  'idle',
  'toggle_record',
  'toggle_pause',
  'save_replay',
  'instant_replay',
  'toggle_mic_mute',
  'toggle_privacy',
  'screenshot',
  'switch_scene',
  'play_sfx',
  'trigger_alert',
  'inc_win',
  'inc_kill',
  'inc_death',
  'toggle_timer',
  'reset_timer',
]);

let liveState = {
  isRecording: false,
  isPaused: false,
  isLive: false,
  recordDurationSec: 0,
  liveFps: 60,
  gameName: '',
  hudEnabled: true,
  hudCorner: 'top-right',
  hudOpacity: 0.92,
  hudShowFps: true,
  hudShowTimer: true,
  hudShowGameName: true,
  resolutionLabel: '1920×1080',
  bitrateKbps: 16000,
  codecLabel: 'VP9',
  micMuted: false,
  privacyShieldActive: false,
  hotkeyStart: 'F9',
  hotkeyPause: 'F10',
  hotkeyStop: 'Shift+F9',
  hudShowInGameChat: true,
  inGameChatLines: [],
  healthWarning: '',
  hardwareTelemetryLine: '',
};

let activeHotkeysConfig = {
  enabled: true,
  hotkeys: {
    startRecord: 'F9',
    pauseResume: 'F10',
    stopRecord: 'Shift+F9',
    toggleHud: 'F8',
    privacyShield: 'F7',
    screenshot: 'F11',
    saveReplay: 'F6',
    toggleMuteMic: 'Ctrl+Shift+M',
    transition: 'Space',
  },
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

function resolveIconPath() {
  const candidates = [
    path.join(__dirname, 'icons', 'pwa-512x512.png'),
    path.join(__dirname, 'icons', 'pwa-192x192.png'),
    path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
    path.join(__dirname, '..', 'public', 'pwa-192x192.png'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function resolveWebDistDir() {
  const candidates = [
    path.join(__dirname, 'web'),
    path.join(__dirname, '..', 'dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

function getLanIpv4Addresses() {
  const ifaces = os.networkInterfaces();
  const addresses = [];
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (
        entry.family === 'IPv4' &&
        !entry.internal &&
        entry.address &&
        !entry.address.startsWith('169.254.')
      ) {
        addresses.push(entry.address);
      }
    }
  }
  const unique = Array.from(new Set(addresses));
  unique.sort((a, b) => {
    const score = (ip) =>
      ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3;
    return score(a) - score(b);
  });
  return unique;
}

function sanitizeRemoteSessionId(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^[A-Za-z0-9_-]{4,64}$/.test(trimmed) ? trimmed : null;
}

function getOrCreateRemoteSession(sessionId) {
  let rec = remoteSessions.get(sessionId);
  if (!rec) {
    rec = {
      snapshot: null,
      commands: [],
      nextSeq: 1,
      hostClients: new Set(),
      remoteClients: new Set(),
      updatedAt: Date.now(),
    };
    remoteSessions.set(sessionId, rec);
  }
  return rec;
}

function writeSseEvent(res, eventName, data) {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // closed client socket
  }
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total <= 512 * 1024) chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function handleEmbeddedApi(req, res, reqUrl) {
  const pathname = reqUrl.pathname;

  if (pathname === '/api/network-info' && req.method === 'GET') {
    const lanAddresses = getLanIpv4Addresses();
    const port = localServerPort || 3000;
    const lanUrls = lanAddresses.map((ip) => `http://${ip}:${port}`);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(
      JSON.stringify({
        ok: true,
        port,
        lanAddresses,
        lanUrls,
        preferredOrigin: lanUrls[0] || localAppOrigin,
      })
    );
    return true;
  }

  if (pathname === '/api/updates/latest' && req.method === 'GET') {
    const channel = reqUrl.searchParams.get('channel') === 'beta' ? 'beta' : 'stable';
    const repo = reqUrl.searchParams.get('repo') || '';
    checkNativeReleaseUpdate({ channel, repo })
      .then((info) => {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify({
            version: info.latestVersion || APP_VERSION,
            buildId: `native-${info.latestVersion || APP_VERSION}`,
            channel,
            releasedAt: info.publishedAt || new Date().toISOString(),
            installerFilename: info.assetName || `Kexo-Studio-Setup-${APP_VERSION}.exe`,
            installerUrl: info.downloadUrl || '',
            companionScriptUrl: '/api/download/KexoCompanion.ps1',
            highlights: Array.isArray(info.highlights) ? info.highlights : [],
            source: info.configuredRepo ? 'github' : 'local',
            releaseUrl: info.releaseUrl || undefined,
          })
        );
      })
      .catch(() => {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify({
            version: APP_VERSION,
            buildId: `native-${APP_VERSION}`,
            channel,
            releasedAt: new Date().toISOString(),
            installerFilename: `Kexo-Studio-Setup-${APP_VERSION}.exe`,
            installerUrl: '',
            companionScriptUrl: '/api/download/KexoCompanion.ps1',
            highlights: [],
            source: 'local',
          })
        );
      });
    return true;
  }

  if (pathname === '/api/recording-file' && (req.method === 'GET' || req.method === 'HEAD')) {
    const rawPath = reqUrl.searchParams.get('path') || '';
    if (!isAllowedRecordingFile(rawPath)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Recording path not authorized.' }));
      return true;
    }
    const resolvedPath = path.resolve(rawPath);
    try {
      if (!fs.existsSync(resolvedPath)) {
        res.writeHead(404);
        res.end('Not Found');
        return true;
      }
      const stat = fs.statSync(resolvedPath);
      if (!stat.isFile()) {
        res.writeHead(404);
        res.end('Not Found');
        return true;
      }
      const totalSize = stat.size;
      const ext = path.extname(resolvedPath).toLowerCase();
      const contentType =
        ext === '.mp4'
          ? 'video/mp4'
          : ext === '.mkv'
            ? 'video/x-matroska'
            : ext === '.png'
              ? 'image/png'
              : 'video/webm';
      const rangeHeader = req.headers.range;
      if (rangeHeader && typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
        const parts = rangeHeader.replace(/bytes=/, '').split('-');
        const start = Math.max(0, Number.parseInt(parts[0], 10) || 0);
        const parsedEnd = parts[1] ? Number.parseInt(parts[1], 10) : Number.NaN;
        const end = Number.isFinite(parsedEnd) ? Math.min(totalSize - 1, parsedEnd) : totalSize - 1;
        if (start >= totalSize || end < start) {
          res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
          res.end();
          return true;
        }
        const chunkSize = end - start + 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${totalSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': contentType,
          'Cache-Control': 'private, max-age=3600',
        });
        if (req.method === 'HEAD') {
          res.end();
          return true;
        }
        const stream = fs.createReadStream(resolvedPath, {
          start,
          end,
          highWaterMark: 2 * 1024 * 1024,
        });
        res.on('close', () => {
          stream.destroy();
        });
        stream.pipe(res);
      } else {
        res.writeHead(200, {
          'Accept-Ranges': 'bytes',
          'Content-Length': totalSize,
          'Content-Type': contentType,
          'Cache-Control': 'private, max-age=3600',
        });
        if (req.method === 'HEAD') {
          res.end();
          return true;
        }
        const stream = fs.createReadStream(resolvedPath, {
          highWaterMark: 2 * 1024 * 1024,
        });
        res.on('close', () => {
          stream.destroy();
        });
        stream.pipe(res);
      }
    } catch {
      res.writeHead(500);
      res.end('Unable to stream recording file');
    }
    return true;
  }

  const remoteMatch = pathname.match(/^\/api\/remote\/([^/]+)\/(state|command|commands|events)$/);
  if (!remoteMatch) return false;

  const sessionId = sanitizeRemoteSessionId(remoteMatch[1]);
  const endpoint = remoteMatch[2];
  if (!sessionId) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Invalid remote session ID.' }));
    return true;
  }

  const rec = getOrCreateRemoteSession(sessionId);

  if (endpoint === 'state' && req.method === 'POST') {
    readJsonBody(req).then((body) => {
      const snap = body && typeof body === 'object' ? (body.snapshot || body) : null;
      if (!snap || typeof snap !== 'object') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Missing state snapshot.' }));
        return;
      }
      rec.snapshot = snap;
      rec.updatedAt = Date.now();
      for (const client of rec.remoteClients) {
        writeSseEvent(client, 'state', snap);
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, remoteCount: rec.remoteClients.size }));
    });
    return true;
  }

  if (endpoint === 'state' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(
      JSON.stringify({
        ok: true,
        sessionId,
        snapshot: rec.snapshot,
        updatedAt: rec.updatedAt,
        remoteCount: rec.remoteClients.size,
        hostCount: rec.hostClients.size,
      })
    );
    return true;
  }

  if (endpoint === 'command' && req.method === 'POST') {
    readJsonBody(req).then((body) => {
      const command = body && typeof body.command === 'string' ? body.command : '';
      if (!VALID_REMOTE_COMMANDS.has(command)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Invalid remote command.' }));
        return;
      }
      const item = {
        seq: rec.nextSeq++,
        command,
        arg: typeof body.arg === 'string' ? body.arg.slice(0, 120) : '',
        nonce:
          typeof body.nonce === 'number' && Number.isFinite(body.nonce) ? body.nonce : Date.now(),
        ts: Date.now(),
      };
      rec.commands.push(item);
      if (rec.commands.length > 60) rec.commands.splice(0, rec.commands.length - 60);
      rec.updatedAt = Date.now();
      for (const host of rec.hostClients) {
        writeSseEvent(host, 'command', item);
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, seq: item.seq, hostCount: rec.hostClients.size }));
    });
    return true;
  }

  if (endpoint === 'commands' && req.method === 'GET') {
    const since = Number(reqUrl.searchParams.get('since') || 0);
    const items = rec.commands.filter((c) => c.seq > since);
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(
      JSON.stringify({
        ok: true,
        commands: items,
        remoteCount: rec.remoteClients.size,
      })
    );
    return true;
  }

  if (endpoint === 'events' && req.method === 'GET') {
    const role = reqUrl.searchParams.get('role') === 'host' ? 'host' : 'remote';
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 1500\n\n');

    if (role === 'host') {
      rec.hostClients.add(res);
      writeSseEvent(res, 'clients', { remoteCount: rec.remoteClients.size });
    } else {
      rec.remoteClients.add(res);
      if (rec.snapshot) {
        writeSseEvent(res, 'state', rec.snapshot);
      }
      for (const host of rec.hostClients) {
        writeSseEvent(host, 'clients', { remoteCount: rec.remoteClients.size });
      }
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      if (role === 'host') {
        rec.hostClients.delete(res);
      } else {
        rec.remoteClients.delete(res);
        for (const host of rec.hostClients) {
          writeSseEvent(host, 'clients', { remoteCount: rec.remoteClients.size });
        }
      }
    });
    return true;
  }

  return false;
}

/**
 * Serves the bundled Vite production app + LAN Phone QR Remote Deck Relay over
 * 0.0.0.0 so the native desktop window loads offline via http://127.0.0.1:<port>
 * while any phone on the same Wi-Fi can scan the QR code and connect via LAN IP.
 */
function startLocalBundleServer(distDir) {
  return new Promise((resolve, reject) => {
    const resolvedRoot = path.resolve(distDir);
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (handleEmbeddedApi(req, res, reqUrl)) {
          return;
        }

        let relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
        if (!relPath) relPath = 'index.html';

        let target = path.resolve(resolvedRoot, relPath);
        if (!target.startsWith(resolvedRoot + path.sep) && target !== resolvedRoot) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
          target = path.join(resolvedRoot, 'index.html');
        }

        const ext = path.extname(target).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': mime,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          Pragma: 'no-cache',
          Expires: '0',
        });
        fs.createReadStream(target).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Internal Error');
      }
    });

    // Bind to a deterministic localhost port so Chromium keeps the EXACT same web origin
    // (http://localhost:41731) across every restart and update — preserving Firebase Auth
    // IndexedDB sessions, Google OAuth cookies, and localStorage settings permanently.
    const candidatePorts = [...FIXED_DESKTOP_PORTS, 0];
    let attemptIdx = 0;

    const tryNextPort = () => {
      const targetPort = candidatePorts[attemptIdx++];
      const onError = (err) => {
        if (err && err.code === 'EADDRINUSE' && attemptIdx < candidatePorts.length) {
          server.removeListener('listening', onListening);
          tryNextPort();
          return;
        }
        reject(err);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        const addr = server.address();
        if (!addr || typeof addr === 'string') {
          reject(new Error('Failed to bind local desktop server port.'));
          return;
        }
        localServerPort = addr.port;
        resolve({
          server,
          origin: `http://localhost:${addr.port}/?studio=1&v=${encodeURIComponent(APP_VERSION)}`,
        });
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(targetPort, '0.0.0.0');
    };

    tryNextPort();
  });
}

function sendHotkeyToStudio(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('kexo:hotkey', { action, ts: Date.now() });
  }
}

let lastHudBoundsKey = '';

function positionHudWindow() {
  if (!hudWindow || hudWindow.isDestroyed()) return;
  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.bounds;
  const chatLinesCount =
    liveState.hudShowInGameChat && Array.isArray(liveState.inGameChatLines)
      ? Math.min(4, liveState.inGameChatLines.length)
      : 0;
  const extraWarningH = liveState.healthWarning ? 22 : 0;
  const extraHwH = liveState.hardwareTelemetryLine ? 18 : 0;
  const hudW = chatLinesCount > 0 ? 356 : 336;
  const hudH = 84 + extraWarningH + extraHwH + (chatLinesCount > 0 ? 12 + chatLinesCount * 22 : 0);
  const margin = 16;
  const corner = String(liveState.hudCorner || 'top-right');
  const targetX = corner.includes('left') ? x + margin : x + width - hudW - margin;
  const targetY = corner.includes('bottom') ? y + height - hudH - margin : y + margin;
  const nextBoundsKey = `${targetX},${targetY},${hudW},${hudH}`;
  // Avoid calling setBounds every second when timer ticks — redundant setBounds triggers DWM composition stalls
  if (nextBoundsKey === lastHudBoundsKey) return;
  lastHudBoundsKey = nextBoundsKey;
  hudWindow.setBounds({ x: targetX, y: targetY, width: hudW, height: hudH });
}

function startHudTopmostHeartbeat() {
  if (hudTopmostTimer) return;
  hudTopmostTimer = setInterval(() => {
    if (hudWindow && !hudWindow.isDestroyed() && hudWindow.isVisible()) {
      hudWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      // Do NOT pass `{ forward: true }`: Electron implements `forward: true` on Windows with a 100Hz
      // Win32 cursor-polling timer that spikes main-thread CPU during 1000Hz-8000Hz gaming mouse input!
      hudWindow.setIgnoreMouseEvents(true);
    }
  }, 30000);
}

function stopHudTopmostHeartbeat() {
  if (hudTopmostTimer) {
    clearInterval(hudTopmostTimer);
    hudTopmostTimer = null;
  }
}

function destroyHudWindow() {
  stopHudTopmostHeartbeat();
  lastHudBoundsKey = '';
  if (hudWindow && !hudWindow.isDestroyed()) {
    try {
      hudWindow.hide();
      hudWindow.destroy();
    } catch {
      // ignore already destroyed
    }
  }
  hudWindow = null;
}

function emitDetectedGameUpdate() {
  const payload = {
    detectedGame: detectedGameTitle || null,
    processName: detectedGameProcess || null,
    windowTitle: detectedGameWindowTitle || null,
    runningGames: detectedRunningGames,
  };
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
    try {
      mainWindow.webContents.send('kexo:game-detected', payload);
    } catch {
      // ignore closed renderer
    }
  }
  syncHudWindow();
}

function startGameDetectionLoop() {
  if (gameDetectTimer) return;
  let lastSignature = '';
  let scanInFlight = false;

  const scheduleNextScan = () => {
    if (isQuitting) return;
    const isCapturingNow = Boolean(
      activeGpuCaptureStats.active ||
        activeGpuStreamStats.active ||
        (liveState && (liveState.isRecording || liveState.isLive))
    );
    // Fast lightweight CSV tasklist (<10ms, zero DWM locks): 12s while capturing to minimize Win32 process spawns
    // during high-FPS gameplay, 3s idle so HUD hides promptly on game exit.
    const nextDelayMs = isCapturingNow ? 12000 : 3000;
    gameDetectTimer = setTimeout(scan, nextDelayMs);
  };

  const applyDetectedList = (foundGames) => {
    const primary = foundGames[0] || null;
    const nextTitle = primary ? primary.title : '';
    const nextProc = primary ? primary.processName : '';
    const nextWin = primary ? primary.windowTitle || '' : '';
    const sig = `${nextTitle}|${nextProc}|${foundGames.map((g) => g.title).join(',')}`;
    detectedGameTitle = nextTitle;
    detectedGameProcess = nextProc;
    detectedGameWindowTitle = nextWin;
    detectedRunningGames = foundGames;
    if (sig !== lastSignature) {
      lastSignature = sig;
      emitDetectedGameUpdate();
    }
  };

  const scan = () => {
    if (isQuitting) return;
    if (scanInFlight) {
      scheduleNextScan();
      return;
    }
    const isCapturingNow = Boolean(
      activeGpuCaptureStats.active ||
        activeGpuStreamStats.active ||
        (liveState && (liveState.isRecording || liveState.isLive))
    );
    scanInFlight = true;

    if (IS_WIN) {
      // CRITICAL: Never pass `/V` (verbose) to `tasklist`! `/V` queries Win32 window stations across all
      // processes via RPC (~400-900ms kernel stall causing periodic game stutters). Non-verbose `/FO CSV /NH` finishes in <12ms!
      execFile(
        'tasklist',
        ['/FO', 'CSV', '/NH'],
        { windowsHide: true, timeout: 2500, maxBuffer: 2 * 1024 * 1024 },
        (err, stdout) => {
          const foundMap = new Map();
          if (!err && stdout) {
            const lines = stdout.split(/\r?\n/);
            for (let i = 0; i < lines.length; i++) {
              const line = lines[i].trim();
              if (!line) continue;
              const cols = parseCsvLine(line);
              const proc = (cols[0] || '').trim();
              const inferred = inferDesktopGameFromProcess(proc, '');
              if (inferred && !foundMap.has(inferred.toLowerCase())) {
                foundMap.set(inferred.toLowerCase(), {
                  title: inferred,
                  processName: proc,
                  windowTitle: null,
                });
              }
            }
          }
          // Fallback: ONLY check window titles via desktopCapturer when NOT recording/streaming
          // (desktopCapturer.getSources enumerates DWM window thumbnails and can micro-stutter active DX12 games).
          if (foundMap.size === 0 && !isCapturingNow) {
            desktopCapturer
              .getSources({ types: ['window'], thumbnailSize: { width: 1, height: 1 } })
              .then((sources) => {
                for (const s of sources) {
                  const matched = matchWindowTitleToGame(s.name);
                  if (matched && !foundMap.has(matched.toLowerCase())) {
                    foundMap.set(matched.toLowerCase(), {
                      title: matched,
                      processName: '',
                      windowTitle: cleanDesktopWindowTitle(s.name) || s.name,
                    });
                  }
                }
                applyDetectedList(Array.from(foundMap.values()));
              })
              .catch(() => applyDetectedList(Array.from(foundMap.values())))
              .finally(() => {
                scanInFlight = false;
                scheduleNextScan();
              });
          } else {
            applyDetectedList(Array.from(foundMap.values()));
            scanInFlight = false;
            scheduleNextScan();
          }
        }
      );
      return;
    }

    if (isCapturingNow) {
      scanInFlight = false;
      scheduleNextScan();
      return;
    }

    // macOS & Linux: scan visible window titles for running games when idle
    desktopCapturer
      .getSources({ types: ['window'], thumbnailSize: { width: 1, height: 1 } })
      .then((sources) => {
        const foundMap = new Map();
        for (const s of sources) {
          const matched = matchWindowTitleToGame(s.name);
          if (matched && !foundMap.has(matched.toLowerCase())) {
            foundMap.set(matched.toLowerCase(), {
              title: matched,
              processName: '',
              windowTitle: cleanDesktopWindowTitle(s.name) || s.name,
            });
          }
        }
        applyDetectedList(Array.from(foundMap.values()));
      })
      .catch(() => {})
      .finally(() => {
        scanInFlight = false;
        scheduleNextScan();
      });
  };

  scan();
}

function stopGameDetectionLoop() {
  if (gameDetectTimer) {
    clearTimeout(gameDetectTimer);
    gameDetectTimer = null;
  }
}

function ensureHudWindow() {
  if (hudWindow && !hudWindow.isDestroyed()) return hudWindow;
  hudWindow = new BrowserWindow({
    width: 336,
    height: 84,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Hide HUD from screen capture and enforce 100% native OS click-through (WS_EX_TRANSPARENT)
  hudWindow.setContentProtection(true);
  hudWindow.setIgnoreMouseEvents(true);
  hudWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  hudWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  positionHudWindow();
  hudWindow.loadFile(path.join(__dirname, 'hud.html'));
  hudWindow.on('show', () => {
    if (hudWindow && !hudWindow.isDestroyed()) {
      hudWindow.setIgnoreMouseEvents(true);
    }
  });
  hudWindow.on('closed', () => {
    hudWindow = null;
    stopHudTopmostHeartbeat();
  });
  return hudWindow;
}

function syncHudWindow() {
  if (isQuitting) {
    destroyHudWindow();
    return;
  }
  const isMainWindowFocused = Boolean(
    mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()
  );
  const hasRunningGame = Boolean(detectedGameTitle && String(detectedGameTitle).trim().length > 0);
  // Show In-Game HUD whenever enabled, Kexo Studio itself is not focused, and either a game process
  // is running OR recording/livestreaming is active (so indie/unlisted games always display HUD on F9!).
  const shouldShow = Boolean(
    liveState.hudEnabled &&
      !isMainWindowFocused &&
      (hasRunningGame || liveState.isRecording || liveState.isLive)
  );
  if (!shouldShow) {
    stopHudTopmostHeartbeat();
    if (hudWindow && !hudWindow.isDestroyed()) {
      hudWindow.hide();
    }
    return;
  }
  const win = ensureHudWindow();
  positionHudWindow();
  if (!win.isVisible()) {
    // Only invoke Win32 SetWindowPos(HWND_TOPMOST) & WS_EX_TRANSPARENT when transitioning to visible
    // (calling setAlwaysOnTop every 1s breaks DWM Independent Flip / MPO and causes 1Hz micro-stutters in >120 FPS games).
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(true, 'screen-saver', 1);
    win.showInactive();
    win.setIgnoreMouseEvents(true);
  }
  startHudTopmostHeartbeat();
  const nativeRecFps =
    activeGpuCaptureStats.active && activeGpuCaptureStats.fps > 0
      ? activeGpuCaptureStats.fps
      : activeGpuStreamStats.active && activeGpuStreamStats.fps > 0
        ? activeGpuStreamStats.fps
        : null;
  const rendererGameFps =
    typeof liveState.gameFps === 'number' && liveState.gameFps > 0 ? liveState.gameFps : null;
  const rendererRecFps =
    typeof liveState.recFps === 'number' && liveState.recFps > 0 ? liveState.recFps : null;
  const effectiveRecFps = nativeRecFps !== null ? nativeRecFps : rendererRecFps;
  const effectiveGameFps = rendererGameFps;
  const hasDistinctGameFps =
    effectiveGameFps !== null &&
    effectiveRecFps !== null &&
    Math.abs(effectiveGameFps - effectiveRecFps) >= 4;
  const authoritativeNativeFps =
    hasDistinctGameFps && effectiveGameFps !== null
      ? effectiveGameFps
      : effectiveRecFps !== null
        ? effectiveRecFps
        : effectiveGameFps !== null
          ? effectiveGameFps
          : liveState.liveFps;
  const fpsIsLiveMeasured = Boolean(
    nativeRecFps !== null || liveState.fpsIsLiveMeasured || effectiveGameFps !== null
  );
  const frameTimeMs =
    authoritativeNativeFps > 0
      ? Number((1000 / Math.max(1, authoritativeNativeFps)).toFixed(1))
      : 16.7;
  const liveBitrateKbps =
    activeGpuCaptureStats.active && activeGpuCaptureStats.bitrateKbps > 0
      ? activeGpuCaptureStats.bitrateKbps
      : activeGpuStreamStats.active && activeGpuStreamStats.bitrateKbps > 0
        ? activeGpuStreamStats.bitrateKbps
        : liveState.bitrateKbps;
  const liveDroppedFrames = activeGpuCaptureStats.active
    ? activeGpuCaptureStats.droppedFrames || 0
    : activeGpuStreamStats.active
      ? activeGpuStreamStats.droppedFrames || 0
      : liveState.droppedFrames || 0;

  let monitorRefreshHz = 60;
  try {
    const primaryDisp = screen.getPrimaryDisplay();
    if (primaryDisp && typeof primaryDisp.displayFrequency === 'number' && primaryDisp.displayFrequency >= 30) {
      monitorRefreshHz = Math.round(primaryDisp.displayFrequency);
    }
  } catch {
    monitorRefreshHz = 60;
  }

  let effectiveHwTelemetryLine = liveState.hardwareTelemetryLine || '';
  if (!effectiveHwTelemetryLine && IS_WIN) {
    void queryNvidiaGpuTelemetry();
    const hwParts = [];
    if (cachedNvidiaTelemetry) {
      if (typeof cachedNvidiaTelemetry.gpuLoadPct === 'number') {
        hwParts.push(
          typeof cachedNvidiaTelemetry.gpuTempC === 'number'
            ? `GPU ${cachedNvidiaTelemetry.gpuLoadPct}% · ${cachedNvidiaTelemetry.gpuTempC}°C`
            : `GPU ${cachedNvidiaTelemetry.gpuLoadPct}%`
        );
      }
      if (
        typeof cachedNvidiaTelemetry.vramUsedGb === 'number' &&
        typeof cachedNvidiaTelemetry.vramTotalGb === 'number' &&
        cachedNvidiaTelemetry.vramTotalGb > 0
      ) {
        hwParts.push(`VRAM ${cachedNvidiaTelemetry.vramUsedGb}/${cachedNvidiaTelemetry.vramTotalGb}GB`);
      }
    }
    const cpuPct = sampleCpuPercent();
    if (cpuPct > 0) {
      hwParts.push(`CPU ${cpuPct}%`);
    }
    if (hwParts.length > 0) {
      effectiveHwTelemetryLine = hwParts.join(' · ');
    }
  }

  const hudPayload = {
    ...liveState,
    liveFps: authoritativeNativeFps,
    gameFps: effectiveGameFps,
    recFps: effectiveRecFps,
    monitorRefreshHz,
    frameTimeMs,
    fpsIsLiveMeasured,
    bitrateKbps: liveBitrateKbps,
    droppedFrames: liveDroppedFrames,
    hardwareTelemetryLine: effectiveHwTelemetryLine,
    detectedGameTitle,
  };
  if (!win.webContents.isLoading()) {
    win.webContents.send('kexo:hud-state', hudPayload);
  } else {
    win.webContents.once('did-finish-load', () => {
      if (!win.isDestroyed()) {
        win.webContents.send('kexo:hud-state', hudPayload);
      }
    });
  }
}

function updateTrayMenu() {
  if (!tray) return;
  const hk = activeHotkeysConfig.hotkeys || {};
  const startKey = hk.startRecord || 'F9';
  const pauseKey = hk.pauseResume || 'F10';
  const hudKey = hk.toggleHud || 'F8';
  const shieldKey = hk.privacyShield || 'F7';

  // Only rebuild native Win32/macOS tray HMENU when state actually changes (prevents Win32 handle leak!)
  const signature = [
    liveState.isRecording ? '1' : '0',
    liveState.isPaused ? '1' : '0',
    liveState.isLive ? '1' : '0',
    liveState.hudEnabled ? '1' : '0',
    liveState.privacyShieldActive ? '1' : '0',
    liveState.resolutionLabel || '',
    startKey,
    pauseKey,
    hudKey,
    shieldKey,
  ].join('|');

  if (signature === lastTrayMenuSignature) {
    return;
  }
  lastTrayMenuSignature = signature;

  const recLabel = liveState.isRecording
    ? liveState.isPaused
      ? `Resume Recording (${pauseKey})`
      : `Stop Recording (${startKey})`
    : `Start Recording (${startKey})`;
  const menu = Menu.buildFromTemplate([
    {
      label: `Kexo Studio v${APP_VERSION} (Native)`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Show Studio Window',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Open Recordings Folder',
      click: () => {
        const dir = path.join(app.getPath('videos'), 'Kexo Recordings');
        try {
          fs.mkdirSync(dir, { recursive: true });
          void shell.openPath(dir);
        } catch {
          // ignore
        }
      },
    },
    { type: 'separator' },
    {
      label: recLabel,
      click: () => sendHotkeyToStudio('toggle_record'),
    },
    {
      label: liveState.isPaused ? `Resume (${pauseKey})` : `Pause (${pauseKey})`,
      enabled: liveState.isRecording,
      click: () => sendHotkeyToStudio('pause_resume'),
    },
    {
      label: liveState.hudEnabled ? `Hide In-Game HUD (${hudKey})` : `Show In-Game HUD (${hudKey})`,
      click: () => sendHotkeyToStudio('toggle_hud'),
    },
    {
      label: liveState.privacyShieldActive
        ? `Disable Privacy Shield (${shieldKey})`
        : `Enable Privacy Shield (${shieldKey})`,
      click: () => sendHotkeyToStudio('privacy_shield'),
    },
    { type: 'separator' },
    {
      label: 'Quit Kexo Studio',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(
    liveState.isRecording
      ? `Kexo Studio — RECORDING (${liveState.resolutionLabel})`
      : liveState.isLive
        ? 'Kexo Studio — LIVE'
        : `Kexo Studio v${APP_VERSION}`
  );
}

/**
 * Converts Kexo hotkey strings (e.g., "Ctrl+Shift+M", "F9", "Shift+F9", "Space")
 * into Electron globalShortcut accelerators.
 */
function toElectronAccelerator(hotkeyStr) {
  if (!hotkeyStr || typeof hotkeyStr !== 'string') return null;
  const parts = hotkeyStr
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const mapped = parts.map((part) => {
    const lower = part.toLowerCase();
    if (lower === 'ctrl' || lower === 'control') return 'CommandOrControl';
    if (lower === 'cmd' || lower === 'meta' || lower === 'super') return 'Super';
    if (lower === 'alt' || lower === 'option') return 'Alt';
    if (lower === 'shift') return 'Shift';
    if (lower === 'space' || lower === ' ') return 'Space';
    if (lower === 'esc' || lower === 'escape') return 'Escape';
    if (/^f([1-9]|1[0-2])$/i.test(part)) return part.toUpperCase();
    if (part.length === 1) return part.toUpperCase();
    return part;
  });

  // Never globally hijack bare Space across the whole OS (breaks typing in games/apps)
  if (mapped.length === 1 && mapped[0] === 'Space') {
    return null;
  }
  return mapped.join('+');
}

function registerDynamicGlobalHotkeys(config) {
  globalShortcut.unregisterAll();
  const registered = {};
  if (!config || config.enabled === false) {
    return registered;
  }
  const hk = config.hotkeys || {};
  const bindings = [
    ['startRecord', hk.startRecord, 'toggle_record'],
    ['pauseResume', hk.pauseResume, 'pause_resume'],
    ['stopRecord', hk.stopRecord, 'stop_record'],
    ['toggleHud', hk.toggleHud, 'toggle_hud'],
    ['privacyShield', hk.privacyShield, 'privacy_shield'],
    ['screenshot', hk.screenshot, 'screenshot'],
    ['saveReplay', hk.saveReplay, 'save_replay'],
    ['toggleMuteMic', hk.toggleMuteMic, 'toggle_mute_mic'],
    ['transition', hk.transition, 'transition'],
  ];

  const seenAccelerators = new Set();
  for (const [keyName, rawCombo, action] of bindings) {
    const accel = toElectronAccelerator(rawCombo);
    if (!accel || seenAccelerators.has(accel)) {
      registered[keyName] = false;
      continue;
    }
    seenAccelerators.add(accel);
    try {
      const ok = globalShortcut.register(accel, () => sendHotkeyToStudio(action));
      registered[keyName] = Boolean(ok);
    } catch {
      registered[keyName] = false;
    }
  }
  return registered;
}

function setupDisplayCaptureHandler() {
  // Native Electron display/game capture honoring the exact Game Window or Display chosen in Kexo Studio
  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      try {
        if (pendingAudioLoopbackOnly) {
          pendingAudioLoopbackOnly = false;
          const screensOnly = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: 1, height: 1 },
          });
          const primaryScreen = screensOnly[0] || null;
          if (!primaryScreen) {
            callback({});
            return;
          }
          callback({
            video: primaryScreen,
            audio: 'loopback',
          });
          return;
        }
        const sources = await desktopCapturer.getSources({
          types: ['window', 'screen'],
          thumbnailSize: { width: 1, height: 1 },
        });
        let chosen = null;
        if (pendingCaptureSourceId) {
          chosen = sources.find((s) => s.id === pendingCaptureSourceId) || null;
          pendingCaptureSourceId = null;
        }
        // When no explicit window handle was requested, prefer primary screen DXGI/WGC output capture
        // over window-thumbnail capture (window handles on Windows often throttle to ~30 FPS or miss flip-model DX12 swapchains).
        if (!chosen) {
          chosen = sources.find((s) => s.id.startsWith('screen:')) || null;
        }
        if (!chosen && detectedGameTitle) {
          const needle = detectedGameTitle.toLowerCase();
          const winNeedle = (detectedGameWindowTitle || '').toLowerCase();
          chosen =
            sources.find((s) => {
              if (s.id.startsWith('screen:')) return false;
              const lower = (s.name || '').toLowerCase();
              if (!lower || lower.startsWith('kexo studio')) return false;
              if (lower.includes(needle) || (winNeedle && lower.includes(winNeedle))) return true;
              const matched = matchWindowTitleToGame(s.name);
              return Boolean(matched && matched.toLowerCase() === needle);
            }) || null;
        }
        if (!chosen) {
          chosen = sources[0] || null;
        }
        if (!chosen) {
          callback({});
          return;
        }
        callback({
          video: chosen,
          audio: IS_WIN ? 'loopback' : undefined,
        });
      } catch {
        callback({});
      }
    }
  );
}

function createApplicationMenu() {
  const template = [
    ...(IS_MAC
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Start / Stop Recording',
          accelerator: 'F9',
          click: () => sendHotkeyToStudio('toggle_record'),
        },
        {
          label: 'Pause / Resume Recording',
          accelerator: 'F10',
          click: () => sendHotkeyToStudio('pause_resume'),
        },
        {
          label: 'Toggle In-Game HUD',
          accelerator: 'F8',
          click: () => sendHotkeyToStudio('toggle_hud'),
        },
        { type: 'separator' },
        IS_MAC ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow() {
  const iconPath = resolveIconPath();
  const display = screen.getPrimaryDisplay().workAreaSize;
  const isVertical = display.height > display.width;

  const boundsFile = path.join(app.getPath('userData'), 'kexo-window-bounds.json');
  let savedBounds = null;
  try {
    if (fs.existsSync(boundsFile)) {
      const parsed = JSON.parse(fs.readFileSync(boundsFile, 'utf8'));
      if (
        parsed &&
        typeof parsed.width === 'number' &&
        typeof parsed.height === 'number' &&
        parsed.width >= 420 &&
        parsed.height >= 540
      ) {
        savedBounds = parsed;
      }
    }
  } catch {
    savedBounds = null;
  }

  const initialWidth = savedBounds
    ? Math.min(savedBounds.width, display.width)
    : isVertical
      ? Math.min(1080, display.width)
      : Math.min(1480, display.width);
  const initialHeight = savedBounds
    ? Math.min(savedBounds.height, display.height)
    : isVertical
      ? Math.min(1860, display.height)
      : Math.min(940, display.height);

  mainWindow = new BrowserWindow({
    width: initialWidth,
    height: initialHeight,
    minWidth: 420,
    minHeight: 540,
    resizable: true,
    maximizable: true,
    fullscreenable: true,
    title: `Kexo Studio v${APP_VERSION}`,
    backgroundColor: '#070709',
    icon: iconPath || undefined,
    show: false,
    autoHideMenuBar: !IS_MAC,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  if (savedBounds && savedBounds.isMaximized) {
    mainWindow.maximize();
  }

  let saveBoundsTimer = null;
  const scheduleSaveBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (saveBoundsTimer) clearTimeout(saveBoundsTimer);
    saveBoundsTimer = setTimeout(() => {
      try {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const isMaximized = mainWindow.isMaximized();
        const b = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
        fs.writeFileSync(
          boundsFile,
          JSON.stringify({ width: b.width, height: b.height, isMaximized }),
          'utf8'
        );
      } catch {
        // ignore disk write errors
      }
    }, 350);
  };
  mainWindow.on('resize', scheduleSaveBounds);
  mainWindow.on('maximize', scheduleSaveBounds);
  mainWindow.on('unmaximize', scheduleSaveBounds);
  // Immediately hide In-Game HUD when user Alt-Tabs into Kexo Studio, and restore when switching back to game
  mainWindow.on('focus', () => syncHudWindow());
  mainWindow.on('blur', () => syncHudWindow());

  // Allow Firebase/Google Sign-In popup windows natively; open other external links in OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      if (!url || url === 'about:blank') {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            backgroundColor: '#09090B',
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }
      const parsed = new URL(url);
      const isAuthPopup =
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === 'accounts.google.com' ||
        parsed.hostname.endsWith('.firebaseapp.com') ||
        parsed.hostname.endsWith('.web.app') ||
        parsed.hostname.endsWith('.google.com');
      if (isAuthPopup) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            backgroundColor: '#09090B',
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        void shell.openExternal(parsed.toString());
      }
    } catch {
      // ignore invalid URLs
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Auto-recover cleanly if Chromium renderer or GPU ever crashes (prevents permanent black screen & flushes footage!)
  mainWindow.webContents.on('render-process-gone', async (_event, details) => {
    const savedFiles = await flushAllDiskStreams(`renderer-${details?.reason || 'crashed'}`);
    liveState.isRecording = false;
    liveState.isPaused = false;
    updateTrayMenu();
    syncHudWindow();
    lastCrashRecovery = {
      reason: details?.reason || 'crashed',
      savedFiles,
      ts: Date.now(),
    };
    if (mainWindow && !mainWindow.isDestroyed() && !isQuitting) {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          void mainWindow.loadURL(localAppOrigin);
        }
      }, 350);
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && tray && liveState.isRecording) {
      event.preventDefault();
      mainWindow?.hide();
      return;
    }
    // Closing the Studio window while not recording cleanly tears down the HUD & exits
    isQuitting = true;
    destroyHudWindow();
    stopGameDetectionLoop();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    destroyHudWindow();
    stopGameDetectionLoop();
    if (!IS_MAC) {
      isQuitting = true;
      app.quit();
    }
  });

  await mainWindow.loadURL(localAppOrigin);
}

function sanitizeFilename(raw) {
  const base = path.basename(String(raw || 'Kexo_Recording.webm'));
  const clean = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return clean || `Kexo_Recording_${Date.now()}.webm`;
}

function parseSemver(v) {
  const parts = String(v || '0.0.0')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((n) => {
      const p = Number.parseInt(n, 10);
      return Number.isFinite(p) && p >= 0 ? p : 0;
    });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isSemverNewer(current, candidate) {
  const [c1, c2, c3] = parseSemver(current);
  const [n1, n2, n3] = parseSemver(candidate);
  if (n1 !== c1) return n1 > c1;
  if (n2 !== c2) return n2 > c2;
  return n3 > c3;
}

function sanitizeRepoSlug(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  if (!/^[A-Za-z0-9_.-]{1,64}\/[A-Za-z0-9_.-]{1,100}$/.test(cleaned)) return '';
  if (cleaned.includes('..')) return '';
  return cleaned;
}

function pickNativeAssetForPlatform(assets) {
  const list = Array.isArray(assets) ? assets : [];
  if (IS_WIN) {
    const isPortableExec = Boolean(process.env.PORTABLE_EXECUTABLE_DIR);
    if (isPortableExec) {
      const portable = list.find((a) => /portable.*\.exe$/i.test(a.name || ''));
      if (portable) return portable;
    }
    return (
      list.find((a) => /setup.*\.exe$/i.test(a.name || '')) ||
      list.find((a) => /\.exe$/i.test(a.name || '')) ||
      null
    );
  }
  if (IS_MAC) {
    return list.find((a) => /\.dmg$/i.test(a.name || '')) || null;
  }
  return (
    list.find((a) => /\.AppImage$/i.test(a.name || '')) ||
    list.find((a) => /\.deb$/i.test(a.name || '')) ||
    null
  );
}

async function checkNativeReleaseUpdate(opts = {}) {
  const repo = sanitizeRepoSlug(opts.repo || RELEASE_CONFIG.githubRepo || '');
  if (!repo) {
    return {
      ok: true,
      status: 'up-to-date',
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      configuredRepo: '',
      highlights: [],
      message: `Kexo Studio v${APP_VERSION} is up to date (auto-update feed activates automatically on GitHub Actions builds).`,
    };
  }

  const channel = opts.channel === 'beta' ? 'beta' : 'stable';
  const endpoint =
    channel === 'beta'
      ? `https://api.github.com/repos/${repo}/releases?per_page=5`
      : `https://api.github.com/repos/${repo}/releases/latest`;

  try {
    const res = await fetch(endpoint, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `KexoStudio/${APP_VERSION}`,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      return {
        ok: false,
        status: 'error',
        currentVersion: APP_VERSION,
        latestVersion: APP_VERSION,
        configuredRepo: repo,
        error: `Update feed returned HTTP ${res.status}.`,
      };
    }

    const raw = await res.json();
    const release = Array.isArray(raw)
      ? raw.find((r) => (channel === 'beta' ? true : !r.prerelease)) || raw[0]
      : raw;

    if (!release || !release.tag_name) {
      return {
        ok: true,
        status: 'up-to-date',
        currentVersion: APP_VERSION,
        latestVersion: APP_VERSION,
        configuredRepo: repo,
        highlights: [],
      };
    }

    const latestVersion = String(release.tag_name).replace(/^v/i, '').trim() || APP_VERSION;
    const asset = pickNativeAssetForPlatform(release.assets);
    const hasUpdate = isSemverNewer(APP_VERSION, latestVersion) && Boolean(asset?.browser_download_url);
    const highlights = String(release.body || '')
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter((line) => line.length >= 6 && !line.startsWith('#'))
      .slice(0, 6);

    const result = {
      ok: true,
      status: hasUpdate ? 'available' : 'up-to-date',
      currentVersion: APP_VERSION,
      latestVersion,
      configuredRepo: repo,
      releaseName: release.name || `Kexo Studio v${latestVersion}`,
      publishedAt: release.published_at || null,
      releaseUrl: release.html_url || `https://github.com/${repo}/releases`,
      assetName: asset?.name || '',
      assetSizeBytes: Number(asset?.size) || 0,
      downloadUrl: asset?.browser_download_url || '',
      highlights,
    };

    if (hasUpdate) {
      latestNativeUpdate = result;
    }
    return result;
  } catch (err) {
    return {
      ok: false,
      status: 'error',
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      configuredRepo: repo,
      error: err instanceof Error ? err.message : 'Unable to reach update server.',
    };
  }
}

function sendUpdaterProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('kexo:updater-progress', payload);
  }
}

async function downloadAndInstallNativeUpdate(opts = {}) {
  if (updateDownloadInProgress) {
    return { ok: false, error: 'An update download is already in progress.' };
  }
  const target =
    opts.downloadUrl && opts.assetName
      ? { downloadUrl: String(opts.downloadUrl), assetName: sanitizeFilename(opts.assetName) }
      : latestNativeUpdate && latestNativeUpdate.downloadUrl
        ? { downloadUrl: latestNativeUpdate.downloadUrl, assetName: sanitizeFilename(latestNativeUpdate.assetName) }
        : null;

  if (!target) {
    const fresh = await checkNativeReleaseUpdate(opts);
    if (!fresh.ok || fresh.status !== 'available' || !fresh.downloadUrl) {
      return { ok: false, error: fresh.error || 'No newer installer available right now.' };
    }
    latestNativeUpdate = fresh;
  }

  const downloadUrl = target?.downloadUrl || latestNativeUpdate.downloadUrl;
  const assetName = target?.assetName || sanitizeFilename(latestNativeUpdate.assetName);

  // Strict host allowlist for downloaded installer binaries
  try {
    const parsedUrl = new URL(downloadUrl);
    const allowedHost =
      parsedUrl.hostname === 'github.com' ||
      parsedUrl.hostname.endsWith('.githubusercontent.com');
    if (parsedUrl.protocol !== 'https:' || !allowedHost) {
      return { ok: false, error: 'Untrusted update download URL blocked.' };
    }
  } catch {
    return { ok: false, error: 'Invalid update download URL.' };
  }

  updateDownloadInProgress = true;
  const updateDir = path.join(app.getPath('temp'), 'kexo-studio-updates');
  const destPath = path.join(updateDir, assetName);

  try {
    fs.mkdirSync(updateDir, { recursive: true });
    sendUpdaterProgress({ phase: 'downloading', percent: 0, downloadedBytes: 0, totalBytes: 0, assetName });

    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': `KexoStudio/${APP_VERSION}` },
      redirect: 'follow',
    });
    if (!res.ok || !res.body) {
      throw new Error(`Download failed (HTTP ${res.status})`);
    }

    const totalBytes = Number(res.headers.get('content-length')) || 0;
    const fh = await fs.promises.open(destPath, 'w');
    let downloadedBytes = 0;
    let lastEmitTs = 0;

    try {
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          await fh.write(Buffer.from(value));
          downloadedBytes += value.byteLength;
          const now = Date.now();
          if (now - lastEmitTs >= 180) {
            lastEmitTs = now;
            const percent = totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
            sendUpdaterProgress({
              phase: 'downloading',
              percent,
              downloadedBytes,
              totalBytes,
              assetName,
            });
          }
        }
      }
      await fh.datasync();
    } finally {
      await fh.close();
    }

    if (downloadedBytes < 1024 * 1024) {
      throw new Error('Downloaded update file appears incomplete.');
    }

    sendUpdaterProgress({
      phase: 'installing',
      percent: 100,
      downloadedBytes,
      totalBytes: Math.max(totalBytes, downloadedBytes),
      assetName,
      filePath: destPath,
    });

    // Flush any recordings before quitting to install update
    await flushAllDiskStreams('app-update');

    if (IS_WIN) {
      const child = spawn(destPath, [], { detached: true, stdio: 'ignore' });
      child.unref();
      setTimeout(() => {
        isQuitting = true;
        app.quit();
      }, 450);
    } else if (IS_MAC) {
      await shell.openPath(destPath);
    } else {
      try {
        fs.chmodSync(destPath, 0o755);
      } catch {
        // ignore chmod errors on non-AppImage
      }
      shell.showItemInFolder(destPath);
    }

    return { ok: true, filePath: destPath, downloadedBytes };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Update download failed.';
    sendUpdaterProgress({ phase: 'error', percent: 0, error: msg, assetName });
    return { ok: false, error: msg };
  } finally {
    updateDownloadInProgress = false;
  }
}

async function flushAllDiskStreams(reason = 'shutdown') {
  const savedFiles = [];
  const entries = Array.from(activeDiskStreams.entries());
  activeDiskStreams.clear();
  for (const [, entry] of entries) {
    try {
      await entry.writeChain.catch(() => {});
      await entry.fh.datasync().catch(() => {});
      await entry.fh.close().catch(() => {});
      if (entry.totalBytes > 0) {
        savedFiles.push({
          filePath: entry.filePath,
          totalBytes: entry.totalBytes,
          reason,
        });
      }
    } catch {
      // ignore close errors during emergency flush
    }
  }
  return savedFiles;
}

function setupIpcHandlers() {
  ipcMain.handle('kexo:platform-info', () => {
    const lanIps = getLanIpv4Addresses();
    const port = localServerPort || 3000;
    return {
      isNativeDesktop: true,
      platform: process.platform,
      arch: process.arch,
      appVersion: APP_VERSION,
      electronVersion: process.versions.electron,
      hotkeysSupported: true,
      captureExcludedHudSupported: IS_WIN || IS_MAC,
      lanOrigins: lanIps.map((ip) => `http://${ip}:${port}`),
    };
  });

  ipcMain.handle('kexo:register-hotkeys', (_event, config) => {
    if (config && typeof config === 'object') {
      activeHotkeysConfig = {
        enabled: config.enabled !== false,
        hotkeys: {
          ...activeHotkeysConfig.hotkeys,
          ...(config.hotkeys || {}),
        },
      };
    }
    const registered = registerDynamicGlobalHotkeys(activeHotkeysConfig);
    updateTrayMenu();
    return { ok: true, registered };
  });

  ipcMain.handle('kexo:sync-state', (_event, patch) => {
    if (!patch || typeof patch !== 'object') return { ok: false };
    const rawOpacity = typeof patch.hudOpacity === 'number' ? patch.hudOpacity : 0.92;
    const normOpacity = rawOpacity > 1 ? rawOpacity / 100 : rawOpacity;
    liveState = {
      isRecording: Boolean(patch.isRecording),
      isPaused: Boolean(patch.isPaused),
      isLive: Boolean(patch.isLive),
      recordDurationSec: Math.max(0, Number(patch.recordDurationSec) || 0),
      liveFps: Math.max(1, Math.min(360, Number(patch.liveFps) || 60)),
      targetFps: Math.max(15, Math.min(360, Number(patch.targetFps) || liveState.targetFps || 60)),
      gameFps:
        typeof patch.gameFps === 'number' && patch.gameFps > 0
          ? Math.max(1, Math.min(360, Math.round(patch.gameFps)))
          : null,
      recFps:
        typeof patch.recFps === 'number' && patch.recFps > 0
          ? Math.max(1, Math.min(360, Math.round(patch.recFps)))
          : null,
      frameTimeMs:
        typeof patch.frameTimeMs === 'number' && patch.frameTimeMs > 0
          ? Number(patch.frameTimeMs.toFixed(1))
          : 16.7,
      fpsIsLiveMeasured: Boolean(patch.fpsIsLiveMeasured),
      fpsBadgeLabel:
        typeof patch.fpsBadgeLabel === 'string' ? patch.fpsBadgeLabel.slice(0, 36) : '',
      droppedFrames: Math.max(0, Math.round(Number(patch.droppedFrames) || 0)),
      remainingDiskTimeLabel:
        typeof patch.remainingDiskTimeLabel === 'string'
          ? patch.remainingDiskTimeLabel.slice(0, 32)
          : '',
      gameName: typeof patch.gameName === 'string' ? patch.gameName.slice(0, 80) : '',
      hudEnabled: Boolean(patch.hudEnabled),
      hudCorner:
        patch.hudCorner === 'top-left' ||
        patch.hudCorner === 'bottom-left' ||
        patch.hudCorner === 'bottom-right'
          ? patch.hudCorner
          : 'top-right',
      hudOpacity: Math.max(0.35, Math.min(1, normOpacity)),
      hudShowFps: patch.hudShowFps !== false,
      hudShowTimer: patch.hudShowTimer !== false,
      hudShowGameName: patch.hudShowGameName !== false,
      resolutionLabel:
        typeof patch.resolutionLabel === 'string'
          ? patch.resolutionLabel.slice(0, 32)
          : '1920×1080',
      bitrateKbps: Math.max(500, Math.min(250000, Number(patch.bitrateKbps) || 16000)),
      codecLabel: typeof patch.codecLabel === 'string' ? patch.codecLabel.slice(0, 24) : 'VP9',
      micMuted: Boolean(patch.micMuted),
      privacyShieldActive: Boolean(patch.privacyShieldActive),
      hotkeyStart: typeof patch.hotkeyStart === 'string' ? patch.hotkeyStart.slice(0, 24) : 'F9',
      hotkeyPause: typeof patch.hotkeyPause === 'string' ? patch.hotkeyPause.slice(0, 24) : 'F10',
      hotkeyStop:
        typeof patch.hotkeyStop === 'string' ? patch.hotkeyStop.slice(0, 24) : 'Shift+F9',
      hudShowInGameChat: patch.hudShowInGameChat !== false,
      inGameChatLines: Array.isArray(patch.inGameChatLines)
        ? patch.inGameChatLines.slice(-4).map((l) => ({
            id: String(l?.id || '').slice(0, 48),
            tag: String(l?.tag || 'KX').slice(0, 4),
            tagColor: typeof l?.tagColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(l.tagColor) ? l.tagColor : '#38BDF8',
            author: String(l?.author || 'Viewer').slice(0, 24),
            text: String(l?.text || '').slice(0, 120),
          }))
        : [],
      healthWarning: typeof patch.healthWarning === 'string' ? patch.healthWarning.slice(0, 80) : '',
      hardwareTelemetryLine:
        typeof patch.hardwareTelemetryLine === 'string'
          ? patch.hardwareTelemetryLine.slice(0, 96)
          : '',
    };
    syncRecordingOsBoost(Boolean(liveState.isRecording || liveState.isLive));
    syncHudWindow();
    updateTrayMenu();
    return { ok: true };
  });

  ipcMain.handle('kexo:get-capture-sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['window', 'screen'],
      thumbnailSize: { width: 420, height: 236 },
      fetchWindowIcons: true,
    });
    const detectedLower = (detectedGameTitle || '').toLowerCase();
    return sources
      .filter((s) => {
        const name = (s.name || '').trim();
        const lower = name.toLowerCase();
        if (!name) return false;
        if (s.id.startsWith('screen:')) return true;
        if (lower.startsWith('kexo studio') || lower === 'program manager' || lower === 'windows input experience') {
          return false;
        }
        return true;
      })
      .map((s) => {
        const isScreen = s.id.startsWith('screen:');
        const matchedTitle = !isScreen ? matchWindowTitleToGame(s.name) : null;
        const matchesActiveDetected =
          !isScreen &&
          Boolean(detectedLower) &&
          (s.name.toLowerCase().includes(detectedLower) ||
            (detectedGameWindowTitle && s.name.toLowerCase().includes(detectedGameWindowTitle.toLowerCase())));
        const isLikelyGame = Boolean(matchedTitle || matchesActiveDetected);
        return {
          id: s.id,
          name: s.name,
          isScreen,
          isLikelyGame,
          detectedGameTitle: matchesActiveDetected ? detectedGameTitle : matchedTitle,
          thumbnailDataUrl: s.thumbnail ? s.thumbnail.toDataURL() : '',
          appIconDataUrl: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : '',
        };
      });
  });

  ipcMain.handle('kexo:select-capture-source', (_event, sourceId) => {
    pendingCaptureSourceId = typeof sourceId === 'string' && sourceId.trim() ? sourceId.trim() : null;
    return { ok: true, sourceId: pendingCaptureSourceId };
  });

  ipcMain.handle('kexo:prepare-audio-loopback', () => {
    pendingAudioLoopbackOnly = true;
    return { ok: true };
  });

  // Multi-monitor listing for DXGI ddagrab `output_idx` targeting
  ipcMain.handle('kexo:list-monitors', () => {
    try {
      const primary = screen.getPrimaryDisplay();
      const all = screen.getAllDisplays();
      const ordered = [...all].sort((a, b) => {
        if (a.id === primary.id) return -1;
        if (b.id === primary.id) return 1;
        return a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y;
      });
      return {
        ok: true,
        monitors: ordered.map((d, idx) => {
          const sf = d.scaleFactor || 1;
          const physW = Math.round((d.size?.width || 1920) * sf);
          const physH = Math.round((d.size?.height || 1080) * sf);
          const hz = Math.round(d.displayFrequency || 60);
          return {
            index: idx,
            id: d.id,
            label: `Monitor ${idx + 1}${d.id === primary.id ? ' (Primary)' : ''} · ${physW}×${physH} @ ${hz}Hz`,
            width: physW,
            height: physH,
            refreshRate: hz,
            scaleFactor: sf,
            isPrimary: d.id === primary.id,
          };
        }),
      };
    } catch (err) {
      return {
        ok: false,
        monitors: [],
        error: err instanceof Error ? err.message : 'Unable to enumerate displays.',
      };
    }
  });

  // Zero-setup local loopback PCM audio pipe for feeding Windows WASAPI audio straight into FFmpeg
  // Includes a 20ms stereo s16le comfort-silence keepalive (3,840 bytes @ 48kHz) if an audio device
  // unplugs or renderer stalls during heavy DX12 loading screens, preventing FFmpeg audio queue hangs.
  const COMFORT_SILENCE_20MS_48K_STEREO = Buffer.alloc(3840);
  ipcMain.handle('kexo:audio-pipe-open', async (_event, opts) => {
    const channel = opts?.channel === 'mic' ? 'mic' : 'game';
    const existing = nativeAudioPipes.get(channel);
    if (existing) {
      try {
        if (existing.keepaliveTimer) clearInterval(existing.keepaliveTimer);
        existing.socket?.destroy();
        existing.server?.close();
      } catch {
        // ignore
      }
      nativeAudioPipes.delete(channel);
    }
    return new Promise((resolve) => {
      const entry = {
        channel,
        server: null,
        socket: null,
        pendingChunks: [],
        pendingBytes: 0,
        connectTimeMs: 0,
        totalFramesWritten: 0,
        lastPcmTs: Date.now(),
        keepaliveTimer: null,
      };
      const server = net.createServer((socket) => {
        socket.setNoDelay(true);
        const now = Date.now();
        entry.socket = socket;
        entry.connectTimeMs = now;
        entry.totalFramesWritten = 0;
        entry.lastPcmTs = now;
        // Discard any pre-connection PCM chunks buffered while FFmpeg was spawning so audio sample 0
        // (PTS = 0.000s) starts at the exact instant FFmpeg connects and initializes ddagrab!
        entry.pendingChunks = [];
        entry.pendingBytes = 0;
        socket.on('error', () => {
          if (entry.socket === socket) entry.socket = null;
        });
        socket.on('close', () => {
          if (entry.socket === socket) entry.socket = null;
        });
      });
      entry.server = server;
      // Continuous 1.0x wall-clock 48kHz stereo PCM pacer: Windows WASAPI loopback pauses callbacks
      // whenever game audio is completely silent, which otherwise starves FFmpeg's MP4 muxer interleave
      // queue and stalls ddagrab video capture. Whenever real PCM pauses >= 45ms, fill exact wall-clock
      // deficit frames at 48,000 Hz so A/V muxing stays locked at 1.00x realtime with zero drift.
      entry.keepaliveTimer = setInterval(() => {
        try {
          if (!entry.socket || entry.socket.destroyed || entry.connectTimeMs <= 0) return;
          const now = Date.now();
          if (now - entry.lastPcmTs < 45) return;
          const expectedFrames = Math.floor(((now - entry.connectTimeMs) * 48000) / 1000);
          const deficitFrames = expectedFrames - entry.totalFramesWritten;
          if (deficitFrames >= 480 && entry.socket.writableLength <= 128 * 1024) {
            const fillFrames = Math.min(deficitFrames, 4800);
            const silenceBuf =
              fillFrames === 960 ? COMFORT_SILENCE_20MS_48K_STEREO : Buffer.alloc(fillFrames * 4);
            entry.socket.write(silenceBuf);
            entry.totalFramesWritten += fillFrames;
          }
        } catch {
          // ignore transient socket keepalive errors
        }
      }, 20);
      server.on('error', (err) => {
        if (entry.keepaliveTimer) {
          clearInterval(entry.keepaliveTimer);
          entry.keepaliveTimer = null;
        }
        resolve({ ok: false, error: err?.message || 'Unable to bind local audio pipe.' });
      });
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = addr && typeof addr === 'object' ? addr.port : 0;
        if (!port) {
          if (entry.keepaliveTimer) {
            clearInterval(entry.keepaliveTimer);
            entry.keepaliveTimer = null;
          }
          server.close();
          resolve({ ok: false, error: 'Failed to allocate local audio pipe port.' });
          return;
        }
        nativeAudioPipes.set(channel, entry);
        resolve({ ok: true, port, channel });
      });
    });
  });

  ipcMain.on('kexo:audio-pipe-pcm', (_event, channel, bytes) => {
    const entry = nativeAudioPipes.get(channel === 'mic' ? 'mic' : 'game');
    if (!entry || !bytes) return;
    try {
      const rawBuf = Buffer.isBuffer(bytes)
        ? bytes
        : ArrayBuffer.isView(bytes)
          ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
          : Buffer.from(bytes);
      // Enforce strict 4-byte stereo s16le frame alignment (2ch * 2 bytes/sample)
      const alignedLen = rawBuf.length - (rawBuf.length % 4);
      if (alignedLen <= 0) return;
      const buf = alignedLen === rawBuf.length ? rawBuf : rawBuf.subarray(0, alignedLen);
      const now = Date.now();
      entry.lastPcmTs = now;
      if (entry.socket && !entry.socket.destroyed) {
        // 384 KB = ~2.0s of 48kHz stereo PCM headroom so transient SSD/OS stalls never drop audio packets
        if (entry.socket.writableLength > 384 * 1024) return;
        let outBuf = buf;
        if (entry.connectTimeMs > 0) {
          const expectedFrames = Math.floor(((now - entry.connectTimeMs) * 48000) / 1000);
          const maxAllowedFrames = expectedFrames + 7200; // cap burst lead at +150ms
          const allowedNewFrames = maxAllowedFrames - entry.totalFramesWritten;
          if (allowedNewFrames <= 0) return;
          const framesInBuf = outBuf.length >> 2;
          if (framesInBuf > allowedNewFrames) {
            outBuf = outBuf.subarray(outBuf.length - allowedNewFrames * 4);
          }
        }
        entry.socket.write(outBuf);
        entry.totalFramesWritten += outBuf.length >> 2;
      } else {
        entry.pendingChunks.push(buf);
        entry.pendingBytes += buf.length;
        while (entry.pendingBytes > 128 * 1024 && entry.pendingChunks.length > 1) {
          const dropped = entry.pendingChunks.shift();
          entry.pendingBytes -= dropped ? dropped.length : 0;
        }
      }
    } catch {
      // ignore transient socket errors
    }
  });

  ipcMain.handle('kexo:audio-pipe-close', async () => {
    closeAllNativeAudioPipes();
    return { ok: true };
  });

  ipcMain.handle('kexo:get-detected-game', () => ({
    detectedGame: detectedGameTitle || null,
    processName: detectedGameProcess || null,
    windowTitle: detectedGameWindowTitle || null,
    runningGames: detectedRunningGames,
  }));

  function getDesktopPrefsPath() {
    return path.join(app.getPath('userData'), 'kexo-desktop-prefs.json');
  }

  function loadDesktopRecordingFolder() {
    try {
      const p = getDesktopPrefsPath();
      if (!fs.existsSync(p)) return null;
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      const saved = typeof parsed?.recordingFolderPath === 'string' ? parsed.recordingFolderPath.trim() : '';
      return saved ? path.resolve(saved) : null;
    } catch {
      return null;
    }
  }

  function saveDesktopRecordingFolder(dirPath) {
    try {
      const p = getDesktopPrefsPath();
      let existing = {};
      if (fs.existsSync(p)) {
        try {
          existing = JSON.parse(fs.readFileSync(p, 'utf8')) || {};
        } catch {
          existing = {};
        }
      }
      existing.recordingFolderPath = dirPath ? path.resolve(dirPath) : '';
      fs.writeFileSync(p, JSON.stringify(existing, null, 2), 'utf8');
    } catch {
      // ignore prefs write errors
    }
  }

  function resolveRecordingTargetDir(requestedDir) {
    const defaultDir = path.resolve(path.join(app.getPath('videos'), 'Kexo Recordings'));
    const candidates = [];
    if (requestedDir && typeof requestedDir === 'string' && requestedDir.trim()) {
      candidates.push(path.resolve(requestedDir.trim()));
    }
    const persisted = loadDesktopRecordingFolder();
    if (persisted && !candidates.includes(persisted)) {
      candidates.push(persisted);
    }
    candidates.push(defaultDir);

    for (const candidate of candidates) {
      try {
        fs.mkdirSync(candidate, { recursive: true });
        allowedRecordingDirs.add(candidate);
        return candidate;
      } catch {
        // Try next candidate if drive is disconnected or read-only
      }
    }
    fs.mkdirSync(defaultDir, { recursive: true });
    allowedRecordingDirs.add(defaultDir);
    return defaultDir;
  }

  ipcMain.handle('kexo:get-recording-folder', () => {
    const saved = loadDesktopRecordingFolder();
    if (saved) allowedRecordingDirs.add(saved);
    return {
      ok: true,
      path: saved || null,
      defaultPath: path.resolve(path.join(app.getPath('videos'), 'Kexo Recordings')),
    };
  });

  ipcMain.handle('kexo:set-recording-folder', (_event, dirPath) => {
    const clean = typeof dirPath === 'string' && dirPath.trim() ? path.resolve(dirPath.trim()) : null;
    saveDesktopRecordingFolder(clean);
    if (clean) allowedRecordingDirs.add(clean);
    return { ok: true, path: clean };
  });

  ipcMain.handle('kexo:disk-free-space', (_event, dirPath) => {
    const targetDir = resolveRecordingTargetDir(dirPath);
    const freeBytes = queryDiskFreeBytes(targetDir);
    return { ok: true, path: targetDir, freeBytes };
  });

  // Permanent Native Disk Settings Vault (%APPDATA%\Kexo Studio\kexo-studio-storage.json)
  // Includes a rolling `.bak` mirror so an OS crash or power cut during write never loses user settings.
  function getPersistentVaultPath() {
    return path.join(app.getPath('userData'), 'kexo-studio-storage.json');
  }

  function isAllowedVaultKey(key) {
    if (typeof key !== 'string') return false;
    const trimmed = key.trim();
    if (!trimmed || trimmed.length > 120) return false;
    return (
      trimmed.startsWith('kexo_') ||
      trimmed.startsWith('kexo-') ||
      trimmed.startsWith('trgvc_')
    );
  }

  function parseVaultJsonSafe(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const clean = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (isAllowedVaultKey(k) && typeof v === 'string') {
          clean[k] = v;
        }
      }
      return clean;
    } catch {
      return null;
    }
  }

  function readPersistentVault() {
    const vaultPath = getPersistentVaultPath();
    const bakPath = `${vaultPath}.bak`;
    let primaryRaw = null;
    let bakRaw = null;
    try {
      if (fs.existsSync(vaultPath)) primaryRaw = fs.readFileSync(vaultPath, 'utf8');
    } catch {
      primaryRaw = null;
    }
    try {
      if (fs.existsSync(bakPath)) bakRaw = fs.readFileSync(bakPath, 'utf8');
    } catch {
      bakRaw = null;
    }
    const primary = parseVaultJsonSafe(primaryRaw);
    if (primary && Object.keys(primary).length > 0) {
      return primary;
    }
    const backup = parseVaultJsonSafe(bakRaw);
    if (backup && Object.keys(backup).length > 0) {
      // Self-heal corrupted or truncated primary vault immediately
      try {
        fs.writeFileSync(vaultPath, JSON.stringify(backup, null, 2), 'utf8');
      } catch {
        // ignore
      }
      return backup;
    }
    return primary || backup || {};
  }

  function writePersistentVaultAtomic(vaultObj) {
    try {
      const vaultPath = getPersistentVaultPath();
      const bakPath = `${vaultPath}.bak`;
      fs.mkdirSync(path.dirname(vaultPath), { recursive: true });
      const payload = JSON.stringify(vaultObj, null, 2);
      const tmpPath = `${vaultPath}.tmp-${process.pid}-${Date.now()}`;
      fs.writeFileSync(tmpPath, payload, 'utf8');
      // Rotate current healthy primary into .bak before replacing
      if (fs.existsSync(vaultPath)) {
        try {
          const existingStat = fs.statSync(vaultPath);
          if (existingStat.size > 4) {
            fs.copyFileSync(vaultPath, bakPath);
          }
        } catch {
          // ignore backup copy race
        }
      }
      fs.renameSync(tmpPath, vaultPath);
      return true;
    } catch {
      return false;
    }
  }

  function mergeIntoPersistentVault(entries) {
    if (!entries || typeof entries !== 'object') return false;
    const current = readPersistentVault();
    let changed = false;
    for (const [k, v] of Object.entries(entries)) {
      if (!isAllowedVaultKey(k) || typeof v !== 'string') continue;
      if (v.length > 2 * 1024 * 1024) continue;
      if (current[k] !== v) {
        current[k] = v;
        changed = true;
      }
    }
    if (!changed) return true;
    return writePersistentVaultAtomic(current);
  }

  ipcMain.on('kexo:storage-load-sync', (event) => {
    event.returnValue = readPersistentVault();
  });

  ipcMain.handle('kexo:storage-save', (_event, entries) => {
    return { ok: mergeIntoPersistentVault(entries) };
  });

  ipcMain.on('kexo:storage-flush-sync', (event, entries) => {
    event.returnValue = mergeIntoPersistentVault(entries);
  });

  ipcMain.handle('kexo:storage-remove', (_event, key) => {
    if (!isAllowedVaultKey(key)) return { ok: false };
    const current = readPersistentVault();
    if (Object.prototype.hasOwnProperty.call(current, key)) {
      delete current[key];
      writePersistentVaultAtomic(current);
    }
    return { ok: true };
  });

  ipcMain.handle('kexo:pick-recording-folder', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
    const currentSaved = loadDesktopRecordingFolder();
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose Kexo Recordings Folder (SSD / HDD)',
      defaultPath: currentSaved && fs.existsSync(currentSaved) ? currentSaved : undefined,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false };
    }
    const chosen = path.resolve(result.filePaths[0]);
    allowedRecordingDirs.add(chosen);
    saveDesktopRecordingFolder(chosen);
    return { ok: true, path: chosen };
  });

  ipcMain.handle('kexo:open-recordings-folder', async (_event, dirPath) => {
    try {
      const target = resolveRecordingTargetDir(dirPath);
      await shell.openPath(target);
      return { ok: true, path: target };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Unable to open folder.' };
    }
  });

  ipcMain.handle('kexo:list-dshow-audio-devices', async () => {
    if (!IS_WIN) return { ok: true, devices: [] };
    try {
      const probe = await probeFfmpegCapabilities();
      if (!probe.available || !probe.ffmpegPath) return { ok: true, devices: [] };
      const stderrText = await new Promise((resolve) => {
        execFile(
          probe.ffmpegPath,
          ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'],
          { windowsHide: true, timeout: 4500 },
          (_err, _stdout, stderr) => resolve(String(stderr || ''))
        );
      });
      const devices = [];
      const seen = new Set();
      let inAudioSection = false;
      for (const line of String(stderrText).split(/\r?\n/)) {
        if (/DirectShow audio devices/i.test(line)) {
          inAudioSection = true;
          continue;
        }
        if (/DirectShow video devices/i.test(line)) {
          inAudioSection = false;
          continue;
        }
        const isAudioLine = inAudioSection || /\(audio\)/i.test(line);
        if (!isAudioLine || /Alternative name/i.test(line)) continue;
        const m = line.match(/"([^"]+)"/);
        if (m && m[1] && !seen.has(m[1])) {
          seen.add(m[1]);
          devices.push(m[1]);
        }
      }
      return { ok: true, devices };
    } catch {
      return { ok: true, devices: [] };
    }
  });

  // Real 16 MB sequential SSD write speed benchmark in the user's chosen recording folder
  ipcMain.handle('kexo:benchmark-ssd', async (_event, dirPath) => {
    const targetDir = resolveRecordingTargetDir(dirPath);
    const probeFile = path.join(targetDir, `.kexo_ssd_bench_${Date.now()}.tmp`);
    try {
      const totalBytes = 16 * 1024 * 1024; // 16 MB sequential burst
      const chunkBytes = 2 * 1024 * 1024; // 2 MB aligned blocks matching WebCodecs StreamTarget
      const block = Buffer.alloc(chunkBytes, 0x5a);
      const startNs = process.hrtime.bigint();
      const fd = fs.openSync(probeFile, 'w');
      try {
        for (let written = 0; written < totalBytes; written += chunkBytes) {
          fs.writeSync(fd, block, 0, chunkBytes, written);
        }
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      const elapsedSec = Math.max(0.001, Number(process.hrtime.bigint() - startNs) / 1e9);
      const writeMBps = Number(((totalBytes / (1024 * 1024)) / elapsedSec).toFixed(1));
      return {
        ok: true,
        writeMBps,
        elapsedMs: Math.round(elapsedSec * 1000),
        path: targetDir,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to write test file to SSD folder.',
        path: targetDir,
      };
    } finally {
      try {
        if (fs.existsSync(probeFile)) fs.unlinkSync(probeFile);
      } catch {
        // ignore cleanup error
      }
    }
  });

  ipcMain.handle('kexo:open-file', async (_event, filePath) => {
    try {
      if (!isAllowedRecordingFile(filePath)) {
        return { ok: false, error: 'File path is not an authorized Kexo recording.' };
      }
      const resolved = path.resolve(filePath);
      if (!fs.existsSync(resolved)) {
        return { ok: false, error: 'Recording file not found on disk.' };
      }
      const errMsg = await shell.openPath(resolved);
      if (errMsg) return { ok: false, error: errMsg };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Unable to open file.' };
    }
  });

  ipcMain.handle('kexo:show-in-folder', async (_event, filePath) => {
    try {
      if (!isAllowedRecordingFile(filePath)) {
        return { ok: false, error: 'File path is not an authorized Kexo recording.' };
      }
      const resolved = path.resolve(filePath);
      if (!fs.existsSync(resolved)) {
        return { ok: false, error: 'Recording file not found on disk.' };
      }
      shell.showItemInFolder(resolved);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Unable to locate file.' };
    }
  });

  ipcMain.handle('kexo:consume-crash-recovery', () => {
    const rec = lastCrashRecovery;
    lastCrashRecovery = null;
    return rec;
  });

  ipcMain.handle('kexo:updater-info', () => ({
    supported: true,
    currentVersion: APP_VERSION,
    configuredRepo: RELEASE_CONFIG.githubRepo || '',
    builtAt: RELEASE_CONFIG.builtAt || '',
    platform: process.platform,
    arch: process.arch,
  }));

  ipcMain.handle('kexo:updater-check', async (_event, opts) => {
    return checkNativeReleaseUpdate(opts || {});
  });

  ipcMain.handle('kexo:updater-download-install', async (_event, opts) => {
    return downloadAndInstallNativeUpdate(opts || {});
  });

  // Crash-proof low-level Node.js FileHandle disk writer (positional + sequential writes, true backpressure & 5s datasync!)
  ipcMain.handle('kexo:disk-open', async (_event, opts) => {
    try {
      const safeName = sanitizeFilename(opts?.filename);
      const targetDir = resolveRecordingTargetDir(opts?.directoryPath);
      const filePath = path.resolve(path.join(targetDir, safeName));
      const fh = await fs.promises.open(filePath, 'w');
      recordedFilePaths.add(filePath);
      const streamId = `kexo-disk-${++diskStreamCounter}`;
      activeDiskStreams.set(streamId, {
        fh,
        filePath,
        totalBytes: 0,
        lastSyncTs: Date.now(),
        writeChain: Promise.resolve(),
      });
      return { ok: true, streamId, filePath };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to open native disk file.',
      };
    }
  });

  ipcMain.handle('kexo:disk-write', async (_event, streamId, bytes, position) => {
    const entry = activeDiskStreams.get(streamId);
    if (!entry) return { ok: false, error: 'Stream closed.' };
    try {
      const buf = Buffer.isBuffer(bytes)
        ? bytes
        : ArrayBuffer.isView(bytes)
          ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
          : Buffer.from(bytes);
      if (buf.length === 0) {
        return { ok: true, bytesWritten: entry.totalBytes };
      }

      const hasExplicitPos = typeof position === 'number' && Number.isFinite(position) && position >= 0;
      const task = entry.writeChain.then(async () => {
        if (hasExplicitPos) {
          await entry.fh.write(buf, 0, buf.length, position);
          entry.totalBytes = Math.max(entry.totalBytes, position + buf.length);
        } else {
          await entry.fh.write(buf);
          entry.totalBytes += buf.length;
        }
        // Periodic crash-safety flush every 15s (never stalls hot NVMe writes every 5s!)
        const now = Date.now();
        if (now - entry.lastSyncTs >= 15000) {
          entry.lastSyncTs = now;
          entry.fh.datasync().catch(() => {});
        }
      });
      entry.writeChain = task.catch(() => {});
      await task;
      return { ok: true, bytesWritten: entry.totalBytes, filePath: entry.filePath };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Disk write failed.',
      };
    }
  });

  ipcMain.handle('kexo:disk-close', async (_event, streamId) => {
    const entry = activeDiskStreams.get(streamId);
    if (!entry) return { ok: false };
    activeDiskStreams.delete(streamId);
    try {
      await entry.writeChain.catch(() => {});
      await entry.fh.datasync().catch(() => {});
      await entry.fh.close().catch(() => {});
      recordedFilePaths.add(path.resolve(entry.filePath));
      return { ok: true, filePath: entry.filePath, totalBytes: entry.totalBytes };
    } catch {
      return { ok: false, filePath: entry.filePath, totalBytes: entry.totalBytes };
    }
  });

  // Native Desktop RTMPS & Simultaneous Multistreaming Engine (zero shell interpolation, keys never logged!)
  ipcMain.handle('kexo:rtmp-check', async () => {
    return probeFfmpegCapabilities();
  });

  ipcMain.handle('kexo:rtmp-start', async (_event, opts) => {
    try {
      const probe = await probeFfmpegCapabilities();
      if (!probe.available || !probe.ffmpegPath) {
        return {
          ok: false,
          error:
            'FFmpeg was not found on this PC. Install FFmpeg (e.g. winget install Gyan.FFmpeg) to enable 1-click native RTMPS & Multistreaming.',
        };
      }
      const ffmpegArgs = opts?.ffmpegArgs;
      if (!validateSafeRtmpFfmpegArgs(ffmpegArgs)) {
        return { ok: false, error: 'Blocked invalid or unsafe RTMPS relay arguments.' };
      }

      stopActiveRtmpProcess();
      const proc = spawn(probe.ffmpegPath, ffmpegArgs, {
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      activeRtmpProcess = proc;
      activeRtmpBytesPiped = 0;

      let lastErrLine = '';
      if (proc.stderr) {
        proc.stderr.on('data', (chunk) => {
          const text = String(chunk || '').trim();
          // Scrub stream keys and SRT passphrases before forwarding diagnostics
          const scrubbed = text
            .replace(/(rtmps?:\/\/[^/\s]+\/[^/\s]+\/)[^\s"'|]+/gi, '$1***')
            .replace(/(passphrase=)[^&\s"'|]+/gi, '$1***');
          if (scrubbed) {
            lastErrLine = scrubbed.slice(-220);
          }
        });
      }

      proc.on('exit', (code, signal) => {
        if (activeRtmpProcess === proc) {
          activeRtmpProcess = null;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('kexo:rtmp-status', {
            state: code === 0 ? 'ended' : 'disconnected',
            code,
            signal,
            message: lastErrLine || (code === 0 ? 'RTMPS stream ended' : 'RTMPS connection dropped'),
          });
        }
      });

      proc.on('error', (err) => {
        if (activeRtmpProcess === proc) {
          activeRtmpProcess = null;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('kexo:rtmp-status', {
            state: 'error',
            message: err?.message || 'FFmpeg RTMPS process error',
          });
        }
      });

      return {
        ok: true,
        encoder: probe.preferredEncoder,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to start native RTMPS engine.',
      };
    }
  });

  ipcMain.handle('kexo:rtmp-write', async (_event, bytes) => {
    const proc = activeRtmpProcess;
    if (!proc || !proc.stdin || proc.stdin.destroyed) {
      return { ok: false, error: 'RTMPS relay is not running.' };
    }
    try {
      const buf = Buffer.isBuffer(bytes)
        ? bytes
        : ArrayBuffer.isView(bytes)
          ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
          : Buffer.from(bytes);
      if (buf.length === 0) return { ok: true, bytesPiped: activeRtmpBytesPiped };
      // Drop oldest/skip if FFmpeg stdin backpressure exceeds 6 MB so live gaming never stalls
      if (proc.stdin.writableLength > 6 * 1024 * 1024) {
        return { ok: true, dropped: true, bytesPiped: activeRtmpBytesPiped };
      }
      proc.stdin.write(buf);
      activeRtmpBytesPiped += buf.length;
      return { ok: true, bytesPiped: activeRtmpBytesPiped };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to pipe chunk to RTMPS relay.',
      };
    }
  });

  ipcMain.handle('kexo:rtmp-stop', async () => {
    stopActiveRtmpProcess();
    return { ok: true };
  });

  // Direct Native GPU Live Streaming (ddagrab + NVENC/AMF/QSV -> RTMPS / Enhanced RTMP HEVC/AV1 / SRT + optional local MKV)
  ipcMain.handle('kexo:gpu-stream-start', async (_event, opts) => {
    try {
      const probe = await probeFfmpegCapabilities();
      if (!probe.available || !probe.ffmpegPath) {
        return {
          ok: false,
          error: 'FFmpeg not found on this PC. Install FFmpeg to stream directly from your GPU.',
        };
      }
      const args = Array.isArray(opts?.ffmpegArgs) ? [...opts.ffmpegArgs] : [];
      if (args.length < 8 || args[0] !== '-hide_banner' || args.length > 128) {
        return { ok: false, error: 'Invalid Direct GPU stream FFmpeg arguments.' };
      }
      if (!args.every((a) => typeof a === 'string' && a.length < 2048 && !/[\r\n\0]/.test(a))) {
        return { ok: false, error: 'Blocked unsafe Direct GPU stream arguments.' };
      }

      const isSafeIngest = (val) =>
        typeof val === 'string' &&
        (/^(rtmps?|srt):\/\/[^\s"'`;$&<>]+$/i.test(val) ||
          /^(\[f=(flv|mpegts|matroska):onfail=ignore\][^\r\n|]+\|?)+$/i.test(val));
      const outArg = args[args.length - 1];
      if (!isSafeIngest(outArg)) {
        return { ok: false, error: 'Blocked invalid stream destination URL.' };
      }

      let localMasterPath = null;
      if (opts?.localMasterFilename) {
        const safeMasterName = String(opts.localMasterFilename)
          .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
          .slice(0, 180);
        const targetDir = resolveRecordingTargetDir(opts?.directoryPath);
        localMasterPath = path.resolve(
          targetDir,
          safeMasterName.endsWith('.mkv') ? safeMasterName : `${safeMasterName}.mkv`
        );
        recordedFilePaths.add(localMasterPath);
        // Replace placeholder master path inside tee argument safely
        if (outArg.includes('[f=matroska:onfail=ignore]')) {
          args[args.length - 1] = outArg.replace(
            /\[f=matroska:onfail=ignore\][^|]+$/,
            `[f=matroska:onfail=ignore]${localMasterPath}`
          );
        }
      }

      stopActiveGpuStreamProcess(true);
      activeGpuStreamIntentionalStop = false;
      activeGpuStreamFpsTracker = { lastFrames: 0, lastTs: Date.now(), instFps: 0 };
      const proc = spawn(probe.ffmpegPath, args, {
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      if (proc.pid && os.constants?.priority?.PRIORITY_ABOVE_NORMAL !== undefined) {
        try {
          os.setPriority(proc.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL);
        } catch {
          // ignore if OS denies priority boost
        }
      }
      activeGpuStreamProcess = proc;
      activeGpuStreamLocalMasterPath = localMasterPath;
      activeGpuStreamStats = {
        active: true,
        fps: 0,
        frames: 0,
        droppedFrames: 0,
        totalBytes: 0,
        speed: 0,
        bitrateKbps: 0,
      };

      let lastErrLine = '';
      let exitedEarlyCode = null;
      let spawnErrMsg = '';
      if (proc.stdout) {
        proc.stdout.on('data', (chunk) => {
          if (activeGpuStreamProcess !== proc) return;
          const lines = String(chunk || '').split(/\r?\n/);
          for (const rawLine of lines) {
            const eq = rawLine.indexOf('=');
            if (eq <= 0) continue;
            const k = rawLine.slice(0, eq).trim();
            const v = rawLine.slice(eq + 1).trim();
            if (!v || v === 'N/A') continue;
            if (k === 'fps') {
              const n = Number.parseFloat(v);
              if (Number.isFinite(n) && n >= 0 && activeGpuStreamFpsTracker.instFps === 0) {
                activeGpuStreamStats.fps = Math.round(n);
              }
            } else if (k === 'frame') {
              const n = Number.parseInt(v, 10);
              if (Number.isFinite(n) && n >= 0) {
                const now = Date.now();
                const dt = (now - activeGpuStreamFpsTracker.lastTs) / 1000;
                if (dt >= 0.4 && n > activeGpuStreamFpsTracker.lastFrames) {
                  const deltaFps = (n - activeGpuStreamFpsTracker.lastFrames) / dt;
                  activeGpuStreamFpsTracker.instFps = Math.round(deltaFps);
                  activeGpuStreamFpsTracker.lastFrames = n;
                  activeGpuStreamFpsTracker.lastTs = now;
                  activeGpuStreamStats.fps = activeGpuStreamFpsTracker.instFps;
                } else if (activeGpuStreamFpsTracker.lastFrames === 0 && n > 0) {
                  activeGpuStreamFpsTracker.lastFrames = n;
                  activeGpuStreamFpsTracker.lastTs = now;
                }
                activeGpuStreamStats.frames = n;
              }
            } else if (k === 'drop_frames') {
              const n = Number.parseInt(v, 10);
              if (Number.isFinite(n) && n >= 0) activeGpuStreamStats.droppedFrames = n;
            } else if (k === 'total_size') {
              const n = Number.parseInt(v, 10);
              if (Number.isFinite(n) && n >= 0) activeGpuStreamStats.totalBytes = n;
            } else if (k === 'speed') {
              const n = Number.parseFloat(v.replace(/x$/i, ''));
              if (Number.isFinite(n) && n >= 0) activeGpuStreamStats.speed = Number(n.toFixed(2));
            } else if (k === 'bitrate') {
              const n = Number.parseFloat(v.replace(/kbits\/s$/i, ''));
              if (Number.isFinite(n) && n >= 0) activeGpuStreamStats.bitrateKbps = Math.round(n);
            }
          }
        });
      }
      if (proc.stderr) {
        proc.stderr.on('data', (chunk) => {
          const text = String(chunk || '').trim();
          const scrubbed = text
            .replace(/(rtmps?:\/\/[^/\s]+\/[^/\s]+\/)[^\s"'|]+/gi, '$1***')
            .replace(/(passphrase=)[^&\s"'|]+/gi, '$1***');
          if (scrubbed) lastErrLine = scrubbed.slice(-260);
        });
      }
      proc.on('error', (err) => {
        spawnErrMsg = err?.message || 'FFmpeg Direct GPU stream spawn failed';
        if (activeGpuStreamProcess === proc) {
          activeGpuStreamProcess = null;
          activeGpuStreamStats.active = false;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('kexo:gpu-stream-status', {
            state: 'error',
            intentional: activeGpuStreamIntentionalStop,
            message: spawnErrMsg,
          });
        }
      });
      proc.on('exit', (code, signal) => {
        exitedEarlyCode = code;
        const wasIntentional = activeGpuStreamIntentionalStop;
        if (activeGpuStreamProcess === proc) {
          activeGpuStreamProcess = null;
          activeGpuStreamStats.active = false;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('kexo:gpu-stream-status', {
            state: code === 0 || wasIntentional ? 'ended' : 'disconnected',
            code,
            signal,
            intentional: wasIntentional,
            message:
              lastErrLine ||
              (code === 0 || wasIntentional
                ? 'Native GPU stream ended cleanly'
                : 'Native GPU stream connection interrupted'),
          });
        }
      });

      await new Promise((resolve) => setTimeout(resolve, 480));
      if (spawnErrMsg || exitedEarlyCode !== null) {
        return {
          ok: false,
          error:
            spawnErrMsg ||
            lastErrLine ||
            `Native GPU stream exited early (code ${exitedEarlyCode}). Check stream key and ingest URL.`,
        };
      }

      return {
        ok: true,
        encoder: probe.preferredEncoder,
        localMasterPath,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to start Direct Native GPU Stream.',
      };
    }
  });

  ipcMain.handle('kexo:gpu-stream-stats', async () => {
    return {
      ok: true,
      ...activeGpuStreamStats,
    };
  });

  ipcMain.handle('kexo:gpu-stream-stop', async () => {
    const res = stopActiveGpuStreamProcess(true);
    let finalPath = res.localMasterPath || null;
    if (finalPath && /\.mkv$/i.test(finalPath) && fs.existsSync(finalPath)) {
      const probe = await probeFfmpegCapabilities();
      if (probe.available && probe.ffmpegPath) {
        await new Promise((r) => setTimeout(r, 350));
        const remux = await remuxMkvToMp4Lossless(probe.ffmpegPath, finalPath, true);
        if (remux.ok && remux.filePath) {
          finalPath = remux.filePath;
        }
      }
    }
    return { ok: true, localMasterPath: finalPath };
  });

  // Native GPU Direct Capture (Windows Graphics Capture ddagrab -> AV1 / HEVC 10-bit -> Crash-Proof MKV / MP4 -> SSD)
  ipcMain.handle('kexo:gpu-capture-start', async (_event, opts) => {
    try {
      const probe = await probeFfmpegCapabilities();
      if (!probe.available || !probe.ffmpegPath) {
        return {
          ok: false,
          error: 'FFmpeg not found on this PC. Install FFmpeg to use Native GPU Direct Capture (AV1/HEVC 10-bit).',
        };
      }
      const rawName = String(opts?.filename || `Kexo_GPU_${Date.now()}.mkv`)
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .slice(0, 180);
      const targetDir = resolveRecordingTargetDir(opts?.directoryPath);
      const hasKnownExt = /\.(mkv|mp4)$/i.test(rawName);
      const outPath = path.resolve(targetDir, hasKnownExt ? rawName : `${rawName}.mkv`);

      const sanitizeArgs = (raw) => {
        const list = Array.isArray(raw) ? [...raw] : [];
        if (list.length < 6 || list[0] !== '-hide_banner') return null;
        list[list.length - 1] = outPath;
        if (!list.every((a) => typeof a === 'string' && a.length < 1024 && !/[\r\n\0]/.test(a))) {
          return null;
        }
        return list;
      };

      const primaryArgs = sanitizeArgs(opts?.ffmpegArgs);
      if (!primaryArgs) {
        return { ok: false, error: 'Invalid or unsafe GPU capture FFmpeg arguments.' };
      }
      const fallbackArgs = opts?.fallbackFfmpegArgs ? sanitizeArgs(opts.fallbackFfmpegArgs) : null;
      const lastResortArgs = opts?.lastResortFfmpegArgs ? sanitizeArgs(opts.lastResortFfmpegArgs) : null;

      const parseTargetFpsFromArgs = (argsList) => {
        if (Array.isArray(argsList)) {
          const rIdx = argsList.lastIndexOf('-r');
          if (rIdx >= 0 && argsList[rIdx + 1]) {
            const parsed = Number.parseInt(argsList[rIdx + 1], 10);
            if (Number.isFinite(parsed) && parsed >= 24 && parsed <= 240) return parsed;
          }
          for (const arg of argsList) {
            const m = typeof arg === 'string' && arg.match(/framerate=(\d+)/);
            if (m && m[1]) {
              const parsed = Number.parseInt(m[1], 10);
              if (Number.isFinite(parsed) && parsed >= 24 && parsed <= 240) return parsed;
            }
          }
        }
        return 60;
      };

      const launchAttempt = async (attemptArgs, isFallback) => {
        stopActiveGpuCaptureProcess(true);
        activeGpuCaptureIntentionalStop = false;
        const attemptTargetFps = parseTargetFpsFromArgs(attemptArgs);
        activeGpuCaptureFpsTracker = {
          lastFrames: 0,
          lastTs: Date.now(),
          lastOutTimeUs: 0,
          startedAtMs: Date.now(),
          instFps: attemptTargetFps,
        };

        // Boost FFmpeg to ABOVE_NORMAL OS scheduling priority (matching OBS Studio) so Windows Game Mode
        // never starves DXGI ddagrab AcquireNextFrame wakeups when a fullscreen DX12/Vulkan game runs >100 FPS.
        const proc = spawn(probe.ffmpegPath, attemptArgs, {
          shell: false,
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        if (proc.pid && os.constants?.priority?.PRIORITY_ABOVE_NORMAL !== undefined) {
          try {
            os.setPriority(proc.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL);
          } catch {
            // ignore if OS denies priority boost
          }
        }
        activeGpuCaptureProcess = proc;
        activeGpuCaptureFilePath = outPath;
        activeGpuCaptureAutoRemux = Boolean(opts?.autoRemuxToMp4 && /\.mkv$/i.test(outPath));
        activeGpuCaptureHybridFaststart = Boolean(opts?.hybridFaststart && /\.mp4$/i.test(outPath));
        activeGpuCaptureDeleteMkv = opts?.deleteMkvAfterRemux !== false;
        activeGpuCaptureStats = {
          active: true,
          fps: attemptTargetFps,
          frames: 0,
          droppedFrames: 0,
          totalBytes: 0,
          speed: 1,
          bitrateKbps: 0,
        };
        recordedFilePaths.add(outPath);

        let stderrTail = '';
        let exitedEarlyCode = null;
        let spawnErrMsg = '';
        let startupWindowDone = false;
        let pendingFrameVal = null;
        let pendingOutTimeUs = null;
        let resolveExit;
        activeGpuCaptureExitPromise = new Promise((r) => {
          resolveExit = r;
        });
        if (proc.stdout) {
          proc.stdout.on('data', (chunk) => {
            if (activeGpuCaptureProcess !== proc) return;
            const lines = String(chunk || '').split(/\r?\n/);
            for (const rawLine of lines) {
              const eq = rawLine.indexOf('=');
              if (eq <= 0) continue;
              const k = rawLine.slice(0, eq).trim();
              const v = rawLine.slice(eq + 1).trim();
              if (!v || v === 'N/A') continue;
              if (k === 'frame') {
                const n = Number.parseInt(v, 10);
                if (Number.isFinite(n) && n >= 0) {
                  pendingFrameVal = n;
                  activeGpuCaptureStats.frames = n;
                }
              } else if (k === 'fps') {
                const n = Number.parseFloat(v);
                if (Number.isFinite(n) && n > 0 && activeGpuCaptureFpsTracker.lastFrames === 0) {
                  activeGpuCaptureStats.fps = Math.min(360, Math.max(1, Math.round(n)));
                }
              } else if (k === 'out_time_us' || k === 'out_time_ms') {
                const us = Number.parseInt(v, 10);
                if (Number.isFinite(us) && us >= 0) {
                  pendingOutTimeUs = us;
                }
              } else if (k === 'drop_frames') {
                const n = Number.parseInt(v, 10);
                if (Number.isFinite(n) && n >= 0) activeGpuCaptureStats.droppedFrames = n;
              } else if (k === 'total_size') {
                const n = Number.parseInt(v, 10);
                if (Number.isFinite(n) && n >= 0) activeGpuCaptureStats.totalBytes = n;
              } else if (k === 'speed') {
                const n = Number.parseFloat(v.replace(/x$/i, ''));
                if (Number.isFinite(n) && n >= 0) activeGpuCaptureStats.speed = Number(n.toFixed(2));
              } else if (k === 'bitrate') {
                const n = Number.parseFloat(v.replace(/kbits\/s$/i, ''));
                if (Number.isFinite(n) && n >= 0) activeGpuCaptureStats.bitrateKbps = Math.round(n);
              } else if (k === 'progress') {
                const now = Date.now();
                const n = pendingFrameVal;
                if (n !== null && n > activeGpuCaptureFpsTracker.lastFrames) {
                  const wallDt = (now - activeGpuCaptureFpsTracker.lastTs) / 1000;
                  const outDt =
                    pendingOutTimeUs && activeGpuCaptureFpsTracker.lastOutTimeUs > 0
                      ? (pendingOutTimeUs - activeGpuCaptureFpsTracker.lastOutTimeUs) / 1_000_000
                      : 0;
                  if (activeGpuCaptureFpsTracker.lastFrames === 0) {
                    activeGpuCaptureFpsTracker.lastFrames = n;
                    activeGpuCaptureFpsTracker.lastTs = now;
                    activeGpuCaptureFpsTracker.lastOutTimeUs = pendingOutTimeUs || 0;
                  } else if (wallDt >= 0.35 || outDt >= 0.35) {
                    const effectiveDt =
                      outDt >= 0.32 && Math.abs(outDt - wallDt) <= 0.45 ? outDt : Math.max(0.1, wallDt);
                    const measured = (n - activeGpuCaptureFpsTracker.lastFrames) / effectiveDt;
                    const smoothed =
                      activeGpuCaptureFpsTracker.instFps > 0
                        ? measured * 0.72 + activeGpuCaptureFpsTracker.instFps * 0.28
                        : measured;
                    activeGpuCaptureFpsTracker.instFps = Math.max(1, Math.min(360, Math.round(smoothed)));
                    activeGpuCaptureFpsTracker.lastFrames = n;
                    activeGpuCaptureFpsTracker.lastTs = now;
                    if (pendingOutTimeUs) {
                      activeGpuCaptureFpsTracker.lastOutTimeUs = pendingOutTimeUs;
                    }
                    activeGpuCaptureStats.fps = activeGpuCaptureFpsTracker.instFps;
                    if (
                      hudWindow &&
                      !hudWindow.isDestroyed() &&
                      hudWindow.isVisible()
                    ) {
                      syncHudWindow();
                    }
                  }
                }
              }
            }
          });
        }
        if (proc.stderr) {
          proc.stderr.on('data', (chunk) => {
            const text = String(chunk || '').trim();
            if (text) stderrTail = `${stderrTail} ${text}`.slice(-360);
          });
        }
        proc.on('error', (err) => {
          spawnErrMsg = err?.message || 'FFmpeg spawn failed';
          const wasCurrent = activeGpuCaptureProcess === proc;
          if (wasCurrent) {
            activeGpuCaptureProcess = null;
            activeGpuCaptureStats.active = false;
          }
          resolveExit?.();
          if (startupWindowDone && wasCurrent && !activeGpuCaptureIntentionalStop && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('kexo:gpu-capture-status', {
              state: 'error',
              intentional: false,
              usedFallback: isFallback,
              message: spawnErrMsg,
            });
          }
        });
        proc.on('exit', (code, signal) => {
          exitedEarlyCode = code;
          const wasCurrent = activeGpuCaptureProcess === proc;
          const wasIntentional = activeGpuCaptureIntentionalStop;
          if (wasCurrent) {
            activeGpuCaptureProcess = null;
            activeGpuCaptureStats.active = false;
          }
          resolveExit?.();
          if (startupWindowDone && wasCurrent && mainWindow && !mainWindow.isDestroyed()) {
            const cleanExit = code === 0 || wasIntentional;
            let rescuedBytes = 0;
            try {
              if (outPath && fs.existsSync(outPath)) {
                rescuedBytes = fs.statSync(outPath).size;
              }
            } catch {
              rescuedBytes = 0;
            }
            const freeDiskBytes = queryDiskFreeBytes(targetDir);
            mainWindow.webContents.send('kexo:gpu-capture-status', {
              state: cleanExit ? 'ended' : 'error',
              code,
              signal,
              intentional: wasIntentional,
              usedFallback: isFallback,
              filePath: rescuedBytes > 4096 ? outPath : null,
              totalBytes: rescuedBytes,
              freeDiskBytes,
              message:
                stderrTail.trim() ||
                (cleanExit
                  ? 'Native GPU capture stopped cleanly.'
                  : `Native GPU capture exited unexpectedly (code ${code ?? 'unknown'}).`),
            });
          }
        });

        // Verify FFmpeg stays alive through DXGI/encoder init (catches delayed driver/scale_cuda/x2bgr10 crashes)
        await new Promise((resolve) => setTimeout(resolve, 1100));
        startupWindowDone = true;
        if (spawnErrMsg || exitedEarlyCode !== null) {
          return {
            ok: false,
            error:
              spawnErrMsg ||
              stderrTail.trim() ||
              `FFmpeg GPU capture exited early (code ${exitedEarlyCode}).`,
          };
        }
        return { ok: true };
      };

      const first = await launchAttempt(primaryArgs, false);
      if (first.ok) {
        return { ok: true, filePath: outPath, encoder: probe.preferredEncoder, usedFallback: false };
      }
      if (fallbackArgs) {
        const second = await launchAttempt(fallbackArgs, true);
        if (second.ok) {
          return {
            ok: true,
            filePath: outPath,
            encoder: probe.preferredEncoder,
            usedFallback: true,
            usedLastResort: false,
            fallbackReason: first.error,
          };
        }
        if (lastResortArgs) {
          const third = await launchAttempt(lastResortArgs, true);
          if (third.ok) {
            return {
              ok: true,
              filePath: outPath,
              encoder: probe.preferredEncoder,
              usedFallback: true,
              usedLastResort: true,
              fallbackReason: second.error || first.error,
            };
          }
          return { ok: false, error: third.error || second.error || first.error };
        }
        return { ok: false, error: second.error || first.error };
      }
      return first;
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to start Native GPU Direct Capture.',
      };
    }
  });

  ipcMain.handle('kexo:gpu-capture-stats', async () => {
    let totalBytes = activeGpuCaptureStats.totalBytes;
    if (activeGpuCaptureFilePath && totalBytes === 0) {
      try {
        if (fs.existsSync(activeGpuCaptureFilePath)) {
          totalBytes = fs.statSync(activeGpuCaptureFilePath).size;
        }
      } catch {
        // ignore
      }
    }
    const freeDiskBytes = activeGpuCaptureFilePath
      ? queryDiskFreeBytes(path.dirname(activeGpuCaptureFilePath))
      : null;
    return {
      ok: true,
      ...activeGpuCaptureStats,
      totalBytes,
      freeDiskBytes,
    };
  });

  ipcMain.handle('kexo:gpu-capture-stop', async () => {
    const res = stopActiveGpuCaptureProcess();
    // Wait cleanly (up to 4s) for FFmpeg to finalize the last MKV/MP4 cluster
    await Promise.race([
      res.exitPromise,
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);

    let finalPath = res.filePath;
    let remuxed = false;
    let remuxMs = 0;

    if (finalPath && fs.existsSync(finalPath)) {
      const probe = await probeFfmpegCapabilities();
      if (probe.available && probe.ffmpegPath) {
        if (res.autoRemux && /\.mkv$/i.test(finalPath)) {
          const remuxRes = await remuxMkvToMp4Lossless(
            probe.ffmpegPath,
            finalPath,
            Boolean(res.deleteMkv),
            true
          );
          if (remuxRes.ok && remuxRes.filePath) {
            finalPath = remuxRes.filePath;
            remuxed = true;
            remuxMs = remuxRes.remuxMs || 0;
          }
        } else if (res.hybridFaststart && /\.mp4$/i.test(finalPath)) {
          const fastRes = await finalizeHybridMp4Faststart(probe.ffmpegPath, finalPath, true);
          if (fastRes.ok && fastRes.filePath) {
            finalPath = fastRes.filePath;
            remuxed = true;
            remuxMs = fastRes.remuxMs || 0;
          }
        }
      }
    }

    let totalBytes = 0;
    if (finalPath && fs.existsSync(finalPath)) {
      try {
        totalBytes = fs.statSync(finalPath).size;
      } catch {
        // ignore
      }
    }
    return {
      ok: true,
      filePath: finalPath,
      totalBytes,
      frames: res.frames || 0,
      droppedFrames: res.droppedFrames || 0,
      averageFps: res.averageFps || 0,
      bitrateKbps: res.bitrateKbps || 0,
      remuxed,
      remuxMs,
    };
  });

  ipcMain.handle('kexo:remux-mkv', async (_event, opts) => {
    const inputPath = opts?.inputPath;
    if (!isAllowedRecordingFile(inputPath) || !/\.mkv$/i.test(String(inputPath || ''))) {
      return { ok: false, error: 'Only allowlisted Kexo .mkv recordings can be remuxed.' };
    }
    const probe = await probeFfmpegCapabilities();
    if (!probe.available || !probe.ffmpegPath) {
      return { ok: false, error: 'FFmpeg not found on this PC.' };
    }
    return remuxMkvToMp4Lossless(probe.ffmpegPath, path.resolve(inputPath), Boolean(opts?.deleteMkv));
  });

  // 1-Click Discord (<10 MB) Native FFmpeg Compressor (allowlisted Kexo files only)
  ipcMain.handle('kexo:compress-discord', async (_event, opts) => {
    try {
      const probe = await probeFfmpegCapabilities();
      if (!probe.available || !probe.ffmpegPath) {
        return { ok: false, error: 'FFmpeg not found on this PC for native Discord compression.' };
      }
      const inputPath = opts?.inputPath;
      if (!isAllowedRecordingFile(inputPath)) {
        return { ok: false, error: 'Source file is not an authorized Kexo recording.' };
      }
      const resolvedIn = path.resolve(inputPath);
      if (!fs.existsSync(resolvedIn)) {
        return { ok: false, error: 'Source recording file not found on disk.' };
      }
      const dir = path.dirname(resolvedIn);
      const base = path.basename(resolvedIn, path.extname(resolvedIn)).replace(/[^a-zA-Z0-9._-]/g, '_');
      const outputPath = path.resolve(dir, `${base}_Discord10MB.mp4`);
      const videoKbps = Math.max(220, Math.min(8000, Math.round(Number(opts?.videoBitrateKbps) || 1800)));
      const audioKbps = Math.max(64, Math.min(160, Math.round(Number(opts?.audioBitrateKbps) || 96)));
      const targetW = Math.max(320, Math.min(1920, Math.round(Number(opts?.targetWidth) || 1280) & ~1));
      const targetH = Math.max(240, Math.min(1920, Math.round(Number(opts?.targetHeight) || 720) & ~1));
      const targetFps = Math.max(24, Math.min(60, Math.round(Number(opts?.targetFps) || 30)));

      const args = [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        resolvedIn,
        '-vf',
        `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2`,
        '-r',
        String(targetFps),
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-b:v',
        `${videoKbps}k`,
        '-maxrate',
        `${Math.round(videoKbps * 1.15)}k`,
        '-bufsize',
        `${Math.round(videoKbps * 1.5)}k`,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        `${audioKbps}k`,
        '-ar',
        '48000',
        '-movflags',
        '+faststart',
        outputPath,
      ];

      await new Promise((resolve, reject) => {
        execFile(probe.ffmpegPath, args, { windowsHide: true, timeout: 180000 }, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      recordedFilePaths.add(outputPath);
      const sizeBytes = fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 0;
      return {
        ok: true,
        filePath: outputPath,
        filename: path.basename(outputPath),
        sizeBytes,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Discord compression failed.',
      };
    }
  });

  // Per-App Windows Audio Target Enumeration (Games, Discord, Spotify, Browsers)
  ipcMain.handle('kexo:list-audio-apps', async () => {
    if (!IS_WIN) {
      return {
        ok: true,
        apps: [
          { processName: 'Discord', label: 'Discord Voice', category: 'comms' },
          { processName: 'Spotify', label: 'Spotify Music', category: 'music' },
        ],
      };
    }
    return new Promise((resolve) => {
      execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 3000 }, (err, stdout) => {
        if (err || !stdout) {
          resolve({ ok: true, apps: [] });
          return;
        }
        const knownAudioApps = {
          'discord.exe': { label: 'Discord Voice Comms', category: 'comms' },
          'spotify.exe': { label: 'Spotify Music', category: 'music' },
          'chrome.exe': { label: 'Google Chrome', category: 'browser' },
          'msedge.exe': { label: 'Microsoft Edge', category: 'browser' },
          'firefox.exe': { label: 'Mozilla Firefox', category: 'browser' },
          'opera.exe': { label: 'Opera GX / Browser', category: 'browser' },
          'brave.exe': { label: 'Brave Browser', category: 'browser' },
          'teamspeak.exe': { label: 'TeamSpeak', category: 'comms' },
        };
        const foundMap = new Map();
        const lines = stdout.split(/\r?\n/);
        for (const line of lines) {
          const m = line.match(/^"([^"]+)"/);
          if (!m) continue;
          const proc = m[1];
          const lower = proc.toLowerCase();
          if (GAME_PROCESS_MAP[lower] && !foundMap.has(lower)) {
            foundMap.set(lower, { processName: proc, label: GAME_PROCESS_MAP[lower], category: 'game' });
          } else if (knownAudioApps[lower] && !foundMap.has(lower)) {
            foundMap.set(lower, { processName: proc, ...knownAudioApps[lower] });
          }
        }
        resolve({ ok: true, apps: Array.from(foundMap.values()) });
      });
    });
  });

  // 1-Click Built-In FFmpeg Engine Auto-Installer (strictly allowlisted HTTPS -> userData/bin)
  ipcMain.handle('kexo:ffmpeg-install', async () => {
    if (ffmpegInstallInProgress) {
      return { ok: false, error: 'FFmpeg installation is already in progress.' };
    }
    ffmpegInstallInProgress = true;
    const emitProgress = (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('kexo:ffmpeg-install-progress', payload);
      }
    };
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kexo-ffmpeg-'));
    try {
      const binName = IS_WIN ? 'ffmpeg.exe' : 'ffmpeg';
      const macArchSlug = process.arch === 'arm64' ? 'arm64' : 'x64';
      const winUrls = [
        'https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
        'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip',
      ];
      const nonWinUrl = IS_MAC
        ? `https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-darwin-${macArchSlug}.gz`
        : 'https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz';
      const candidateUrls = IS_WIN ? winUrls : [nonWinUrl];
      const archiveExt = IS_WIN ? '.zip' : IS_MAC ? '.gz' : '.tar.xz';
      const archivePath = path.join(tempDir, `ffmpeg-engine${archiveExt}`);
      const extractDir = path.join(tempDir, 'extracted');
      fs.mkdirSync(extractDir, { recursive: true });

      emitProgress({ phase: 'downloading', percent: 5, message: 'Connecting to verified FFmpeg build server...' });
      let lastDownloadErr = null;
      for (const candidateUrl of candidateUrls) {
        try {
          await downloadHttpsToFile(candidateUrl, archivePath, (pct, received, total) => {
            const mb = (received / (1024 * 1024)).toFixed(1);
            const totalMb = total > 0 ? ` / ${(total / (1024 * 1024)).toFixed(1)} MB` : ' MB';
            emitProgress({
              phase: 'downloading',
              percent: Math.max(5, Math.min(75, Math.round(pct * 0.72) + 5)),
              message: `Downloading FFmpeg GPU engine (${mb}${totalMb})...`,
            });
          });
          lastDownloadErr = null;
          break;
        } catch (dlErr) {
          lastDownloadErr = dlErr;
        }
      }
      if (lastDownloadErr) {
        throw lastDownloadErr;
      }

      emitProgress({ phase: 'extracting', percent: 80, message: 'Extracting FFmpeg binary into Kexo bin folder...' });
      let foundBinary = null;
      if (IS_MAC) {
        const directBin = path.join(extractDir, binName);
        await pipeline(
          fs.createReadStream(archivePath),
          zlib.createGunzip(),
          fs.createWriteStream(directBin)
        );
        foundBinary = directBin;
      } else {
        await new Promise((resolve, reject) => {
          execFile('tar', ['-xf', archivePath, '-C', extractDir], { windowsHide: true, timeout: 180000 }, (err) => {
            if (!err) {
              resolve();
              return;
            }
            if (IS_WIN) {
              execFile(
                'powershell.exe',
                [
                  '-NoProfile',
                  '-NonInteractive',
                  '-Command',
                  'Expand-Archive -LiteralPath $env:KEXO_ZIP -DestinationPath $env:KEXO_OUT -Force',
                ],
                {
                  windowsHide: true,
                  timeout: 180000,
                  env: { ...process.env, KEXO_ZIP: archivePath, KEXO_OUT: extractDir },
                },
                (psErr) => {
                  if (psErr) reject(psErr);
                  else resolve();
                }
              );
              return;
            }
            reject(err);
          });
        });
        foundBinary = findFileRecursive(extractDir, binName, 5);
      }

      if (!foundBinary || !fs.existsSync(foundBinary)) {
        throw new Error(`Downloaded archive did not contain ${binName}.`);
      }

      const targetBinDir = path.join(app.getPath('userData'), 'bin');
      fs.mkdirSync(targetBinDir, { recursive: true });
      const targetBinPath = path.join(targetBinDir, binName);
      fs.copyFileSync(foundBinary, targetBinPath);
      if (!IS_WIN) {
        fs.chmodSync(targetBinPath, 0o755);
      }

      emitProgress({ phase: 'verifying', percent: 94, message: 'Probing NVENC / AMF / QuickSync GPU encoders...' });
      cachedFfmpegProbe = null;
      const probe = await probeFfmpegCapabilities();
      emitProgress({
        phase: 'done',
        percent: 100,
        message: probe.available
          ? `FFmpeg ready (${probe.preferredEncoder}) at ${probe.ffmpegPath}`
          : 'FFmpeg extracted but verification failed.',
      });
      return { ok: probe.available, probe, error: probe.available ? undefined : 'FFmpeg probe failed after install.' };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'FFmpeg installation failed.';
      emitProgress({ phase: 'error', percent: 0, message });
      return { ok: false, error: message };
    } finally {
      ffmpegInstallInProgress = false;
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup errors
      }
    }
  });

  // Live Hardware Telemetry (CPU%, RAM GB, and NVIDIA GPU load/temp/VRAM via nvidia-smi)
  ipcMain.handle('kexo:hardware-telemetry', async () => {
    const cpuLoadPct = sampleCpuPercent();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const ramTotalGb = Math.round((totalMem / (1024 * 1024 * 1024)) * 10) / 10;
    const ramUsedGb = Math.round(((totalMem - freeMem) / (1024 * 1024 * 1024)) * 10) / 10;
    const gpu = await queryNvidiaGpuTelemetry();
    return {
      ok: true,
      cpuLoadPct,
      ramUsedGb,
      ramTotalGb,
      gpuName: gpu?.gpuName || '',
      gpuLoadPct: gpu?.gpuLoadPct ?? null,
      gpuTempC: gpu?.gpuTempC ?? null,
      vramUsedGb: gpu?.vramUsedGb ?? null,
      vramTotalGb: gpu?.vramTotalGb ?? null,
      timestamp: Date.now(),
    };
  });

  // Smart SSD Quota Auto-Cleanup: delete allowlisted Kexo recording file on SSD
  ipcMain.handle('kexo:delete-recording-file', async (_event, filePath) => {
    try {
      if (!isAllowedRecordingFile(filePath)) {
        return { ok: false, error: 'File is outside authorized Kexo recording directories.' };
      }
      const resolved = path.resolve(filePath);
      if (!fs.existsSync(resolved)) {
        recordedFilePaths.delete(resolved);
        return { ok: true, deletedPath: resolved, alreadyMissing: true };
      }
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) {
        return { ok: false, error: 'Target path is not a regular file.' };
      }
      fs.unlinkSync(resolved);
      recordedFilePaths.delete(resolved);
      return { ok: true, deletedPath: resolved };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to delete recording file.' };
    }
  });

  // Native Auto-Clipper: trim a Kill/Clutch/Victory event segment straight to SSD via FFmpeg
  ipcMain.handle('kexo:trim-auto-clip', async (_event, opts) => {
    try {
      const probe = await probeFfmpegCapabilities();
      if (!probe.available || !probe.ffmpegPath) {
        return { ok: false, error: 'FFmpeg is not installed yet. Click 1-Click Install FFmpeg in Settings.' };
      }
      const inputPath = opts?.inputPath;
      if (!isAllowedRecordingFile(inputPath)) {
        return { ok: false, error: 'Source file is not an authorized Kexo recording.' };
      }
      const resolvedIn = path.resolve(inputPath);
      if (!fs.existsSync(resolvedIn)) {
        return { ok: false, error: 'Source recording file not found on disk.' };
      }
      const startSec = Math.max(0, Number(opts?.startSec) || 0);
      const endSec = Math.max(startSec + 1, Number(opts?.endSec) || startSec + 15);
      const labelSlug = String(opts?.label || 'Highlight')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 32);
      const dir = path.resolve(path.dirname(resolvedIn));
      const base = path.basename(resolvedIn, path.extname(resolvedIn)).replace(/[^a-zA-Z0-9._-]/g, '_');
      const outputPath = path.resolve(dir, `${base}_${labelSlug}_${Math.round(startSec)}s.mp4`);
      if (!outputPath.startsWith(dir + path.sep)) {
        return { ok: false, error: 'Blocked unsafe clip output path.' };
      }

      const useLosslessCopy = opts?.lossless !== false;
      const durationSec = Math.max(0.5, Number((endSec - startSec).toFixed(3)));
      const losslessArgs = [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-ss',
        startSec.toFixed(3),
        '-i',
        resolvedIn,
        '-t',
        durationSec.toFixed(3),
        '-map',
        '0',
        '-c',
        'copy',
        '-avoid_negative_ts',
        'make_zero',
        '-movflags',
        '+faststart',
        outputPath,
      ];
      const reencodeArgs = [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-ss',
        startSec.toFixed(3),
        '-i',
        resolvedIn,
        '-t',
        durationSec.toFixed(3),
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '18',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        outputPath,
      ];

      const runTrim = (ffArgs) =>
        new Promise((resolve, reject) => {
          execFile(probe.ffmpegPath, ffArgs, { windowsHide: true, timeout: 180000 }, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });

      let usedLossless = false;
      if (useLosslessCopy) {
        try {
          await runTrim(losslessArgs);
          const statOk = fs.existsSync(outputPath) && fs.statSync(outputPath).size > 2048;
          if (statOk) {
            usedLossless = true;
          } else {
            await runTrim(reencodeArgs);
          }
        } catch {
          await runTrim(reencodeArgs);
        }
      } else {
        await runTrim(reencodeArgs);
      }

      recordedFilePaths.add(outputPath);
      const sizeBytes = fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 0;
      return {
        ok: true,
        filePath: outputPath,
        filename: path.basename(outputPath),
        sizeBytes,
        durationSec: Math.round(endSec - startSec),
        lossless: usedLossless,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Auto-clip export failed.' };
    }
  });

  // Native Low-RAM Rolling Replay Buffer (disk-backed ring segments -> instant lossless concat)
  ipcMain.handle('kexo:native-replay-start', async (_event, opts) => {
    try {
      const probe = await probeFfmpegCapabilities();
      if (!probe.available || !probe.ffmpegPath) {
        return { ok: false, error: 'FFmpeg not found for native replay buffer.' };
      }
      const args = Array.isArray(opts?.ffmpegArgs) ? [...opts.ffmpegArgs] : [];
      if (args.length < 8 || args[0] !== '-hide_banner') {
        return { ok: false, error: 'Invalid native replay buffer arguments.' };
      }
      if (!args.every((a) => typeof a === 'string' && a.length < 1024 && !/[\r\n\0]/.test(a))) {
        return { ok: false, error: 'Blocked unsafe replay buffer arguments.' };
      }

      stopActiveReplayProcess(true);
      const ringDir = path.join(os.tmpdir(), `kexo-replay-ring-${process.pid}`);
      fs.rmSync(ringDir, { recursive: true, force: true });
      fs.mkdirSync(ringDir, { recursive: true });
      const segPattern = path.join(ringDir, 'seg_%03d.ts');
      // Always enforce the server-controlled temp segment pattern as final argument
      args[args.length - 1] = segPattern;

      const proc = spawn(probe.ffmpegPath, args, {
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      activeReplayProcess = proc;
      activeReplayDir = ringDir;
      activeReplaySegmentSec = Math.max(2, Math.min(10, Math.round(Number(opts?.segmentSeconds) || 5)));

      let exitedEarlyCode = null;
      let spawnErrMsg = '';
      proc.on('error', (err) => {
        spawnErrMsg = err?.message || 'FFmpeg replay spawn failed';
        if (activeReplayProcess === proc) activeReplayProcess = null;
      });
      proc.on('exit', (code) => {
        exitedEarlyCode = code;
        if (activeReplayProcess === proc) activeReplayProcess = null;
      });

      await new Promise((resolve) => setTimeout(resolve, 420));
      if (spawnErrMsg || exitedEarlyCode !== null) {
        stopActiveReplayProcess(true);
        return {
          ok: false,
          error: spawnErrMsg || `Native replay buffer exited early (code ${exitedEarlyCode}).`,
        };
      }
      return { ok: true, segmentSeconds: activeReplaySegmentSec };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to start native replay buffer.',
      };
    }
  });

  ipcMain.handle('kexo:native-replay-save', async (_event, opts) => {
    try {
      const probe = await probeFfmpegCapabilities();
      if (!probe.available || !probe.ffmpegPath) {
        return { ok: false, error: 'FFmpeg unavailable.' };
      }
      if (!activeReplayDir || !fs.existsSync(activeReplayDir)) {
        return { ok: false, error: 'Native replay buffer is not active yet.' };
      }
      const targetSec = Math.max(10, Math.min(300, Math.round(Number(opts?.targetSeconds) || 60)));
      const segSec = activeReplaySegmentSec || 5;
      const entries = fs
        .readdirSync(activeReplayDir)
        .filter((f) => /^seg_\d+\.ts$/.test(f))
        .map((f) => {
          const full = path.join(activeReplayDir, f);
          try {
            const st = fs.statSync(full);
            return { filePath: full, mtimeMs: st.mtimeMs, sizeBytes: st.size };
          } catch {
            return null;
          }
        })
        .filter((item) => item && item.sizeBytes > 1024)
        .sort((a, b) => a.mtimeMs - b.mtimeMs);

      if (entries.length === 0) {
        return { ok: false, error: 'Replay buffer is still warming up (wait ~5 seconds).' };
      }
      const neededCount = Math.max(1, Math.ceil(targetSec / segSec));
      const picked = entries.slice(-neededCount);

      const rawName = String(opts?.filename || `Kexo_Replay_${Date.now()}.mp4`)
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .slice(0, 180);
      const targetDir = path.resolve(resolveRecordingTargetDir(opts?.directoryPath));
      const outputPath = path.resolve(targetDir, rawName.endsWith('.mp4') ? rawName : `${rawName}.mp4`);
      if (!outputPath.startsWith(targetDir + path.sep)) {
        return { ok: false, error: 'Blocked unsafe replay output path.' };
      }

      const listPath = path.join(activeReplayDir, `concat_${Date.now()}.txt`);
      const listContent = picked
        .map((seg) => `file '${seg.filePath.replace(/'/g, "'\\''")}'`)
        .join('\n');
      fs.writeFileSync(listPath, listContent, 'utf8');

      const concatArgs = [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listPath,
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        outputPath,
      ];

      try {
        await new Promise((resolve, reject) => {
          execFile(probe.ffmpegPath, concatArgs, { windowsHide: true, timeout: 60000 }, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });
      } finally {
        try {
          fs.unlinkSync(listPath);
        } catch {
          // ignore
        }
      }

      recordedFilePaths.add(outputPath);
      const sizeBytes = fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 0;
      return {
        ok: true,
        filePath: outputPath,
        filename: path.basename(outputPath),
        sizeBytes,
        durationSec: picked.length * segSec,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save native replay clip.',
      };
    }
  });

  ipcMain.handle('kexo:native-replay-stop', async () => {
    stopActiveReplayProcess(true);
    return { ok: true };
  });
}

// Ensure single native desktop instance
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('child-process-gone', (_event, details) => {
    if (details && details.type === 'GPU') {
      void flushAllDiskStreams('gpu-process-gone');
    }
  });

  app.whenReady().then(async () => {
    app.setName('Kexo Studio');
    createApplicationMenu();
    setupDisplayCaptureHandler();
    setupIpcHandlers();

    if (DEV_URL && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(DEV_URL)) {
      localAppOrigin = DEV_URL.includes('?') ? DEV_URL : `${DEV_URL}/?studio=1`;
    } else {
      const distDir = resolveWebDistDir();
      if (!distDir) {
        dialog.showErrorBox(
          'Kexo Studio Build Missing',
          'Run "npm run build" in the repository root before launching the native desktop shell.'
        );
        app.quit();
        return;
      }
      const started = await startLocalBundleServer(distDir);
      staticServer = started.server;
      localAppOrigin = started.origin;
    }

    const iconPath = resolveIconPath();
    if (iconPath) {
      const trayImg = nativeImage.createFromPath(iconPath).resize({ width: 18, height: 18 });
      tray = new Tray(trayImg);
      updateTrayMenu();
      tray.on('double-click', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.focus();
        }
      });
    }

    registerDynamicGlobalHotkeys(activeHotkeysConfig);
    startGameDetectionLoop();
    // Pre-warm FFmpeg hardware encoder probe in background so first F9/Record starts instantaneously
    void probeFfmpegCapabilities().catch(() => {});

    // Clear stale Chromium HTTP cache & Workbox Service Worker caches across updates while
    // keeping cookies, IndexedDB (Firebase Auth), and localStorage 100% intact.
    try {
      await session.defaultSession.clearCache();
      await session.defaultSession.clearStorageData({
        storages: ['serviceworkers', 'cachestorage'],
      });
    } catch {
      // ignore cache clear errors
    }

    await createMainWindow();

    // Silent background auto-update check 6s after launch (never requires a manual GitHub URL!)
    setTimeout(() => {
      if (!liveState.isRecording && !liveState.isLive) {
        void checkNativeReleaseUpdate().then((res) => {
          if (res?.ok && res.status === 'available' && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('kexo:updater-available', res);
          }
        });
      }
    }, 6000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      } else {
        mainWindow?.show();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    try {
      session.defaultSession.flushStorageData();
    } catch {
      // ignore flush errors during exit
    }
    stopActiveRtmpProcess();
    stopActiveGpuStreamProcess(true);
    stopActiveGpuCaptureProcess();
    closeAllNativeAudioPipes();
    stopActiveReplayProcess(true);
    destroyHudWindow();
    stopGameDetectionLoop();
    void flushAllDiskStreams('before-quit');
  });

  app.on('will-quit', () => {
    isQuitting = true;
    stopActiveRtmpProcess();
    stopActiveGpuStreamProcess(true);
    stopActiveGpuCaptureProcess();
    closeAllNativeAudioPipes();
    stopActiveReplayProcess(true);
    destroyHudWindow();
    stopGameDetectionLoop();
    globalShortcut.unregisterAll();
    void flushAllDiskStreams('will-quit');
    if (tray) {
      try {
        tray.destroy();
      } catch {
        // ignore
      }
      tray = null;
    }
    staticServer?.close();
  });

  app.on('window-all-closed', () => {
    destroyHudWindow();
    stopGameDetectionLoop();
    if (!IS_MAC) {
      app.quit();
    }
  });
}
