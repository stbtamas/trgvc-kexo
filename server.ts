import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { buildServerUpdateManifest } from './src/utils/appUpdater.ts';
import {
  buildWindowsCompanionScript,
  generateWindowsSetupExe,
  KEXO_APP_VERSION,
  KEXO_SETUP_EXE_FILENAME,
  sanitizeInstallerAppUrl,
} from './src/utils/desktopInstaller.ts';
import {
  parseTwitchViewerCountResponse,
  parseYouTubeViewerCountFromHtml,
  sanitizeViewerTarget,
  type ViewerPlatform,
} from './src/utils/liveViewers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const SERVER_BUILD_ID = `kexo-${KEXO_APP_VERSION}-${Date.now().toString(36)}`;
const SERVER_RELEASED_AT = new Date().toISOString();

let cachedKexoIconPng: Uint8Array | null | undefined;

function loadKexoIconPng(): Uint8Array | null {
  if (cachedKexoIconPng !== undefined) return cachedKexoIconPng;
  const candidates = [
    path.resolve(__dirname, 'public', 'pwa-192x192.png'),
    path.resolve(__dirname, 'dist', 'pwa-192x192.png'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        cachedKexoIconPng = new Uint8Array(fs.readFileSync(p));
        return cachedKexoIconPng;
      }
    } catch {
      // Try next path
    }
  }
  cachedKexoIconPng = null;
  return null;
}

interface CachedViewerResponse {
  expiresAt: number;
  payload: {
    ok: boolean;
    platform: ViewerPlatform;
    target: string;
    isLive: boolean;
    viewerCount: number | null;
    checkedAt: number;
    statusText: string;
  };
}

const viewerCache = new Map<string, CachedViewerResponse>();

async function fetchPlatformViewers(platform: ViewerPlatform, target: string) {
  const cacheKey = `${platform}:${target}`;
  const cached = viewerCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const checkedAt = Date.now();
  let isLive = false;
  let viewerCount: number | null = null;
  let statusText = 'Offline';

  try {
    if (platform === 'youtube') {
      const url = `https://www.youtube.com/watch?v=${encodeURIComponent(target)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const html = await res.text();
        const parsed = parseYouTubeViewerCountFromHtml(html);
        isLive = parsed.isLive;
        viewerCount = parsed.viewerCount;
        statusText = isLive ? 'YouTube Live' : 'Broadcast offline';
      } else {
        statusText = `YouTube HTTP ${res.status}`;
      }
    } else if (platform === 'twitch') {
      const url = `https://decapi.me/twitch/viewercount/${encodeURIComponent(target)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'KexoStudio/2.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const txt = await res.text();
        const parsed = parseTwitchViewerCountResponse(txt);
        isLive = parsed.isLive;
        viewerCount = parsed.viewerCount;
        statusText = isLive ? `Twitch #${target}` : `#${target} offline`;
      } else {
        statusText = `Twitch lookup HTTP ${res.status}`;
      }
    } else if (platform === 'kick') {
      const url = `https://kick.com/api/v2/channels/${encodeURIComponent(target)}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'KexoStudio/2.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          livestream?: { is_live?: boolean; viewer_count?: number } | null;
        };
        if (data?.livestream?.is_live) {
          isLive = true;
          viewerCount =
            typeof data.livestream.viewer_count === 'number'
              ? Math.max(0, Math.round(data.livestream.viewer_count))
              : 0;
          statusText = `Kick @${target}`;
        } else {
          statusText = `@${target} offline`;
        }
      } else {
        statusText = `Kick lookup HTTP ${res.status}`;
      }
    }
  } catch {
    statusText = 'Telemetry unavailable';
  }

  const payload = {
    ok: true,
    platform,
    target,
    isLive,
    viewerCount,
    checkedAt,
    statusText,
  };

  viewerCache.set(cacheKey, {
    expiresAt: checkedAt + 10_000,
    payload,
  });
  return payload;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // SSRF-hardened real-time live viewer count endpoint
  app.get('/api/live-viewers', async (req, res) => {
    const rawPlatform = String(req.query.platform || '').toLowerCase();
    if (rawPlatform !== 'youtube' && rawPlatform !== 'twitch' && rawPlatform !== 'kick') {
      res.status(400).json({ ok: false, error: 'Unsupported platform. Use youtube, twitch, or kick.' });
      return;
    }
    const rawTarget = String(req.query.target || '');
    const cleanTarget = sanitizeViewerTarget(rawPlatform, rawTarget);
    if (!cleanTarget) {
      res.status(400).json({ ok: false, error: 'Invalid broadcast ID or channel handle.' });
      return;
    }

    const payload = await fetchPlatformViewers(rawPlatform, cleanTarget);
    res.setHeader('Cache-Control', 'no-store');
    res.json(payload);
  });

  // Direct single-file Windows x64 GUI PE32+ Setup Executable download
  const serveWindowsSetupExe: express.RequestHandler = (req, res) => {
    const forwardedProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim();
    const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
    const host = req.get('host') || `localhost:${PORT}`;
    const defaultOrigin = `${proto}://${host}`;
    const rawUrl = typeof req.query.url === 'string' && req.query.url.trim() ? req.query.url : defaultOrigin;

    const parseFlag = (val: unknown, fallback: boolean): boolean => {
      if (val === '0' || val === 'false') return false;
      if (val === '1' || val === 'true') return true;
      return fallback;
    };

    const artifact = generateWindowsSetupExe({
      appUrl: sanitizeInstallerAppUrl(rawUrl),
      verticalMonitorDefault: parseFlag(req.query.vertical, true),
      createDesktopShortcut: parseFlag(req.query.desktop, true),
      createStartMenuShortcut: parseFlag(req.query.startMenu, true),
      autoLaunchAfterInstall: parseFlag(req.query.launch, true),
      version: KEXO_APP_VERSION,
      iconPngBytes: loadKexoIconPng(),
    });

    res.setHeader('Content-Type', artifact.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${KEXO_SETUP_EXE_FILENAME}"`);
    res.setHeader('Content-Length', String(artifact.bytes.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Kexo-Version', artifact.version);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(Buffer.from(artifact.bytes));
  };

  // Built-in In-App Auto-Updater Release Feed
  app.get('/api/updates/latest', (req, res) => {
    const channel = String(req.query.channel || 'stable').toLowerCase() === 'beta' ? 'beta' : 'stable';
    const manifest = buildServerUpdateManifest(SERVER_BUILD_ID, channel, SERVER_RELEASED_AT);
    res.setHeader('Cache-Control', 'no-store');
    res.json(manifest);
  });

  // Direct Windows Game Companion download for standalone refresh or in-app companion updates
  app.get('/api/download/KexoCompanion.ps1', (_req, res) => {
    const script = buildWindowsCompanionScript(KEXO_APP_VERSION);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="KexoCompanion.ps1"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Kexo-Version', KEXO_APP_VERSION);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(script);
  });

  app.get(`/api/download/${KEXO_SETUP_EXE_FILENAME}`, serveWindowsSetupExe);
  app.get('/api/download/KexoSetup-v:ver.exe', serveWindowsSetupExe);
  app.get('/api/download/KexoSetup.exe', serveWindowsSetupExe);
  app.get('/api/download/setup.exe', serveWindowsSetupExe);

  if (!IS_PROD) {
    // HMR is disabled behind the Cloud Run preview proxy; serve a zero-WebSocket
    // /@vite/client shim implementing Vite's 5 client exports (CSS injection + no-op HMR context)
    // so Vite never attempts to open unreachable ws://...:24678 sockets.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const search = url.slice(pathname.length);
  return pathname + (search ? search + '&' + queryToInject : '?' + queryToInject);
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kexo Studio server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
