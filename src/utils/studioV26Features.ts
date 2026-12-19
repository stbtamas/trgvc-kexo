import {
  RecordingItem,
  StreamTickerConfig,
  StreamTickerItem,
  StreamTimerConfig,
} from '../types/studio';

export const DEFAULT_STREAM_TICKER: StreamTickerConfig = {
  enabled: false,
  accent: '#E11D48',
  speedPxPerSec: 90,
  position: 'bottom',
  items: [
    { id: 'tick-yt', network: 'youtube', handle: '@KexoStudioLive' },
    { id: 'tick-tw', network: 'twitch', handle: 'twitch.tv/kexostudio' },
    { id: 'tick-dc', network: 'discord', handle: 'discord.gg/kexo-squad' },
    { id: 'tick-sp', network: 'sponsor', handle: 'Use code KEXO for 15% off' },
  ],
};

export const DEFAULT_STREAM_TIMER: StreamTimerConfig = {
  enabled: false,
  label: 'STARTING SOON',
  durationSec: 300,
  remainingSec: 300,
  running: false,
  accent: '#3B82F6',
  endMessage: 'WE ARE LIVE!',
};

/**
 * Formats seconds into MM:SS or H:MM:SS for the on-canvas countdown timer widget.
 */
export function formatCountdownTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Downsamples raw PCM audio samples into normalized RMS/peak buckets in [0..1]
 * for rendering interactive clip waveforms and detecting silent dead air.
 */
export function extractWaveformPeaks(
  samples: ArrayLike<number>,
  bucketCount = 160
): number[] {
  const count = Math.max(16, Math.min(400, Math.round(bucketCount)));
  const len = samples?.length ?? 0;
  if (len === 0) {
    return new Array(count).fill(0);
  }
  const blockSize = Math.max(1, Math.floor(len / count));
  const raw: number[] = [];
  let maxPeak = 0;

  for (let b = 0; b < count; b++) {
    const start = b * blockSize;
    const end = b === count - 1 ? len : Math.min(len, start + blockSize);
    let peak = 0;
    const step = Math.max(1, Math.floor((end - start) / 64));
    for (let i = start; i < end; i += step) {
      const v = Math.abs(Number(samples[i]) || 0);
      if (v > peak) peak = v;
    }
    raw.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  if (maxPeak < 0.0005) {
    return raw.map(() => 0);
  }

  // Normalize gently so quiet recordings stay visually legible while keeping true silence near 0
  const norm = maxPeak < 0.25 ? 0.25 : maxPeak;
  return raw.map((v) => Math.max(0, Math.min(1, v / norm)));
}

/**
 * Deterministic fallback waveform when a recording has no decodable audio track
 * (e.g. muted desktop capture or synthetic browser demo recording).
 */
export function generateFallbackWaveform(seedStr: string, bucketCount = 120): number[] {
  const count = Math.max(16, Math.min(400, Math.round(bucketCount)));
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    hash = Math.imul(hash ^ (i + 17), 1664525) + 1013904223;
    const r = ((hash >>> 0) % 1000) / 1000;
    // Create realistic speech bursts + short silent pockets so auto-cut preview works cleanly
    const phrase = Math.sin((i / count) * Math.PI * 5.5);
    const active = phrase > -0.35;
    const amp = active ? 0.22 + r * 0.68 : 0.02 + r * 0.04;
    peaks.push(Math.max(0, Math.min(1, Number(amp.toFixed(3)))));
  }
  return peaks;
}

export interface ActiveSpeechSegment {
  startSec: number;
  endSec: number;
}

/**
 * Detects non-silent gameplay/voice intervals from waveform peaks so the
 * 1-click "Auto-Cut Dead Air" exporter can jump past loading screens & quiet pauses.
 */
export function detectActiveSpeechSegments(
  peaks: number[],
  durationSec: number,
  threshold = 0.14,
  minSilenceSec = 0.65,
  padSec = 0.15
): ActiveSpeechSegment[] {
  const safeDur = Math.max(0.1, Number.isFinite(durationSec) ? durationSec : 0.1);
  if (!peaks || peaks.length === 0) {
    return [{ startSec: 0, endSec: safeDur }];
  }

  const clampedThresh = Math.max(0.02, Math.min(0.85, threshold));
  const bucketDur = safeDur / peaks.length;
  const rawActive: ActiveSpeechSegment[] = [];
  let segStart: number | null = null;

  for (let i = 0; i < peaks.length; i++) {
    const loud = peaks[i] >= clampedThresh;
    if (loud && segStart === null) {
      segStart = i * bucketDur;
    } else if (!loud && segStart !== null) {
      rawActive.push({ startSec: segStart, endSec: i * bucketDur });
      segStart = null;
    }
  }
  if (segStart !== null) {
    rawActive.push({ startSec: segStart, endSec: safeDur });
  }

  if (rawActive.length === 0) {
    return [{ startSec: 0, endSec: safeDur }];
  }

  // Pad each active segment and merge any gaps shorter than minSilenceSec
  const padded = rawActive.map((s) => ({
    startSec: Math.max(0, s.startSec - padSec),
    endSec: Math.min(safeDur, s.endSec + padSec),
  }));

  const merged: ActiveSpeechSegment[] = [padded[0]];
  for (let i = 1; i < padded.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = padded[i];
    if (curr.startSec - prev.endSec < minSilenceSec) {
      prev.endSec = Math.max(prev.endSec, curr.endSec);
    } else {
      merged.push({ ...curr });
    }
  }

  return merged.map((s) => ({
    startSec: Number(s.startSec.toFixed(3)),
    endSec: Number(s.endSec.toFixed(3)),
  }));
}

export function computeDeadAirStats(
  segments: ActiveSpeechSegment[],
  rangeStartSec: number,
  rangeEndSec: number
): {
  totalRangeSec: number;
  keptSec: number;
  cutSec: number;
  segmentCount: number;
} {
  const start = Math.max(0, rangeStartSec);
  const end = Math.max(start, rangeEndSec);
  const totalRangeSec = Math.max(0, end - start);
  if (totalRangeSec === 0) {
    return { totalRangeSec: 0, keptSec: 0, cutSec: 0, segmentCount: 0 };
  }

  let kept = 0;
  let count = 0;
  for (const seg of segments) {
    const s = Math.max(start, seg.startSec);
    const e = Math.min(end, seg.endSec);
    if (e - s > 0.05) {
      kept += e - s;
      count++;
    }
  }

  if (count === 0) {
    return {
      totalRangeSec: Number(totalRangeSec.toFixed(2)),
      keptSec: Number(totalRangeSec.toFixed(2)),
      cutSec: 0,
      segmentCount: 1,
    };
  }

  const cut = Math.max(0, totalRangeSec - kept);
  return {
    totalRangeSec: Number(totalRangeSec.toFixed(2)),
    keptSec: Number(kept.toFixed(2)),
    cutSec: Number(cut.toFixed(2)),
    segmentCount: count,
  };
}

/**
 * Formats seconds into YouTube chapter timestamp format (`0:00`, `12:34`, `1:04:08`).
 */
export function formatYouTubeTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Generates a YouTube-compliant chapters block (always starts at `0:00`, sorted, deduplicated).
 */
export function buildYouTubeChaptersBlock(
  recording: Pick<RecordingItem, 'chapters' | 'title' | 'gameName'>
): string {
  const sorted = [...(recording.chapters || [])]
    .filter((ch) => Number.isFinite(ch.timeSec) && ch.timeSec >= 0)
    .sort((a, b) => a.timeSec - b.timeSec);

  const lines: string[] = [];
  const seenTimes = new Set<number>();

  if (sorted.length === 0 || Math.floor(sorted[0].timeSec) > 0) {
    const introLabel = recording.gameName
      ? `Intro — ${recording.gameName}`
      : 'Intro';
    lines.push(`0:00 ${introLabel}`);
    seenTimes.add(0);
  }

  for (const ch of sorted) {
    const sec = Math.floor(ch.timeSec);
    if (seenTimes.has(sec)) continue;
    seenTimes.add(sec);
    const label = (ch.label || 'Highlight').replace(/\r?\n/g, ' ').trim().slice(0, 80);
    lines.push(`${formatYouTubeTimestamp(sec)} ${label || 'Highlight'}`);
  }

  return lines.join('\n');
}

export interface YouTubePackMeta {
  streamTitle?: string;
  streamCategory?: string;
  streamTags?: string;
  tickerItems?: StreamTickerItem[];
}

/**
 * Builds a complete, ready-to-paste YouTube / VOD upload description with
 * title, game/category, chapter timestamps, socials links, and hashtags.
 */
export function buildFullYouTubeDescription(
  recording: Pick<RecordingItem, 'title' | 'gameName' | 'resolution' | 'fps' | 'codecLabel' | 'chapters'>,
  meta: YouTubePackMeta = {}
): string {
  const heading = (meta.streamTitle || recording.title || 'Gameplay Highlight').trim();
  const category = (meta.streamCategory || recording.gameName || 'Gaming').trim();
  const chapters = buildYouTubeChaptersBlock(recording);

  const rawTags = (meta.streamTags || '')
    .split(',')
    .map((t) => t.trim().replace(/^#+/, '').replace(/\s+/g, ''))
    .filter(Boolean);
  if (category && rawTags.length < 3) {
    const catTag = category.replace(/[^a-zA-Z0-9]/g, '');
    if (catTag && !rawTags.includes(catTag)) rawTags.unshift(catTag);
  }
  const hashtags = (rawTags.length > 0 ? rawTags : ['Gaming', 'Highlights', 'KexoStudio'])
    .slice(0, 8)
    .map((t) => `#${t}`)
    .join(' ');

  const socialLines = (meta.tickerItems || [])
    .filter((item) => item.handle.trim().length > 0)
    .map((item) => {
      const prefix =
        item.network === 'youtube'
          ? 'YouTube'
          : item.network === 'twitch'
            ? 'Twitch'
            : item.network === 'discord'
              ? 'Discord'
              : item.network === 'x'
                ? 'X'
                : 'Partner';
      return `• ${prefix}: ${item.handle.trim()}`;
    });

  const sections: string[] = [
    `${heading} (${recording.resolution} @ ${recording.fps}fps)`,
    `Game / Category: ${category}`,
    '',
    'Chapters:',
    chapters,
  ];

  if (socialLines.length > 0) {
    sections.push('', 'Links & Socials:', ...socialLines);
  }

  sections.push('', hashtags);
  return sections.join('\n');
}

export const GUEST_ROOM_REGEX = /^[a-zA-Z0-9_-]{4,48}$/;

export function generateGuestRoomId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36).slice(-4);
  return `kexo_guest_${time}${rand}`;
}

export function sanitizeGuestRoomId(raw: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return cleaned.length >= 4 ? cleaned : 'kexo_guest_room';
}

export function buildGuestInviteUrl(origin: string, roomId: string): string {
  const base = (origin || 'https://kexo.trgvc.club').replace(/\/+$/, '');
  const safeRoom = sanitizeGuestRoomId(roomId);
  const params = new URLSearchParams({ guest: '1', room: safeRoom });
  return `${base}/?${params.toString()}`;
}

export function parseGuestRouteParams(search: string): {
  isGuest: boolean;
  roomId: string;
} {
  const params = new URLSearchParams(search || '');
  const isGuest = params.get('guest') === '1';
  const roomId = sanitizeGuestRoomId(params.get('room') || '');
  return { isGuest, roomId };
}

/**
 * Parses a #RRGGBB hex color into RGB [0..255] values with green-screen fallback.
 */
export function parseHexRgb(hex: string): [number, number, number] {
  const clean = (hex || '#00B140').replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [0, 177, 64];
}

/**
 * Computes pixel alpha [0..255] for real-time chroma key removal using CbCr chroma distance
 * so lighting shadows on green/blue screens still key smoothly without eating skin tones.
 */
export function computeChromaKeyAlpha(
  r: number,
  g: number,
  b: number,
  keyR: number,
  keyG: number,
  keyB: number,
  similarityPct: number,
  smoothnessPct = 18
): number {
  // Convert to YCbCr chroma coordinates (Cb, Cr) normalized ~[-128..128]
  const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
  const kCb = -0.168736 * keyR - 0.331264 * keyG + 0.5 * keyB;
  const kCr = 0.5 * keyR - 0.418688 * keyG - 0.081312 * keyB;

  const dist = Math.hypot(cb - kCb, cr - kCr);
  const sim = Math.max(5, Math.min(100, similarityPct)) * 1.05;
  const smooth = Math.max(2, Math.min(50, smoothnessPct)) * 1.1;

  if (dist <= sim) return 0;
  if (dist >= sim + smooth) return 255;
  const t = (dist - sim) / smooth;
  return Math.round(t * 255);
}
