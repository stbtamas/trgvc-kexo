import { RecordingFormatId, ResolutionId, StoragePresetId } from '../types/studio';

export interface ResolutionSpec {
  id: ResolutionId;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  orientation: 'landscape' | 'vertical';
  recommendedBitrateKbps: number;
}

export const RESOLUTION_SPECS: ResolutionSpec[] = [
  // Landscape 16:9 up to 8K
  {
    id: '1280x720',
    label: '1280 × 720 (720p HD)',
    shortLabel: '720p',
    width: 1280,
    height: 720,
    orientation: 'landscape',
    recommendedBitrateKbps: 4500,
  },
  {
    id: '1920x1080',
    label: '1920 × 1080 (1080p Full HD)',
    shortLabel: '1080p',
    width: 1920,
    height: 1080,
    orientation: 'landscape',
    recommendedBitrateKbps: 8000,
  },
  {
    id: '2560x1440',
    label: '2560 × 1440 (2K QHD)',
    shortLabel: '2K 1440p',
    width: 2560,
    height: 1440,
    orientation: 'landscape',
    recommendedBitrateKbps: 20000,
  },
  {
    id: '3840x2160',
    label: '3840 × 2160 (4K UHD)',
    shortLabel: '4K UHD',
    width: 3840,
    height: 2160,
    orientation: 'landscape',
    recommendedBitrateKbps: 28000,
  },
  {
    id: '7680x4320',
    label: '7680 × 4320 (8K UHD)',
    shortLabel: '8K UHD',
    width: 7680,
    height: 4320,
    orientation: 'landscape',
    recommendedBitrateKbps: 65000,
  },
  // Vertical 9:16 up to 8K Vertical
  {
    id: '720x1280',
    label: '720 × 1280 (720p Vertical)',
    shortLabel: '720p V',
    width: 720,
    height: 1280,
    orientation: 'vertical',
    recommendedBitrateKbps: 4500,
  },
  {
    id: '1080x1920',
    label: '1080 × 1920 (1080p Vertical)',
    shortLabel: '1080p V',
    width: 1080,
    height: 1920,
    orientation: 'vertical',
    recommendedBitrateKbps: 8000,
  },
  {
    id: '1440x2560',
    label: '1440 × 2560 (2K Vertical)',
    shortLabel: '2K V',
    width: 1440,
    height: 2560,
    orientation: 'vertical',
    recommendedBitrateKbps: 18000,
  },
  {
    id: '2160x3840',
    label: '2160 × 3840 (4K Vertical)',
    shortLabel: '4K V',
    width: 2160,
    height: 3840,
    orientation: 'vertical',
    recommendedBitrateKbps: 28000,
  },
  {
    id: '4320x7680',
    label: '4320 × 7680 (8K Vertical)',
    shortLabel: '8K V',
    width: 4320,
    height: 7680,
    orientation: 'vertical',
    recommendedBitrateKbps: 65000,
  },
];

export interface RecordingFormatSpec {
  id: RecordingFormatId;
  label: string;
  codecLabel: string;
  extension: 'webm' | 'mp4' | 'mkv';
  mimeCandidates: string[];
  /** Relative storage multiplier vs H.264 (lower = smaller file at equal visual quality) */
  efficiencyFactor: number;
  resourceProfile: 'Ultra-Low CPU' | 'Hardware Balanced' | 'High Compression';
  summary: string;
}

export const RECORDING_FORMATS: RecordingFormatSpec[] = [
  {
    id: 'av1-webm',
    label: 'AV1 — Next-Gen 2027 Efficiency (.webm)',
    codecLabel: 'AV1 / Opus',
    extension: 'webm',
    mimeCandidates: [
      'video/webm;codecs=av01.0.08M.08,opus',
      'video/webm;codecs=av01.0.04M.08,opus',
      'video/webm;codecs=av1,opus',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
    ],
    efficiencyFactor: 0.58,
    resourceProfile: 'High Compression',
    summary: 'Smallest files (~42% less storage) with crisp 4K/8K detail.',
  },
  {
    id: 'hevc-mp4',
    label: 'HEVC / H.265 — High Efficiency (.mp4)',
    codecLabel: 'HEVC / AAC',
    extension: 'mp4',
    mimeCandidates: [
      'video/mp4;codecs=hvc1.1.6.L93.B0,mp4a.40.2',
      'video/mp4;codecs=hev1.1.6.L93.B0,mp4a.40.2',
      'video/mp4;codecs=avc1.640028,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp8',
    ],
    efficiencyFactor: 0.68,
    resourceProfile: 'Hardware Balanced',
    summary: 'Hardware-friendly 4K/8K compression ready for modern editors.',
  },
  {
    id: 'vp9-mkv',
    label: 'VP9 — Crash-Safe Matroska (.mkv)',
    codecLabel: 'VP9 / Opus',
    extension: 'mkv',
    mimeCandidates: [
      'video/x-matroska;codecs=vp9,opus',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
    ],
    efficiencyFactor: 0.74,
    resourceProfile: 'Hardware Balanced',
    summary: 'Balanced compression and detail in a resilient container.',
  },
  {
    id: 'h264-mp4',
    label: 'H.264 / AVC — Hardware GPU Accelerated (.mp4)',
    codecLabel: 'H.264 / AAC',
    extension: 'mp4',
    mimeCandidates: [
      'video/mp4;codecs=avc1.640033,mp4a.40.2',
      'video/mp4;codecs=avc1.4d0033,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/webm;codecs=h264,opus',
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
    ],
    efficiencyFactor: 1.0,
    resourceProfile: 'Ultra-Low CPU',
    summary: 'GPU hardware-accelerated (NVENC/AMF/QSV) for rock-solid multi-hour 2K/4K/60fps recording.',
  },
  {
    id: 'vp8-webm',
    label: 'VP8 — Lightweight Low-Latency (.webm)',
    codecLabel: 'VP8 / Opus',
    extension: 'webm',
    mimeCandidates: ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm'],
    efficiencyFactor: 1.08,
    resourceProfile: 'Ultra-Low CPU',
    summary: 'Minimal encoding overhead on lightweight laptops and browsers.',
  },
];

export const KNOWN_GAMES: string[] = [
  'Cyberpunk 2077',
  'Counter-Strike 2',
  'Elden Ring',
  'Valorant',
  'Apex Legends',
  'League of Legends',
  'Minecraft',
  'Fortnite',
  'Grand Theft Auto VI',
  'Helldivers 2',
  'Baldur\'s Gate 3',
  'Dota 2',
  'Overwatch 2',
  'Call of Duty: Warzone',
  'Hollow Knight: Silksong',
  'Rocket League',
  'Forza Horizon 5',
  'Red Dead Redemption 2',
  'Grand Theft Auto V',
  'PUBG: Battlegrounds',
  'Rainbow Six Siege',
  'Destiny 2',
  'Rust',
  'Escape from Tarkov',
  'Path of Exile 2',
  'Diablo IV',
  'World of Warcraft',
  'Final Fantasy XIV',
  'Genshin Impact',
  'Marvel Rivals',
  'Deadlock',
  'The Witcher 3',
  'Palworld',
  'Valheim',
];

const GENERIC_CAPTURE_PATTERNS = [
  /^screen\s*\d*$/i,
  /^entire screen$/i,
  /^monitor\s*\d*$/i,
  /^display\s*\d*$/i,
  /^window:\d+:\d+$/i,
  /^screen:\d+:\d+$/i,
  /^live display$/i,
];

/**
 * Extracts and normalizes a clean game title from a browser MediaStreamTrack label
 * (e.g. "window:4210:Cyberpunk 2077 (C) 2020 - DirectX 12" -> "Cyberpunk 2077").
 */
export function detectGameTitleFromTrackLabel(rawLabel: string | null | undefined): string | null {
  if (!rawLabel || typeof rawLabel !== 'string') return null;

  let cleaned = rawLabel.trim();
  if (!cleaned) return null;

  // Strip Chromium/Electron/PipeWire capture prefixes like "window:1234:0:Title" or "web-contents-media-stream://..."
  cleaned = cleaned.replace(/^(?:window|screen|monitor|tab):[\d:]+[:\s-]*/i, '').trim();
  if (/^web-contents-media-stream/i.test(cleaned)) return null;

  // Strip common graphics API, architecture, copyright, and launcher suffixes
  cleaned = cleaned
    .replace(/\s*\(C\)\s*\d{4}.*$/i, '')
    .replace(/\s*[-–—|]\s*(?:Direct3D\s*\d*|DirectX\s*\d*|DX\d+|Vulkan|OpenGL|Metal|Steam|Epic Games|Battle\.net).*$/i, '')
    .replace(/\s*\((?:64-bit|32-bit|DX11|DX12|Vulkan|Shipping|Win64)\)/gi, '')
    .replace(/[™®©]/g, '')
    .replace(/\.exe$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned.length < 2) return null;

  // Ignore generic monitor/screen labels
  if (GENERIC_CAPTURE_PATTERNS.some((rx) => rx.test(cleaned))) {
    return null;
  }

  // Exact or substring match against known games for crisp canonical capitalization
  const lower = cleaned.toLowerCase();
  for (const game of KNOWN_GAMES) {
    if (lower === game.toLowerCase() || lower.includes(game.toLowerCase())) {
      return game;
    }
  }

  return cleaned;
}

export function sanitizeFilenameSegment(input: string): string {
  const cleaned = input
    .trim()
    .replace(/[<>:"/\\|?*™®©]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'Gameplay';
}

export function formatRecordingTimestamp(date: Date): {
  datePart: string;
  timePart: string;
  fileStamp: string;
  displayStamp: string;
} {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  const ss = pad(date.getSeconds());

  return {
    datePart: `${yyyy}-${mm}-${dd}`,
    timePart: `${hh}:${min}:${ss}`,
    fileStamp: `${yyyy}-${mm}-${dd}_${hh}-${min}-${ss}`,
    displayStamp: `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`,
  };
}

/**
 * Generates an automatic gameplay recording filename & display title with Game Name + Date + Time.
 * Example: "Cyberpunk_2077_2026-12-17_14-35-08.webm"
 */
export function buildRecordingFilename(
  gameName: string,
  date: Date,
  extension: string
): { filename: string; displayTitle: string } {
  const safeGame = sanitizeFilenameSegment(gameName);
  const cleanGame = gameName.trim() || 'Gameplay';
  const ext = extension.replace(/^\./, '').toLowerCase() || 'webm';
  const { fileStamp, displayStamp } = formatRecordingTimestamp(date);

  return {
    filename: `${safeGame}_${fileStamp}.${ext}`,
    displayTitle: `${cleanGame} — ${displayStamp}`,
  };
}

export function sanitizeCustomDimension(value: number | undefined, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  const clamped = Math.min(7680, Math.max(320, Math.round(num)));
  // Video encoders require even pixel dimensions
  return clamped % 2 === 0 ? clamped : clamped - 1;
}

export function getResolutionSpec(
  resId: ResolutionId,
  customWidth?: number,
  customHeight?: number
): ResolutionSpec {
  if (resId === 'custom') {
    const w = sanitizeCustomDimension(customWidth, 1920);
    const h = sanitizeCustomDimension(customHeight, 1080);
    const pixels = w * h;
    const recommendedBitrateKbps =
      pixels >= 33_000_000
        ? 65000
        : pixels >= 8_000_000
          ? 28000
          : pixels >= 3_500_000
            ? 18000
            : pixels >= 2_000_000
              ? 10000
              : 5000;
    return {
      id: 'custom',
      label: `${w} × ${h} (Custom)`,
      shortLabel: `${w}×${h}`,
      width: w,
      height: h,
      orientation: h > w ? 'vertical' : 'landscape',
      recommendedBitrateKbps,
    };
  }
  return RESOLUTION_SPECS.find((r) => r.id === resId) || RESOLUTION_SPECS[1];
}

export function resolveOutputResolution(settings: {
  resolution: ResolutionId;
  customWidth?: number;
  customHeight?: number;
}): ResolutionSpec {
  return getResolutionSpec(settings.resolution, settings.customWidth, settings.customHeight);
}

export function getFormatSpec(formatId: RecordingFormatId): RecordingFormatSpec {
  return RECORDING_FORMATS.find((f) => f.id === formatId) || RECORDING_FORMATS[0];
}

export function getPresetMultiplier(preset: StoragePresetId): number {
  switch (preset) {
    case 'ultra-efficiency':
      return 0.65;
    case 'balanced':
      return 1.0;
    case 'archive-quality':
      return 1.55;
  }
}

export function computeEffectiveBitrateKbps(
  baseBitrateKbps: number,
  formatId: RecordingFormatId,
  preset: StoragePresetId
): number {
  const fmt = getFormatSpec(formatId);
  const mult = getPresetMultiplier(preset);
  return Math.max(1500, Math.round(baseBitrateKbps * fmt.efficiencyFactor * mult));
}

export interface StorageEstimate {
  effectiveBitrateKbps: number;
  mbPerMinute: number;
  gbPerHour: number;
  minutesRemaining: number | null;
}

export function estimateStorageMetrics(
  baseBitrateKbps: number,
  formatId: RecordingFormatId,
  preset: StoragePresetId,
  availableBytes?: number | null
): StorageEstimate {
  const effectiveBitrateKbps = computeEffectiveBitrateKbps(baseBitrateKbps, formatId, preset);
  // Add ~128 kbps audio
  const totalKbps = effectiveBitrateKbps + 128;
  const bytesPerSec = (totalKbps * 1000) / 8;
  const mbPerMinute = (bytesPerSec * 60) / (1024 * 1024);
  const gbPerHour = (mbPerMinute * 60) / 1024;

  let minutesRemaining: number | null = null;
  if (typeof availableBytes === 'number' && availableBytes > 0 && bytesPerSec > 0) {
    minutesRemaining = Math.floor(availableBytes / (bytesPerSec * 60));
  }

  return {
    effectiveBitrateKbps,
    mbPerMinute: Number(mbPerMinute.toFixed(1)),
    gbPerHour: Number(gbPerHour.toFixed(2)),
    minutesRemaining,
  };
}

/**
 * Normalizes a KeyboardEvent into a portable shortcut string (e.g. "F9", "Ctrl+Shift+R", "Alt+P", "Space").
 */
export function keyboardEventToBinding(e: {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}): string | null {
  let rawKey = e.key;
  // Fallback to physical key code for function keys or non-Latin keyboard layouts
  if ((!rawKey || rawKey === 'Unidentified' || rawKey === 'Process') && e.code) {
    if (/^F\d{1,2}$/.test(e.code)) rawKey = e.code;
    else if (e.code === 'Space') rawKey = ' ';
    else if (/^Key[A-Z]$/.test(e.code)) rawKey = e.code.slice(3);
    else if (/^Digit\d$/.test(e.code)) rawKey = e.code.slice(5);
  }
  if (!rawKey) return null;
  // Ignore bare modifier presses
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(rawKey)) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Meta');

  let normalizedKey = rawKey;
  if (rawKey === ' ' || e.code === 'Space') {
    normalizedKey = 'Space';
  } else if (e.code && /^F\d{1,2}$/.test(e.code)) {
    normalizedKey = e.code.toUpperCase();
  } else if (rawKey.length === 1) {
    normalizedKey = rawKey.toUpperCase();
  } else if (/^f\d{1,2}$/i.test(rawKey)) {
    normalizedKey = rawKey.toUpperCase();
  }

  parts.push(normalizedKey);
  return parts.join('+');
}

export function matchesHotkey(
  e: {
    key: string;
    code?: string;
    ctrlKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    metaKey?: boolean;
  },
  binding: string
): boolean {
  if (!binding) return false;
  const actual = keyboardEventToBinding(e);
  if (!actual) return false;
  return actual.toLowerCase() === binding.trim().toLowerCase();
}
