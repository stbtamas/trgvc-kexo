import type {
  AppAudioRoute,
  NativeGpuCaptureCodec,
  StudioSettings,
  VocalChainConfig,
  VocalChainPresetId,
} from '../types/studio';
import type { LiveChatMessage } from './liveChat';
import {
  buildHdrFfmpegSpec,
  type HdrPipelineMode,
} from './captureStreamPro';
import {
  buildDdagrabFilterGraph,
  buildWasapiLoopbackAudioInputs,
  type RecordingContainerMode,
} from './nativeGpuPipeline';
import {
  buildObsNvencArgs,
  resolveHybridMp4Config,
  type ObsNvencProfileId,
} from './obsArchitecture';
import { buildFfmpeg16x9CpuScaleFilter } from './widescreen16x9';

/* =========================================================================
 * 1. NATIVE GPU DIRECT CAPTURE ENGINE (Windows Graphics Capture / AV1 / HEVC 10-bit)
 * ========================================================================= */

export type NativeGpuEncoderId =
  | 'av1_nvenc'
  | 'av1_amf'
  | 'av1_qsv'
  | 'hevc_nvenc'
  | 'hevc_amf'
  | 'hevc_qsv'
  | 'hevc_videotoolbox'
  | 'h264_nvenc'
  | 'h264_amf'
  | 'h264_qsv'
  | 'h264_videotoolbox'
  | 'libx264';

export interface NativeGpuCapturePlan {
  codec: NativeGpuCaptureCodec;
  encoder: NativeGpuEncoderId;
  bitDepth: 8 | 10;
  pixelFormat: 'nv12' | 'p010le' | 'yuv420p';
  captureBackend: 'ddagrab' | 'gdigrab' | 'avfoundation' | 'x11grab';
  monitorIndex: number;
  usesGpuVramScaling: boolean;
  usesWasapiPipe: boolean;
  containerExt: 'mkv' | 'mp4';
  ffmpegArgs: string[];
  summaryLabel: string;
}

export function selectBestGpuCaptureEncoder(
  availableEncoders: string[],
  preferredCodec: NativeGpuCaptureCodec
): { encoder: NativeGpuEncoderId; bitDepth: 8 | 10 } {
  const has = (name: string) => availableEncoders.includes(name);

  if (preferredCodec === 'av1-10bit' || preferredCodec === 'av1-8bit') {
    const bitDepth: 8 | 10 = preferredCodec === 'av1-10bit' ? 10 : 8;
    if (has('av1_nvenc')) return { encoder: 'av1_nvenc', bitDepth };
    if (has('av1_amf')) return { encoder: 'av1_amf', bitDepth };
    if (has('av1_qsv')) return { encoder: 'av1_qsv', bitDepth };
  }

  if (
    preferredCodec === 'hevc-8bit' ||
    preferredCodec === 'hevc-10bit' ||
    preferredCodec === 'av1-10bit' ||
    preferredCodec === 'av1-8bit'
  ) {
    const bitDepth: 8 | 10 =
      preferredCodec === 'hevc-8bit' || preferredCodec === 'av1-8bit' ? 8 : 10;
    if (has('hevc_nvenc')) return { encoder: 'hevc_nvenc', bitDepth };
    if (has('hevc_amf')) return { encoder: 'hevc_amf', bitDepth };
    if (has('hevc_qsv')) return { encoder: 'hevc_qsv', bitDepth };
    if (has('hevc_videotoolbox')) return { encoder: 'hevc_videotoolbox', bitDepth };
  }

  if (has('h264_nvenc')) return { encoder: 'h264_nvenc', bitDepth: 8 };
  if (has('h264_amf')) return { encoder: 'h264_amf', bitDepth: 8 };
  if (has('h264_qsv')) return { encoder: 'h264_qsv', bitDepth: 8 };
  if (has('h264_videotoolbox')) return { encoder: 'h264_videotoolbox', bitDepth: 8 };
  return { encoder: 'libx264', bitDepth: 8 };
}

export function buildNativeGpuCapturePlan(opts: {
  platform: 'win32' | 'darwin' | 'linux' | string;
  availableEncoders: string[];
  preferredCodec: NativeGpuCaptureCodec;
  supportsDdagrab?: boolean;
  supportsDdagrabDupFrames?: boolean;
  supportsScaleD3d11?: boolean;
  supportsScaleCuda?: boolean;
  forceSafeCpuScale?: boolean;
  forceGdigrab?: boolean;
  monitorIndex?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  fps: number;
  width: number;
  height: number;
  bitrateKbps: number;
  rateControl?: 'cqp' | 'vbr' | 'cbr' | 'CQP' | 'VBR' | 'CBR';
  cqLevel: number;
  outputPath: string;
  crashSafeFragmented: boolean;
  containerMode?: RecordingContainerMode;
  gameAudioPort?: number | null;
  micAudioPort?: number | null;
  audioInputDevice?: string;
  commsAudioInputDevice?: string;
  micAudioInputDevice?: string;
  multiTrackAudio?: boolean;
  threeTrackAudio?: boolean;
  hdrMode?: HdrPipelineMode;
  nvencProfile?: ObsNvencProfileId;
  minimalSafeEncoderFlags?: boolean;
}): NativeGpuCapturePlan {
  const safeFps = Math.max(30, Math.min(240, Math.round(opts.fps || 60)));
  const safeW = Math.max(640, Math.min(7680, Math.round(opts.width || 2560) & ~1));
  const safeH = Math.max(360, Math.min(4320, Math.round(opts.height || 1440) & ~1));
  const safeBitrate = Math.max(6000, Math.min(120000, Math.round(opts.bitrateKbps || 28000)));
  const safeCq = Math.max(14, Math.min(30, Math.round(opts.cqLevel || 18)));
  const monitorIndex = Math.max(0, Math.min(8, Math.floor(opts.monitorIndex || 0)));
  const useCqp = String(opts.rateControl || '').toLowerCase() === 'cqp';
  const gop = safeFps * 2;

  const { encoder, bitDepth } = selectBestGpuCaptureEncoder(
    opts.availableEncoders,
    opts.preferredCodec
  );

  const isWin = opts.platform === 'win32';
  const isMac = opts.platform === 'darwin';
  const captureBackend: NativeGpuCapturePlan['captureBackend'] = isWin
    ? !opts.forceGdigrab && opts.supportsDdagrab
      ? 'ddagrab'
      : 'gdigrab'
    : isMac
      ? 'avfoundation'
      : 'x11grab';

  const hdrMode: HdrPipelineMode = opts.hdrMode || 'off';
  const explicitSdr = opts.hdrMode === 'off';
  const hdrSpec = buildHdrFfmpegSpec(hdrMode, encoder);
  // Respect explicit SDR (hdrMode === 'off') by avoiding forced 10-bit x2bgr10 / HDR10 metadata on SDR monitors
  const effectiveBitDepth: 8 | 10 =
    hdrMode === 'hdr10-passthrough' && (encoder.startsWith('hevc_') || encoder.startsWith('av1_'))
      ? 10
      : explicitSdr
        ? 8
        : bitDepth;

  const pixelFormat: NativeGpuCapturePlan['pixelFormat'] =
    effectiveBitDepth === 10
      ? 'p010le'
      : encoder === 'libx264'
        ? 'yuv420p'
        : 'nv12';

  const args: string[] = [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-progress',
    'pipe:1',
    '-stats_period',
    '0.5',
    '-y',
  ];

  const enableMulti = Boolean(opts.multiTrackAudio || opts.threeTrackAudio);
  const audioPlan = buildWasapiLoopbackAudioInputs({
    gameAudioPort: opts.gameAudioPort,
    micAudioPort: opts.micAudioPort,
    dshowGameDevice: isWin ? opts.audioInputDevice : undefined,
    dshowCommsDevice: isWin && opts.threeTrackAudio ? opts.commsAudioInputDevice : undefined,
    dshowMicDevice: isWin && enableMulti ? opts.micAudioInputDevice : undefined,
    multiTrack: enableMulti,
    threeTrack: Boolean(opts.threeTrackAudio),
  });

  const videoInputIndex = audioPlan.trackCount;
  const hdrFilterSuffix = hdrSpec.videoFilterAppend ? `,${hdrSpec.videoFilterAppend}` : '';
  let usesGpuVramScaling = false;
  let staysInVram = false;

  const ddagrabGraph =
    captureBackend === 'ddagrab'
      ? buildDdagrabFilterGraph({
          monitorIndex,
          fps: safeFps,
          targetWidth: safeW,
          targetHeight: safeH,
          sourceWidth: opts.sourceWidth,
          sourceHeight: opts.sourceHeight,
          encoder,
          bitDepth: effectiveBitDepth,
          pixelFormat,
          supportsScaleD3d11: opts.supportsScaleD3d11,
          supportsScaleCuda: opts.supportsScaleCuda,
          supportsDdagrabDupFrames: Boolean(opts.supportsDdagrabDupFrames),
          forceSafeCpuScale: opts.forceSafeCpuScale,
          hdrFilterSuffix: hdrSpec.videoFilterAppend,
          outputPadLabel: 'vout',
        })
      : null;

  // Explicit D3D11VA hardware device (+ derived CUDA context only when scale_cuda is active) keeps DXGI ddagrab frames 100% inside GPU VRAM!
  if (captureBackend === 'ddagrab') {
    args.push('-init_hw_device', 'd3d11va=d3d');
    if (ddagrabGraph?.usesCudaDerive) {
      args.push('-init_hw_device', 'cuda=cuda@d3d');
    }
    args.push('-filter_hw_device', 'd3d');
  }

  // Input streams MUST precede filter_complex and output mappings in FFmpeg
  args.push(...audioPlan.inputArgs);

  if (captureBackend === 'ddagrab' && ddagrabGraph) {
    usesGpuVramScaling = ddagrabGraph.usesGpuVramScaling;
    staysInVram = ddagrabGraph.staysInVram;
    args.push('-filter_complex', ddagrabGraph.filterGraph);
    args.push('-map', '[vout]');
    for (let i = 0; i < audioPlan.trackCount; i++) {
      args.push('-map', `${i}:a:0`);
    }
  } else if (captureBackend === 'gdigrab') {
    // Legacy GDI BitBlt cannot sustain 1440p/4K 60+ FPS during DX12 gameplay; cap last-resort gdigrab output to 1080p max
    const gdiW = safeW > 1920 ? 1920 : safeW;
    const gdiH = safeW > 1920 ? Math.round((safeH * 1920) / safeW) & ~1 : safeH;
    const gdiFps = Math.min(60, safeFps);
    const gdiScaleExpr = buildFfmpeg16x9CpuScaleFilter({
      targetWidth: gdiW,
      targetHeight: gdiH,
      sourceWidth: opts.sourceWidth,
      sourceHeight: opts.sourceHeight,
      flags: 'fast_bilinear',
    });
    args.push(
      '-thread_queue_size',
      '2048',
      '-rtbufsize',
      '256M',
      '-f',
      'gdigrab',
      '-framerate',
      String(gdiFps),
      '-draw_mouse',
      '1',
      '-i',
      'desktop',
      '-vf',
      `${gdiScaleExpr}${hdrFilterSuffix},format=${pixelFormat},setpts=PTS-STARTPTS`
    );
    if (audioPlan.trackCount > 0) {
      args.push('-map', `${videoInputIndex}:v:0`);
      for (let i = 0; i < audioPlan.trackCount; i++) {
        args.push('-map', `${i}:a:0`);
      }
    }
  } else if (captureBackend === 'avfoundation') {
    args.push(
      '-thread_queue_size',
      '2048',
      '-f',
      'avfoundation',
      '-framerate',
      String(safeFps),
      '-capture_cursor',
      '1',
      '-i',
      `${monitorIndex + 1}:0`,
      '-vf',
      `scale=${safeW}:${safeH}:flags=fast_bilinear${hdrFilterSuffix},format=${pixelFormat}`
    );
  } else {
    args.push(
      '-thread_queue_size',
      '2048',
      '-f',
      'x11grab',
      '-framerate',
      String(safeFps),
      '-i',
      ':0.0',
      '-vf',
      `scale=${safeW}:${safeH}:flags=fast_bilinear${hdrFilterSuffix},format=${pixelFormat}`
    );
  }

  if (audioPlan.trackCount > 0 || captureBackend === 'avfoundation') {
    // Gentle 1-sample/sec asynchronous drift compensation keeps multi-hour sessions lip-synced
    // without hard timestamp jumps that block ddagrab frame pacing.
    args.push(
      '-af',
      'aresample=async=1',
      '-c:a',
      'aac',
      ...(opts.minimalSafeEncoderFlags ? [] : ['-aac_coder', 'fast']),
      '-b:a',
      '320k',
      '-ar',
      '48000',
      '-ac',
      '2'
    );
    if (audioPlan.metadataArgs.length > 0) {
      args.push(...audioPlan.metadataArgs);
    }
  }

  args.push('-c:v', encoder);

  if (encoder.endsWith('_nvenc')) {
    if (opts.minimalSafeEncoderFlags) {
      const fallbackMaxRate = Math.min(120000, Math.max(60000, Math.round(safeBitrate * 1.8)));
      args.push(
        '-preset',
        'p3',
        '-rc',
        'vbr',
        '-cq',
        String(safeCq),
        '-b:v',
        useCqp ? '0' : `${safeBitrate}k`,
        '-maxrate',
        `${fallbackMaxRate}k`,
        '-bufsize',
        `${fallbackMaxRate * 2}k`,
        '-bf',
        '0'
      );
    } else {
      args.push(
        ...buildObsNvencArgs({
          profile: opts.nvencProfile || 'safe-gaming',
          encoder,
          fps: safeFps,
          rateControl: useCqp ? 'cqp' : 'vbr',
          bitrateKbps: safeBitrate,
          cqLevel: safeCq,
          isLiveStream: false,
        })
      );
    }
  } else if (encoder.endsWith('_amf')) {
    const amfQuality =
      opts.minimalSafeEncoderFlags ||
      safeFps > 60 ||
      !opts.nvencProfile ||
      opts.nvencProfile === 'safe-gaming'
        ? 'speed'
        : opts.nvencProfile === 'quality'
          ? 'quality'
          : 'balanced';
    if (useCqp && !opts.minimalSafeEncoderFlags) {
      args.push(
        '-usage',
        'transcoding',
        '-quality',
        amfQuality,
        '-rc',
        'cqp',
        '-qp_i',
        String(safeCq),
        '-qp_p',
        String(safeCq)
      );
    } else {
      args.push(
        '-usage',
        'transcoding',
        '-quality',
        amfQuality,
        '-rc',
        'vbr_peak',
        '-b:v',
        `${safeBitrate}k`,
        '-maxrate',
        `${Math.round(safeBitrate * 1.6)}k`,
        '-bufsize',
        `${Math.round(safeBitrate * 2.4)}k`
      );
    }
    if (encoder === 'h264_amf' && !opts.minimalSafeEncoderFlags) {
      args.push('-bf', '0');
    }
  } else if (encoder.endsWith('_qsv')) {
    const highQualityQsv =
      !opts.minimalSafeEncoderFlags &&
      (opts.nvencProfile === 'balanced' ||
        opts.nvencProfile === 'quality' ||
        opts.nvencProfile === 'dual-nvenc-split');
    const qsvPreset = highQualityQsv ? (safeFps > 60 ? 'fast' : 'medium') : 'veryfast';
    const qsvBf = highQualityQsv ? '2' : '0';
    if (useCqp && !opts.minimalSafeEncoderFlags) {
      args.push(
        '-preset',
        qsvPreset,
        '-async_depth',
        '2',
        '-bf',
        qsvBf,
        '-global_quality',
        String(safeCq),
        '-look_ahead',
        '0'
      );
    } else {
      args.push(
        '-preset',
        qsvPreset,
        '-async_depth',
        '2',
        '-bf',
        qsvBf,
        '-b:v',
        `${safeBitrate}k`,
        '-maxrate',
        `${Math.round(safeBitrate * 1.6)}k`,
        '-bufsize',
        `${Math.round(safeBitrate * 2.4)}k`
      );
    }
  } else if (encoder.endsWith('_videotoolbox')) {
    if (useCqp) {
      const vtQuality = Math.max(40, Math.min(85, Math.round(100 - safeCq * 1.75)));
      args.push('-q:v', String(vtQuality), '-realtime', 'true');
    } else {
      args.push('-b:v', `${safeBitrate}k`, '-realtime', 'true');
    }
  } else {
    args.push(
      '-preset',
      'ultrafast',
      '-tune',
      'zerolatency',
      '-crf',
      String(safeCq),
      '-maxrate',
      `${safeBitrate}k`,
      '-bufsize',
      `${safeBitrate * 2}k`
    );
  }

  // CRITICAL: When `ddagrab` is active, `ddagrab=...:framerate=${safeFps}` ALREADY clocks frames at `${safeFps}` inside D3D11!
  // Passing `-r ${safeFps}` on a raw D3D11/CUDA `[vout]` pad makes FFmpeg 6/7 auto-insert a software `fps`/`auto_scale`
  // filter that crashes D3D11 format negotiation (causing fallback to 5 FPS gdigrab), and `-fps_mode cfr` stalls live
  // TCP PCM audio muxing. Use `-fps_mode vfr` for ddagrab so 60 FPS GPU frames stream smoothly without muxer stalls!
  if (captureBackend === 'ddagrab') {
    args.push('-g', String(gop), '-keyint_min', String(gop), '-fps_mode', 'vfr');
  } else {
    args.push('-g', String(gop), '-keyint_min', String(gop), '-fps_mode', 'cfr', '-r', String(safeFps));
  }

  if (hdrSpec.colorArgs.length > 0) {
    if (effectiveBitDepth === 10 && (encoder.startsWith('hevc_') || encoder.startsWith('av1_'))) {
      if (!staysInVram) {
        args.push('-pix_fmt', 'p010le');
      }
    }
    args.push(...hdrSpec.colorArgs);
  } else if (
    effectiveBitDepth === 10 &&
    !explicitSdr &&
    (encoder.startsWith('hevc_') || encoder.startsWith('av1_'))
  ) {
    if (!staysInVram) {
      args.push('-pix_fmt', 'p010le');
    }
    args.push('-color_primaries', 'bt2020', '-color_trc', 'smpte2084', '-colorspace', 'bt2020nc');
  } else if (!staysInVram && !explicitSdr) {
    args.push('-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709');
  }

  const useMkv =
    opts.containerMode === 'mkv-auto-remux' ||
    opts.outputPath.toLowerCase().endsWith('.mkv');
  const containerExt: 'mkv' | 'mp4' = useMkv ? 'mkv' : 'mp4';

  // Deep muxing interleave buffer prevents video frame drops during transient NVMe flush spikes
  args.push('-max_muxing_queue_size', '4096');

  if (useMkv) {
    args.push('-f', 'matroska', opts.outputPath);
  } else if (opts.containerMode === 'hybrid-mp4') {
    if (encoder.startsWith('hevc_')) {
      args.push('-tag:v', 'hvc1');
    }
    const hybrid = resolveHybridMp4Config(opts.crashSafeFragmented);
    args.push('-movflags', hybrid.movflags, '-f', 'mp4', opts.outputPath);
  } else {
    if (encoder.startsWith('hevc_')) {
      args.push('-tag:v', 'hvc1');
    }
    if (opts.crashSafeFragmented) {
      args.push('-movflags', 'frag_keyframe+empty_moov+default_base_moof');
    } else {
      args.push('-movflags', '+faststart');
    }
    args.push('-f', 'mp4', opts.outputPath);
  }

  const codecTag = encoder.startsWith('av1_')
    ? `AV1 ${effectiveBitDepth}-bit GPU`
    : encoder.startsWith('hevc_')
      ? `HEVC ${effectiveBitDepth}-bit GPU`
      : encoder === 'libx264'
        ? 'H.264 CPU'
        : 'H.264 GPU';

  return {
    codec: opts.preferredCodec,
    encoder,
    bitDepth: effectiveBitDepth,
    pixelFormat,
    captureBackend,
    monitorIndex,
    usesGpuVramScaling,
    usesWasapiPipe: audioPlan.usesWasapiPipe,
    containerExt,
    ffmpegArgs: args,
    summaryLabel: `${codecTag} (${encoder} · ${captureBackend.toUpperCase()} · ${containerExt.toUpperCase()})`,
  };
}

/* =========================================================================
 * 2. SESSION ENCODING HEALTH & BOTTLENECK GUARD
 * ========================================================================= */

export type BottleneckKind =
  | 'healthy'
  | 'gpu-overload'
  | 'ssd-bottleneck'
  | 'network-congestion';

export interface SessionHealthInput {
  targetFps: number;
  actualFps: number;
  droppedFrames: number;
  totalFrames: number;
  pendingDiskQueueBytes: number;
  diskWriteRateMBps: number;
  isLive: boolean;
  uploadPacketLossPct: number;
  uploadRttMs: number;
  recordDurationSec?: number;
  encoderSpeed?: number;
  encodeQueueSize?: number;
}

export interface SessionHealthReport {
  score: number; // 0..100
  status: BottleneckKind;
  headline: string;
  detail: string;
  dropRatePct: number;
  autoTunePatch: Partial<StudioSettings> | null;
  autoTuneSummary: string | null;
}

export function evaluateSessionHealth(
  input: SessionHealthInput,
  currentSettings: Pick<
    StudioSettings,
    'fps' | 'videoBitrateKbps' | 'cqLevel' | 'zeroCopyCapture' | 'resolution'
  >
): SessionHealthReport {
  const safeTargetFps = Math.max(24, input.targetFps || 60);
  const safeTotalFrames = Math.max(1, input.totalFrames);
  const dropRatePct = Math.min(100, Math.max(0, (input.droppedFrames / safeTotalFrames) * 100));
  const fpsRatio = input.actualFps > 0 ? input.actualFps / safeTargetFps : 1;
  const elapsedSec = input.recordDurationSec ?? 10;

  // Priority 1: SSD write queue backing up (> 32 MB queued)
  if (input.pendingDiskQueueBytes >= 32 * 1024 * 1024) {
    const queueMb = (input.pendingDiskQueueBytes / (1024 * 1024)).toFixed(1);
    const nextBitrate = Math.max(12000, Math.round(currentSettings.videoBitrateKbps * 0.72));
    return {
      score: Math.max(28, 72 - Math.round(input.pendingDiskQueueBytes / (4 * 1024 * 1024))),
      status: 'ssd-bottleneck',
      headline: 'SSD Write Bottleneck Detected',
      detail: `${queueMb} MB waiting to flush to disk (${input.diskWriteRateMBps.toFixed(1)} MB/s). Lower bitrate or switch to an NVMe drive.`,
      dropRatePct,
      autoTunePatch: {
        videoBitrateKbps: nextBitrate,
        cqLevel: Math.min(24, currentSettings.cqLevel + 3),
        storagePreset: 'balanced',
      },
      autoTuneSummary: `Lower bitrate to ${(nextBitrate / 1000).toFixed(1)} Mbps & balanced SSD flush`,
    };
  }

  // Priority 2: Upload congestion while live streaming
  if (input.isLive && (input.uploadPacketLossPct >= 2.5 || input.uploadRttMs >= 260)) {
    return {
      score: Math.max(35, 82 - Math.round(input.uploadPacketLossPct * 8)),
      status: 'network-congestion',
      headline: 'Upload Network Congestion',
      detail: `Packet loss ${input.uploadPacketLossPct.toFixed(1)}% · RTT ${Math.round(input.uploadRttMs)} ms. ABR is stepping down stream bitrate automatically.`,
      dropRatePct,
      autoTunePatch: null,
      autoTuneSummary: 'ABR active — keep Ethernet connected or lower stream target bitrate',
    };
  }

  // Priority 3: Real sustained GPU/Encoder overload (ignore first 6s warmup & never false-alarm on 0-drop VRR/menus/static scenes)
  const sustainedDrops = dropRatePct >= 3.5 && input.droppedFrames >= 10;
  const hasAuthoritativePacing =
    typeof input.encoderSpeed === 'number' || typeof input.encodeQueueSize === 'number';
  const encoderBehindRealtime =
    typeof input.encoderSpeed === 'number' &&
    input.encoderSpeed > 0 &&
    input.encoderSpeed < 0.88 &&
    fpsRatio < 0.85;
  const encodeQueueSaturated =
    typeof input.encodeQueueSize === 'number' &&
    input.encodeQueueSize >= 16 &&
    fpsRatio < 0.85;
  const legacyDropsWithLowFps =
    !hasAuthoritativePacing &&
    input.actualFps > 0 &&
    fpsRatio < 0.78 &&
    input.droppedFrames >= 5;

  if (
    elapsedSec >= 6 &&
    (sustainedDrops || encoderBehindRealtime || encodeQueueSaturated || legacyDropsWithLowFps)
  ) {
    const nextBitrate = Math.max(16000, Math.round(currentSettings.videoBitrateKbps * 0.82));
    const nextFps = currentSettings.fps > 60 ? 60 : currentSettings.fps;
    const patch: Partial<StudioSettings> = {
      zeroCopyCapture: true,
      nvencProfile: 'safe-gaming',
      videoBitrateKbps: nextBitrate,
      cqLevel: Math.min(22, currentSettings.cqLevel + 2),
      fps: nextFps,
    };
    return {
      score: Math.max(30, Math.round(92 - dropRatePct * 7 - Math.max(0, 1 - fpsRatio) * 50)),
      status: 'gpu-overload',
      headline: 'GPU Encoder Overload',
      detail: `Encoder pacing at ${Math.round(input.actualFps)}/${safeTargetFps} fps (${dropRatePct.toFixed(1)}% dropped). Switch to Safe Gaming profile or ease encoder load.`,
      dropRatePct,
      autoTunePatch: patch,
      autoTuneSummary: `Switch to Safe Gaming GPU profile, ${nextFps} fps & ${(nextBitrate / 1000).toFixed(1)} Mbps`,
    };
  }

  const score = Math.max(85, Math.min(100, Math.round(100 - dropRatePct * 3)));
  return {
    score,
    status: 'healthy',
    headline: 'Optimal Capture & Encoding Health',
    detail: `Locked ${Math.round(input.actualFps || safeTargetFps)} fps · ${dropRatePct.toFixed(1)}% dropped · SSD flush smooth.`,
    dropRatePct,
    autoTunePatch: null,
    autoTuneSummary: null,
  };
}

/* =========================================================================
 * 3. 1-CLICK PRO BROADCAST VOCAL CHAIN (HPF + 3-Band EQ + De-Esser + Limiter)
 * ========================================================================= */

export interface VocalChainPresetSpec {
  id: VocalChainPresetId;
  label: string;
  tagline: string;
  config: VocalChainConfig;
}

export const VOCAL_CHAIN_PRESETS: VocalChainPresetSpec[] = [
  {
    id: 'off',
    label: 'Raw Bypass',
    tagline: 'Flat uncolored mic signal',
    config: {
      preset: 'off',
      highPassHz: 20,
      eqLowGainDb: 0,
      eqMidGainDb: 0,
      eqHighGainDb: 0,
      deEsserGainDb: 0,
      limiterThresholdDb: -0.5,
      aiVoiceIsolation: false,
    },
  },
  {
    id: 'crisp',
    label: 'Crisp USB',
    tagline: 'Removes desk rumble & brightens speech',
    config: {
      preset: 'crisp',
      highPassHz: 80,
      eqLowGainDb: 1.5,
      eqMidGainDb: 2.0,
      eqHighGainDb: 2.5,
      deEsserGainDb: -3.5,
      limiterThresholdDb: -1.5,
      aiVoiceIsolation: true,
    },
  },
  {
    id: 'broadcast',
    label: 'Broadcast SM7B',
    tagline: 'Warm radio lows, de-essed highs & brickwall limiter',
    config: {
      preset: 'broadcast',
      highPassHz: 90,
      eqLowGainDb: 3.5,
      eqMidGainDb: 2.5,
      eqHighGainDb: 3.0,
      deEsserGainDb: -5.0,
      limiterThresholdDb: -2.0,
      aiVoiceIsolation: true,
    },
  },
  {
    id: 'esports',
    label: 'Esports Comms',
    tagline: 'Cuts fan/keyboard rumble, max callout clarity, zero scream clip',
    config: {
      preset: 'esports',
      highPassHz: 115,
      eqLowGainDb: -1.0,
      eqMidGainDb: 4.0,
      eqHighGainDb: 2.0,
      deEsserGainDb: -4.5,
      limiterThresholdDb: -3.0,
      aiVoiceIsolation: true,
    },
  },
];

export function resolveVocalChainConfig(
  presetOrConfig: VocalChainPresetId | Partial<VocalChainConfig>
): VocalChainConfig {
  if (typeof presetOrConfig === 'string') {
    const found = VOCAL_CHAIN_PRESETS.find((p) => p.id === presetOrConfig);
    return found ? { ...found.config } : { ...VOCAL_CHAIN_PRESETS[2].config };
  }
  const base =
    VOCAL_CHAIN_PRESETS.find((p) => p.id === (presetOrConfig.preset ?? 'broadcast'))?.config ??
    VOCAL_CHAIN_PRESETS[2].config;
  return {
    preset: presetOrConfig.preset ?? base.preset,
    highPassHz: Math.max(20, Math.min(200, Math.round(presetOrConfig.highPassHz ?? base.highPassHz))),
    eqLowGainDb: Math.max(-12, Math.min(12, Number(presetOrConfig.eqLowGainDb ?? base.eqLowGainDb))),
    eqMidGainDb: Math.max(-12, Math.min(12, Number(presetOrConfig.eqMidGainDb ?? base.eqMidGainDb))),
    eqHighGainDb: Math.max(-12, Math.min(12, Number(presetOrConfig.eqHighGainDb ?? base.eqHighGainDb))),
    deEsserGainDb: Math.max(-12, Math.min(0, Number(presetOrConfig.deEsserGainDb ?? base.deEsserGainDb))),
    limiterThresholdDb: Math.max(-12, Math.min(-0.2, Number(presetOrConfig.limiterThresholdDb ?? base.limiterThresholdDb))),
    aiVoiceIsolation: presetOrConfig.aiVoiceIsolation ?? base.aiVoiceIsolation,
  };
}

/* =========================================================================
 * 4. PER-APP WINDOWS AUDIO ISOLATION (Game vs Discord vs Spotify)
 * ========================================================================= */

export const DEFAULT_APP_AUDIO_ROUTES: AppAudioRoute[] = [
  {
    id: 'app-game',
    label: 'Active Game Audio',
    processName: 'Auto-Detected Game',
    category: 'game',
    volumeDb: 0,
    muted: false,
    sendToStream: true,
    sendToRecording: true,
    isolateStem: true,
  },
  {
    id: 'app-discord',
    label: 'Discord Voice Comms',
    processName: 'Discord.exe',
    category: 'comms',
    volumeDb: -2,
    muted: false,
    sendToStream: true,
    sendToRecording: true,
    isolateStem: true,
  },
  {
    id: 'app-spotify',
    label: 'Spotify / Background Music',
    processName: 'Spotify.exe',
    category: 'music',
    volumeDb: -12,
    muted: false,
    sendToStream: false, // DMCA-safe by default!
    sendToRecording: false, // Headphones-only by default!
    isolateStem: false,
  },
  {
    id: 'app-browser',
    label: 'Browser / Alerts',
    processName: 'chrome.exe',
    category: 'browser',
    volumeDb: -6,
    muted: false,
    sendToStream: true,
    sendToRecording: true,
    isolateStem: false,
  },
];

export function sanitizeAppProcessName(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._ -]/g, '').slice(0, 48);
  if (!cleaned) return '';
  return cleaned;
}

export function summarizePerAppIsolation(routes: AppAudioRoute[]): {
  totalApps: number;
  streamExcludedCount: number;
  recordingExcludedCount: number;
  isolatedStemsCount: number;
} {
  return {
    totalApps: routes.length,
    streamExcludedCount: routes.filter((r) => !r.sendToStream || r.muted).length,
    recordingExcludedCount: routes.filter((r) => !r.sendToRecording || r.muted).length,
    isolatedStemsCount: routes.filter((r) => r.isolateStem && !r.muted).length,
  };
}

/* =========================================================================
 * 5. 1-CLICK "COMPRESS FOR DISCORD (<10 MB)" PLAN & FFMPEG BUILDER
 * ========================================================================= */

export interface DiscordCompressionPlan {
  targetMaxBytes: number;
  durationSec: number;
  videoBitrateKbps: number;
  audioBitrateKbps: number;
  targetWidth: number;
  targetHeight: number;
  targetFps: number;
  estimatedOutputBytes: number;
  fitsUnder10Mb: boolean;
}

export const DISCORD_HARD_LIMIT_BYTES = 10 * 1024 * 1024; // 10 MiB
export const DISCORD_SAFE_TARGET_BYTES = Math.round(9.4 * 1024 * 1024); // 9.4 MiB margin

export function computeDiscordCompressionPlan(
  durationSec: number,
  sourceWidth = 1920,
  sourceHeight = 1080,
  targetMaxBytes = DISCORD_SAFE_TARGET_BYTES
): DiscordCompressionPlan {
  const safeDuration = Math.max(1, Number.isFinite(durationSec) ? durationSec : 15);
  const safeBudgetBytes = Math.max(1024 * 1024, Math.min(DISCORD_HARD_LIMIT_BYTES - 256 * 1024, targetMaxBytes));
  // Reserve 4% for MP4 container/mux overhead
  const totalBits = safeBudgetBytes * 0.96 * 8;
  const totalKbps = totalBits / safeDuration / 1000;

  // Smart audio bitrate scaling so longer clips keep crisp video
  const audioBitrateKbps = totalKbps < 600 ? 64 : totalKbps < 1200 ? 96 : 128;
  const videoBitrateKbps = Math.max(220, Math.min(8000, Math.floor(totalKbps - audioBitrateKbps)));

  // Pick optimal resolution & fps for bitrate budget so video stays crisp, never blocky
  const isVertical = sourceHeight > sourceWidth;
  let longEdge = 1280;
  let targetFps = 60;
  if (videoBitrateKbps < 700) {
    longEdge = 640;
    targetFps = 30;
  } else if (videoBitrateKbps < 1400) {
    longEdge = 854;
    targetFps = 30;
  } else if (videoBitrateKbps < 2600) {
    longEdge = 1280;
    targetFps = 30;
  } else if (videoBitrateKbps >= 5000) {
    longEdge = 1920;
    targetFps = 60;
  }

  const aspect = sourceWidth > 0 && sourceHeight > 0 ? sourceWidth / sourceHeight : 16 / 9;
  let targetWidth: number;
  let targetHeight: number;
  if (isVertical) {
    targetHeight = longEdge;
    targetWidth = Math.max(240, Math.round(longEdge * aspect) & ~1);
  } else {
    targetWidth = longEdge;
    targetHeight = Math.max(240, Math.round(longEdge / aspect) & ~1);
  }

  const estimatedOutputBytes = Math.round(((videoBitrateKbps + audioBitrateKbps) * 1000 * safeDuration) / 8 * 1.03);

  return {
    targetMaxBytes: safeBudgetBytes,
    durationSec: safeDuration,
    videoBitrateKbps,
    audioBitrateKbps,
    targetWidth,
    targetHeight,
    targetFps,
    estimatedOutputBytes,
    fitsUnder10Mb: estimatedOutputBytes < DISCORD_HARD_LIMIT_BYTES,
  };
}

export function buildDiscordCompressFilename(originalFilename: string): string {
  const base = originalFilename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]/g, '_') || 'Kexo_Clip';
  return `${base}_Discord10MB.mp4`;
}

export function buildDiscordFfmpegArgs(opts: {
  inputPath: string;
  outputPath: string;
  plan: DiscordCompressionPlan;
}): string[] {
  const { plan } = opts;
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    opts.inputPath,
    '-vf',
    `scale=${plan.targetWidth}:${plan.targetHeight}:force_original_aspect_ratio=decrease:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2`,
    '-r',
    String(plan.targetFps),
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-b:v',
    `${plan.videoBitrateKbps}k`,
    '-maxrate',
    `${Math.round(plan.videoBitrateKbps * 1.15)}k`,
    '-bufsize',
    `${Math.round(plan.videoBitrateKbps * 1.5)}k`,
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    `${plan.audioBitrateKbps}k`,
    '-ar',
    '48000',
    '-movflags',
    '+faststart',
    opts.outputPath,
  ];
}

/* =========================================================================
 * 6. AUTO-CAPTIONED 9:16 VERTICAL SHORTS (Word-by-Word Pop Captions)
 * ========================================================================= */

export interface WordPopCaptionWindow {
  startSec: number;
  endSec: number;
  words: { text: string; startSec: number; endSec: number }[];
}

export function buildWordPopCaptionWindows(
  scriptText: string,
  trimStartSec: number,
  trimEndSec: number,
  wordsPerChunk = 3
): WordPopCaptionWindow[] {
  const cleanWords = scriptText
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (cleanWords.length === 0) return [];

  const safeStart = Math.max(0, trimStartSec);
  const safeDur = Math.max(1, trimEndSec - safeStart);
  const wordDur = safeDur / cleanWords.length;
  const chunkSize = Math.max(1, Math.min(5, Math.round(wordsPerChunk)));

  const windows: WordPopCaptionWindow[] = [];
  for (let i = 0; i < cleanWords.length; i += chunkSize) {
    const slice = cleanWords.slice(i, i + chunkSize);
    const chunkStart = safeStart + i * wordDur;
    const chunkEnd = safeStart + (i + slice.length) * wordDur;
    windows.push({
      startSec: Number(chunkStart.toFixed(3)),
      endSec: Number(chunkEnd.toFixed(3)),
      words: slice.map((w, idx) => ({
        text: w,
        startSec: Number((safeStart + (i + idx) * wordDur).toFixed(3)),
        endSec: Number((safeStart + (i + idx + 1) * wordDur).toFixed(3)),
      })),
    });
  }
  return windows;
}

export function findActiveWordPopWindow(
  windows: WordPopCaptionWindow[],
  currentSec: number
): { window: WordPopCaptionWindow; activeWordIndex: number } | null {
  for (const win of windows) {
    if (currentSec >= win.startSec && currentSec <= win.endSec + 0.02) {
      let activeIdx = 0;
      for (let i = 0; i < win.words.length; i++) {
        if (currentSec >= win.words[i].startSec) {
          activeIdx = i;
        }
      }
      return { window: win, activeWordIndex: activeIdx };
    }
  }
  return null;
}

/* =========================================================================
 * 7. UNIFIED MULTI-PLATFORM CHAT + TRANSPARENT IN-GAME CHAT HUD
 * ========================================================================= */

export type UnifiedChatPlatform = 'twitch' | 'youtube' | 'kick' | 'kexo';

export interface UnifiedChatMessage {
  id: string;
  platform: UnifiedChatPlatform;
  author: string;
  color: string;
  text: string;
  timestampMs: number;
  badge?: string;
}

export function getChatPlatformMeta(platform: UnifiedChatPlatform): {
  shortTag: string;
  label: string;
  color: string;
} {
  switch (platform) {
    case 'twitch':
      return { shortTag: 'TW', label: 'Twitch', color: '#A855F7' };
    case 'youtube':
      return { shortTag: 'YT', label: 'YouTube', color: '#EF4444' };
    case 'kick':
      return { shortTag: 'KK', label: 'Kick', color: '#53FC18' };
    default:
      return { shortTag: 'KX', label: 'Kexo', color: '#38BDF8' };
  }
}

export function mergeUnifiedChatFeeds(
  feeds: Array<LiveChatMessage[] | UnifiedChatMessage[]>,
  filterPlatform: 'all' | UnifiedChatPlatform = 'all',
  maxMessages = 80
): UnifiedChatMessage[] {
  const seen = new Set<string>();
  const combined: UnifiedChatMessage[] = [];
  for (const feed of feeds) {
    for (const msg of feed) {
      if (!msg || !msg.id || seen.has(msg.id)) continue;
      seen.add(msg.id);
      const platform = msg.platform as UnifiedChatPlatform;
      if (filterPlatform !== 'all' && platform !== filterPlatform) continue;
      combined.push({
        id: msg.id,
        platform,
        author: msg.author,
        color: msg.color,
        text: msg.text,
        timestampMs: msg.timestampMs,
        badge: msg.badge,
      });
    }
  }
  combined.sort((a, b) => a.timestampMs - b.timestampMs);
  return combined.slice(-Math.max(1, maxMessages));
}

export function buildInGameChatHudLines(
  messages: UnifiedChatMessage[],
  maxLines = 4
): Array<{ id: string; tag: string; tagColor: string; author: string; text: string }> {
  return messages.slice(-Math.max(1, maxLines)).map((m) => {
    const meta = getChatPlatformMeta(m.platform);
    return {
      id: m.id,
      tag: meta.shortTag,
      tagColor: meta.color,
      author: m.author.slice(0, 20),
      text: m.text.slice(0, 120),
    };
  });
}
