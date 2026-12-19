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
const path = require('node:path');

const APP_VERSION = '2.6.0';
const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const DEV_URL = process.env.KEXO_DEV_URL || '';

let mainWindow = null;
let hudWindow = null;
let tray = null;
let staticServer = null;
let localAppOrigin = '';
let isQuitting = false;

let liveState = {
  isRecording: false,
  isPaused: false,
  isLive: false,
  recordDurationSec: 0,
  liveFps: 60,
  gameName: '',
  hudEnabled: false,
  hudCorner: 'top-right',
  privacyShieldActive: false,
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

/**
 * Serves the bundled Vite production app over a strict loopback-only HTTP server
 * (127.0.0.1 on an ephemeral OS port) so WebRTC, MediaRecorder, OPFS, File System Access,
 * and AudioWorklet run inside a secure localhost origin completely offline.
 */
function startLocalBundleServer(distDir) {
  return new Promise((resolve, reject) => {
    const resolvedRoot = path.resolve(distDir);
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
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
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind local loopback port.'));
        return;
      }
      resolve({ server, origin: `http://127.0.0.1:${addr.port}` });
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
  const { x, y, width, height } = display.workArea;
  const hudW = 264;
  const hudH = 68;
  const margin = 16;
  const corner = String(liveState.hudCorner || 'top-right');
  const targetX = corner.includes('left') ? x + margin : x + width - hudW - margin;
  const targetY = corner.includes('bottom') ? y + height - hudH - margin : y + margin;
  hudWindow.setBounds({ x: targetX, y: targetY, width: hudW, height: hudH });
}

function ensureHudWindow() {
  if (hudWindow && !hudWindow.isDestroyed()) return hudWindow;
  hudWindow = new BrowserWindow({
    width: 264,
    height: 68,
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
  hudWindow.setAlwaysOnTop(true, 'screen-saver');
  positionHudWindow();
  hudWindow.loadFile(path.join(__dirname, 'hud.html'));
  hudWindow.on('closed', () => {
    hudWindow = null;
  });
  return hudWindow;
}

function syncHudWindow() {
  if (!liveState.hudEnabled) {
    if (hudWindow && !hudWindow.isDestroyed()) {
      hudWindow.hide();
    }
    return;
  }
  const win = ensureHudWindow();
  positionHudWindow();
  if (!win.isVisible()) {
    win.showInactive();
  }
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
  const recLabel = liveState.isRecording
    ? liveState.isPaused
      ? 'Resume Recording (F10)'
      : 'Stop Recording (F9)'
    : 'Start Recording (F9)';
  const menu = Menu.buildFromTemplate([
    {
      label: `Kexo Studio v${APP_VERSION}`,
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
      label: liveState.hudEnabled ? 'Hide In-Game HUD (F8)' : 'Show In-Game HUD (F8)',
      click: () => sendHotkeyToStudio('toggle_hud'),
    },
    {
      label: liveState.privacyShieldActive ? 'Disable Privacy Shield (F7)' : 'Enable Privacy Shield (F7)',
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
      ? 'Kexo Studio — RECORDING'
      : liveState.isLive
        ? 'Kexo Studio — LIVE'
        : `Kexo Studio v${APP_VERSION}`
  );
}

function registerGlobalHotkeys() {
  const bindings = [
    ['F9', 'toggle_record'],
    ['F10', 'pause_resume'],
    ['F8', 'toggle_hud'],
    ['F7', 'privacy_shield'],
    ['Shift+F9', 'stop_record'],
  ];
  for (const [accel, action] of bindings) {
    try {
      globalShortcut.register(accel, () => sendHotkeyToStudio(action));
    } catch {
      // Shortcut may already be bound by another desktop app
    }
  }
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

  // Open external links strictly in user's OS browser (only http/https)
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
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

function setupIpcHandlers() {
  ipcMain.handle('kexo:platform-info', () => ({
    isNativeDesktop: true,
    platform: process.platform,
    arch: process.arch,
    appVersion: APP_VERSION,
    electronVersion: process.versions.electron,
    hotkeysSupported: true,
    captureExcludedHudSupported: IS_WIN || IS_MAC,
  }));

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
      privacyShieldActive: Boolean(patch.privacyShieldActive),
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
      localAppOrigin = DEV_URL;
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

    registerGlobalHotkeys();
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
    globalShortcut.unregisterAll();
    staticServer?.close();
  });

  app.on('window-all-closed', () => {
    if (!IS_MAC) {
      app.quit();
    }
  });
}
