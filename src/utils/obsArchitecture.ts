/**
 * OBS Studio Architecture Improvements (derived from github.com/obsproject/obs-studio v30.2–v32):
 *
 * 1. `buildObsNvencArgs`: Mirrors `plugins/obs-ffmpeg/obs-ffmpeg-nvenc.c` & `plugins/obs-nvenc`
 *    (presets p1-p7, multipass disabled/qres/fullres, RC lookahead, spatial/temporal AQ,
 *    B-frames, VBR + Target Quality `vbr_tq`, and Ada/Blackwell dual-NVENC `split_encode`).
 * 2. `resolveHybridMp4Config` / `buildHybridMp4FinalizeArgs`: Mirrors OBS 30.2+ Hybrid MP4
 *    (crash-safe fragmented moof during capture + instant lossless `+faststart` finalize on stop).
 * 3. `stepDynamicBitrate`: Mirrors `plugins/obs-outputs/rtmp-stream.c` Dynamic Bitrate (DBR)
 *    hysteresis state machine (sharp step-down on congestion, cooldown hold, slow recovery).
 * 4. `computeObsThreeTierStats`: Mirrors OBS `View > Stats` dock separating
 *    Rendering Lag (GPU maxed) vs Encoding Lag (encoder overloaded) vs Network Drops (uplink).
 * 5. `computeAudioDriftCorrection`: Mirrors `libobs/media-io/audio-io.c` timestamp drift clamp
 *    so multi-hour sessions never lose A/V lip sync.
 */

export type ObsNvencProfileId =
  | 'safe-gaming'
  | 'balanced'
  | 'quality'
  | 'dual-nvenc-split';

export type ObsNvencRateControl = 'cbr' | 'vbr' | 'cqp' | 'vbr_tq';
export type ObsNvencMultipass = 'disabled' | 'qres' | 'fullres';

export interface ObsNvencProfileSpec {
  id: ObsNvencProfileId;
  label: string;
  shortLabel: string;
  tagline: string;
  presetStandard: 'p1' | 'p2' | 'p3' | 'p4' | 'p5' | 'p6' | 'p7';
  presetHighFps: 'p1' | 'p2' | 'p3' | 'p4' | 'p5' | 'p6' | 'p7';
  multipass: ObsNvencMultipass;
  lookaheadFrames: number;
  bframes: number;
  spatialAq: boolean;
  temporalAq: boolean;
  splitEncode: boolean;
}

export const OBS_NVENC_PROFILES: Record<ObsNvencProfileId, ObsNvencProfileSpec> = {
  'safe-gaming': {
    id: 'safe-gaming',
    label: 'Safe Gaming (Zero Overload)',
    shortLabel: 'Safe P2/P3',
    tagline: 'Pure dedicated NVENC ASIC path (0% 3D shader CUDA cores) so uncapped >100 FPS DX12/Vulkan games never stall capture.',
    presetStandard: 'p3',
    presetHighFps: 'p2',
    multipass: 'disabled',
    lookaheadFrames: 0,
    bframes: 0,
    spatialAq: false,
    temporalAq: false,
    splitEncode: false,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced (High-FPS Gaming Default)',
    shortLabel: 'Balanced P3/P4',
    tagline: 'Dedicated NVENC P4 single-pass CQP with zero CUDA 3D-shader contention for locked 60/120 FPS while gaming at 100–240 FPS.',
    presetStandard: 'p4',
    presetHighFps: 'p3',
    multipass: 'disabled',
    lookaheadFrames: 0,
    bframes: 0,
    spatialAq: false,
    temporalAq: false,
    splitEncode: false,
  },
  quality: {
    id: 'quality',
    label: 'Max Quality (Creator VOD)',
    shortLabel: 'Quality P4/P5',
    tagline: 'Quarter-res 2-pass with spatial AQ and 2 B-frames for maximum archival compression efficiency when GPU load < 90%.',
    presetStandard: 'p5',
    presetHighFps: 'p4',
    multipass: 'qres',
    lookaheadFrames: 8,
    bframes: 2,
    spatialAq: true,
    temporalAq: false,
    splitEncode: false,
  },
  'dual-nvenc-split': {
    id: 'dual-nvenc-split',
    label: 'Dual-NVENC Split Encode (RTX 4070 Ti+ / 50)',
    shortLabel: 'Split Encode',
    tagline: 'Splits HEVC/AV1 frames across two hardware NVENC engines for 2K120 & 4K60 throughput.',
    presetStandard: 'p4',
    presetHighFps: 'p3',
    multipass: 'disabled',
    lookaheadFrames: 0,
    bframes: 0,
    spatialAq: false,
    temporalAq: false,
    splitEncode: true,
  },
};

export const OBS_NVENC_PROFILE_LIST: ObsNvencProfileSpec[] = [
  OBS_NVENC_PROFILES['safe-gaming'],
  OBS_NVENC_PROFILES.balanced,
  OBS_NVENC_PROFILES.quality,
  OBS_NVENC_PROFILES['dual-nvenc-split'],
];

export function resolveObsNvencProfile(
  profileId?: ObsNvencProfileId | string | null
): ObsNvencProfileSpec {
  if (profileId && profileId in OBS_NVENC_PROFILES) {
    return OBS_NVENC_PROFILES[profileId as ObsNvencProfileId];
  }
  return OBS_NVENC_PROFILES['safe-gaming'];
}

/**
 * Generates FFmpeg NVENC private options matching OBS Studio's `obs-ffmpeg-nvenc.c` / `obs-nvenc`.
 */
export function buildObsNvencArgs(opts: {
  profile?: ObsNvencProfileId | string | null;
  encoder: string;
  fps: number;
  rateControl: ObsNvencRateControl;
  bitrateKbps: number;
  cqLevel?: number;
  isLiveStream?: boolean;
}): string[] {
  const spec = resolveObsNvencProfile(opts.profile);
  const safeFps = Math.max(24, Math.min(240, Math.round(opts.fps || 60)));
  const safeBitrate = Math.max(2500, Math.min(160000, Math.round(opts.bitrateKbps || 35000)));
  const safeCq = Math.max(14, Math.min(34, Math.round(opts.cqLevel ?? 18)));
  const preset = safeFps > 60 ? spec.presetHighFps : spec.presetStandard;
  const tune = opts.isLiveStream && opts.rateControl === 'cbr' ? 'll' : 'hq';

  const args: string[] = ['-preset', preset, '-tune', tune];

  if (spec.multipass !== 'disabled') {
    args.push('-multipass', spec.multipass);
  }

  // Rate control mapping: CQP needs generous burst headroom (>= 80 Mbps on 1080p/1440p, up to 160 Mbps on 4K)
  // so fast mouse flicks, foliage, and confetti never hit a low bitrate ceiling and macroblock.
  if (opts.rateControl === 'cbr') {
    args.push(
      '-rc',
      'cbr',
      '-cbr',
      'true',
      '-b:v',
      `${safeBitrate}k`,
      '-maxrate',
      `${safeBitrate}k`,
      '-bufsize',
      `${safeBitrate * 2}k`
    );
  } else if (opts.rateControl === 'cqp') {
    const maxRateKbps = Math.min(160000, Math.max(80000, Math.round(safeBitrate * 2.4)));
    const bufSizeKbps = Math.min(240000, Math.max(120000, Math.round(safeBitrate * 3.2)));
    args.push(
      '-rc',
      'vbr',
      '-cq',
      String(safeCq),
      '-b:v',
      '0',
      '-maxrate',
      `${maxRateKbps}k`,
      '-bufsize',
      `${bufSizeKbps}k`
    );
  } else if (opts.rateControl === 'vbr_tq') {
    args.push(
      '-rc',
      'vbr',
      '-cq',
      String(safeCq),
      '-b:v',
      `${safeBitrate}k`,
      '-maxrate',
      `${Math.max(60000, Math.round(safeBitrate * 1.65))}k`,
      '-bufsize',
      `${Math.max(90000, safeBitrate * 2)}k`
    );
  } else {
    args.push(
      '-rc',
      'vbr',
      '-cq',
      String(safeCq),
      '-b:v',
      `${safeBitrate}k`,
      '-maxrate',
      `${Math.max(60000, Math.round(safeBitrate * 1.65))}k`,
      '-bufsize',
      `${Math.max(90000, safeBitrate * 2)}k`
    );
  }

  // Only pass `-bf 2` on H.264 or explicit quality profile; Pascal/TU117 HEVC NVENC rejects B-frames > 0 with EINVAL
  const effectiveBframes =
    opts.encoder === 'hevc_nvenc' && spec.id !== 'quality' ? 0 : spec.bframes;

  args.push(
    '-rc-lookahead',
    String(spec.lookaheadFrames),
    '-bf',
    String(effectiveBframes),
    '-spatial-aq',
    spec.spatialAq ? '1' : '0',
    ...(spec.spatialAq ? ['-aq-strength', '8'] : []),
    '-temporal-aq',
    spec.temporalAq ? '1' : '0'
  );

  if (spec.lookaheadFrames === 0 && effectiveBframes === 0) {
    // Universal across h264_nvenc, hevc_nvenc, and av1_nvenc in FFmpeg 6.x/7.x:
    // bound NVENC VRAM pool to 12 surfaces (vs 32 default) to cut D3D11 VRAM pressure by >60%.
    // Scope `-delay 0` strictly to h264/hevc_nvenc because FFmpeg's `av1_nvenc` omits `-delay`, `-zerolatency`, and `-no-scenecut`.
    args.push('-surfaces', '12', '-forced-idr', '1');
    if (!opts.encoder.startsWith('av1_')) {
      args.push('-delay', '0');
    }
  }

  // OBS 31+ Dual-NVENC split encode (HEVC / AV1 on Ada Lovelace RTX 4070 Ti+ / Blackwell RTX 50)
  const supportsSplitEncode =
    opts.encoder.startsWith('hevc_nvenc') || opts.encoder.startsWith('av1_nvenc');
  if (spec.splitEncode && supportsSplitEncode) {
    args.push('-split_encode_mode', 'forced');
  }

  return args;
}

/* =========================================================================
 * 2. OBS 30.2+ HYBRID MP4 (CRASH-SAFE FRAGMENTED -> SOFT-FINALIZE +FASTSTART)
 * ========================================================================= */

export interface HybridMp4MuxSpec {
  movflags: string;
  extension: 'mp4';
  requiresFinalizeOnStop: boolean;
}

export function resolveHybridMp4Config(crashSafe = true): HybridMp4MuxSpec {
  if (!crashSafe) {
    return {
      movflags: '+faststart',
      extension: 'mp4',
      requiresFinalizeOnStop: false,
    };
  }
  // Matches OBS Hybrid MP4 design: every GOP fragment is independently playable on crash
  // and `negative_cts_offsets` improves Premiere / DaVinci Resolve timeline seeking.
  return {
    movflags: 'frag_keyframe+empty_moov+default_base_moof+negative_cts_offsets',
    extension: 'mp4',
    requiresFinalizeOnStop: true,
  };
}

export function buildHybridMp4FinalizeArgs(
  inputFragmentedMp4Path: string,
  outputFastStartMp4Path: string
): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-y',
    '-i',
    inputFragmentedMp4Path,
    '-map',
    '0',
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    outputFastStartMp4Path,
  ];
}

/* =========================================================================
 * 3. OBS DYNAMIC BITRATE (DBR) HYSTERESIS CONTROLLER (rtmp-stream.c)
 * ========================================================================= */

export interface DynamicBitrateState {
  originalBitrateKbps: number;
  currentBitrateKbps: number;
  minBitrateKbps: number;
  status: 'optimal' | 'stepping-down' | 'holding' | 'recovering';
  lastAdjustmentMs: number;
  stableSinceMs: number;
  dropEvents: number;
}

export interface DynamicBitrateSample {
  nowMs: number;
  speed: number;
  rttMs: number;
  droppedDelta: number;
  actualBitrateKbps: number;
}

export function createDynamicBitrateState(
  originalBitrateKbps: number,
  minFloorRatio = 0.45
): DynamicBitrateState {
  const safeOrig = Math.max(1500, Math.round(originalBitrateKbps || 6000));
  const minBitrateKbps = Math.max(1200, Math.round(safeOrig * Math.max(0.25, Math.min(0.8, minFloorRatio))));
  return {
    originalBitrateKbps: safeOrig,
    currentBitrateKbps: safeOrig,
    minBitrateKbps,
    status: 'optimal',
    lastAdjustmentMs: 0,
    stableSinceMs: 0,
    dropEvents: 0,
  };
}

/**
 * Hysteresis controller inspired by OBS `rtmp-stream.c`:
 * - Steps DOWN aggressively when congestion lasts past cooldown (prevents mass disconnects).
 * - Holds steady during brief fluctuations.
 * - Recovers SLOWLY back toward `originalBitrateKbps` after 12s of clean uplink telemetry.
 */
export function stepDynamicBitrate(
  prev: DynamicBitrateState,
  sample: DynamicBitrateSample
): { state: DynamicBitrateState; changed: boolean; reason: string | null } {
  const congested =
    (sample.speed > 0 && sample.speed < 0.91) ||
    sample.rttMs >= 260 ||
    sample.droppedDelta >= 6;
  const severe =
    (sample.speed > 0 && sample.speed < 0.78) ||
    sample.rttMs >= 420 ||
    sample.droppedDelta >= 18;

  const sinceAdjustMs = sample.nowMs - prev.lastAdjustmentMs;

  if (congested) {
    // Respect 3s cooldown between step-downs unless severe congestion hits
    if (!severe && prev.lastAdjustmentMs > 0 && sinceAdjustMs < 3000) {
      return {
        state: { ...prev, status: 'holding', stableSinceMs: 0 },
        changed: false,
        reason: null,
      };
    }
    const factor = severe ? 0.72 : 0.85;
    const nextKbps = Math.max(prev.minBitrateKbps, Math.round((prev.currentBitrateKbps * factor) / 250) * 250);
    const changed = nextKbps < prev.currentBitrateKbps;
    return {
      state: {
        ...prev,
        currentBitrateKbps: nextKbps,
        status: 'stepping-down',
        lastAdjustmentMs: sample.nowMs,
        stableSinceMs: 0,
        dropEvents: prev.dropEvents + (changed ? 1 : 0),
      },
      changed,
      reason: changed
        ? `Upload congested — OBS DBR stepped bitrate down to ${(nextKbps / 1000).toFixed(1)} Mbps.`
        : null,
    };
  }

  // Healthy uplink: already at target?
  if (prev.currentBitrateKbps >= prev.originalBitrateKbps) {
    return {
      state: {
        ...prev,
        currentBitrateKbps: prev.originalBitrateKbps,
        status: 'optimal',
        stableSinceMs: prev.stableSinceMs || sample.nowMs,
      },
      changed: false,
      reason: null,
    };
  }

  // Wait 12 seconds of uninterrupted clean uplink before stepping up (OBS DBR_INC_TIMER)
  const stableStart = prev.stableSinceMs || sample.nowMs;
  const stableDurationMs = sample.nowMs - stableStart;
  if (stableDurationMs < 12000 || (prev.lastAdjustmentMs > 0 && sinceAdjustMs < 6000)) {
    return {
      state: {
        ...prev,
        status: 'holding',
        stableSinceMs: stableStart,
      },
      changed: false,
      reason: null,
    };
  }

  const stepUp = Math.max(500, Math.round(prev.originalBitrateKbps * 0.08));
  const nextKbps = Math.min(prev.originalBitrateKbps, prev.currentBitrateKbps + stepUp);
  return {
    state: {
      ...prev,
      currentBitrateKbps: nextKbps,
      status: nextKbps >= prev.originalBitrateKbps ? 'optimal' : 'recovering',
      lastAdjustmentMs: sample.nowMs,
      stableSinceMs: sample.nowMs,
    },
    changed: nextKbps > prev.currentBitrateKbps,
    reason:
      nextKbps >= prev.originalBitrateKbps
        ? `Connection stable — restored target bitrate to ${(nextKbps / 1000).toFixed(1)} Mbps.`
        : `Connection stable — recovering bitrate to ${(nextKbps / 1000).toFixed(1)} Mbps.`,
  };
}

/* =========================================================================
 * 4. OBS 3-TIER BOTTLENECK TELEMETRY (RENDER vs ENCODE vs NETWORK)
 * ========================================================================= */

export interface ObsThreeTierStats {
  activeFps: number;
  targetFps: number;
  avgFrameTimeMs: number;
  renderMissedFrames: number;
  renderTotalFrames: number;
  renderLagPct: number;
  encodeSkippedFrames: number;
  encodeTotalFrames: number;
  encodeLagPct: number;
  networkDroppedFrames: number;
  networkTotalFrames: number;
  networkDropPct: number;
  primaryBottleneck: 'none' | 'rendering' | 'encoding' | 'network';
  advice: string;
}

export function computeObsThreeTierStats(input: {
  activeFps: number;
  targetFps: number;
  totalFrames: number;
  encoderDroppedFrames: number;
  networkDroppedFrames: number;
  gpuLoadPct?: number | null;
  renderMissedFrames?: number;
}): ObsThreeTierStats {
  const safeTarget = Math.max(24, Math.min(240, Math.round(input.targetFps || 60)));
  const safeFps = Math.max(0, Math.round(input.activeFps || 0));
  const total = Math.max(1, Math.round(input.totalFrames || 0));
  const gpuMaxed = typeof input.gpuLoadPct === 'number' && input.gpuLoadPct >= 97;

  // Attribute missed frames to rendering lag when explicit render misses are reported or GPU core is pinned at 97-100%
  const explicitRenderMiss = Math.max(0, Math.round(input.renderMissedFrames || 0));
  const encodeDrops = Math.max(0, Math.round(input.encoderDroppedFrames || 0));
  const renderMissed =
    explicitRenderMiss > 0 ? explicitRenderMiss : gpuMaxed && encodeDrops > 0 ? Math.round(encodeDrops * 0.6) : 0;
  const encodeSkipped =
    explicitRenderMiss > 0 ? encodeDrops : gpuMaxed && encodeDrops > 0 ? encodeDrops - renderMissed : encodeDrops;
  const netDropped = Math.max(0, Math.round(input.networkDroppedFrames || 0));

  const renderLagPct = Number(((renderMissed / Math.max(1, total + renderMissed)) * 100).toFixed(2));
  const encodeLagPct = Number(((encodeSkipped / Math.max(1, total + encodeSkipped)) * 100).toFixed(2));
  const networkDropPct = Number(((netDropped / Math.max(1, total + netDropped)) * 100).toFixed(2));

  let primaryBottleneck: ObsThreeTierStats['primaryBottleneck'] = 'none';
  let advice = 'All three OBS pipeline stages are clean — zero lag detected.';

  if (
    netDropped >= 10 &&
    networkDropPct >= 2.0 &&
    networkDropPct >= encodeLagPct &&
    networkDropPct >= renderLagPct
  ) {
    primaryBottleneck = 'network';
    advice = 'Network drops detected — lower stream bitrate, switch to Ethernet, or enable Dynamic Bitrate.';
  } else if (renderMissed >= 12 && renderLagPct >= 1.5 && renderLagPct >= encodeLagPct) {
    primaryBottleneck = 'rendering';
    advice = 'GPU rendering lag — cap in-game FPS or disable Preview to free GPU headroom.';
  } else if (encodeSkipped >= 12 && encodeLagPct >= 1.5) {
    primaryBottleneck = 'encoding';
    advice = 'Encoder overloaded — switch NVENC profile to Safe Gaming (P1/P2) or lower output FPS.';
  }

  return {
    activeFps: safeFps,
    targetFps: safeTarget,
    avgFrameTimeMs: safeFps > 0 ? Number((1000 / Math.max(1, safeFps)).toFixed(1)) : Number((1000 / safeTarget).toFixed(1)),
    renderMissedFrames: renderMissed,
    renderTotalFrames: total,
    renderLagPct,
    encodeSkippedFrames: encodeSkipped,
    encodeTotalFrames: total,
    encodeLagPct,
    networkDroppedFrames: netDropped,
    networkTotalFrames: total,
    networkDropPct,
    primaryBottleneck,
    advice,
  };
}

/* =========================================================================
 * 5. OBS AUDIO DRIFT GUARD (`libobs/media-io/audio-io.c`)
 * ========================================================================= */

export interface AudioDriftCorrectionResult {
  action: 'none' | 'trim' | 'pad-silence' | 'hard-resync';
  adjustmentSamples: number;
  driftMs: number;
}

export function computeAudioDriftCorrection(opts: {
  expectedSamples: number;
  actualSamples: number;
  sampleRate?: number;
  softThresholdMs?: number;
  hardThresholdMs?: number;
}): AudioDriftCorrectionResult {
  const sr = Math.max(8000, Math.round(opts.sampleRate || 48000));
  const softMs = Math.max(5, opts.softThresholdMs ?? 25);
  const hardMs = Math.max(80, opts.hardThresholdMs ?? 160);
  const deltaSamples = Math.round(opts.actualSamples - opts.expectedSamples);
  const driftMs = Number(((deltaSamples / sr) * 1000).toFixed(2));
  const absMs = Math.abs(driftMs);

  if (absMs < softMs) {
    return { action: 'none', adjustmentSamples: 0, driftMs };
  }
  if (absMs >= hardMs) {
    return { action: 'hard-resync', adjustmentSamples: -deltaSamples, driftMs };
  }
  if (deltaSamples > 0) {
    // Buffer running ahead/bloated: trim a gentle half-step to avoid clicks
    const trim = Math.max(1, Math.round(deltaSamples * 0.5));
    return { action: 'trim', adjustmentSamples: -trim, driftMs };
  }
  const pad = Math.max(1, Math.round(Math.abs(deltaSamples) * 0.5));
  return { action: 'pad-silence', adjustmentSamples: pad, driftMs };
}
