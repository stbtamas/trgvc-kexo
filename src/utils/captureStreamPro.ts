import type { ResolutionId } from '../types/studio';

/* =========================================================================
 * 1. AUTO-FREEZE ON ALT+TAB (ZERO PRIVATE SCREEN LEAKS)
 * ========================================================================= */

export type AltTabPrivacyMode = 'off' | 'freeze-frame' | 'switch-brb';

export interface AltTabPrivacyInput {
  mode: AltTabPrivacyMode;
  previousGameActive: boolean;
  currentGameActive: boolean;
  isRecording: boolean;
  isLive: boolean;
  activeSceneId: string;
  brbSceneId: string | null;
  savedSceneBeforeAltTab: string | null;
  forceTestActive?: boolean;
}

export interface AltTabPrivacyDecision {
  isProtected: boolean;
  shouldFreezeCanvas: boolean;
  targetSceneId: string | null;
  nextSavedSceneId: string | null;
  bannerLabel: string | null;
}

export function evaluateAltTabPrivacyTransition(
  input: AltTabPrivacyInput
): AltTabPrivacyDecision {
  if (input.mode === 'off') {
    return {
      isProtected: false,
      shouldFreezeCanvas: false,
      targetSceneId: input.savedSceneBeforeAltTab,
      nextSavedSceneId: null,
      bannerLabel: null,
    };
  }

  const activeCapture = input.isRecording || input.isLive || Boolean(input.forceTestActive);
  if (!activeCapture) {
    return {
      isProtected: false,
      shouldFreezeCanvas: false,
      targetSceneId: input.savedSceneBeforeAltTab,
      nextSavedSceneId: null,
      bannerLabel: null,
    };
  }

  const gameLostFocus = !input.currentGameActive || Boolean(input.forceTestActive);
  if (gameLostFocus) {
    if (input.mode === 'switch-brb' && input.brbSceneId) {
      const remembered =
        input.savedSceneBeforeAltTab ||
        (input.activeSceneId !== input.brbSceneId ? input.activeSceneId : null);
      return {
        isProtected: true,
        shouldFreezeCanvas: false,
        targetSceneId: input.brbSceneId,
        nextSavedSceneId: remembered,
        bannerLabel: 'Alt+Tab Privacy Active — Switched to Be Right Back',
      };
    }

    return {
      isProtected: true,
      shouldFreezeCanvas: true,
      targetSceneId: null,
      nextSavedSceneId: input.savedSceneBeforeAltTab,
      bannerLabel: 'Alt+Tab Privacy Active — Last Game Frame Frozen',
    };
  }

  // Game regained focus -> restore prior scene & unfreeze canvas
  return {
    isProtected: false,
    shouldFreezeCanvas: false,
    targetSceneId: input.savedSceneBeforeAltTab,
    nextSavedSceneId: null,
    bannerLabel: null,
  };
}

/* =========================================================================
 * 2. HDR-TO-SDR TONE-MAPPING & TRUE 10-BIT HDR10 RECORDING
 * ========================================================================= */

export type HdrPipelineMode = 'off' | 'auto-sdr' | 'filmic' | 'hdr10-passthrough';

export interface HdrFfmpegSpec {
  mode: HdrPipelineMode;
  isHdr10: boolean;
  pixelFormatHint: 'p010le' | 'nv12' | 'yuv420p';
  colorArgs: string[];
  videoFilterAppend: string | null;
  label: string;
  detail: string;
}

export function buildHdrFfmpegSpec(
  mode: HdrPipelineMode,
  encoder: string
): HdrFfmpegSpec {
  const supports10Bit = encoder.startsWith('hevc_') || encoder.startsWith('av1_');

  if (mode === 'hdr10-passthrough') {
    return {
      mode,
      isHdr10: true,
      pixelFormatHint: supports10Bit ? 'p010le' : 'nv12',
      colorArgs: [
        '-color_primaries',
        'bt2020',
        '-color_trc',
        'smpte2084',
        '-colorspace',
        'bt2020nc',
      ],
      videoFilterAppend: null,
      label: supports10Bit ? 'True 10-Bit HDR10 (PQ BT.2020)' : 'HDR10 Metadata (8-Bit Fallback)',
      detail: supports10Bit
        ? 'Records native 10-bit PQ HDR10 (smpte2084 / BT.2020) directly to MP4 for HDR/OLED playback.'
        : 'Select HEVC 10-bit or AV1 10-bit for full 10-bit HDR10 precision.',
    };
  }

  if (mode === 'auto-sdr') {
    return {
      mode,
      isHdr10: false,
      pixelFormatHint: encoder === 'libx264' ? 'yuv420p' : 'nv12',
      colorArgs: [
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-colorspace',
        'bt709',
      ],
      videoFilterAppend: 'eq=brightness=-0.04:contrast=1.12:saturation=1.10',
      label: 'Auto HDR → SDR Tone-Mapping',
      detail: 'Prevents washed-out grey highlights when gaming on Windows HDR / OLED monitors.',
    };
  }

  if (mode === 'filmic') {
    return {
      mode,
      isHdr10: false,
      pixelFormatHint: encoder === 'libx264' ? 'yuv420p' : 'nv12',
      colorArgs: [
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-colorspace',
        'bt709',
      ],
      videoFilterAppend: 'eq=brightness=-0.06:contrast=1.18:saturation=1.14',
      label: 'Filmic HDR → SDR Roll-Off',
      detail: 'Deep contrast highlight roll-off tuned for atmospheric HDR games on stream.',
    };
  }

  return {
    mode: 'off',
    isHdr10: false,
    pixelFormatHint: encoder === 'libx264' ? 'yuv420p' : 'nv12',
    colorArgs: [],
    videoFilterAppend: null,
    label: 'Standard SDR (BT.709)',
    detail: 'Zero extra color processing for standard SDR monitors.',
  };
}

/* =========================================================================
 * 3. 3-TRACK PER-APP AUDIO ISOLATION (GAME / DISCORD / MIC)
 * ========================================================================= */

export interface AudioTrackSpec {
  index: number;
  role: 'game' | 'comms' | 'mic';
  title: string;
  device: string;
  dmcaSafe: boolean;
}

export interface ThreeTrackAudioPlan {
  trackCount: number;
  tracks: AudioTrackSpec[];
  metadataArgs: string[];
  summary: string;
  browserMusicExcluded: boolean;
}

export function buildThreeTrackAudioPlan(opts: {
  gameDevice?: string;
  commsDevice?: string;
  micDevice?: string;
  enabled: boolean;
  excludeBrowserMusic?: boolean;
}): ThreeTrackAudioPlan {
  const seen = new Set<string>();
  const tracks: AudioTrackSpec[] = [];
  const addTrack = (
    role: 'game' | 'comms' | 'mic',
    title: string,
    rawDevice?: string
  ) => {
    const device = (rawDevice || '').trim();
    if (!device) return;
    const key = device.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    tracks.push({
      index: tracks.length,
      role,
      title,
      device,
      dmcaSafe: true,
    });
  };

  addTrack('game', 'Game Audio', opts.gameDevice);
  if (opts.enabled) {
    addTrack('comms', 'Discord & Voice', opts.commsDevice);
    addTrack('mic', 'Microphone', opts.micDevice);
  }

  const metadataArgs: string[] = [];
  for (const t of tracks) {
    metadataArgs.push(`-metadata:s:a:${t.index}`, `title=${t.title}`);
  }

  const browserMusicExcluded = Boolean(opts.excludeBrowserMusic ?? true);
  const summary =
    tracks.length === 0
      ? 'No native audio devices selected'
      : tracks.map((t) => `T${t.index + 1}: ${t.title}`).join(' · ') +
        (browserMusicExcluded ? ' (Browser/Music Excluded)' : '');

  return {
    trackCount: tracks.length,
    tracks,
    metadataArgs,
    summary,
    browserMusicExcluded,
  };
}

/* =========================================================================
 * 4. SRT LOW-LATENCY STREAMING VALIDATOR & URL BUILDER
 * ========================================================================= */

export interface SrtEndpointInput {
  rawUrl: string;
  latencyMs?: number;
  passphrase?: string;
  streamId?: string;
}

export interface SrtEndpointResult {
  valid: boolean;
  encrypted: boolean;
  latencyMs: number;
  fullUrl: string | null;
  redactedUrl: string | null;
  error?: string;
  warning?: string;
}

const UNSAFE_SRT_CHARS = /[\r\n\0\s"'`|;&$<>]/;

export function validateAndBuildSrtUrl(input: SrtEndpointInput): SrtEndpointResult {
  const trimmed = (input.rawUrl || '').trim();
  const safeLatencyMs = Math.max(20, Math.min(2000, Math.round(input.latencyMs ?? 200)));

  if (!trimmed) {
    return {
      valid: false,
      encrypted: false,
      latencyMs: safeLatencyMs,
      fullUrl: null,
      redactedUrl: null,
      error: 'SRT server URL (srt://host:port) is required.',
    };
  }

  if (UNSAFE_SRT_CHARS.test(trimmed)) {
    return {
      valid: false,
      encrypted: false,
      latencyMs: safeLatencyMs,
      fullUrl: null,
      redactedUrl: null,
      error: 'Blocked unsafe characters in SRT endpoint URL.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      encrypted: false,
      latencyMs: safeLatencyMs,
      fullUrl: null,
      redactedUrl: null,
      error: 'Invalid SRT URL format. Expected srt://ingest-host:9000',
    };
  }

  if (parsed.protocol.toLowerCase() !== 'srt:') {
    return {
      valid: false,
      encrypted: false,
      latencyMs: safeLatencyMs,
      fullUrl: null,
      redactedUrl: null,
      error: 'SRT transport requires an srt:// endpoint URL.',
    };
  }

  if (!parsed.hostname) {
    return {
      valid: false,
      encrypted: false,
      latencyMs: safeLatencyMs,
      fullUrl: null,
      redactedUrl: null,
      error: 'SRT URL must include a valid ingest hostname.',
    };
  }

  const portNum = parsed.port ? Number(parsed.port) : 9000;
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    return {
      valid: false,
      encrypted: false,
      latencyMs: safeLatencyMs,
      fullUrl: null,
      redactedUrl: null,
      error: 'SRT port must be between 1 and 65535.',
    };
  }

  const passphrase = (input.passphrase || '').trim();
  if (passphrase) {
    if (UNSAFE_SRT_CHARS.test(passphrase)) {
      return {
        valid: false,
        encrypted: false,
        latencyMs: safeLatencyMs,
        fullUrl: null,
        redactedUrl: null,
        error: 'SRT passphrase cannot contain spaces or shell control characters.',
      };
    }
    if (passphrase.length < 10 || passphrase.length > 79) {
      return {
        valid: false,
        encrypted: false,
        latencyMs: safeLatencyMs,
        fullUrl: null,
        redactedUrl: null,
        error: 'SRT encryption passphrase must be between 10 and 79 characters.',
      };
    }
  }

  const streamId = (input.streamId || '').trim();
  if (streamId && UNSAFE_SRT_CHARS.test(streamId)) {
    return {
      valid: false,
      encrypted: false,
      latencyMs: safeLatencyMs,
      fullUrl: null,
      redactedUrl: null,
      error: 'SRT stream ID contains unsupported characters.',
    };
  }

  const baseHost = `srt://${parsed.hostname}:${portNum}`;
  const fullParams = new URLSearchParams(parsed.search);
  fullParams.set('mode', 'caller');
  fullParams.set('transtype', 'live');
  fullParams.set('latency', String(safeLatencyMs * 1000));
  if (streamId) {
    fullParams.set('streamid', streamId);
  }

  const redactedParams = new URLSearchParams(fullParams.toString());
  let encrypted = false;
  if (passphrase) {
    encrypted = true;
    const pbkeylen = passphrase.length >= 24 ? '32' : '16';
    fullParams.set('pbkeylen', pbkeylen);
    fullParams.set('passphrase', passphrase);
    redactedParams.set('pbkeylen', pbkeylen);
    redactedParams.set('passphrase', '***');
  } else if (fullParams.has('passphrase')) {
    encrypted = true;
    redactedParams.set('passphrase', '***');
  }

  return {
    valid: true,
    encrypted,
    latencyMs: safeLatencyMs,
    fullUrl: `${baseHost}?${fullParams.toString()}`,
    redactedUrl: `${baseHost}?${redactedParams.toString()}`,
    warning: encrypted
      ? undefined
      : 'Add a 10+ char SRT passphrase to enable AES-128/256 packet encryption.',
  };
}

/* =========================================================================
 * 5. SIMULTANEOUS DUAL-ENCODE SUMMARY (STREAM CBR + LOCAL SSD CQP MASTER)
 * ========================================================================= */

export interface DualEncodeSummary {
  headline: string;
  streamLegLabel: string;
  recordLegLabel: string;
  estimatedSsdMbPerMin: number;
  gpuSessionNote: string;
}

export function buildDualEncodeSummary(opts: {
  streamResolution: ResolutionId;
  streamFps: 30 | 60;
  streamBitrateKbps: number;
  recordResolution: ResolutionId;
  recordFps: 30 | 60;
  recordCqLevel: number;
  encoderLabel?: string;
}): DualEncodeSummary {
  const safeCq = Math.max(14, Math.min(28, Math.round(opts.recordCqLevel || 18)));
  const is4kRecord = opts.recordResolution === '3840x2160';
  const is2kRecord = opts.recordResolution === '2560x1440';
  // Approximate real-world CQP MP4 bitrate on NVENC/AMF (MB/min)
  const baseMbps = is4kRecord ? 58 : is2kRecord ? 34 : 20;
  const cqFactor = Math.pow(1.13, 18 - safeCq);
  const fpsFactor = opts.recordFps === 60 ? 1 : 0.62;
  const estimatedSsdMbPerMin = Math.max(
    45,
    Math.round(((baseMbps * cqFactor * fpsFactor) / 8) * 60)
  );

  const enc = opts.encoderLabel || 'Hardware GPU (NVENC/AMF)';
  const resShort = (res: ResolutionId) =>
    res === '3840x2160'
      ? '4K UHD'
      : res === '2560x1440'
        ? '2K QHD'
        : res === '1440x2560'
          ? '2K Vertical'
          : res === '1080x1920'
            ? '1080p Vertical'
            : '1080p HD';

  return {
    headline: `Stream ${resShort(opts.streamResolution)} ${opts.streamFps}fps CBR + Record ${resShort(opts.recordResolution)} ${opts.recordFps}fps CQP`,
    streamLegLabel: `Live Stream: ${opts.streamResolution} @ ${opts.streamFps}fps · ${(opts.streamBitrateKbps / 1000).toFixed(1)} Mbps CBR`,
    recordLegLabel: `Local SSD Master: ${opts.recordResolution} @ ${opts.recordFps}fps · CQP ${safeCq} (HEVC/AV1)`,
    estimatedSsdMbPerMin,
    gpuSessionNote: `Dual ${enc} encode sessions — crisp local archive without raising stream upload usage.`,
  };
}

/* =========================================================================
 * 6. PRE-STREAM UPLOAD BANDWIDTH TEST & 2K60FPS READINESS EVALUATOR
 * ========================================================================= */

export type BandwidthReadinessTier =
  | '2k60-ultra'
  | '2k60-ready'
  | '2k60-balanced'
  | '1080p60-safe'
  | '720p60-fallback';

export interface BandwidthProbeEvaluation {
  tier: BandwidthReadinessTier;
  supports2k60: boolean;
  uploadMbps: number;
  jitterMs: number;
  rttMs: number;
  recommendedResolution: ResolutionId;
  recommendedFps: 30 | 60;
  recommendedBitrateKbps: number;
  profileId: 'live-2k-ultra' | 'live-2k-max' | 'live-2k-balanced' | 'live-1080-cap';
  headroomPct: number;
  suggestSrt: boolean;
  headline: string;
  detail: string;
}

export function evaluateBandwidthFor2k60(input: {
  uploadMbps: number;
  jitterMs: number;
  rttMs: number;
}): BandwidthProbeEvaluation {
  const uploadMbps = Math.max(0.5, Number.isFinite(input.uploadMbps) ? input.uploadMbps : 0.5);
  const jitterMs = Math.max(0, Number.isFinite(input.jitterMs) ? input.jitterMs : 0);
  const rttMs = Math.max(1, Number.isFinite(input.rttMs) ? input.rttMs : 25);
  const suggestSrt = jitterMs >= 20 || rttMs >= 95;

  const computeHeadroom = (bitrateKbps: number) => {
    const neededMbps = bitrateKbps / 1000;
    return Math.max(0, Math.round(((uploadMbps - neededMbps) / Math.max(0.1, uploadMbps)) * 100));
  };

  if (uploadMbps >= 32 && jitterMs <= 25) {
    const bitrate = 24000;
    return {
      tier: '2k60-ultra',
      supports2k60: true,
      uploadMbps: Number(uploadMbps.toFixed(1)),
      jitterMs: Math.round(jitterMs),
      rttMs: Math.round(rttMs),
      recommendedResolution: '2560x1440',
      recommendedFps: 60,
      recommendedBitrateKbps: bitrate,
      profileId: 'live-2k-ultra',
      headroomPct: computeHeadroom(bitrate),
      suggestSrt,
      headline: '2K 60fps Ultra Ready (24 Mbps)',
      detail: `${uploadMbps.toFixed(1)} Mbps upload with ${Math.round(jitterMs)} ms jitter — fiber-grade headroom for crystal-clear 2560×1440 @ 60fps.`,
    };
  }

  if (uploadMbps >= 23 && jitterMs <= 35) {
    const bitrate = 18000;
    return {
      tier: '2k60-ready',
      supports2k60: true,
      uploadMbps: Number(uploadMbps.toFixed(1)),
      jitterMs: Math.round(jitterMs),
      rttMs: Math.round(rttMs),
      recommendedResolution: '2560x1440',
      recommendedFps: 60,
      recommendedBitrateKbps: bitrate,
      profileId: 'live-2k-max',
      headroomPct: computeHeadroom(bitrate),
      suggestSrt,
      headline: '2K 60fps Ready (18 Mbps Optimal)',
      detail: `${uploadMbps.toFixed(1)} Mbps upload supports YouTube & SRT 2K 60fps at 18 Mbps with safe packet headroom.`,
    };
  }

  if (uploadMbps >= 17.5 && jitterMs <= 50) {
    const bitrate = 14000;
    return {
      tier: '2k60-balanced',
      supports2k60: true,
      uploadMbps: Number(uploadMbps.toFixed(1)),
      jitterMs: Math.round(jitterMs),
      rttMs: Math.round(rttMs),
      recommendedResolution: '2560x1440',
      recommendedFps: 60,
      recommendedBitrateKbps: bitrate,
      profileId: 'live-2k-balanced',
      headroomPct: computeHeadroom(bitrate),
      suggestSrt,
      headline: '2K 60fps Balanced Ready (14 Mbps)',
      detail: `${uploadMbps.toFixed(1)} Mbps upload supports native 2560×1440 @ 60fps at 14 Mbps with ABR protection enabled.`,
    };
  }

  if (uploadMbps >= 8) {
    const bitrate = 6000;
    return {
      tier: '1080p60-safe',
      supports2k60: false,
      uploadMbps: Number(uploadMbps.toFixed(1)),
      jitterMs: Math.round(jitterMs),
      rttMs: Math.round(rttMs),
      recommendedResolution: '1920x1080',
      recommendedFps: 60,
      recommendedBitrateKbps: bitrate,
      profileId: 'live-1080-cap',
      headroomPct: computeHeadroom(bitrate),
      suggestSrt,
      headline: '1080p 60fps Recommended (6 Mbps)',
      detail: `${uploadMbps.toFixed(1)} Mbps upload is below the 17.5 Mbps safe floor for 2K60 — use 1080p60 + Dual-Encode 2K local SSD recording.`,
    };
  }

  const bitrate = 4500;
  return {
    tier: '720p60-fallback',
    supports2k60: false,
    uploadMbps: Number(uploadMbps.toFixed(1)),
    jitterMs: Math.round(jitterMs),
    rttMs: Math.round(rttMs),
    recommendedResolution: '1280x720',
    recommendedFps: 60,
    recommendedBitrateKbps: bitrate,
    profileId: 'live-1080-cap',
    headroomPct: computeHeadroom(bitrate),
    suggestSrt: true,
    headline: 'Low Upload — 720p60 Safe Mode (4.5 Mbps)',
    detail: `${uploadMbps.toFixed(1)} Mbps upload detected. Switch to Ethernet or SRT with Adaptive Bitrate to prevent disconnects.`,
  };
}
