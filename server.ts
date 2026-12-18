import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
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

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
