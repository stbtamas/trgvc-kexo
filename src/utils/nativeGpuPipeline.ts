import type {
  NativeGpuCaptureCodec,
  ResolutionId,
  StudioSettings,
} from '../types/studio';
import {
  buildHdrFfmpegSpec,
  buildThreeTrackAudioPlan,
  type HdrPipelineMode,
} from './captureStreamPro';
import {
  selectBestGpuCaptureEncoder,
  type NativeGpuEncoderId,
} from './ultimateSuite';
import {
  buildObsNvencArgs,
  type ObsNvencProfileId,
} from './obsArchitecture';
import type { StreamDestinationConfig } from './livestreamEngine';
import { buildFfmpeg16x9CpuScaleFilter } from './widescreen16x9';

export interface NativeMonitorInfo {
  index: number;
  id: number;
  label: string;
  width: number;
  height: number;
  refreshRate: number;
  scaleFactor: number;
  isPrimary: boolean;
}

export type StreamVideoCodecId = 'h264' | 'hevc' | 'av1';
export type RecordingContainerMode = 'mkv-auto-remux' | 'hybrid-mp4' | 'fmp4';

export interface NativeGpuStreamPlan {
  encoder: NativeGpuEncoderId;
  videoCodec: StreamVideoCodecId;
  protocol: 'rtmps' | 'srt';
  captureBackend: 'ddagrab' | 'gdigrab' | 'avfoundation' | 'x11grab';
  monitorIndex: number;
  usesGpuVramScaling: boolean;
  usesEnhancedRtmp: boolean;
  includesLocalMaster: boolean;
  localMasterPath?: string;
  ffmpegArgs: string[];
  summaryLabel: string;
}

export interface StreamCongestionReport {
  status: 'optimal' | 'congested' | 'severe';
  effectiveSpeed: number;
  bitrateRatio: number;
  recommendedBitrateKbps: number | null;
  headline: string;
  detail: string;
}

export interface ReconnectDecision {
  shouldReconnect: boolean;
  nextAttempt: number;
  delayMs: number;
  exhausted: boolean;
}

/**
 * Selects the best hardware encoder for live streaming based on the user's
 * requested stream codec (H.264 universal, HEVC Enhanced RTMP/SRT, or AV1 Enhanced RTMP).
 */
export function selectBestGpuStreamEncoder(
  availableEncoders: string[],
  requestedCodec: StreamVideoCodecId
): { encoder: NativeGpuEncoderId; resolvedCodec: StreamVideoCodecId } {
  const has = (name: string) => availableEncoders.includes(name);

  if (requestedCodec === 'av1') {
    if (has('av1_nvenc')) return { encoder: 'av1_nvenc', resolvedCodec: 'av1' };
    if (has('av1_amf')) return { encoder: 'av1_amf', resolvedCodec: 'av1' };
    if (has('av1_qsv')) return { encoder: 'av1_qsv', resolvedCodec: 'av1' };
  }

  if (requestedCodec === 'hevc' || requestedCodec === 'av1') {
    if (has('hevc_nvenc')) return { encoder: 'hevc_nvenc', resolvedCodec: 'hevc' };
    if (has('hevc_amf')) return { encoder: 'hevc_amf', resolvedCodec: 'hevc' };
    if (has('hevc_qsv')) return { encoder: 'hevc_qsv', resolvedCodec: 'hevc' };
    if (has('hevc_videotoolbox')) return { encoder: 'hevc_videotoolbox', resolvedCodec: 'hevc' };
  }

  if (has('h264_nvenc')) return { encoder: 'h264_nvenc', resolvedCodec: 'h264' };
  if (has('h264_amf')) return { encoder: 'h264_amf', resolvedCodec: 'h264' };
  if (has('h264_qsv')) return { encoder: 'h264_qsv', resolvedCodec: 'h264' };
  if (has('h264_videotoolbox')) return { encoder: 'h264_videotoolbox', resolvedCodec: 'h264' };
  return { encoder: 'libx264', resolvedCodec: 'h264' };
}

/**
 * Builds the zero-copy DXGI `ddagrab` video filter graph with explicit monitor index (`output_idx`)
 * and 100% GPU VRAM scaling (`scale_cuda`) when resizing on NVIDIA hardware.
 */
export function buildDdagrabFilterGraph(opts: {
  monitorIndex: number;
  fps: number;
  targetWidth: number;
  targetHeight: number;
  sourceWidth?: number;
  sourceHeight?: number;
  encoder: NativeGpuEncoderId;
  bitDepth: 8 | 10;
  pixelFormat: 'nv12' | 'p010le' | 'yuv420p';
  supportsScaleD3d11?: boolean;
  supportsScaleCuda?: boolean;
  supportsDdagrabDupFrames?: boolean;
  forceSafeCpuScale?: boolean;
  hdrFilterSuffix?: string | null;
  outputPadLabel?: string;
}): { filterGraph: string; usesGpuVramScaling: boolean; staysInVram: boolean; usesCudaDerive?: boolean } {
  const safeMonitor = Math.max(0, Math.min(8, Math.floor(opts.monitorIndex || 0)));
  const safeFps = Math.max(24, Math.min(240, Math.round(opts.fps || 60)));
  const safeW = Math.max(640, Math.min(7680, Math.round(opts.targetWidth || 2560) & ~1));
  const safeH = Math.max(360, Math.min(4320, Math.round(opts.targetHeight || 1440) & ~1));
  const ddaFmt = opts.bitDepth === 10 ? 'x2bgr10' : 'bgra';
  const dupOpt = opts.supportsDdagrabDupFrames ? ':dup_frames=1' : '';
  const ddaSrc = `ddagrab=output_idx=${safeMonitor}:framerate=${safeFps}:draw_mouse=1${dupOpt}:output_fmt=${ddaFmt}`;
  const outLabel = opts.outputPadLabel || 'vout';
  const needsScale = Boolean(
    opts.sourceWidth &&
      opts.sourceHeight &&
      (opts.sourceWidth !== safeW || opts.sourceHeight !== safeH)
  );
  const hdrSuffix = opts.hdrFilterSuffix ? `,${opts.hdrFilterSuffix.replace(/^,/, '')}` : '';
  const isNvenc = opts.encoder.endsWith('_nvenc');
  const isAmf = opts.encoder.endsWith('_amf');
  const supportsDirectD3d11Vram = isNvenc || (isAmf && opts.bitDepth === 8);

  // Best case 1: Native resolution on NVENC or AMD AMF with no CPU HDR filter -> 100% D3D11 VRAM zero-copy.
  // `setpts=PTS-STARTPTS` is metadata-only in FFmpeg (zero VRAM download!) and rebases
  // ddagrab's Windows QPC boot-uptime timestamps to 0.000s so video & PCM audio start in exact lockstep.
  if (supportsDirectD3d11Vram && !needsScale && !hdrSuffix && !opts.forceSafeCpuScale) {
    return {
      filterGraph: `${ddaSrc},setpts=PTS-STARTPTS[${outLabel}]`,
      usesGpuVramScaling: false,
      staysInVram: true,
      usesCudaDerive: false,
    };
  }

  // Best case 2: Resizing directly in D3D11 VRAM via `scale_d3d11` (NVENC and 8-bit AMF via D3D11 surfaces)
  if (supportsDirectD3d11Vram && needsScale && opts.supportsScaleD3d11 && !hdrSuffix && !opts.forceSafeCpuScale) {
    return {
      filterGraph: `${ddaSrc},scale_d3d11=width=${safeW}:height=${safeH},setpts=PTS-STARTPTS[${outLabel}]`,
      usesGpuVramScaling: true,
      staysInVram: true,
      usesCudaDerive: false,
    };
  }

  // Best case 3: Resizing on NVIDIA GPU via CUDA hwmap + low-cost bilinear scale_cuda
  if (isNvenc && needsScale && opts.supportsScaleCuda && !hdrSuffix && !opts.forceSafeCpuScale) {
    const cudaFmt = opts.bitDepth === 10 ? 'p010le' : 'nv12';
    return {
      filterGraph: `${ddaSrc},hwmap=derive_device=cuda:reverse=0,scale_cuda=w=${safeW}:h=${safeH}:format=${cudaFmt}:interp_algo=bilinear,setpts=PTS-STARTPTS[${outLabel}]`,
      usesGpuVramScaling: true,
      staysInVram: true,
      usesCudaDerive: true,
    };
  }

  // Best case 4: Monitor vs preset resolution differs (e.g. 2560x1600 16:10 laptop or 4K display targeting 1440p)
  // on a minimal FFmpeg build lacking BOTH `scale_d3d11` and `scale_cuda`.
  // Downloading 1440p/4K BGRA frames over PCIe via `hwdownload` + CPU swscale during >100 FPS DX12 games
  // stalls D3D11 and collapses recording to ~30 FPS! Stay 100% in GPU VRAM at native monitor resolution
  // whenever source dimensions fit within standard hardware encoder limits (<= 4096x2304, even-aligned).
  if (
    supportsDirectD3d11Vram &&
    needsScale &&
    !hdrSuffix &&
    !opts.forceSafeCpuScale &&
    opts.sourceWidth &&
    opts.sourceHeight &&
    opts.sourceWidth <= 4096 &&
    opts.sourceHeight <= 2304 &&
    opts.sourceWidth % 2 === 0 &&
    opts.sourceHeight % 2 === 0
  ) {
    return {
      filterGraph: `${ddaSrc},setpts=PTS-STARTPTS[${outLabel}]`,
      usesGpuVramScaling: false,
      staysInVram: true,
      usesCudaDerive: false,
    };
  }

  // Safe DXGI hardware capture + fast async DMA download for Intel QSV, HDR CPU tone-mapping, or explicit CPU fallback
  // Automatically preserves 16:9 aspect ratio with clean centered letterboxing when capturing 21:9 or 16:10 monitors!
  const cpuScaleExpr = buildFfmpeg16x9CpuScaleFilter({
    targetWidth: safeW,
    targetHeight: safeH,
    sourceWidth: opts.sourceWidth,
    sourceHeight: opts.sourceHeight,
    flags: 'fast_bilinear',
  });
  return {
    filterGraph: `${ddaSrc},hwdownload,format=${ddaFmt},${cpuScaleExpr}${hdrSuffix},format=${opts.pixelFormat},setpts=PTS-STARTPTS[${outLabel}]`,
    usesGpuVramScaling: false,
    staysInVram: false,
    usesCudaDerive: false,
  };
}

/**
 * Builds FFmpeg input arguments for zero-setup native WASAPI audio piped over a local TCP loopback
 * socket (127.0.0.1) so Windows Native GPU FFmpeg ALWAYS records bit-exact game audio without
 * needing Stereo Mix or Virtual Audio Cables.
 */
export function buildWasapiLoopbackAudioInputs(opts: {
  gameAudioPort?: number | null;
  micAudioPort?: number | null;
  dshowGameDevice?: string;
  dshowCommsDevice?: string;
  dshowMicDevice?: string;
  multiTrack: boolean;
  threeTrack: boolean;
}): {
  inputArgs: string[];
  trackCount: number;
  metadataArgs: string[];
  usesWasapiPipe: boolean;
  summary: string;
} {
  const inputArgs: string[] = [];
  const metadataArgs: string[] = [];
  const labels: string[] = [];
  let usesWasapiPipe = false;

  const pushPcmTcpInput = (port: number, title: string) => {
    const idx = labels.length;
    usesWasapiPipe = true;
    // Raw 48kHz stereo s16le over TCP has no packet headers: let FFmpeg assign exact sample-counted
    // PTS starting at 0.000s (matching ddagrab's setpts=PTS-STARTPTS). Never pass -use_wallclock_as_timestamps
    // on unframed raw TCP PCM, which assigns burst recv() timestamps and stalls CFR muxing to ~5 FPS!
    inputArgs.push(
      '-fflags',
      'nobuffer',
      '-probesize',
      '32',
      '-analyzeduration',
      '0',
      '-thread_queue_size',
      '4096',
      '-f',
      's16le',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-i',
      `tcp://127.0.0.1:${port}`
    );
    metadataArgs.push(`-metadata:s:a:${idx}`, `title=${title}`);
    labels.push(`T${idx + 1}: ${title}`);
  };

  // Prefer zero-setup WASAPI PCM pipe for Game Audio when active
  if (opts.gameAudioPort && opts.gameAudioPort > 1024) {
    pushPcmTcpInput(opts.gameAudioPort, 'Game Audio (Native WASAPI)');
  }

  // Prefer zero-setup WASAPI PCM pipe for Mic Audio if provided (independent track for multi-track editing)
  if (opts.micAudioPort && opts.micAudioPort > 1024) {
    pushPcmTcpInput(opts.micAudioPort, 'Microphone');
  }

  // Fallback / additional DirectShow hardware inputs (e.g., native hardware mic or comms virtual bus)
  const dshowPlan = buildThreeTrackAudioPlan({
    gameDevice: opts.gameAudioPort ? undefined : opts.dshowGameDevice,
    commsDevice: opts.threeTrack ? opts.dshowCommsDevice : undefined,
    micDevice: opts.micAudioPort ? undefined : opts.multiTrack || opts.threeTrack ? opts.dshowMicDevice : undefined,
    enabled: opts.multiTrack || opts.threeTrack,
    excludeBrowserMusic: true,
  });

  for (const track of dshowPlan.tracks) {
    const idx = labels.length;
    inputArgs.push(
      '-thread_queue_size',
      '2048',
      '-audio_buffer_size',
      '20',
      '-f',
      'dshow',
      '-i',
      `audio=${track.device}`
    );
    metadataArgs.push(`-metadata:s:a:${idx}`, `title=${track.title}`);
    labels.push(`T${idx + 1}: ${track.title}`);
  }

  return {
    inputArgs,
    trackCount: labels.length,
    metadataArgs,
    usesWasapiPipe,
    summary: labels.length > 0 ? labels.join(' · ') : 'No audio tracks',
  };
}

/**
 * Builds FFmpeg arguments for instant lossless MKV -> MP4 remuxing (OBS gold-standard workflow).
 * Preserves all video frames and multi-track audio stems with zero re-encoding (<1 second).
 */
export function buildLosslessMkvToMp4RemuxArgs(inputMkvPath: string, outputMp4Path: string): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-y',
    '-i',
    inputMkvPath,
    '-map',
    '0',
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    outputMp4Path,
  ];
}

/**
 * Builds the full Direct Native GPU Live Stream FFmpeg plan (zero browser MediaRecorder overhead).
 * Supports Enhanced RTMP (HEVC / AV1 over FLV/RTMPS), SRT 2K60, multi-monitor `output_idx`,
 * GPU VRAM scaling, WASAPI native audio pipe, and optional simultaneous local MKV master recording.
 */
export function buildNativeGpuStreamPlan(opts: {
  platform: 'win32' | 'darwin' | 'linux' | string;
  availableEncoders: string[];
  supportsDdagrab?: boolean;
  supportsDdagrabDupFrames?: boolean;
  supportsScaleD3d11?: boolean;
  supportsScaleCuda?: boolean;
  monitorIndex?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  videoCodec: StreamVideoCodecId;
  protocol: 'rtmps' | 'srt';
  ingestFullUrl: string;
  audioBitrateKbps?: number;
  gameAudioPort?: number | null;
  micAudioPort?: number | null;
  dshowGameDevice?: string;
  dshowMicDevice?: string;
  hdrMode?: HdrPipelineMode;
  nvencProfile?: ObsNvencProfileId;
  localMasterMkvPath?: string;
  localMasterCq?: number;
}): NativeGpuStreamPlan {
  const safeFps = Math.max(24, Math.min(120, Math.round(opts.fps || 60)));
  const safeW = Math.max(640, Math.min(3840, Math.round(opts.width || 2560) & ~1));
  const safeH = Math.max(360, Math.min(2160, Math.round(opts.height || 1440) & ~1));
  const safeBitrate = Math.max(2500, Math.min(51000, Math.round(opts.bitrateKbps || 18000)));
  const safeAudioBitrate = Math.max(96, Math.min(320, Math.round(opts.audioBitrateKbps || 192)));
  const monitorIndex = Math.max(0, Math.min(8, Math.floor(opts.monitorIndex || 0)));
  const gop = safeFps * 2;

  const { encoder, resolvedCodec } = selectBestGpuStreamEncoder(
    opts.availableEncoders,
    opts.videoCodec
  );

  const isWin = opts.platform === 'win32';
  const isMac = opts.platform === 'darwin';
  const captureBackend: NativeGpuStreamPlan['captureBackend'] = isWin
    ? opts.supportsDdagrab
      ? 'ddagrab'
      : 'gdigrab'
    : isMac
      ? 'avfoundation'
      : 'x11grab';

  const hdrSpec = buildHdrFfmpegSpec(opts.hdrMode || 'off', encoder);
  const pixelFormat: 'nv12' | 'yuv420p' = encoder === 'libx264' ? 'yuv420p' : 'nv12';

  const audioPlan = buildWasapiLoopbackAudioInputs({
    gameAudioPort: opts.gameAudioPort,
    micAudioPort: opts.micAudioPort,
    dshowGameDevice: isWin ? opts.dshowGameDevice : undefined,
    dshowMicDevice: isWin ? opts.dshowMicDevice : undefined,
    multiTrack: Boolean(opts.micAudioPort || opts.dshowMicDevice),
    threeTrack: false,
  });

  const args: string[] = [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-progress',
    'pipe:1',
    '-stats_period',
    '0.5',
  ];

  let usesGpuVramScaling = false;
  let staysInVram = false;
  const hasMultipleAudioInputs = audioPlan.trackCount > 1;
  const filterSegments: string[] = [];

  const precomputedGraph =
    captureBackend === 'ddagrab'
      ? buildDdagrabFilterGraph({
          monitorIndex,
          fps: safeFps,
          targetWidth: safeW,
          targetHeight: safeH,
          sourceWidth: opts.sourceWidth,
          sourceHeight: opts.sourceHeight,
          encoder,
          bitDepth: 8,
          pixelFormat,
          supportsScaleD3d11: opts.supportsScaleD3d11,
          supportsScaleCuda: opts.supportsScaleCuda,
          supportsDdagrabDupFrames: opts.supportsDdagrabDupFrames,
          hdrFilterSuffix: hdrSpec.videoFilterAppend,
          outputPadLabel: 'vout',
        })
      : null;

  if (captureBackend === 'ddagrab') {
    args.push('-init_hw_device', 'd3d11va=d3d');
    if (precomputedGraph?.usesCudaDerive) {
      args.push('-init_hw_device', 'cuda=cuda@d3d');
    }
    args.push('-filter_hw_device', 'd3d');
  }

  // Audio inputs first
  args.push(...audioPlan.inputArgs);

  if (captureBackend === 'ddagrab' && precomputedGraph) {
    usesGpuVramScaling = precomputedGraph.usesGpuVramScaling;
    staysInVram = precomputedGraph.staysInVram;
    filterSegments.push(precomputedGraph.filterGraph);
  } else if (captureBackend === 'gdigrab') {
    args.push(
      '-thread_queue_size',
      '512',
      '-f',
      'gdigrab',
      '-framerate',
      String(safeFps),
      '-draw_mouse',
      '1',
      '-i',
      'desktop'
    );
    const vIdx = audioPlan.trackCount;
    const hdrSuffix = hdrSpec.videoFilterAppend ? `,${hdrSpec.videoFilterAppend}` : '';
    filterSegments.push(
      `[${vIdx}:v]scale=${safeW}:${safeH}:flags=fast_bilinear${hdrSuffix},format=${pixelFormat}[vout]`
    );
  } else if (captureBackend === 'avfoundation') {
    args.push(
      '-thread_queue_size',
      '512',
      '-f',
      'avfoundation',
      '-framerate',
      String(safeFps),
      '-capture_cursor',
      '1',
      '-i',
      `${monitorIndex + 1}:0`
    );
    const vIdx = audioPlan.trackCount;
    filterSegments.push(`[${vIdx}:v]scale=${safeW}:${safeH}:flags=fast_bilinear,format=${pixelFormat}[vout]`);
  } else {
    args.push(
      '-thread_queue_size',
      '512',
      '-f',
      'x11grab',
      '-framerate',
      String(safeFps),
      '-i',
      ':0.0'
    );
    const vIdx = audioPlan.trackCount;
    filterSegments.push(`[${vIdx}:v]scale=${safeW}:${safeH}:flags=fast_bilinear,format=${pixelFormat}[vout]`);
  }

  // For live stream, mix game + mic cleanly and apply gentle 1-sample/sec crystal clock drift compensation
  if (hasMultipleAudioInputs) {
    const mixInputs = Array.from({ length: audioPlan.trackCount }, (_, i) => `[${i}:a]`).join('');
    filterSegments.push(
      `${mixInputs}amix=inputs=${audioPlan.trackCount}:duration=longest:dropout_transition=0:normalize=0,aresample=async=1[amix_live]`
    );
  } else if (audioPlan.trackCount === 1) {
    filterSegments.push(
      `[0:a:0]aresample=async=1[async_a0]`
    );
  }

  if (filterSegments.length > 0) {
    args.push('-filter_complex', filterSegments.join(';'));
  }

  const includesLocalMaster = Boolean(opts.localMasterMkvPath && opts.localMasterMkvPath.trim());
  const pushEncoderArgs = (bitrateKbps: number, isCbr: boolean) => {
    args.push('-c:v', encoder);
    if (encoder.endsWith('_nvenc')) {
      args.push(
        ...buildObsNvencArgs({
          profile: opts.nvencProfile || 'safe-gaming',
          encoder,
          fps: safeFps,
          rateControl: isCbr ? 'cbr' : 'vbr',
          bitrateKbps,
          isLiveStream: true,
        })
      );
    } else if (encoder.endsWith('_amf')) {
      args.push(
        '-usage',
        isCbr ? 'lowlatency' : 'transcoding',
        '-quality',
        'speed',
        '-rc',
        isCbr ? 'cbr' : 'vbr_peak',
        '-b:v',
        `${bitrateKbps}k`,
        '-maxrate',
        `${bitrateKbps}k`,
        '-bufsize',
        `${bitrateKbps * 2}k`
      );
      if (encoder === 'h264_amf') {
        args.push('-bf', '0');
      }
    } else if (encoder.endsWith('_qsv')) {
      args.push(
        '-preset',
        'veryfast',
        '-async_depth',
        '2',
        '-bf',
        '0',
        '-b:v',
        `${bitrateKbps}k`,
        '-maxrate',
        `${bitrateKbps}k`,
        '-bufsize',
        `${bitrateKbps * 2}k`
      );
    } else if (encoder.endsWith('_videotoolbox')) {
      args.push(
        '-b:v',
        `${bitrateKbps}k`,
        '-maxrate',
        `${bitrateKbps}k`,
        '-bufsize',
        `${bitrateKbps * 2}k`,
        '-realtime',
        'true'
      );
    } else {
      args.push(
        '-preset',
        'veryfast',
        '-tune',
        'zerolatency',
        '-b:v',
        `${bitrateKbps}k`,
        '-maxrate',
        `${bitrateKbps}k`,
        '-bufsize',
        `${bitrateKbps * 2}k`
      );
    }
    // CRITICAL: When `[vout]` stays in D3D11/CUDA VRAM, ddagrab already enforces constant `framerate=${safeFps}`
    // natively on the GPU. Never pass output `-r` on raw D3D11/CUDA surfaces, which makes FFmpeg 6/7 insert a
    // software `fps`/`auto_scale` filter that fails format negotiation!
    if (staysInVram) {
      args.push('-g', String(gop), '-keyint_min', String(gop), '-fps_mode', 'vfr');
    } else {
      args.push('-g', String(gop), '-keyint_min', String(gop), '-fps_mode', 'cfr', '-r', String(safeFps));
    }
  };

  // Map video + clock-synced live audio mix
  args.push('-map', '[vout]');
  if (hasMultipleAudioInputs) {
    args.push('-map', '[amix_live]');
  } else if (audioPlan.trackCount === 1) {
    args.push('-map', '[async_a0]');
  } else if (captureBackend === 'avfoundation') {
    args.push('-map', '0:a:0?');
  }

  pushEncoderArgs(safeBitrate, true);

  if (audioPlan.trackCount > 0 || captureBackend === 'avfoundation') {
    args.push('-c:a', 'aac', '-aac_coder', 'fast', '-b:a', `${safeAudioBitrate}k`, '-ar', '48000', '-ac', '2');
  }

  args.push('-max_muxing_queue_size', '4096');

  const streamMuxer = opts.protocol === 'srt' ? 'mpegts' : 'flv';
  const usesEnhancedRtmp = opts.protocol === 'rtmps' && (resolvedCodec === 'hevc' || resolvedCodec === 'av1');

  if (includesLocalMaster && opts.localMasterMkvPath) {
    // Single-pass tee output: zero double-encoding overhead, crash-proof local MKV + live stream!
    const teeTarget = `[f=${streamMuxer}:onfail=ignore]${opts.ingestFullUrl}|[f=matroska:onfail=ignore]${opts.localMasterMkvPath}`;
    args.push('-flags', '+global_header', '-f', 'tee', teeTarget);
  } else {
    args.push('-f', streamMuxer, opts.ingestFullUrl);
  }

  const codecLabel =
    resolvedCodec === 'av1'
      ? 'AV1 Enhanced RTMP'
      : resolvedCodec === 'hevc'
        ? 'HEVC (H.265) Enhanced RTMP'
        : 'H.264 Hardware GPU';

  return {
    encoder,
    videoCodec: resolvedCodec,
    protocol: opts.protocol,
    captureBackend,
    monitorIndex,
    usesGpuVramScaling,
    usesEnhancedRtmp,
    includesLocalMaster,
    localMasterPath: opts.localMasterMkvPath,
    ffmpegArgs: args,
    summaryLabel: `${codecLabel} (${encoder} · ${opts.protocol.toUpperCase()})`,
  };
}

/**
 * OBS-style exponential backoff for automatic live stream reconnects.
 */
export function computeReconnectDecision(opts: {
  enabled: boolean;
  currentAttempt: number;
  maxAttempts?: number;
  baseDelaySec?: number;
  intentionalStop?: boolean;
}): ReconnectDecision {
  const maxAttempts = opts.maxAttempts ?? 6;
  const baseSec = opts.baseDelaySec ?? 3;
  if (!opts.enabled || opts.intentionalStop) {
    return {
      shouldReconnect: false,
      nextAttempt: opts.currentAttempt,
      delayMs: 0,
      exhausted: false,
    };
  }
  const nextAttempt = opts.currentAttempt + 1;
  if (nextAttempt > maxAttempts) {
    return {
      shouldReconnect: false,
      nextAttempt,
      delayMs: 0,
      exhausted: true,
    };
  }
  const delaySec = Math.min(30, baseSec * Math.pow(2, nextAttempt - 1));
  return {
    shouldReconnect: true,
    nextAttempt,
    delayMs: delaySec * 1000,
    exhausted: false,
  };
}

/**
 * Evaluates live FFmpeg stream socket health (`speed` & actual bitrate vs target)
 * to warn or trigger dynamic bitrate step-down before frames drop.
 */
export function evaluateStreamCongestion(opts: {
  speed: number;
  actualBitrateKbps: number;
  targetBitrateKbps: number;
  elapsedSec: number;
}): StreamCongestionReport {
  const target = Math.max(1000, opts.targetBitrateKbps || 6000);
  const speed = opts.speed > 0 ? opts.speed : 1.0;
  const ratio = opts.actualBitrateKbps > 0 ? opts.actualBitrateKbps / target : 1.0;

  if (opts.elapsedSec < 5) {
    return {
      status: 'optimal',
      effectiveSpeed: speed,
      bitrateRatio: ratio,
      recommendedBitrateKbps: null,
      headline: 'Stream Warmup',
      detail: 'Stabilizing upload socket and hardware encoder pipeline...',
    };
  }

  if (speed < 0.82 || (opts.actualBitrateKbps > 0 && ratio < 0.62)) {
    const stepped = Math.max(3500, Math.round((target * 0.72) / 500) * 500);
    return {
      status: 'severe',
      effectiveSpeed: speed,
      bitrateRatio: ratio,
      recommendedBitrateKbps: stepped,
      headline: 'Severe Upload Congestion',
      detail: `Socket speed ${speed.toFixed(2)}x · actual ${Math.round(opts.actualBitrateKbps)} kbps vs ${target} kbps target. Step down to ${(stepped / 1000).toFixed(1)} Mbps or switch to SRT.`,
    };
  }

  if (speed < 0.94 || (opts.actualBitrateKbps > 0 && ratio < 0.82)) {
    const stepped = Math.max(4500, Math.round((target * 0.85) / 500) * 500);
    return {
      status: 'congested',
      effectiveSpeed: speed,
      bitrateRatio: ratio,
      recommendedBitrateKbps: stepped,
      headline: 'Upload Backpressure Detected',
      detail: `Socket pacing at ${speed.toFixed(2)}x. Dynamic bitrate recommends ${(stepped / 1000).toFixed(1)} Mbps to keep 60 FPS locked.`,
    };
  }

  return {
    status: 'optimal',
    effectiveSpeed: speed,
    bitrateRatio: ratio,
    recommendedBitrateKbps: null,
    headline: 'Broadcast Locked',
    detail: `Steady ${speed.toFixed(2)}x real-time pacing at ${Math.round(opts.actualBitrateKbps || target)} kbps.`,
  };
}

/**
 * Checks whether the current runtime can execute full-hardware Native PC Capture/Streaming.
 */
export function evaluateNativeEngineAvailability(opts: {
  isNativeDesktop: boolean;
  ffmpegAvailable: boolean;
  nativeOnlyMode: boolean;
}): {
  canRunNative: boolean;
  blockBrowserFallback: boolean;
  reason: string | null;
} {
  if (opts.isNativeDesktop && opts.ffmpegAvailable) {
    return { canRunNative: true, blockBrowserFallback: false, reason: null };
  }
  if (opts.isNativeDesktop && !opts.ffmpegAvailable) {
    return {
      canRunNative: false,
      blockBrowserFallback: opts.nativeOnlyMode,
      reason: 'Native FFmpeg GPU engine is not installed yet. Click "Install Native GPU Engine (1-Click)" in Settings -> Desktop App.',
    };
  }
  return {
    canRunNative: false,
    blockBrowserFallback: opts.nativeOnlyMode,
    reason: 'Native-Only Mode is active. Launch the Kexo Desktop app on your PC for direct GPU hardware recording and 2K60 streaming.',
  };
}

export function resolveNativeContainerExtension(
  mode: RecordingContainerMode | undefined
): 'mkv' | 'mp4' {
  return mode === 'fmp4' || mode === 'hybrid-mp4' ? 'mp4' : 'mkv';
}

export function getEffectiveStreamCodec(
  config: Pick<StreamDestinationConfig, 'platformId'> & {
    streamVideoCodec?: StreamVideoCodecId;
  },
  settings: Pick<StudioSettings, 'nativeGpuCaptureCodec'>
): StreamVideoCodecId {
  if (config.streamVideoCodec) return config.streamVideoCodec;
  if (config.platformId === 'youtube' || config.platformId === 'srt-2k60') {
    if (settings.nativeGpuCaptureCodec === 'av1-10bit' || settings.nativeGpuCaptureCodec === 'av1-8bit') {
      return 'av1';
    }
    return 'hevc';
  }
  return 'h264';
}
