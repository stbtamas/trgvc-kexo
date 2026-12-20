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

const APP_VERSION = '2.7.0';
const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const DEV_URL = process.env.KEXO_DEV_URL || '';

let mainWindow = null;
let hudWindow = null;
let hudTopmostTimer = null;
let tray = null;
let staticServer = null;
let localAppOrigin = '';
let localServerPort = 0;
let isQuitting = false;

/** Active native Node.js disk write streams for 100GB+ zero-RAM recording */
const activeDiskStreams = new Map();
let diskStreamCounter = 0;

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
  const hudW = 324;
  const hudH = 92;
  const margin = 18;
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
      hudWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }
  }, 1500);
}

function stopHudTopmostHeartbeat() {
  if (hudTopmostTimer) {
    clearInterval(hudTopmostTimer);
    hudTopmostTimer = null;
  }
}

function ensureHudWindow() {
  if (hudWindow && !hudWindow.isDestroyed()) return hudWindow;
  hudWindow = new BrowserWindow({
    width: 324,
    height: 92,
    frame: false,
    transparent: true,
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

  // Hide HUD from screen capture on Windows & macOS so recordings stay clean
  hudWindow.setContentProtection(true);
  hudWindow.setIgnoreMouseEvents(true, { forward: true });
  hudWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  hudWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  positionHudWindow();
  hudWindow.loadFile(path.join(__dirname, 'hud.html'));
  hudWindow.on('closed', () => {
    hudWindow = null;
    stopHudTopmostHeartbeat();
  });
  return hudWindow;
}

function syncHudWindow() {
  // Show HUD whenever explicitly enabled OR while actively recording/live if HUD is not disabled
  const shouldShow = Boolean(liveState.hudEnabled);
  if (!shouldShow) {
    stopHudTopmostHeartbeat();
    if (hudWindow && !hudWindow.isDestroyed()) {
      hudWindow.hide();
    }
    return;
  }
  const win = ensureHudWindow();
  positionHudWindow();
  win.setAlwaysOnTop(true, 'screen-saver', 1);
  if (!win.isVisible()) {
    win.showInactive();
  }
  startHudTopmostHeartbeat();
  if (!win.webContents.isLoading()) {
    win.webContents.send('kexo:hud-state', liveState);
  } else {
    win.webContents.once('did-finish-load', () => {
      if (!win.isDestroyed()) {
        win.webContents.send('kexo:hud-state', liveState);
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

  mainWindow.on('close', (event) => {
    if (!isQuitting && tray && liveState.isRecording) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(localAppOrigin);
}

function sanitizeFilename(raw) {
  const base = path.basename(String(raw || 'Kexo_Recording.webm'));
  const clean = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return clean || `Kexo_Recording_${Date.now()}.webm`;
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
    return { ok: true, path: result.filePaths[0] };
  });

  // Native Node.js direct-to-disk recording stream (100GB+ zero-RAM capture)
  ipcMain.handle('kexo:disk-open', (_event, opts) => {
    try {
      const safeName = sanitizeFilename(opts?.filename);
      const defaultDir = path.join(app.getPath('videos'), 'Kexo Recordings');
      const targetDir =
        opts?.directoryPath && typeof opts.directoryPath === 'string' && fs.existsSync(opts.directoryPath)
          ? opts.directoryPath
          : defaultDir;
      fs.mkdirSync(targetDir, { recursive: true });
      const filePath = path.join(targetDir, safeName);
      const stream = fs.createWriteStream(filePath);
      const streamId = `kexo-disk-${++diskStreamCounter}`;
      activeDiskStreams.set(streamId, { stream, filePath, totalBytes: 0 });
      return { ok: true, streamId, filePath };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to open native disk file.',
      };
    }
  });

  ipcMain.handle('kexo:disk-write', (_event, streamId, bytes) => {
    const entry = activeDiskStreams.get(streamId);
    if (!entry) return { ok: false, error: 'Stream closed.' };
    try {
      const buf = Buffer.from(bytes);
      entry.stream.write(buf);
      entry.totalBytes += buf.length;
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Disk write failed.',
      };
    }
  });

  ipcMain.handle('kexo:disk-close', (_event, streamId) => {
    const entry = activeDiskStreams.get(streamId);
    if (!entry) return { ok: false };
    activeDiskStreams.delete(streamId);
    return new Promise((resolve) => {
      entry.stream.end(() => {
        resolve({ ok: true, filePath: entry.filePath, totalBytes: entry.totalBytes });
      });
    });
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
    await createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      } else {
        mainWindow?.show();
      }
    });
  });

  app.on('will-quit', () => {
    stopHudTopmostHeartbeat();
    globalShortcut.unregisterAll();
    for (const [, entry] of activeDiskStreams) {
      try {
        entry.stream.end();
      } catch {
        // ignore
      }
    }
    activeDiskStreams.clear();
    staticServer?.close();
  });

  app.on('window-all-closed', () => {
    if (!IS_MAC) {
      app.quit();
    }
  });
}
