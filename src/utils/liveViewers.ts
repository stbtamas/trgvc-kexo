export type ViewerPlatform = 'youtube' | 'twitch' | 'kick';

export interface LiveViewerSnapshot {
  platform: ViewerPlatform;
  target: string;
  isLive: boolean;
  viewerCount: number | null;
  peakViewers: number;
  previousCount: number | null;
  checkedAt: number;
  statusText: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const TWITCH_CHANNEL_RE = /^[a-z0-9_]{2,25}$/;
const KICK_CHANNEL_RE = /^[a-z0-9_-]{2,30}$/;

/**
 * Validates and normalizes a platform target identifier (YouTube 11-char ID,
 * Twitch channel login, or Kick channel slug) to prevent SSRF or path injection.
 */
export function sanitizeViewerTarget(platform: ViewerPlatform, raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (platform === 'youtube') {
    if (YOUTUBE_ID_RE.test(trimmed)) return trimmed;
    try {
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const u = new URL(normalized);
      const host = u.hostname.toLowerCase().replace(/^www\./, '');
      if (host === 'youtu.be') {
        const seg = u.pathname.split('/').filter(Boolean)[0] || '';
        return YOUTUBE_ID_RE.test(seg) ? seg : null;
      }
      if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'studio.youtube.com') {
        const v = u.searchParams.get('v');
        if (v && YOUTUBE_ID_RE.test(v)) return v;
        const parts = u.pathname.split('/').filter(Boolean);
        const idx = parts.findIndex((p) => ['live', 'embed', 'video', 'shorts'].includes(p.toLowerCase()));
        if (idx !== -1 && parts[idx + 1] && YOUTUBE_ID_RE.test(parts[idx + 1])) {
          return parts[idx + 1];
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  if (platform === 'twitch') {
    let candidate = trimmed.toLowerCase();
    if (candidate.includes('twitch.tv/')) {
      try {
        const u = new URL(/^https?:\/\//.test(candidate) ? candidate : `https://${candidate}`);
        candidate = u.pathname.split('/').filter(Boolean)[0] || '';
      } catch {
        return null;
      }
    }
    candidate = candidate.replace(/^[@#]+/, '').trim();
    return TWITCH_CHANNEL_RE.test(candidate) ? candidate : null;
  }

  // kick
  let candidate = trimmed.toLowerCase();
  if (candidate.includes('kick.com/')) {
    try {
      const u = new URL(/^https?:\/\//.test(candidate) ? candidate : `https://${candidate}`);
      candidate = u.pathname.split('/').filter(Boolean)[0] || '';
    } catch {
      return null;
    }
  }
  candidate = candidate.replace(/^[@#]+/, '').trim();
  return KICK_CHANNEL_RE.test(candidate) ? candidate : null;
}

/**
 * Extracts real live concurrent viewer count from YouTube watch page HTML payload.
 */
export function parseYouTubeViewerCountFromHtml(html: string): {
  isLive: boolean;
  viewerCount: number | null;
} {
  if (!html) return { isLive: false, viewerCount: null };

  // Pattern 1: "concurrentViewers":"12345" (most reliable live field in ytInitialPlayerResponse)
  const concurrentMatch = html.match(/"concurrentViewers"\s*:\s*"(\d+)"/);
  if (concurrentMatch) {
    const count = Number.parseInt(concurrentMatch[1], 10);
    if (Number.isFinite(count) && count >= 0) {
      return { isLive: true, viewerCount: count };
    }
  }

  // Pattern 2: videoViewCountRenderer with isLive:true and originalViewCount:"12345"
  const isLiveNow = /"isLiveNow"\s*:\s*true/.test(html) || /"isLive"\s*:\s*true/.test(html);
  if (isLiveNow) {
    const origMatch = html.match(/"originalViewCount"\s*:\s*"(\d+)"/);
    if (origMatch) {
      const count = Number.parseInt(origMatch[1], 10);
      if (Number.isFinite(count) && count >= 0) {
        return { isLive: true, viewerCount: count };
      }
    }
    // Pattern 3: "1,234 watching now"
    const watchingMatch = html.match(/"text"\s*:\s*"([\d,]+)\s+watching\s+now"/i);
    if (watchingMatch) {
      const count = Number.parseInt(watchingMatch[1].replace(/,/g, ''), 10);
      if (Number.isFinite(count) && count >= 0) {
        return { isLive: true, viewerCount: count };
      }
    }
    return { isLive: true, viewerCount: 0 };
  }

  return { isLive: false, viewerCount: null };
}

/**
 * Parses DecAPI plain-text Twitch viewer count response (e.g. "4521" or "shroud is offline").
 */
export function parseTwitchViewerCountResponse(body: string): {
  isLive: boolean;
  viewerCount: number | null;
} {
  const trimmed = body.trim();
  if (/^\d+$/.test(trimmed)) {
    const count = Number.parseInt(trimmed, 10);
    return { isLive: true, viewerCount: Number.isFinite(count) ? count : 0 };
  }
  return { isLive: false, viewerCount: null };
}

/**
 * Formats viewer counts concisely for HUDs and compact vertical docks (e.g., 842, 1.4K, 12.8K).
 */
export function formatViewerCount(count: number | null): string {
  if (count === null || !Number.isFinite(count) || count < 0) return '—';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 10_000) return `${(count / 1_000).toFixed(1)}K`;
  return count.toLocaleString('en-US');
}

/**
 * Computes next viewer snapshot preserving session peak and delta.
 */
export function mergeViewerSnapshot(
  prev: LiveViewerSnapshot | null,
  incoming: {
    platform: ViewerPlatform;
    target: string;
    isLive: boolean;
    viewerCount: number | null;
    checkedAt: number;
    statusText: string;
  }
): LiveViewerSnapshot {
  const sameStream = prev && prev.platform === incoming.platform && prev.target === incoming.target;
  const prevCount = sameStream ? prev.viewerCount : null;
  const prevPeak = sameStream ? prev.peakViewers : 0;
  const currentNum = incoming.viewerCount ?? 0;
  const peakViewers = Math.max(prevPeak, incoming.isLive ? currentNum : 0);

  return {
    platform: incoming.platform,
    target: incoming.target,
    isLive: incoming.isLive,
    viewerCount: incoming.viewerCount,
    peakViewers,
    previousCount: prevCount,
    checkedAt: incoming.checkedAt,
    statusText: incoming.statusText,
  };
}
