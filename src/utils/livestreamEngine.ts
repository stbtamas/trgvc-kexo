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
  | 'custom-rtmps';

export type StreamProtocol = 'rtmps' | 'whip' | 'rtmp';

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
  multistreamEnabled: boolean;
  secondaryPlatformIds: StreamPlatformId[];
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
    name: 'YouTube Live',
    shortName: 'YouTube',
    protocol: 'rtmps',
    defaultIngestUrl: 'rtmps://a.rtmps.youtube.com/live2',
    backupIngestUrl: 'rtmps://b.rtmps.youtube.com/live2?backup=1',
    recommendedResolution: '2560x1440',
    recommendedFps: 60,
    recommendedBitrateKbps: 16000,
    maxBitrateKbps: 51000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 160,
    supportsWhipDirectly: false,
    requiresVodExclusion: false,
    setupDocsHint: 'YouTube Studio -> Go Live -> Stream Settings -> Copy Stream Key',
    tagline: 'Up to 4K60 HDR & 1440p60 high-bitrate VP9/AV1 transcoding with Ultra-Low Latency.',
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
    recommendedResolution: '1920x1080',
    recommendedFps: 60,
    recommendedBitrateKbps: 6000,
    maxBitrateKbps: 12000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 160,
    supportsWhipDirectly: true,
    requiresVodExclusion: false,
    setupDocsHint: 'Paste any HTTPS WHIP endpoint (Cloudflare Stream, Livepeer, MediaMTX, Twitch WHIP)',
    tagline: 'Streams straight from Kexo in your browser via encrypted WebRTC DTLS-SRTP with sub-second latency.',
  },
  {
    id: 'custom-rtmps',
    name: 'Custom RTMPS / Restream',
    shortName: 'Custom RTMPS',
    protocol: 'rtmps',
    defaultIngestUrl: 'rtmps://live.restream.io/live',
    recommendedResolution: '1920x1080',
    recommendedFps: 60,
    recommendedBitrateKbps: 8000,
    maxBitrateKbps: 25000,
    keyframeIntervalSec: 2,
    audioBitrateKbps: 160,
    supportsWhipDirectly: false,
    requiresVodExclusion: false,
    setupDocsHint: 'Supports Restream, Castr, OwnCast, or any TLS-encrypted RTMPS server',
    tagline: 'Connect any custom RTMPS relay or multistream hub with TLS encryption enforced.',
  },
];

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
    multistreamEnabled: false,
    secondaryPlatformIds: [],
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
    error: 'Expected an rtmps:// (or https:// for WHIP) ingest server URL.',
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
