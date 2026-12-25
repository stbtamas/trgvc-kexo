import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  isValidRemoteCommand,
  RemoteRelayStore,
  sanitizeRemoteSessionId,
} from './src/utils/remoteRelay.ts';
import { type AppUpdateManifest, buildServerUpdateManifest, KEXO_RELEASE_HIGHLIGHTS } from './src/utils/appUpdater.ts';
import {
  buildWindowsCompanionScript,
  generateUnixDesktopInstaller,
  generateWindowsSetupExe,
  KEXO_APP_VERSION,
  KEXO_DIRECT_SETUP_FILENAME,
  KEXO_SETUP_EXE_FILENAME,
  sanitizeInstallerAppUrl,
} from './src/utils/desktopInstaller.ts';
import {
  parseTwitchViewerCountResponse,
  parseYouTubeViewerCountFromHtml,
  sanitizeViewerTarget,
  type ViewerPlatform,
} from './src/utils/liveViewers.ts';
import { sanitizeGitHubRepoSlug } from './src/utils/marathonSafety.ts';
import { GUEST_ROOM_REGEX } from './src/utils/studioV26Features.ts';

interface GuestSignalEnvelope {
  seq: number;
  from: 'host' | 'guest';
  type: 'offer' | 'answer' | 'ice' | 'leave';
  payload: unknown;
  createdAt: number;
}

interface GuestSignalRoom {
  updatedAt: number;
  nextSeq: number;
  messages: GuestSignalEnvelope[];
}

const guestSignalRooms = new Map<string, GuestSignalRoom>();
const GUEST_ROOM_TTL_MS = 15 * 60 * 1000;
const remoteRelayStore = new RemoteRelayStore();

function getLocalLanIpv4Addresses(): string[] {
  const results: string[] = [];
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (
        info &&
        info.family === 'IPv4' &&
        !info.internal &&
        info.address &&
        !info.address.startsWith('169.254.')
      ) {
        results.push(info.address);
      }
    }
  }
  const unique = Array.from(new Set(results));
  unique.sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3;
    return score(a) - score(b);
  });
  return unique;
}

function pruneExpiredGuestRooms() {
  const now = Date.now();
  for (const [id, room] of guestSignalRooms.entries()) {
    if (now - room.updatedAt > GUEST_ROOM_TTL_MS) {
      guestSignalRooms.delete(id);
    }
  }
}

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

interface CachedGitHubManifest {
  expiresAt: number;
  manifest: AppUpdateManifest;
}

const githubReleaseCache = new Map<string, CachedGitHubManifest>();

async function fetchGitHubReleaseManifest(
  repoSlug: string,
  channel: 'stable' | 'beta'
): Promise<AppUpdateManifest | null> {
  const cacheKey = `${repoSlug}:${channel}`;
  const cached = githubReleaseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.manifest;
  }

  try {
    const endpoint =
      channel === 'beta'
        ? `https://api.github.com/repos/${repoSlug}/releases?per_page=5`
        : `https://api.github.com/repos/${repoSlug}/releases/latest`;
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': `KexoStudio/${KEXO_APP_VERSION}`,
    };
    if (process.env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }

    const res = await fetch(endpoint, {
      headers,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;

    type GhAsset = { name?: string; browser_download_url?: string };
    type GhRelease = {
      tag_name?: string;
      published_at?: string;
      html_url?: string;
      body?: string;
      prerelease?: boolean;
      assets?: GhAsset[];
    };

    const raw = (await res.json()) as GhRelease | GhRelease[];
    const release = Array.isArray(raw)
      ? raw.find((r) => (channel === 'beta' ? true : !r.prerelease)) ?? raw[0]
      : raw;
    if (!release || !release.tag_name) return null;

    const cleanVersion = release.tag_name.trim().replace(/^v/i, '') || KEXO_APP_VERSION;
    const exeAsset = (release.assets || []).find(
      (a) =>
        typeof a.name === 'string' &&
        /\.exe$/i.test(a.name) &&
        typeof a.browser_download_url === 'string'
    );

    const parsedBullets = (release.body || '')
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter((line) => line.length >= 6 && !line.startsWith('#'))
      .slice(0, 6);

    const manifest: AppUpdateManifest = {
      version: cleanVersion,
      buildId: `gh-${repoSlug}-${cleanVersion}`,
      channel,
      releasedAt: release.published_at || SERVER_RELEASED_AT,
      installerFilename: exeAsset?.name || KEXO_SETUP_EXE_FILENAME,
      installerUrl: exeAsset?.browser_download_url || `/api/download/${KEXO_SETUP_EXE_FILENAME}`,
      companionScriptUrl: '/api/download/KexoCompanion.ps1',
      highlights: parsedBullets.length > 0 ? parsedBullets : KEXO_RELEASE_HIGHLIGHTS,
      source: 'github',
      releaseUrl: release.html_url,
    };

    githubReleaseCache.set(cacheKey, {
      expiresAt: Date.now() + 5 * 60 * 1000,
      manifest,
    });
    return manifest;
  } catch {
    return null;
  }
}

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
  app.use('/api/guest', express.json({ limit: '128kb' }));
  app.use('/api/remote', express.json({ limit: '128kb' }));

  // Discover LAN IPv4 addresses so Phone Stream Deck QR codes work over local Wi-Fi
  app.get('/api/network-info', (req, res) => {
    const rawHost = String(req.get('host') || `localhost:${PORT}`).trim();
    const portMatch = rawHost.match(/:(\d{1,5})$/);
    const activePort = portMatch ? Number(portMatch[1]) : PORT;
    const lanAddresses = getLocalLanIpv4Addresses();
    const lanUrls = lanAddresses.map((ip) => `http://${ip}:${activePort}`);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      port: activePort,
      lanAddresses,
      lanUrls,
    });
  });

  // Real-time zero-login cross-device Phone Stream Deck relay (HTTP + Server-Sent Events)
  app.post('/api/remote/:sessionId/state', (req, res) => {
    const sessionId = sanitizeRemoteSessionId(req.params.sessionId);
    if (!sessionId) {
      res.status(400).json({ ok: false, error: 'Invalid remote session ID.' });
      return;
    }
    const body = (req.body || {}) as { snapshot?: unknown };
    if (!body.snapshot || typeof body.snapshot !== 'object') {
      res.status(400).json({ ok: false, error: 'Missing snapshot payload.' });
      return;
    }
    const result = remoteRelayStore.updateHostState(
      sessionId,
      body.snapshot as Parameters<RemoteRelayStore['updateHostState']>[1]
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...result });
  });

  app.get('/api/remote/:sessionId/state', (req, res) => {
    const sessionId = sanitizeRemoteSessionId(req.params.sessionId);
    if (!sessionId) {
      res.status(400).json({ ok: false, error: 'Invalid remote session ID.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...remoteRelayStore.getState(sessionId) });
  });

  app.post('/api/remote/:sessionId/command', (req, res) => {
    const sessionId = sanitizeRemoteSessionId(req.params.sessionId);
    if (!sessionId) {
      res.status(400).json({ ok: false, error: 'Invalid remote session ID.' });
      return;
    }
    const body = (req.body || {}) as { command?: unknown; arg?: unknown; nonce?: unknown };
    if (!isValidRemoteCommand(body.command)) {
      res.status(400).json({ ok: false, error: 'Unsupported remote command.' });
      return;
    }
    const arg = typeof body.arg === 'string' ? body.arg : '';
    const nonce = typeof body.nonce === 'number' ? body.nonce : Date.now();
    const entry = remoteRelayStore.pushCommand(sessionId, body.command, arg, nonce);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, seq: entry.seq, nonce: entry.nonce });
  });

  app.get('/api/remote/:sessionId/commands', (req, res) => {
    const sessionId = sanitizeRemoteSessionId(req.params.sessionId);
    if (!sessionId) {
      res.status(400).json({ ok: false, error: 'Invalid remote session ID.' });
      return;
    }
    const since = Math.max(0, Number.parseInt(String(req.query.since || '0'), 10) || 0);
    const commands = remoteRelayStore.getCommandsSince(sessionId, since);
    const stateInfo = remoteRelayStore.getState(sessionId);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      commands,
      connectedPhones: stateInfo.connectedPhones,
    });
  });

  app.get('/api/remote/:sessionId/events', (req, res) => {
    const sessionId = sanitizeRemoteSessionId(req.params.sessionId);
    const role = req.query.role === 'host' ? 'host' : 'phone';
    const since = Math.max(0, Number.parseInt(String(req.query.since || '0'), 10) || 0);
    if (!sessionId) {
      res.status(400).json({ ok: false, error: 'Invalid remote session ID.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (eventName: string, data: unknown) => {
      try {
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {
        // ignore write after close
      }
    };

    const unsubscribe = remoteRelayStore.subscribe(sessionId, role, (ev) => {
      writeEvent(ev.type, ev.data);
    });

    const current = remoteRelayStore.getState(sessionId);
    writeEvent('clients', {
      connectedPhones: current.connectedPhones,
      hostConnected: current.hostConnected,
    });

    if (role === 'phone' && current.snapshot) {
      writeEvent('state', { snapshot: current.snapshot });
    } else if (role === 'host') {
      const missed = remoteRelayStore.getCommandsSince(sessionId, since);
      for (const cmd of missed) {
        writeEvent('command', cmd);
      }
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        // ignore
      }
    }, 15_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // Built-in WebRTC Co-Stream Guest Cam signaling (zero-account room relay, 15-min TTL)
  app.post('/api/guest/signal', (req, res) => {
    pruneExpiredGuestRooms();
    const body = (req.body || {}) as {
      roomId?: unknown;
      from?: unknown;
      type?: unknown;
      payload?: unknown;
    };
    const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
    const from = body.from === 'host' || body.from === 'guest' ? body.from : null;
    const type =
      body.type === 'offer' ||
      body.type === 'answer' ||
      body.type === 'ice' ||
      body.type === 'leave'
        ? body.type
        : null;

    if (!GUEST_ROOM_REGEX.test(roomId) || !from || !type) {
      res.status(400).json({ ok: false, error: 'Invalid guest signal payload.' });
      return;
    }

    let room = guestSignalRooms.get(roomId);
    if (!room) {
      if (guestSignalRooms.size >= 250) {
        // Evict oldest room to keep memory strictly bounded
        const oldestKey = guestSignalRooms.keys().next().value;
        if (oldestKey) guestSignalRooms.delete(oldestKey);
      }
      room = { updatedAt: Date.now(), nextSeq: 1, messages: [] };
      guestSignalRooms.set(roomId, room);
    }

    const msg: GuestSignalEnvelope = {
      seq: room.nextSeq++,
      from,
      type,
      payload: body.payload ?? null,
      createdAt: Date.now(),
    };
    room.updatedAt = msg.createdAt;
    room.messages.push(msg);
    if (room.messages.length > 100) {
      room.messages = room.messages.slice(-100);
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, seq: msg.seq });
  });

  app.get('/api/guest/signal', (req, res) => {
    pruneExpiredGuestRooms();
    const roomId = String(req.query.roomId || '').trim();
    const recipient = String(req.query.for || '').trim();
    const since = Math.max(0, Number.parseInt(String(req.query.since || '0'), 10) || 0);

    if (!GUEST_ROOM_REGEX.test(roomId) || (recipient !== 'host' && recipient !== 'guest')) {
      res.status(400).json({ ok: false, error: 'Invalid roomId or recipient.' });
      return;
    }

    const room = guestSignalRooms.get(roomId);
    if (!room) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, messages: [] });
      return;
    }

    room.updatedAt = Date.now();
    const senderFilter = recipient === 'host' ? 'guest' : 'host';
    const messages = room.messages.filter((m) => m.from === senderFilter && m.seq > since);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, messages });
  });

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

  // Helper to build a verified single-file Windows x64 GUI PE32+ setup executable
  const buildSetupExeFromRequest = (req: express.Request, forceFilename?: string) => {
    const forwardedProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim();
    const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
    const rawHost = String(req.get('host') || `localhost:${PORT}`).trim();
    const safeHost = /^[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(rawHost) ? rawHost : `localhost:${PORT}`;
    const defaultOrigin = `${proto}://${safeHost}`;
    const rawUrl = typeof req.query.url === 'string' && req.query.url.trim() ? req.query.url : defaultOrigin;

    const parseFlag = (val: unknown, fallback: boolean): boolean => {
      if (val === '0' || val === 'false') return false;
      if (val === '1' || val === 'true') return true;
      return fallback;
    };

    return generateWindowsSetupExe({
      appUrl: sanitizeInstallerAppUrl(rawUrl),
      verticalMonitorDefault: parseFlag(req.query.vertical, true),
      createDesktopShortcut: parseFlag(req.query.desktop, true),
      createStartMenuShortcut: parseFlag(req.query.startMenu, true),
      autoLaunchAfterInstall: parseFlag(req.query.launch, true),
      version: KEXO_APP_VERSION,
      iconPngBytes: loadKexoIconPng(),
      outputFilename: forceFilename,
    });
  };

  // Direct single-file Windows x64 GUI PE32+ Setup Executable download
  const makeSetupExeHandler = (downloadFilename: string): express.RequestHandler => (req, res) => {
    const artifact = buildSetupExeFromRequest(req, downloadFilename);
    const sha256 = crypto.createHash('sha256').update(artifact.bytes).digest('hex');

    res.setHeader('Content-Type', artifact.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${artifact.filename}"`);
    res.setHeader('Content-Length', String(artifact.bytes.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Kexo-Version', artifact.version);
    res.setHeader('X-Kexo-SHA256', sha256);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(Buffer.from(artifact.bytes));
  };

  const serveDirectSetupExe = makeSetupExeHandler(KEXO_DIRECT_SETUP_FILENAME);
  const serveVersionedSetupExe = makeSetupExeHandler(KEXO_SETUP_EXE_FILENAME);

  // Live verified metadata + SHA-256 checksum for the ready-to-download 1-file setup.exe
  app.get('/api/download/setup-info', (req, res) => {
    const artifact = buildSetupExeFromRequest(req, KEXO_DIRECT_SETUP_FILENAME);
    const sha256 = crypto.createHash('sha256').update(artifact.bytes).digest('hex');
    const checksumVal =
      (artifact.bytes[0xd8] |
        (artifact.bytes[0xd9] << 8) |
        (artifact.bytes[0xda] << 16) |
        (artifact.bytes[0xdb] << 24)) >>>
      0;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      filename: KEXO_DIRECT_SETUP_FILENAME,
      versionedFilename: KEXO_SETUP_EXE_FILENAME,
      version: artifact.version,
      sizeBytes: artifact.sizeBytes,
      sha256,
      peChecksum: `0x${checksumVal.toString(16).toUpperCase().padStart(8, '0')}`,
      architecture: 'x64 (AMD64 PE32+)',
      subsystem: 'Windows GUI (Zero Console)',
      manifestLevel: 'asInvoker (No Admin UAC)',
      directPath: '/setup.exe',
      apiPath: '/api/download/setup.exe',
    });
  });

  // Built-in In-App Auto-Updater Release Feed (supports optional live GitHub Releases)
  app.get('/api/updates/latest', async (req, res) => {
    const channel = String(req.query.channel || 'stable').toLowerCase() === 'beta' ? 'beta' : 'stable';
    const requestedRepo = String(req.query.repo || process.env.KEXO_GITHUB_REPO || '');
    const cleanRepo = sanitizeGitHubRepoSlug(requestedRepo);
    if (cleanRepo) {
      const ghManifest = await fetchGitHubReleaseManifest(cleanRepo, channel);
      if (ghManifest) {
        res.setHeader('Cache-Control', 'no-store');
        res.json(ghManifest);
        return;
      }
    }
    const manifest = buildServerUpdateManifest(SERVER_BUILD_ID, channel, SERVER_RELEASED_AT);
    res.setHeader('Cache-Control', 'no-store');
    res.json(manifest);
  });

  // Fetch real compiled native desktop binaries (Electron .exe, .dmg, .AppImage, .deb) from GitHub Releases
  app.get('/api/download/native-release', async (req, res) => {
    const requestedRepo = String(req.query.repo || process.env.KEXO_GITHUB_REPO || '').trim();
    const cleanRepo = sanitizeGitHubRepoSlug(requestedRepo);
    if (!cleanRepo) {
      res.status(400).json({
        ok: false,
        error: 'Provide a valid GitHub repository in owner/repo format.',
      });
      return;
    }

    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': `KexoStudio/${KEXO_APP_VERSION}`,
      };
      if (process.env.GITHUB_TOKEN) {
        headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
      }
      const ghRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases?per_page=5`, {
        headers,
        signal: AbortSignal.timeout(6000),
      });
      if (!ghRes.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ok: false,
          repo: cleanRepo,
          releasesUrl: `https://github.com/${cleanRepo}/releases`,
          actionsUrl: `https://github.com/${cleanRepo}/actions`,
          error:
            ghRes.status === 404
              ? 'Repository not found or private. Make sure the repository is public or download directly from GitHub Actions.'
              : `GitHub returned HTTP ${ghRes.status}.`,
          assets: [],
        });
        return;
      }

      type GhAsset = { name?: string; size?: number; browser_download_url?: string };
      type GhRelease = {
        tag_name?: string;
        name?: string;
        html_url?: string;
        published_at?: string;
        assets?: GhAsset[];
      };

      const releases = (await ghRes.json()) as GhRelease[];
      const releaseWithBinaries =
        releases.find((r) =>
          (r.assets || []).some(
            (a) =>
              typeof a.name === 'string' && /\.(exe|dmg|AppImage|deb)$/i.test(a.name)
          )
        ) || releases[0];

      const assets = (releaseWithBinaries?.assets || [])
        .filter(
          (a): a is Required<GhAsset> =>
            typeof a.name === 'string' &&
            typeof a.browser_download_url === 'string' &&
            /\.(exe|dmg|AppImage|deb)$/i.test(a.name)
        )
        .map((a) => {
          const lower = a.name.toLowerCase();
          const platform: 'windows' | 'macos' | 'linux' = lower.endsWith('.exe')
            ? 'windows'
            : lower.endsWith('.dmg')
              ? 'macos'
              : 'linux';
          return {
            name: a.name,
            sizeBytes: Number(a.size) || 0,
            downloadUrl: a.browser_download_url,
            platform,
            isPortable: lower.includes('portable'),
          };
        });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        repo: cleanRepo,
        tag: releaseWithBinaries?.tag_name || `v${KEXO_APP_VERSION}`,
        releaseName: releaseWithBinaries?.name || `Kexo Studio v${KEXO_APP_VERSION}`,
        releaseUrl: releaseWithBinaries?.html_url || `https://github.com/${cleanRepo}/releases`,
        releasesUrl: `https://github.com/${cleanRepo}/releases`,
        actionsUrl: `https://github.com/${cleanRepo}/actions`,
        publishedAt: releaseWithBinaries?.published_at || null,
        assets,
      });
    } catch {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: false,
        repo: cleanRepo,
        releasesUrl: `https://github.com/${cleanRepo}/releases`,
        actionsUrl: `https://github.com/${cleanRepo}/actions`,
        error: 'Could not reach GitHub Releases right now.',
        assets: [],
      });
    }
  });

  // Pre-Stream Upload Bandwidth Probe (local-only, capped at 2 MB, zero storage / zero outbound requests)
  app.post(
    '/api/stream/bandwidth-probe',
    express.raw({ type: '*/*', limit: '2mb' }),
    (req, res) => {
      const receivedBytes = Buffer.isBuffer(req.body) ? req.body.length : 0;
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).json({
        ok: true,
        receivedBytes,
        serverTs: Date.now(),
      });
    }
  );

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

  // Direct root /setup.exe + API routes for 1-file Windows, macOS & Linux desktop installers
  app.get('/setup.exe', serveDirectSetupExe);
  app.get('/api/download/setup.exe', serveDirectSetupExe);
  app.get(`/api/download/${KEXO_SETUP_EXE_FILENAME}`, serveVersionedSetupExe);
  app.get('/api/download/KexoSetup-v:ver.exe', serveVersionedSetupExe);
  app.get('/api/download/KexoSetup.exe', serveVersionedSetupExe);

  const makeUnixInstallerHandler = (platform: 'macos' | 'linux'): express.RequestHandler => (req, res) => {
    const forwardedProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim();
    const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
    const rawHost = String(req.get('host') || `localhost:${PORT}`).trim();
    const safeHost = /^[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(rawHost) ? rawHost : `localhost:${PORT}`;
    const defaultOrigin = `${proto}://${safeHost}`;
    const rawUrl = typeof req.query.url === 'string' && req.query.url.trim() ? req.query.url : defaultOrigin;
    const artifact = generateUnixDesktopInstaller(platform, sanitizeInstallerAppUrl(rawUrl));

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${artifact.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Kexo-Version', KEXO_APP_VERSION);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(artifact.content);
  };

  app.get('/api/download/macos', makeUnixInstallerHandler('macos'));
  app.get('/KexoSetup-macOS.command', makeUnixInstallerHandler('macos'));
  app.get('/api/download/linux', makeUnixInstallerHandler('linux'));
  app.get('/KexoSetup-Linux.sh', makeUnixInstallerHandler('linux'));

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
        allowedHosts: true,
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

startServer().catch((err) => {
  console.error('Failed to start Kexo Studio server:', err);
  process.exit(1);
});
