import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDdagrabFilterGraph,
  buildLosslessMkvToMp4RemuxArgs,
  buildNativeGpuStreamPlan,
  buildWasapiLoopbackAudioInputs,
  computeReconnectDecision,
  evaluateNativeEngineAvailability,
  evaluateStreamCongestion,
  resolveNativeContainerExtension,
  selectBestGpuStreamEncoder,
} from './nativeGpuPipeline';

test('buildDdagrabFilterGraph includes explicit monitor output_idx and keeps native NVENC 100% in VRAM', () => {
  const res = buildDdagrabFilterGraph({
    monitorIndex: 2,
    fps: 60,
    targetWidth: 2560,
    targetHeight: 1440,
    sourceWidth: 2560,
    sourceHeight: 1440,
    encoder: 'hevc_nvenc',
    bitDepth: 10,
    pixelFormat: 'p010le',
    supportsScaleCuda: true,
  });
  assert.equal(res.staysInVram, true);
  assert.equal(res.usesGpuVramScaling, false);
  assert.ok(
    res.filterGraph.includes(
      'ddagrab=output_idx=2:framerate=60:draw_mouse=1:output_fmt=x2bgr10,setpts=PTS-STARTPTS[vout]'
    )
  );
  assert.equal(res.filterGraph.includes('hwdownload'), false);

  const dupRes = buildDdagrabFilterGraph({
    monitorIndex: 0,
    fps: 60,
    targetWidth: 2560,
    targetHeight: 1440,
    sourceWidth: 2560,
    sourceHeight: 1440,
    encoder: 'h264_nvenc',
    bitDepth: 8,
    pixelFormat: 'nv12',
    supportsDdagrabDupFrames: true,
  });
  assert.ok(
    dupRes.filterGraph.includes(
      'ddagrab=output_idx=0:framerate=60:draw_mouse=1:dup_frames=1:output_fmt=bgra'
    )
  );

  // AMD AMF 8-bit also stays 100% in D3D11 VRAM (including scale_d3d11 resizing) without PCIe hwdownload
  const amfVram = buildDdagrabFilterGraph({
    monitorIndex: 0,
    fps: 60,
    targetWidth: 2560,
    targetHeight: 1440,
    sourceWidth: 3840,
    sourceHeight: 2160,
    encoder: 'hevc_amf',
    bitDepth: 8,
    pixelFormat: 'nv12',
    supportsScaleD3d11: true,
  });
  assert.equal(amfVram.staysInVram, true);
  assert.equal(amfVram.usesGpuVramScaling, true);
  assert.equal(amfVram.filterGraph.includes('hwdownload'), false);
  assert.ok(amfVram.filterGraph.includes('scale_d3d11=width=2560:height=1440'));
});

test('buildDdagrabFilterGraph uses GPU-VRAM scale_cuda when downscaling 4K monitor to 2K60 on NVIDIA', () => {
  const res = buildDdagrabFilterGraph({
    monitorIndex: 1,
    fps: 60,
    targetWidth: 2560,
    targetHeight: 1440,
    sourceWidth: 3840,
    sourceHeight: 2160,
    encoder: 'av1_nvenc',
    bitDepth: 8,
    pixelFormat: 'nv12',
    supportsScaleCuda: true,
  });
  assert.equal(res.staysInVram, true);
  assert.equal(res.usesGpuVramScaling, true);
  assert.equal(res.usesCudaDerive, true);
  assert.ok(res.filterGraph.includes('output_idx=1'));
  assert.ok(res.filterGraph.includes('scale_cuda=w=2560:h=1440:format=nv12:interp_algo=bilinear'));
  assert.equal(res.filterGraph.includes('lanczos'), false);
  assert.equal(res.filterGraph.includes('hwdownload'), false);

  const d3dScale = buildDdagrabFilterGraph({
    monitorIndex: 0,
    fps: 60,
    targetWidth: 2560,
    targetHeight: 1440,
    sourceWidth: 3840,
    sourceHeight: 2160,
    encoder: 'hevc_nvenc',
    bitDepth: 8,
    pixelFormat: 'nv12',
    supportsScaleD3d11: true,
    supportsScaleCuda: true,
  });
  assert.equal(d3dScale.staysInVram, true);
  assert.equal(d3dScale.usesGpuVramScaling, true);
  assert.equal(d3dScale.usesCudaDerive, false);
  assert.ok(d3dScale.filterGraph.includes('scale_d3d11=width=2560:height=1440'));

  const safeCpu = buildDdagrabFilterGraph({
    monitorIndex: 0,
    fps: 60,
    targetWidth: 1920,
    targetHeight: 1080,
    sourceWidth: 1920,
    sourceHeight: 1080,
    encoder: 'h264_nvenc',
    bitDepth: 8,
    pixelFormat: 'nv12',
    supportsScaleCuda: true,
    forceSafeCpuScale: true,
  });
  assert.equal(safeCpu.staysInVram, false);
  assert.ok(safeCpu.filterGraph.includes('hwdownload'));
  assert.ok(safeCpu.filterGraph.includes('fast_bilinear'));

  // Minimal FFmpeg build without scale_d3d11 or scale_cuda on a 2560x1600 (16:10) gaming display targeting 2560x1440:
  // MUST stay 100% zero-copy in D3D11 VRAM at native monitor resolution rather than falling back to ~30 FPS PCIe hwdownload!
  const nativeVramLock = buildDdagrabFilterGraph({
    monitorIndex: 0,
    fps: 60,
    targetWidth: 2560,
    targetHeight: 1440,
    sourceWidth: 2560,
    sourceHeight: 1600,
    encoder: 'hevc_nvenc',
    bitDepth: 8,
    pixelFormat: 'nv12',
    supportsScaleD3d11: false,
    supportsScaleCuda: false,
  });
  assert.equal(nativeVramLock.staysInVram, true);
  assert.equal(nativeVramLock.filterGraph.includes('hwdownload'), false);
});

test('buildWasapiLoopbackAudioInputs wires zero-setup local PCM TCP pipes without bursty wallclock timestamps', () => {
  const audio = buildWasapiLoopbackAudioInputs({
    gameAudioPort: 49201,
    micAudioPort: 49202,
    multiTrack: true,
    threeTrack: false,
  });
  assert.equal(audio.usesWasapiPipe, true);
  assert.equal(audio.trackCount, 2);
  assert.ok(audio.inputArgs.includes('tcp://127.0.0.1:49201'));
  assert.ok(audio.inputArgs.includes('tcp://127.0.0.1:49202'));
  assert.ok(audio.inputArgs.includes('nobuffer'));
  assert.equal(audio.inputArgs.includes('-use_wallclock_as_timestamps'), false);
  assert.ok(audio.inputArgs.includes('4096'));
  assert.ok(audio.inputArgs.includes('-probesize'));
  assert.ok(audio.inputArgs.includes('32'));
  assert.ok(audio.inputArgs.includes('-analyzeduration'));
  assert.ok(audio.metadataArgs.includes('title=Game Audio (Native WASAPI)'));
  assert.ok(audio.metadataArgs.includes('title=Microphone'));
});

test('buildLosslessMkvToMp4RemuxArgs creates instant zero-reencode copy remux with faststart', () => {
  const args = buildLosslessMkvToMp4RemuxArgs('C:/Videos/match.mkv', 'C:/Videos/match.mp4');
  assert.ok(args.includes('-c'));
  assert.ok(args.includes('copy'));
  assert.ok(args.includes('-map'));
  assert.ok(args.includes('0'));
  assert.ok(args.includes('+faststart'));
  assert.equal(args[args.length - 1], 'C:/Videos/match.mp4');
});

test('buildNativeGpuStreamPlan supports Enhanced RTMP HEVC 2K60 + async audio sync + simultaneous local MKV master', () => {
  const plan = buildNativeGpuStreamPlan({
    platform: 'win32',
    availableEncoders: ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    supportsDdagrab: true,
    supportsScaleCuda: true,
    monitorIndex: 1,
    sourceWidth: 3840,
    sourceHeight: 2160,
    width: 2560,
    height: 1440,
    fps: 60,
    bitrateKbps: 18000,
    videoCodec: 'hevc',
    protocol: 'rtmps',
    ingestFullUrl: 'rtmps://a.rtmps.youtube.com/live2/test-key',
    gameAudioPort: 51001,
    micAudioPort: 51002,
    localMasterMkvPath: 'C:/Videos/live_master.mkv',
  });
  assert.equal(plan.encoder, 'hevc_nvenc');
  assert.equal(plan.usesEnhancedRtmp, true);
  assert.equal(plan.usesGpuVramScaling, true);
  assert.equal(plan.includesLocalMaster, true);
  assert.ok(plan.ffmpegArgs.includes('tee'));
  assert.equal(plan.ffmpegArgs.includes('-extra_hw_frames'), false);
  assert.ok(plan.ffmpegArgs.includes('-max_muxing_queue_size'));
  assert.ok(plan.ffmpegArgs.some((a) => a.includes('amix=inputs=2')));
  assert.ok(plan.ffmpegArgs.some((a) => a.includes('aresample=async=1')));
  assert.ok(plan.ffmpegArgs.some((a) => a.includes('scale_cuda=w=2560:h=1440')));
  assert.ok(plan.ffmpegArgs.some((a) => a.includes('setpts=PTS-STARTPTS')));
  assert.ok(plan.ffmpegArgs.some((a) => a.includes('[f=matroska:onfail=ignore]C:/Videos/live_master.mkv')));
});

test('selectBestGpuStreamEncoder falls back cleanly across AV1 -> HEVC -> H.264 GPU', () => {
  assert.equal(selectBestGpuStreamEncoder(['hevc_amf', 'h264_amf'], 'av1').encoder, 'hevc_amf');
  assert.equal(selectBestGpuStreamEncoder(['h264_qsv'], 'hevc').encoder, 'h264_qsv');
  assert.equal(selectBestGpuStreamEncoder(['av1_nvenc', 'h264_nvenc'], 'av1').encoder, 'av1_nvenc');
});

test('computeReconnectDecision applies exponential backoff and stops cleanly on intentional stop or exhaustion', () => {
  const a1 = computeReconnectDecision({ enabled: true, currentAttempt: 0 });
  assert.equal(a1.shouldReconnect, true);
  assert.equal(a1.nextAttempt, 1);
  assert.equal(a1.delayMs, 3000);

  const a2 = computeReconnectDecision({ enabled: true, currentAttempt: 1 });
  assert.equal(a2.delayMs, 6000);

  const stopped = computeReconnectDecision({ enabled: true, currentAttempt: 0, intentionalStop: true });
  assert.equal(stopped.shouldReconnect, false);

  const maxOut = computeReconnectDecision({ enabled: true, currentAttempt: 6, maxAttempts: 6 });
  assert.equal(maxOut.shouldReconnect, false);
  assert.equal(maxOut.exhausted, true);
});

test('evaluateStreamCongestion detects upload socket backpressure and recommends bitrate step-down', () => {
  const ok = evaluateStreamCongestion({ speed: 1.0, actualBitrateKbps: 17800, targetBitrateKbps: 18000, elapsedSec: 30 });
  assert.equal(ok.status, 'optimal');

  const warn = evaluateStreamCongestion({ speed: 0.90, actualBitrateKbps: 15000, targetBitrateKbps: 18000, elapsedSec: 30 });
  assert.equal(warn.status, 'congested');
  assert.ok((warn.recommendedBitrateKbps || 0) < 18000);

  const severe = evaluateStreamCongestion({ speed: 0.72, actualBitrateKbps: 9000, targetBitrateKbps: 18000, elapsedSec: 30 });
  assert.equal(severe.status, 'severe');
  assert.ok((severe.recommendedBitrateKbps || 0) <= 13000);
});

test('evaluateNativeEngineAvailability enforces native-only mode cleanly when outside desktop app', () => {
  const browserCheck = evaluateNativeEngineAvailability({
    isNativeDesktop: false,
    ffmpegAvailable: false,
    nativeOnlyMode: true,
  });
  assert.equal(browserCheck.canRunNative, false);
  assert.equal(browserCheck.blockBrowserFallback, true);
  assert.ok(browserCheck.reason?.includes('Desktop'));

  const nativeReady = evaluateNativeEngineAvailability({
    isNativeDesktop: true,
    ffmpegAvailable: true,
    nativeOnlyMode: true,
  });
  assert.equal(nativeReady.canRunNative, true);
  assert.equal(nativeReady.blockBrowserFallback, false);

  assert.equal(resolveNativeContainerExtension('mkv-auto-remux'), 'mkv');
  assert.equal(resolveNativeContainerExtension('hybrid-mp4'), 'mp4');
  assert.equal(resolveNativeContainerExtension('fmp4'), 'mp4');
});
