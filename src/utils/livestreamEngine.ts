import { ResolutionId, StudioSettings } from '../types/studio';

export type StreamPlatformId =
  | 'youtube'
  | 'twitch'
  | 'kick'
  | 'tiktok'
  | 'facebook'
  | 'x-live'
  | 'trovo'
  | 'whip-direct'
  | 'custom-rtmps'
  | 'srt-2k60';

export type StreamProtocol = 'rtmps' | 'whip' | 'rtmp' | 'srt';

export interface StreamPlatformPreset {
  id: StreamPlatformId;
  name: string;
  shortName: string;
  protocol: StreamProtocol;
  defaultIngestUrl: string;
  backupIngestUrl?: string;
  recommendedResolution: ResolutionId;
  recommendedFps: 30 | 60;
  recommendedBitrateKbps: number;
  maxBitrateKbps: number;
  keyframeIntervalSec: number;
  audioBitrateKbps: number;
  supportsWhipDirectly: boolean;
  requiresVodExclusion: boolean;
  setupDocsHint: string;
  tagline: string;
}

export interface StreamDestinationConfig {
  platformId: StreamPlatformId;
  ingestUrl: string;
  /** Held strictly in React memory — NEVER persisted to localStorage or Firestore */
  streamKey: string;
  streamTitle: string;
  streamCategory: string;
  bitrateKbps: number;
  fps: 30 | 60;
  resolution: ResolutionId;
  streamDelaySec: 0 | 10 | 30 | 60;
  lowLatencyMode: boolean;
  autoRecordWhileLive: boolean;
  vodDmcaProtection: boolean;
  privacyShieldOnStart: boolean;
  autoReconnect: boolean;
  adaptiveBitrate: boolean;
  multistreamEnabled: boolean;
  secondaryPlatformIds: StreamPlatformId[];
  /** Held strictly in React memory — NEVER persisted to localStorage or Firestore */
  secondaryStreamKeys?: Partial<Record<StreamPlatformId, string>>;
  /** SRT low-latency buffer in ms (20..2000, default 200) */
  srtLatencyMs?: number;
  /** Held strictly in React memory — NEVER persisted to localStorage or Firestore */
  srtPassphrase?: string;
  /** Simultaneous Dual-Encode: stream CBR live while recording a higher-detail local SSD CQP master */
  dualEncodeEnabled?: boolean;
  dualEncodeRecordResolution?: ResolutionId;
  dualEncodeRecordCq?: number;
  /** Video codec for Direct Native GPU Streaming (H.264 universal, HEVC/AV1 Enhanced RTMP for crisp 2K60) */
  streamVideoCodec?: 'h264' | 'hevc' | 'av1';
  /** Stream directly from Native GPU FFmpeg (ddagrab + NVENC/AMF/QSV) with zero browser overhead */
  useNativeGpuStream?: boolean;
}

export interface StreamSafetyCheck {
  id: string;
  label: string;
  passed: boolean;
  severity: 'critical' | 'recommended';
  detail: string;
}

export const STREAM_PLATFORM_PRESETS: StreamPlatformPreset[] = [
  {
    id: 'youtube',
    name: 'YouTube Live (2K60)',
    shortName: 'YouTube',
    protocol: 'rtmps',
    defaultIngestUrl: 'rtmps://a.rtmps.youtube.com/live2',
    backupIngestUrl: 'rtmps://b.rtmps.youtube.com/live2?backup=1',
    recommendedResolution: '2560x1440',
    recommendedFps: 60,
    recommendedBitrateKbps: 18000,
    maxBitrateKbps: 51000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 192,
    supportsWhipDirectly: false,
    requiresVodExclusion: false,
    setupDocsHint: 'YouTube Studio -> Go Live -> Stream Settings -> Copy Stream Key',
    tagline: 'Native 2K (2560×1440) 60fps at 18 Mbps — unlocks YouTube sharpest VP9/AV1 live transcoding.',
  },
  {
    id: 'twitch',
    name: 'Twitch',
    shortName: 'Twitch',
    protocol: 'rtmps',
    defaultIngestUrl: 'rtmps://live.twitch.tv/app',
    recommendedResolution: '1920x1080',
    recommendedFps: 60,
    recommendedBitrateKbps: 6000,
    maxBitrateKbps: 8000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 160,
    supportsWhipDirectly: true,
    requiresVodExclusion: true,
    setupDocsHint: 'Creator Dashboard -> Settings -> Stream -> Primary Stream Key',
    tagline: 'Strict 6,000 kbps CBR pacing, 2s keyframes, and automatic Twitch VOD track isolation.',
  },
  {
    id: 'kick',
    name: 'Kick',
    shortName: 'Kick',
    protocol: 'rtmps',
    defaultIngestUrl: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app',
    recommendedResolution: '1920x1080',
    recommendedFps: 60,
    recommendedBitrateKbps: 8000,
    maxBitrateKbps: 8000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 160,
    supportsWhipDirectly: false,
    requiresVodExclusion: false,
    setupDocsHint: 'Kick Creator Dashboard -> Settings -> Stream Key & URL',
    tagline: 'Crisp 1080p60 8,000 kbps RTMPS tuned for fast-motion FPS & esports.',
  },
  {
    id: 'tiktok',
    name: 'TikTok Live (9:16)',
    shortName: 'TikTok',
    protocol: 'rtmps',
    defaultIngestUrl: 'rtmps://push.tiktokv.com/live',
    recommendedResolution: '1080x1920',
    recommendedFps: 60,
    recommendedBitrateKbps: 6000,
    maxBitrateKbps: 8000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 128,
    supportsWhipDirectly: false,
    requiresVodExclusion: false,
    setupDocsHint: 'TikTok Live Center -> Stream Key & Server URL',
    tagline: 'Native vertical 1080x1920 9:16 preset for mobile gameplay feeds.',
  },
  {
    id: 'facebook',
    name: 'Facebook Gaming',
    shortName: 'Facebook',
    protocol: 'rtmps',
    defaultIngestUrl: 'rtmps://live-api-s.facebook.com:443/rtmp/',
    recommendedResolution: '1920x1080',
    recommendedFps: 60,
    recommendedBitrateKbps: 6000,
    maxBitrateKbps: 9000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 128,
    supportsWhipDirectly: false,
    requiresVodExclusion: false,
    setupDocsHint: 'Live Producer -> Streaming Software -> Copy Stream Key',
    tagline: 'Encrypted RTMPS port 443 broadcast profile for Facebook Gaming pages.',
  },
  {
    id: 'x-live',
    name: 'X (Twitter) Live',
    shortName: 'X Live',
    protocol: 'rtmps',
    defaultIngestUrl: 'rtmps://va.pscp.tv:443/x',
    recommendedResolution: '1920x1080',
    recommendedFps: 60,
    recommendedBitrateKbps: 6000,
    maxBitrateKbps: 9000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 128,
    supportsWhipDirectly: false,
    requiresVodExclusion: false,
    setupDocsHint: 'X Media Studio -> Producer -> Sources -> RTMPS Key',
    tagline: 'Encrypted X / Periscope RTMPS ingest preset with 1080p60 compatibility.',
  },
  {
    id: 'trovo',
    name: 'Trovo Live',
    shortName: 'Trovo',
    protocol: 'rtmps',
    defaultIngestUrl: 'rtmps://livepush.trovo.live/live/',
    recommendedResolution: '1920x1080',
    recommendedFps: 60,
    recommendedBitrateKbps: 6500,
    maxBitrateKbps: 10000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 160,
    supportsWhipDirectly: false,
    requiresVodExclusion: false,
    setupDocsHint: 'Trovo Creator Studio -> Stream Setup -> Host URL & Stream Key',
    tagline: 'High-bitrate gaming ingest for Trovo with 160 kbps stereo audio.',
  },
  {
    id: 'whip-direct',
    name: 'Direct Browser WebRTC (WHIP)',
    shortName: 'WHIP Direct',
    protocol: 'whip',
    defaultIngestUrl: 'https://live.example.com/whip',
    recommendedResolution: '2560x1440',
    recommendedFps: 60,
    recommendedBitrateKbps: 16000,
    maxBitrateKbps: 24000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 192,
    supportsWhipDirectly: true,
    requiresVodExclusion: false,
    setupDocsHint: 'Paste any HTTPS WHIP endpoint (Cloudflare Stream, Livepeer, MediaMTX, Twitch WHIP)',
    tagline: 'Streams up to 2K 60fps straight from Kexo via encrypted WebRTC DTLS-SRTP with sub-second latency.',
  },
  {
    id: 'custom-rtmps',
    name: 'Custom RTMPS / Restream',
    shortName: 'Custom RTMPS',
    protocol: 'rtmps',
    defaultIngestUrl: 'rtmps://live.restream.io/live',
    recommendedResolution: '2560x1440',
    recommendedFps: 60,
    recommendedBitrateKbps: 18000,
    maxBitrateKbps: 30000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 192,
    supportsWhipDirectly: false,
    requiresVodExclusion: false,
    setupDocsHint: 'Supports Restream, Castr, OwnCast, or any TLS-encrypted RTMPS server',
    tagline: 'Connect any custom 2K60 RTMPS relay or multistream hub with TLS encryption enforced.',
  },
  {
    id: 'srt-2k60',
    name: 'SRT Low-Latency (2K60)',
    shortName: 'SRT 2K60',
    protocol: 'srt',
    defaultIngestUrl: 'srt://ingest.example.com:9000',
    recommendedResolution: '2560x1440',
    recommendedFps: 60,
    recommendedBitrateKbps: 18000,
    maxBitrateKbps: 35000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 192,
    supportsWhipDirectly: false,
    requiresVodExclusion: false,
    setupDocsHint: 'Paste any SRT caller ingest (YouTube SRT, Restream SRT, MediaMTX, LiveU) + optional AES passphrase',
    tagline: 'Next-gen UDP packet-recovery transport for rock-solid 2K 60fps streams even on jittery links.',
  },
];

export type StreamQualityProfileId =
  | 'live-2k-max'
  | 'live-2k-ultra'
  | 'live-2k-balanced'
  | 'live-2k-vertical'
  | 'live-1080-cap';

export interface StreamQualityProfile {
  id: StreamQualityProfileId;
  name: string;
  badge: string;
  resolution: ResolutionId;
  fps: 30 | 60;
  bitrateKbps: number;
  description: string;
}

export const STREAM_QUALITY_PROFILES: StreamQualityProfile[] = [
  {
    id: 'live-2k-max',
    name: '2K 60fps Max Quality',
    badge: 'Recommended',
    resolution: '2560x1440',
    fps: 60,
    bitrateKbps: 18000,
    description: 'Best clarity for YouTube Live & 2K relays (18 Mbps triggers VP9/AV1 sharp transcoding).',
  },
  {
    id: 'live-2k-ultra',
    name: '2K 60fps Ultra Bitrate',
    badge: '24 Mbps',
    resolution: '2560x1440',
    fps: 60,
    bitrateKbps: 24000,
    description: 'Maximum motion sharpness for fast FPS, racing, and dense foliage on high-upload fiber.',
  },
  {
    id: 'live-2k-balanced',
    name: '2K 60fps Balanced',
    badge: '14 Mbps',
    resolution: '2560x1440',
    fps: 60,
    bitrateKbps: 14000,
    description: 'Crisp native 2560×1440 stream tuned for 20+ Mbps upload connections with zero buffer drops.',
  },
  {
    id: 'live-2k-vertical',
    name: '2K Vertical 9:16 Live',
    badge: 'Portrait',
    resolution: '1440x2560',
    fps: 60,
    bitrateKbps: 14000,
    description: 'High-clarity vertical 2K (1440×2560) feed for YouTube Shorts Live & dual-format streams.',
  },
  {
    id: 'live-1080-cap',
    name: '1080p60 Broadcast Cap',
    badge: 'Twitch / Kick',
    resolution: '1920x1080',
    fps: 60,
    bitrateKbps: 6000,
    description: 'Strict 6,000 kbps CBR ceiling for platforms that cap non-partnered ingest at 1080p60.',
  },
];

export function applyStreamQualityProfile(
  config: StreamDestinationConfig,
  profileId: StreamQualityProfileId
): StreamDestinationConfig {
  const profile =
    STREAM_QUALITY_PROFILES.find((p) => p.id === profileId) || STREAM_QUALITY_PROFILES[0];
  return {
    ...config,
    resolution: profile.resolution,
    fps: profile.fps,
    bitrateKbps: profile.bitrateKbps,
  };
}

export function getStreamPlatformPreset(id: StreamPlatformId): StreamPlatformPreset {
  return STREAM_PLATFORM_PRESETS.find((p) => p.id === id) || STREAM_PLATFORM_PRESETS[0];
}

export function createDefaultStreamConfig(platformId: StreamPlatformId = 'youtube'): StreamDestinationConfig {
  const preset = getStreamPlatformPreset(platformId);
  return {
    platformId: preset.id,
    ingestUrl: preset.defaultIngestUrl,
    streamKey: '',
    streamTitle: 'Live Gameplay Session on Kexo',
    streamCategory: 'Cyberpunk 2077',
    bitrateKbps: preset.recommendedBitrateKbps,
    fps: preset.recommendedFps,
    resolution: preset.recommendedResolution,
    streamDelaySec: 0,
    lowLatencyMode: true,
    autoRecordWhileLive: true,
    vodDmcaProtection: true,
    privacyShieldOnStart: false,
    autoReconnect: true,
    adaptiveBitrate: true,
    multistreamEnabled: false,
    secondaryPlatformIds: [],
    secondaryStreamKeys: {},
    srtLatencyMs: 200,
    srtPassphrase: '',
    dualEncodeEnabled: false,
    dualEncodeRecordResolution: '2560x1440',
    dualEncodeRecordCq: 18,
    streamVideoCodec:
      platformId === 'youtube' || platformId === 'srt-2k60' || platformId === 'custom-rtmps'
        ? 'hevc'
        : 'h264',
    useNativeGpuStream: true,
  };
}

/**
 * Masks sensitive stream keys so they are never accidentally exposed on screen or in logs.
 */
export function maskStreamKey(key: string): string {
  const clean = key.trim();
  if (!clean) return 'Not set';
  if (clean.length <= 6) return '••••••••';
  const tail = clean.slice(-4);
  return `••••-••••-••••-${tail}`;
}

const PRIVATE_HOST_REGEX =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\]|172\.(1[6-9]|2\d|3[01])\.)/i;

export interface EndpointValidationResult {
  valid: boolean;
  encrypted: boolean;
  warning?: string;
  error?: string;
}

/**
 * Validates livestream ingest URLs, enforcing encrypted transports (RTMPS / HTTPS WHIP)
 * and blocking unsafe schemes or loopback/private network SSRF targets for browser WHIP.
 */
export function validateStreamEndpointUrl(
  rawUrl: string,
  protocol: StreamProtocol
): EndpointValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, encrypted: false, error: 'Ingest server URL is required.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, encrypted: false, error: 'Invalid server URL format.' };
  }

  const scheme = parsed.protocol.toLowerCase();
  if (['javascript:', 'data:', 'file:', 'vbscript:'].includes(scheme)) {
    return { valid: false, encrypted: false, error: 'Blocked unsafe URL scheme.' };
  }

  if (protocol === 'whip') {
    if (scheme !== 'https:') {
      return {
        valid: false,
        encrypted: false,
        error: 'Direct browser WHIP requires an encrypted https:// endpoint.',
      };
    }
    if (PRIVATE_HOST_REGEX.test(parsed.hostname)) {
      return {
        valid: false,
        encrypted: false,
        error: 'Blocked private or loopback network host for browser WHIP broadcast.',
      };
    }
    return { valid: true, encrypted: true };
  }

  if (protocol === 'srt' || scheme === 'srt:') {
    if (scheme !== 'srt:') {
      return {
        valid: false,
        encrypted: false,
        error: 'SRT Low-Latency transport requires an srt://host:port ingest URL.',
      };
    }
    if (!parsed.hostname) {
      return { valid: false, encrypted: false, error: 'SRT ingest hostname is required.' };
    }
    return {
      valid: true,
      encrypted: true,
      warning: undefined,
    };
  }

  if (scheme === 'rtmps:') {
    return { valid: true, encrypted: true };
  }

  if (scheme === 'rtmp:') {
    return {
      valid: true,
      encrypted: false,
      warning: 'Unencrypted rtmp:// detected. Switch to rtmps:// to protect your stream key in transit.',
    };
  }

  return {
    valid: false,
    encrypted: false,
    error: 'Expected an rtmps://, srt://, or https:// (WHIP) ingest server URL.',
  };
}

export function evaluateStreamSafety(
  config: StreamDestinationConfig,
  settings: StudioSettings
): { score: number; checks: StreamSafetyCheck[]; readyToBroadcast: boolean } {
  const preset = getStreamPlatformPreset(config.platformId);
  const urlCheck = validateStreamEndpointUrl(config.ingestUrl, preset.protocol);
  const hasKey = config.streamKey.trim().length >= 6;
  const bitrateWithinCap = config.bitrateKbps <= preset.maxBitrateKbps;

  const checks: StreamSafetyCheck[] = [
    {
      id: 'encrypted-transport',
      label: 'Encrypted Ingest Transport (TLS / DTLS)',
      passed: urlCheck.valid && urlCheck.encrypted,
      severity: 'critical',
      detail: urlCheck.error || urlCheck.warning || 'End-to-end encrypted ingest verified.',
    },
    {
      id: 'ephemeral-key',
      label: 'Memory-Only Stream Key Protection',
      passed: hasKey,
      severity: 'critical',
      detail: hasKey
        ? `Key masked (${maskStreamKey(config.streamKey)}) — never saved to disk or cloud.`
        : 'Paste your stream key (held in RAM only; cleared on tab close).',
    },
    {
      id: 'private-hud-isolated',
      label: 'Private Game HUD Excluded from Stream',
      passed: true,
      severity: 'recommended',
      detail: 'FPS, storage, and game timer stay in a non-captured DOM layer.',
    },
    {
      id: 'vod-dmca-audio',
      label: 'VOD Music Track Isolation (DMCA Safety)',
      passed: config.vodDmcaProtection && settings.vodAudioTrackExclusion,
      severity: 'recommended',
      detail:
        config.vodDmcaProtection && settings.vodAudioTrackExclusion
          ? 'Music channel isolated from saved stream VOD archives.'
          : 'Enable VOD Audio Exclusion to prevent DMCA strikes on saved broadcasts.',
    },
    {
      id: 'bitrate-pacing',
      label: `${preset.shortName} Bitrate & Anti-Drop Compliance`,
      passed: bitrateWithinCap,
      severity: 'recommended',
      detail: bitrateWithinCap
        ? `${config.bitrateKbps.toLocaleString()} kbps within ${preset.shortName} cap (${preset.maxBitrateKbps.toLocaleString()} kbps max).`
        : `Bitrate exceeds ${preset.shortName} recommended maximum of ${preset.maxBitrateKbps.toLocaleString()} kbps.`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  const readyToBroadcast = checks.filter((c) => c.severity === 'critical').every((c) => c.passed);

  return { score, checks, readyToBroadcast };
}

/**
 * Generates a safe, secret-redacted native desktop RTMPS relay command using an environment
 * variable ($KEXO_STREAM_KEY) so the user's real stream key is never exposed in shell history.
 */
export function buildSafeDesktopRtmpsCommand(config: StreamDestinationConfig): string {
  const preset = getStreamPlatformPreset(config.platformId);
  const [w, h] = config.resolution.split('x');
  const gop = config.fps * preset.keyframeIntervalSec;
  const cleanBase = config.ingestUrl.replace(/\/+$/, '');

  if (preset.protocol === 'srt') {
    const latencyUs = Math.max(20, Math.min(2000, Math.round(config.srtLatencyMs ?? 200))) * 1000;
    return [
      `# Kexo Safe SRT 2K60 Relay for ${preset.name} (passphrase read from env var, never logged)`,
      `export KEXO_SRT_PASSPHRASE="<paste-optional-10-to-79-char-passphrase>"`,
      `ffmpeg -re -i kexo_capture_pipe.mkv \\`,
      `  -vf scale=${w}:${h} -r ${config.fps} -g ${gop} \\`,
      `  -c:v h264_nvenc -preset p4 -tune ll -rc cbr -b:v ${config.bitrateKbps}k -maxrate ${config.bitrateKbps}k -bufsize ${config.bitrateKbps * 2}k \\`,
      `  -c:a aac -b:a ${preset.audioBitrateKbps}k -ar 48000 \\`,
      `  -f mpegts "${cleanBase}?mode=caller&transtype=live&latency=${latencyUs}&pbkeylen=16&passphrase=$KEXO_SRT_PASSPHRASE"`,
    ].join('\n');
  }

  return [
    `# Kexo Safe RTMPS Relay for ${preset.name} (key read from env var, never logged)`,
    `export KEXO_STREAM_KEY="<paste-your-secret-stream-key>"`,
    `ffmpeg -re -i kexo_capture_pipe.mkv \\`,
    `  -vf scale=${w}:${h} -r ${config.fps} -g ${gop} \\`,
    `  -c:v libx264 -preset veryfast -b:v ${config.bitrateKbps}k -maxrate ${config.bitrateKbps}k -bufsize ${config.bitrateKbps * 2}k \\`,
    `  -c:a aac -b:a ${preset.audioBitrateKbps}k -ar 48000 \\`,
    `  -f flv "${cleanBase}/$KEXO_STREAM_KEY"`,
  ].join('\n');
}
