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
  screen,
  session,
  shell,
  Tray,
} = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');

const APP_VERSION = '2.10.0';
const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const DEV_URL = process.env.KEXO_DEV_URL || '';

// Hardware video encoding, Windows Graphics Capture (WGC for DX12 60/120fps games), & anti-throttling flags
try {
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch(
    'enable-features',
    'AllowWgcScreenCapturer,AllowWgcWindowCapturer,AllowWgcDesktopCapturer,MediaRecorderUseHardwareEncoder,PlatformHEVCEncoderSupport'
  );
} catch {
  // ignore if unsupported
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
let tray = null;
let lastTrayMenuSignature = '';
let staticServer = null;
let localAppOrigin = '';
let localServerPort = 0;
let isQuitting = false;
let lastCrashRecovery = null;
let latestNativeUpdate = null;
let updateDownloadInProgress = false;

const GAME_PROCESS_MAP = {
  'valorant-win64-shipping.exe': 'Valorant',
  'cs2.exe': 'Counter-Strike 2',
  'csgo.exe': 'Counter-Strike',
  'fortniteclient-win64-shipping.exe': 'Fortnite',
  'r5apex.exe': 'Apex Legends',
  'league of legends.exe': 'League of Legends',
  'dota2.exe': 'Dota 2',
  'overwatch.exe': 'Overwatch 2',
  'cod.exe': 'Call of Duty',
  'gta5.exe': 'Grand Theft Auto V',
  'fivem.exe': 'FiveM',
  'eldenring.exe': 'Elden Ring',
  'cyberpunk2077.exe': 'Cyberpunk 2077',
  'rocketleague.exe': 'Rocket League',
  'rainbowsix.exe': 'Rainbow Six Siege',
  'javaw.exe': 'Minecraft',
  'minecraft.windows.exe': 'Minecraft',
  'robloxplayerbeta.exe': 'Roblox',
  'escapefromtarkov.exe': 'Escape from Tarkov',
  'helldivers2.exe': 'Helldivers 2',
  'marvel-win64-shipping.exe': 'Marvel Rivals',
  'deadlock.exe': 'Deadlock',
  'rustclient.exe': 'Rust',
  'tslgame.exe': 'PUBG: Battlegrounds',
  'dayz_x64.exe': 'DayZ',
  'bg3.exe': 'Baldur\'s Gate 3',
  'bg3_dx11.exe': 'Baldur\'s Gate 3',
  'genshinimpact.exe': 'Genshin Impact',
  'diablo iv.exe': 'Diablo IV',
  'pathofexile_x64.exe': 'Path of Exile',
  'wow.exe': 'World of Warcraft',
  'destiny2.exe': 'Destiny 2',
  'warframe.x64.exe': 'Warframe',
  'forzahorizon5.exe': 'Forza Horizon 5',
  'fc24.exe': 'EA Sports FC 24',
  'fc25.exe': 'EA Sports FC 25',
  'fc26.exe': 'EA Sports FC 26',
};

/** Active native Node.js FileHandle disk writers for 100GB+ zero-RAM crash-proof recording */
const activeDiskStreams = new Map();
let diskStreamCounter = 0;
/** Strict allowlist of files/folders recorded by Kexo for safe local HTTP Range playback */
const recordedFilePaths = new Set();
const allowedRecordingDirs = new Set();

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
        const end = parts[1]
          ? Math.min(totalSize - 1, Number.parseInt(parts[1], 10))
          : Math.min(totalSize - 1, start + 4 * 1024 * 1024 - 1);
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
          'Cache-Control': 'no-store',
        });
        if (req.method === 'HEAD') {
          res.end();
          return true;
        }
        fs.createReadStream(resolvedPath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Accept-Ranges': 'bytes',
          'Content-Length': totalSize,
          'Content-Type': contentType,
          'Cache-Control': 'no-store',
        });
        if (req.method === 'HEAD') {
          res.end();
          return true;
        }
        fs.createReadStream(resolvedPath).pipe(res);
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
          'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
        });
        fs.createReadStream(target).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Internal Error');
      }
    });

    server.on('error', reject);
    server.listen(0, '0.0.0.0', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind local desktop server port.'));
        return;
      }
      localServerPort = addr.port;
      resolve({ server, origin: `http://localhost:${addr.port}/?studio=1` });
    });
  });
}

function sendHotkeyToStudio(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('kexo:hotkey', { action, ts: Date.now() });
  }
}

function positionHudWindow() {
  if (!hudWindow || hudWindow.isDestroyed()) return;
  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.bounds;
  const hudW = 312;
  const hudH = 74;
  const margin = 16;
  const corner = String(liveState.hudCorner || 'top-right');
  const targetX = corner.includes('left') ? x + margin : x + width - hudW - margin;
  const targetY = corner.includes('bottom') ? y + height - hudH - margin : y + margin;
  hudWindow.setBounds({ x: targetX, y: targetY, width: hudW, height: hudH });
}

function startHudTopmostHeartbeat() {
  if (hudTopmostTimer) return;
  hudTopmostTimer = setInterval(() => {
    if (hudWindow && !hudWindow.isDestroyed() && hudWindow.isVisible()) {
      hudWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      hudWindow.setIgnoreMouseEvents(true);
    }
  }, 4000);
}

function stopHudTopmostHeartbeat() {
  if (hudTopmostTimer) {
    clearInterval(hudTopmostTimer);
    hudTopmostTimer = null;
  }
}

function destroyHudWindow() {
  stopHudTopmostHeartbeat();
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

function startGameDetectionLoop() {
  if (!IS_WIN || gameDetectTimer) return;
  const scan = () => {
    if (isQuitting) return;
    execFile(
      'tasklist',
      ['/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: 3000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) return;
        let found = '';
        const lines = stdout.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          const m = lines[i].match(/^"([^"]+)"/);
          if (!m) continue;
          const proc = m[1].toLowerCase();
          if (GAME_PROCESS_MAP[proc]) {
            found = GAME_PROCESS_MAP[proc];
            break;
          }
        }
        if (found !== detectedGameTitle) {
          detectedGameTitle = found;
          syncHudWindow();
        }
      }
    );
  };
  scan();
  gameDetectTimer = setInterval(scan, 4000);
}

function stopGameDetectionLoop() {
  if (gameDetectTimer) {
    clearInterval(gameDetectTimer);
    gameDetectTimer = null;
  }
}

function ensureHudWindow() {
  if (hudWindow && !hudWindow.isDestroyed()) return hudWindow;
  hudWindow = new BrowserWindow({
    width: 312,
    height: 74,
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
  // Show HUD ONLY when enabled AND the user is actively recording, live, or in a game
  const isInGameOrActive = Boolean(
    liveState.isRecording ||
      liveState.isLive ||
      (liveState.gameName && String(liveState.gameName).trim().length > 0) ||
      detectedGameTitle
  );
  const shouldShow = Boolean(liveState.hudEnabled && isInGameOrActive);
  if (!shouldShow) {
    stopHudTopmostHeartbeat();
    if (hudWindow && !hudWindow.isDestroyed()) {
      hudWindow.hide();
    }
    return;
  }
  const win = ensureHudWindow();
  positionHudWindow();
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true, 'screen-saver', 1);
  if (!win.isVisible()) {
    win.showInactive();
    win.setIgnoreMouseEvents(true);
  }
  startHudTopmostHeartbeat();
  const hudPayload = {
    ...liveState,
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
  // Native Electron display/game capture without Chrome's floating "is sharing your screen" bar
  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({
          types: ['screen', 'window'],
          thumbnailSize: { width: 320, height: 180 },
        });
        const primaryScreen =
          sources.find((s) => s.id.startsWith('screen:')) || sources[0];
        if (!primaryScreen) {
          callback({});
          return;
        }
        callback({
          video: primaryScreen,
          audio: IS_WIN ? 'loopback' : undefined,
        });
      } catch {
        callback({});
      }
    },
    { useSystemPicker: IS_MAC }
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

  mainWindow = new BrowserWindow({
    width: isVertical ? Math.min(1080, display.width) : Math.min(1480, display.width),
    height: isVertical ? Math.min(1860, display.height) : Math.min(940, display.height),
    minWidth: 960,
    minHeight: 640,
    title: `Kexo Studio v${APP_VERSION}`,
    backgroundColor: '#09090B',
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
    liveState = {
      isRecording: Boolean(patch.isRecording),
      isPaused: Boolean(patch.isPaused),
      isLive: Boolean(patch.isLive),
      recordDurationSec: Math.max(0, Number(patch.recordDurationSec) || 0),
      liveFps: Math.max(1, Math.min(240, Number(patch.liveFps) || 60)),
      gameName: typeof patch.gameName === 'string' ? patch.gameName.slice(0, 80) : '',
      hudEnabled: Boolean(patch.hudEnabled),
      hudCorner:
        patch.hudCorner === 'top-left' ||
        patch.hudCorner === 'bottom-left' ||
        patch.hudCorner === 'bottom-right'
          ? patch.hudCorner
          : 'top-right',
      hudOpacity:
        typeof patch.hudOpacity === 'number'
          ? Math.max(0.3, Math.min(1, patch.hudOpacity))
          : 0.92,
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
    };
    syncHudWindow();
    updateTrayMenu();
    return { ok: true };
  });

  ipcMain.handle('kexo:get-capture-sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
    });
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      isScreen: s.id.startsWith('screen:'),
      thumbnailDataUrl: s.thumbnail.toDataURL(),
    }));
  });

  ipcMain.handle('kexo:pick-recording-folder', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose Kexo Recordings Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false };
    }
    const chosen = path.resolve(result.filePaths[0]);
    allowedRecordingDirs.add(chosen);
    return { ok: true, path: chosen };
  });

  ipcMain.handle('kexo:open-recordings-folder', async (_event, dirPath) => {
    try {
      const defaultDir = path.join(app.getPath('videos'), 'Kexo Recordings');
      const target =
        dirPath && typeof dirPath === 'string' && fs.existsSync(dirPath) ? dirPath : defaultDir;
      fs.mkdirSync(target, { recursive: true });
      allowedRecordingDirs.add(path.resolve(target));
      await shell.openPath(target);
      return { ok: true, path: target };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Unable to open folder.' };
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
      const defaultDir = path.join(app.getPath('videos'), 'Kexo Recordings');
      const targetDir =
        opts?.directoryPath && typeof opts.directoryPath === 'string' && fs.existsSync(opts.directoryPath)
          ? path.resolve(opts.directoryPath)
          : defaultDir;
      fs.mkdirSync(targetDir, { recursive: true });
      allowedRecordingDirs.add(targetDir);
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
        const now = Date.now();
        if (now - entry.lastSyncTs >= 5000) {
          entry.lastSyncTs = now;
          await entry.fh.datasync().catch(() => {});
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
    destroyHudWindow();
    stopGameDetectionLoop();
    void flushAllDiskStreams('before-quit');
  });

  app.on('will-quit', () => {
    isQuitting = true;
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
