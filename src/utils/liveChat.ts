export type ChatPlatformTab = 'youtube' | 'twitch' | 'kexo';

export type StudioLayoutPref = 'auto' | 'vertical' | 'widescreen';

export type ResolvedStudioLayout = 'vertical' | 'widescreen';

export interface LiveChatMessage {
  id: string;
  platform: 'twitch' | 'kexo';
  author: string;
  authorUid?: string;
  color: string;
  text: string;
  timestampMs: number;
  badge?: 'HOST' | 'MOD' | 'SUB' | 'VIP';
}

export interface PinnedChatOverlay {
  id: string;
  platform: 'twitch' | 'kexo';
  author: string;
  text: string;
  accentColor: string;
  badge?: 'HOST' | 'MOD' | 'SUB' | 'VIP';
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const TWITCH_CHANNEL_REGEX = /^[a-z0-9_]{2,25}$/;
const CHAT_ROOM_ID_REGEX = /^[a-z0-9-]{3,40}$/;

const AUTHOR_PALETTE = [
  '#38BDF8',
  '#34D399',
  '#F472B6',
  '#FBBF24',
  '#A78BFA',
  '#FB7185',
  '#2DD4BF',
  '#60A5FA',
];

/**
 * Extracts a valid 11-character YouTube Video / Live Broadcast ID from a watch URL,
 * youtu.be short link, /live/ link, /embed/ link, or raw video ID.
 */
export function extractYouTubeVideoId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return YOUTUBE_ID_REGEX.test(seg) ? seg : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'studio.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
        return vParam;
      }
      const segments = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = segments.findIndex((s) =>
        ['live', 'embed', 'shorts', 'video'].includes(s.toLowerCase())
      );
      if (markerIdx !== -1 && segments[markerIdx + 1]) {
        const candidate = segments[markerIdx + 1];
        return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Builds the official YouTube Live Chat iframe URL for the current host domain.
 */
export function buildYouTubeLiveChatEmbedUrl(videoId: string, embedDomain: string): string {
  const cleanId = extractYouTubeVideoId(videoId);
  const safeHost = (embedDomain || 'localhost').replace(/[^a-zA-Z0-9.-]/g, '') || 'localhost';
  if (!cleanId) return '';
  return `https://www.youtube.com/live_chat?v=${encodeURIComponent(cleanId)}&embed_domain=${encodeURIComponent(safeHost)}&dark_theme=1`;
}

/**
 * Normalizes a Twitch URL, @handle, or channel name into a valid lowercase Twitch login.
 */
export function sanitizeTwitchChannel(rawInput: string): string | null {
  const trimmed = rawInput.trim().toLowerCase();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (candidate.includes('twitch.tv/')) {
    try {
      const url = new URL(/^https?:\/\//.test(candidate) ? candidate : `https://${candidate}`);
      const seg = url.pathname.split('/').filter(Boolean)[0] || '';
      candidate = seg;
    } catch {
      return null;
    }
  }

  candidate = candidate.replace(/^[@#]+/, '').trim();
  return TWITCH_CHANNEL_REGEX.test(candidate) ? candidate : null;
}

/**
 * Deterministically picks a readable chat username color when none is provided.
 */
export function pickAuthorColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AUTHOR_PALETTE[hash % AUTHOR_PALETTE.length];
}

function unescapeIrcTagValue(value: string): string {
  return value
    .replace(/\\s/g, ' ')
    .replace(/\\:/g, ';')
    .replace(/\\r/g, '')
    .replace(/\\n/g, '')
    .replace(/\\\\/g, '\\');
}

/**
 * Parses a single raw Twitch IRCv3 WebSocket line (with tags) into a LiveChatMessage.
 * Returns null for non-PRIVMSG control lines (PING, NOTICE, JOIN, etc.).
 */
export function parseTwitchIrcMessage(rawLine: string): LiveChatMessage | null {
  const line = rawLine.trim();
  if (!line || !line.includes(' PRIVMSG #')) return null;

  let tagsStr = '';
  let rest = line;
  if (rest.startsWith('@')) {
    const spaceIdx = rest.indexOf(' ');
    if (spaceIdx === -1) return null;
    tagsStr = rest.slice(1, spaceIdx);
    rest = rest.slice(spaceIdx + 1);
  }

  const tags: Record<string, string> = {};
  if (tagsStr) {
    for (const pair of tagsStr.split(';')) {
      const eq = pair.indexOf('=');
      if (eq !== -1) {
        const k = pair.slice(0, eq);
        const v = pair.slice(eq + 1);
        tags[k] = unescapeIrcTagValue(v);
      }
    }
  }

  // Format: :user!user@user.tmi.twitch.tv PRIVMSG #channel :message text
  const privIdx = rest.indexOf(' PRIVMSG #');
  if (privIdx === -1) return null;

  const prefix = rest.slice(0, privIdx);
  const afterPriv = rest.slice(privIdx + ' PRIVMSG #'.length);
  const colonIdx = afterPriv.indexOf(' :');
  if (colonIdx === -1) return null;

  let text = afterPriv.slice(colonIdx + 2).trim();
  // Handle /me CTCP ACTION messages cleanly
  if (text.startsWith('\u0001ACTION ') && text.endsWith('\u0001')) {
    text = text.slice(8, -1).trim();
  }
  if (!text) return null;

  let login = 'viewer';
  const bangIdx = prefix.indexOf('!');
  if (prefix.startsWith(':') && bangIdx > 1) {
    login = prefix.slice(1, bangIdx);
  }

  const author = (tags['display-name'] || login).slice(0, 48);
  const rawColor = tags['color'] || '';
  const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : pickAuthorColor(author);

  const badges = tags['badges'] || '';
  let badge: LiveChatMessage['badge'];
  if (badges.includes('broadcaster/')) {
    badge = 'HOST';
  } else if (tags['mod'] === '1' || badges.includes('moderator/')) {
    badge = 'MOD';
  } else if (badges.includes('vip/')) {
    badge = 'VIP';
  } else if (tags['subscriber'] === '1' || badges.includes('subscriber/')) {
    badge = 'SUB';
  }

  const tsRaw = Number(tags['tmi-sent-ts']);
  const timestampMs = Number.isFinite(tsRaw) && tsRaw > 0 ? tsRaw : Date.now();
  const id = tags['id'] || `tw-${timestampMs}-${login}-${text.slice(0, 12)}`;

  return {
    id,
    platform: 'twitch',
    author,
    color,
    text: text.slice(0, 300),
    timestampMs,
    badge,
  };
}

/**
 * Sanitizes a Kexo Firestore Chat Room ID to match firebase-blueprint.json (`^[a-z0-9-]{3,40}$`).
 */
export function sanitizeChatRoomId(rawInput: string): string | null {
  const slug = rawInput
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 40);

  return CHAT_ROOM_ID_REGEX.test(slug) ? slug : null;
}

/**
 * Validates and trims a Kexo live chat message body (1..300 chars).
 */
export function sanitizeChatMessageText(rawInput: string): string | null {
  const cleaned = rawInput.replace(/[\r\n\t]+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 300);
}

/**
 * Determines whether Kexo Studio should render in Vertical Monitor Mode (portrait OBS-style
 * top-canvas + 3-column command deck + bottom stats strip) or Widescreen Mode.
 */
export function resolveStudioLayoutMode(
  pref: StudioLayoutPref,
  viewportWidth: number,
  viewportHeight: number
): ResolvedStudioLayout {
  if (pref === 'vertical') return 'vertical';
  if (pref === 'widescreen') return 'widescreen';
  if (viewportWidth <= 0 || viewportHeight <= 0) return 'widescreen';
  // Auto-engage vertical layout on portrait monitors (e.g. 1080x1920, 1440x2560, 900x1600)
  // or square-ish tall monitors where aspect ratio < 1.12
  return viewportWidth / viewportHeight < 1.12 ? 'vertical' : 'widescreen';
}

export function formatChatClock(timestampMs: number): string {
  const d = new Date(timestampMs);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
