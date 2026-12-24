import { AudioChannel, StudioSettings } from '../types/studio';
import { StreamDestinationConfig, StreamPlatformId, getStreamPlatformPreset } from './livestreamEngine';
import { validateAndBuildSrtUrl } from './captureStreamPro';

export type HdrToneMappingMode = 'off' | 'auto-sdr' | 'filmic' | 'hdr10-passthrough';

export interface AdaptiveBitrateInput {
  currentBitrateKbps: number;
  targetBitrateKbps: number;
  minBitrateKbps?: number;
  droppedFramesDelta: number;
  packetsLostDelta: number;
  rttMs: number;
  stableSeconds: number;
}

export interface AdaptiveBitrateDecision {
  nextBitrateKbps: number;
  status: 'optimal' | 'stepping-down' | 'recovering';
  reason: string;
  nextStableSeconds: number;
}

/**
 * Dynamic Adaptive Bitrate (ABR) controller for live streaming.
 * Drops bitrate proactively on packet loss / frame drops / RTT spikes to prevent stream disconnects,
 * then smoothly ramps back toward the user's target bitrate once network conditions stabilize.
 */
export function evaluateNetworkAdaptiveBitrate(
  input: AdaptiveBitrateInput
): AdaptiveBitrateDecision {
  const target = Math.max(1500, Math.round(input.targetBitrateKbps));
  const floor = Math.max(
    1200,
    Math.min(target, Math.round(input.minBitrateKbps ?? Math.max(2000, target * 0.4)))
  );
  const current = Math.max(floor, Math.min(target, Math.round(input.currentBitrateKbps)));

  const severeCongestion =
    input.packetsLostDelta >= 12 || input.droppedFramesDelta >= 10 || input.rttMs >= 320;
  const mildCongestion =
    input.packetsLostDelta >= 4 || input.droppedFramesDelta >= 4 || input.rttMs >= 190;

  if (severeCongestion) {
    const stepped = Math.max(floor, Math.round((current * 0.78) / 250) * 250);
    return {
      nextBitrateKbps: stepped,
      status: 'stepping-down',
      reason:
        input.rttMs >= 320
          ? `High latency (${Math.round(input.rttMs)}ms)`
          : 'Network congestion detected',
      nextStableSeconds: 0,
    };
  }

  if (mildCongestion) {
    const stepped = Math.max(floor, Math.round((current * 0.9) / 250) * 250);
    return {
      nextBitrateKbps: stepped,
      status: 'stepping-down',
      reason: 'Mild packet loss / frame drop',
      nextStableSeconds: 0,
    };
  }

  const nextStable = input.stableSeconds + 1;
  if (current < target && nextStable >= 6) {
    const ramped = Math.min(target, Math.round((current + Math.max(500, target * 0.08)) / 250) * 250);
    return {
      nextBitrateKbps: ramped,
      status: ramped >= target ? 'optimal' : 'recovering',
      reason: ramped >= target ? 'Restored target bitrate' : 'Recovering upload bandwidth',
      nextStableSeconds: 0,
    };
  }

  return {
    nextBitrateKbps: current,
    status: current < target ? 'recovering' : 'optimal',
    reason: current < target ? 'Holding steady before ramp-up' : 'Healthy upload link',
    nextStableSeconds: nextStable,
  };
}

/**
 * Exponential auto-reconnect backoff (1.5s -> 3s -> 6s -> 12s -> 20s cap).
 */
export function computeReconnectBackoffMs(attemptNumber: number): number {
  const safeAttempt = Math.max(1, Math.floor(attemptNumber));
  const raw = 1500 * Math.pow(2, safeAttempt - 1);
  return Math.min(20000, Math.round(raw));
}

export interface NativeRtmpTargetSpec {
  platformId: StreamPlatformId;
  label: string;
  ingestUrl: string;
  /** Secret key passed directly via IPC/argv (never shell-interpolated or logged) */
  streamKey: string;
}

export interface NativeRtmpPlanInput {
  config: StreamDestinationConfig;
  secondaryKeys?: Partial<Record<StreamPlatformId, string>>;
  encoderName?: 'h264_nvenc' | 'h264_amf' | 'h264_qsv' | 'h264_videotoolbox' | 'libx264';
  width: number;
  height: number;
  /** Optional local SSD path for Simultaneous Dual-Encode CQP master recording */
  dualEncodeOutputPath?: string;
}

export interface NativeRtmpPlanResult {
  valid: boolean;
  error?: string;
  targets: Array<{ platformId: StreamPlatformId; label: string; sanitizedEndpoint: string }>;
  ffmpegArgs: string[];
  redactedSummary: string;
  protocol?: 'rtmps' | 'rtmp' | 'srt';
  dualEncodeActive?: boolean;
}

const UNSAFE_RTMP_CHARS = /[\r\n\0\s"'`|;&$<>]/;

/**
 * Validates and assembles a full RTMPS/RTMP destination URL from base server + secret key.
 */
export function buildSanitizedRtmpUrl(ingestUrl: string, streamKey: string): string | null {
  const base = ingestUrl.trim().replace(/\/+$/, '');
  const key = streamKey.trim();
  if (!base || !key) return null;
  if (UNSAFE_RTMP_CHARS.test(base) || UNSAFE_RTMP_CHARS.test(key)) return null;
  if (!/^rtmps?:\/\/[^/]+/i.test(base)) return null;
  return `${base}/${key}`;
}

/**
 * Builds injection-safe FFmpeg argv for native desktop RTMPS streaming + simultaneous multistreaming.
 * Never invokes a shell; stream keys are embedded strictly in the final argv URLs and never logged.
 */
export function buildNativeRtmpFfmpegPlan(input: NativeRtmpPlanInput): NativeRtmpPlanResult {
  const { config } = input;
  const primaryPreset = getStreamPlatformPreset(config.platformId);
  const isSrt = primaryPreset.protocol === 'srt' || config.ingestUrl.trim().toLowerCase().startsWith('srt://');

  let primaryFullUrl: string | null = null;
  let primarySanitized = config.ingestUrl.trim();

  if (isSrt) {
    const srtRes = validateAndBuildSrtUrl({
      rawUrl: config.ingestUrl,
      latencyMs: config.srtLatencyMs ?? 200,
      passphrase: config.srtPassphrase || undefined,
      streamId: config.streamKey.trim() || undefined,
    });
    if (!srtRes.valid || !srtRes.fullUrl) {
      return {
        valid: false,
        error: srtRes.error || 'Valid srt://host:port endpoint is required for SRT streaming.',
        targets: [],
        ffmpegArgs: [],
        redactedSummary: '',
      };
    }
    primaryFullUrl = srtRes.fullUrl;
    primarySanitized = srtRes.redactedUrl || config.ingestUrl.trim();
  } else {
    primaryFullUrl = buildSanitizedRtmpUrl(config.ingestUrl, config.streamKey);
  }

  if (!primaryFullUrl) {
    return {
      valid: false,
      error: 'Valid rtmps:// server URL and stream key are required for native desktop streaming.',
      targets: [],
      ffmpegArgs: [],
      redactedSummary: '',
    };
  }

  const activeTargets: Array<{
    platformId: StreamPlatformId;
    label: string;
    sanitizedEndpoint: string;
    fullUrl: string;
    muxFormat: 'flv' | 'mpegts';
  }> = [
    {
      platformId: config.platformId,
      label: primaryPreset.shortName,
      sanitizedEndpoint: primarySanitized,
      fullUrl: primaryFullUrl,
      muxFormat: isSrt ? 'mpegts' : 'flv',
    },
  ];

  if (config.multistreamEnabled && Array.isArray(config.secondaryPlatformIds)) {
    for (const secId of config.secondaryPlatformIds) {
      if (secId === config.platformId) continue;
      const secPreset = getStreamPlatformPreset(secId);
      if (secPreset.protocol === 'whip') continue;
      const secKey = input.secondaryKeys?.[secId]?.trim() || '';
      const secUrl = buildSanitizedRtmpUrl(secPreset.defaultIngestUrl, secKey);
      if (secUrl) {
        activeTargets.push({
          platformId: secId,
          label: secPreset.shortName,
          sanitizedEndpoint: secPreset.defaultIngestUrl,
          fullUrl: secUrl,
          muxFormat: 'flv',
        });
      }
    }
  }

  const encoder = input.encoderName || 'libx264';
  const fps = config.fps === 30 ? 30 : 60;
  const gop = fps * (primaryPreset.keyframeIntervalSec || 2);
  const bitrateK = Math.max(1500, Math.min(51000, Math.round(config.bitrateKbps || 6000)));
  const audioK = Math.max(96, Math.min(320, Math.round(primaryPreset.audioBitrateKbps || 160)));
  const width = Math.max(640, Math.round(input.width / 2) * 2);
  const height = Math.max(360, Math.round(input.height / 2) * 2);

  const encoderArgs: string[] = [];
  if (encoder === 'h264_nvenc') {
    encoderArgs.push(
      '-c:v',
      'h264_nvenc',
      '-preset',
      'p4',
      '-tune',
      'll',
      '-rc',
      'cbr',
      '-b:v',
      `${bitrateK}k`,
      '-maxrate',
      `${bitrateK}k`,
      '-bufsize',
      `${bitrateK * 2}k`
    );
  } else if (encoder === 'h264_amf') {
    encoderArgs.push(
      '-c:v',
      'h264_amf',
      '-quality',
      'balanced',
      '-rc',
      'cbr',
      '-b:v',
      `${bitrateK}k`,
      '-maxrate',
      `${bitrateK}k`,
      '-bufsize',
      `${bitrateK * 2}k`
    );
  } else if (encoder === 'h264_qsv') {
    encoderArgs.push(
      '-c:v',
      'h264_qsv',
      '-preset',
      'veryfast',
      '-b:v',
      `${bitrateK}k`,
      '-maxrate',
      `${bitrateK}k`,
      '-bufsize',
      `${bitrateK * 2}k`
    );
  } else if (encoder === 'h264_videotoolbox') {
    encoderArgs.push(
      '-c:v',
      'h264_videotoolbox',
      '-realtime',
      'true',
      '-b:v',
      `${bitrateK}k`,
      '-maxrate',
      `${bitrateK}k`,
      '-bufsize',
      `${bitrateK * 2}k`
    );
  } else {
    encoderArgs.push(
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-tune',
      'zerolatency',
      '-b:v',
      `${bitrateK}k`,
      '-maxrate',
      `${bitrateK}k`,
      '-bufsize',
      `${bitrateK * 2}k`
    );
  }

  const baseArgs: string[] = [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-fflags',
    '+genpts+nobuffer',
    '-i',
    'pipe:0',
    '-vf',
    `scale=${width}:${height}:flags=lanczos`,
    '-r',
    String(fps),
    '-g',
    String(gop),
    '-keyint_min',
    String(gop),
    '-pix_fmt',
    'yuv420p',
    ...encoderArgs,
    '-c:a',
    'aac',
    '-b:a',
    `${audioK}k`,
    '-ar',
    '48000',
    '-ac',
    '2',
  ];

  if (activeTargets.length === 1) {
    baseArgs.push('-f', activeTargets[0].muxFormat, activeTargets[0].fullUrl);
  } else {
    // Simultaneous multistreaming via FFmpeg tee muxer (single GPU encode, N destinations!)
    const teeSpec = activeTargets
      .map((t) => `[f=${t.muxFormat}:onfail=ignore]${t.fullUrl}`)
      .join('|');
    baseArgs.push('-flags', '+global_header', '-map', '0:v:0', '-map', '0:a:0?', '-f', 'tee', teeSpec);
  }

  // Optional Simultaneous Dual-Encode: 2nd GPU CQP archive output to local SSD while streaming CBR!
  const dualEncodePath =
    config.dualEncodeEnabled && input.dualEncodeOutputPath && !UNSAFE_RTMP_CHARS.test(input.dualEncodeOutputPath)
      ? input.dualEncodeOutputPath.trim()
      : '';
  let dualEncodeActive = false;
  if (dualEncodePath) {
    dualEncodeActive = true;
    const recRes = config.dualEncodeRecordResolution || '2560x1440';
    const [rwRaw, rhRaw] = recRes.split('x').map(Number);
    const rw = Number.isFinite(rwRaw) && rwRaw >= 640 ? Math.round(rwRaw / 2) * 2 : width;
    const rh = Number.isFinite(rhRaw) && rhRaw >= 360 ? Math.round(rhRaw / 2) * 2 : height;
    const recCq = Math.max(14, Math.min(28, Math.round(config.dualEncodeRecordCq ?? 18)));
    baseArgs.push(
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-vf',
      `scale=${rw}:${rh}:flags=fast_bilinear`,
      '-r',
      String(fps),
      '-c:v',
      encoder,
      ...(encoder === 'h264_nvenc'
        ? ['-preset', 'p4', '-rc', 'vbr', '-cq', String(recCq), '-b:v', '0']
        : encoder === 'h264_amf'
          ? ['-rc', 'cqp', '-qp_i', String(recCq), '-qp_p', String(recCq)]
          : encoder === 'h264_qsv'
            ? ['-global_quality', String(recCq)]
            : ['-crf', String(recCq)]),
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-movflags',
      'frag_keyframe+empty_moov+default_base_moof',
      '-f',
      'mp4',
      dualEncodePath
    );
  }

  const targetNames = activeTargets.map((t) => t.label).join(' + ');
  const dualSuffix = dualEncodeActive
    ? ` + Dual-Encode ${config.dualEncodeRecordResolution || '2560x1440'} CQP ${config.dualEncodeRecordCq ?? 18}`
    : '';
  return {
    valid: true,
    targets: activeTargets.map(({ platformId, label, sanitizedEndpoint }) => ({
      platformId,
      label,
      sanitizedEndpoint,
    })),
    ffmpegArgs: baseArgs,
    redactedSummary: `${targetNames} · ${width}x${height} @ ${fps}fps · ${bitrateK} kbps (${encoder})${dualSuffix}`,
    protocol: isSrt ? 'srt' : config.ingestUrl.toLowerCase().startsWith('rtmps://') ? 'rtmps' : 'rtmp',
    dualEncodeActive,
  };
}

export interface CrashSafeMp4Config {
  fastStart: 'fragmented' | false;
  minFragmentDuration?: number;
  label: string;
}

/**
 * Resolves mp4-muxer fragmentation mode.
 * Fragmented fMP4 writes self-contained moof+mdat segments every 2 seconds directly to SSD,
 * making recordings playable even after a sudden Windows crash or power loss.
 */
export function resolveCrashSafeMp4Config(enabled: boolean): CrashSafeMp4Config {
  if (enabled) {
    return {
      fastStart: 'fragmented',
      minFragmentDuration: 2,
      label: 'Crash-Safe fMP4 (2s fragments)',
    };
  }
  return {
    fastStart: false,
    label: 'Standard MP4',
  };
}

/**
 * Computes CSS/Canvas filter string for HDR-to-SDR tone mapping on Windows Auto-HDR monitors.
 */
export function resolveHdrToneMappingFilter(mode: HdrToneMappingMode): string {
  if (mode === 'auto-sdr') {
    // Compresses overbright PQ/scRGB highlights while preserving midtone gaming contrast
    return 'brightness(86%) contrast(116%) saturate(112%)';
  }
  if (mode === 'filmic') {
    // Filmic roll-off for dark atmospheric games (Warzone, Tarkov, Cyberpunk) in Auto-HDR
    return 'brightness(82%) contrast(122%) saturate(118%)';
  }
  return '';
}

export interface AudioStemTrackPlan {
  recordMasterMix: boolean;
  recordIsolatedMicStem: boolean;
  recordIsolatedGameStem: boolean;
  excludeMediaFromVodBroadcast: boolean;
  micNoiseGateThresholdLinear: number;
}

/**
 * Computes multi-track audio stem & Twitch VOD DMCA isolation plan from StudioSettings + AudioChannels.
 */
export function buildAudioStemTrackPlan(
  settings: Pick<
    StudioSettings,
    'splitAudioTracksEnabled' | 'vodAudioTrackExclusion' | 'micNoiseGateEnabled' | 'micNoiseGateThresholdDb'
  >,
  channels: AudioChannel[]
): AudioStemTrackPlan {
  const micCh = channels.find((c) => c.id === 'ch-mic');
  const desktopCh = channels.find((c) => c.id === 'ch-desktop');
  const split = Boolean(settings.splitAudioTracksEnabled);
  const gateDb = Math.max(-70, Math.min(-15, settings.micNoiseGateThresholdDb ?? -44));
  const thresholdLinear = settings.micNoiseGateEnabled
    ? Math.pow(10, gateDb / 20)
    : 0;

  return {
    recordMasterMix: true,
    recordIsolatedMicStem: split && !(micCh?.muted ?? false),
    recordIsolatedGameStem: split && !(desktopCh?.muted ?? false),
    excludeMediaFromVodBroadcast: Boolean(settings.vodAudioTrackExclusion),
    micNoiseGateThresholdLinear: thresholdLinear,
  };
}

export function buildIsolatedGameTrackFilename(baseVideoFilename: string): string {
  const stem = baseVideoFilename.replace(/\.[^.]+$/, '');
  return `${stem}_Game_Track.webm`;
}

/**
 * Evaluates smooth Web Audio noise-gate gain multiplier for the microphone bus.
 * Suppresses mechanical keyboard clicks & room fan noise below threshold while keeping voice crystal clear.
 */
export function computeMicNoiseGateGain(opts: {
  micPeakLinear: number;
  thresholdLinear: number;
  enabled: boolean;
  isGateOpen: boolean;
}): { gain: number; nextGateOpen: boolean } {
  if (!opts.enabled || opts.thresholdLinear <= 0) {
    return { gain: 1.0, nextGateOpen: true };
  }
  // Hysteresis prevents choppy chatter around the open/close threshold
  const openThreshold = opts.thresholdLinear;
  const closeThreshold = opts.thresholdLinear * 0.68;

  if (opts.isGateOpen) {
    if (opts.micPeakLinear < closeThreshold) {
      return { gain: 0.04, nextGateOpen: false };
    }
    return { gain: 1.0, nextGateOpen: true };
  }

  if (opts.micPeakLinear >= openThreshold) {
    return { gain: 1.0, nextGateOpen: true };
  }
  return { gain: 0.04, nextGateOpen: false };
}
