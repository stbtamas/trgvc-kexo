import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiscordCompressFilename,
  buildDiscordFfmpegArgs,
  buildInGameChatHudLines,
  buildNativeGpuCapturePlan,
  buildWordPopCaptionWindows,
  computeDiscordCompressionPlan,
  DEFAULT_APP_AUDIO_ROUTES,
  DISCORD_HARD_LIMIT_BYTES,
  evaluateSessionHealth,
  findActiveWordPopWindow,
  mergeUnifiedChatFeeds,
  resolveVocalChainConfig,
  selectBestGpuCaptureEncoder,
  summarizePerAppIsolation,
} from './ultimateSuite';

test('selectBestGpuCaptureEncoder prefers AV1 10-bit GPU and falls back gracefully to HEVC/H264', () => {
  const av1 = selectBestGpuCaptureEncoder(['h264_nvenc', 'hevc_nvenc', 'av1_nvenc'], 'av1-10bit');
  assert.equal(av1.encoder, 'av1_nvenc');
  assert.equal(av1.bitDepth, 10);

  const hevcFallback = selectBestGpuCaptureEncoder(['h264_amf', 'hevc_amf'], 'av1-10bit');
  assert.equal(hevcFallback.encoder, 'hevc_amf');
  assert.equal(hevcFallback.bitDepth, 10);

  const cpuFallback = selectBestGpuCaptureEncoder([], 'hevc-10bit');
  assert.equal(cpuFallback.encoder, 'libx264');
  assert.equal(cpuFallback.bitDepth, 8);
});

test('buildNativeGpuCapturePlan builds shell-free ddagrab AV1 10-bit fMP4 args on Windows', () => {
  const plan = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    preferredCodec: 'av1-10bit',
    supportsDdagrab: true,
    fps: 120,
    width: 2560,
    height: 1440,
    bitrateKbps: 36000,
    cqLevel: 18,
    outputPath: 'C:\\Videos\\Warzone.mp4',
    crashSafeFragmented: true,
  });

  assert.equal(plan.captureBackend, 'ddagrab');
  assert.equal(plan.encoder, 'av1_nvenc');
  assert.equal(plan.bitDepth, 10);
  assert.equal(plan.pixelFormat, 'p010le');
  assert.ok(plan.ffmpegArgs.includes('av1_nvenc'));
  assert.ok(plan.ffmpegArgs.includes('frag_keyframe+empty_moov+default_base_moof'));
  assert.ok(plan.ffmpegArgs.includes('bt2020'));
  assert.ok(plan.ffmpegArgs.includes('-init_hw_device'));
  assert.ok(plan.ffmpegArgs.includes('d3d11va=d3d'));
  assert.ok(plan.ffmpegArgs.includes('-progress'));
  assert.ok(plan.ffmpegArgs.includes('pipe:1'));
  assert.ok(plan.ffmpegArgs.includes('-tune'));
  assert.ok(plan.ffmpegArgs.includes('hq'));
  assert.ok(plan.ffmpegArgs.includes('-rc-lookahead'));
  assert.ok(plan.ffmpegArgs.includes('-bf'));
  assert.ok(plan.ffmpegArgs.includes('p2'));
  assert.ok(plan.ffmpegArgs.includes('-fps_mode'));
  assert.ok(plan.ffmpegArgs.includes('vfr'));
  // CRITICAL: ddagrab VRAM output must NOT pass output `-r`, which triggers FFmpeg software auto_scale crashes on D3D11 surfaces!
  assert.equal(plan.ffmpegArgs.includes('-r'), false);
  // Zero-copy VRAM path for ddagrab + NVENC must NOT perform CPU hwdownload or lanczos scaling
  const fcIdx = plan.ffmpegArgs.indexOf('-filter_complex');
  assert.ok(fcIdx >= 0);
  assert.ok(!plan.ffmpegArgs[fcIdx + 1].includes('hwdownload'));
  assert.ok(!plan.ffmpegArgs[fcIdx + 1].includes('lanczos'));
});

test('buildNativeGpuCapturePlan keeps explicit SDR recordings 8-bit without HDR10 metadata and supports Safe Mode gdigrab fallback', () => {
  const sdr = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['av1_nvenc', 'h264_nvenc'],
    preferredCodec: 'av1-10bit',
    supportsDdagrab: true,
    hdrMode: 'off',
    fps: 60,
    width: 1920,
    height: 1080,
    bitrateKbps: 20000,
    cqLevel: 20,
    outputPath: 'C:\\Videos\\SDR.mkv',
    crashSafeFragmented: true,
  });
  assert.equal(sdr.bitDepth, 8);
  assert.equal(sdr.pixelFormat, 'nv12');
  assert.ok(!sdr.ffmpegArgs.includes('smpte2084'));
  assert.ok(!sdr.ffmpegArgs.includes('bt2020'));
  assert.ok(sdr.ffmpegArgs.includes('p3'));

  const safe = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['h264_nvenc'],
    preferredCodec: 'h264-8bit',
    supportsDdagrab: true,
    forceGdigrab: true,
    forceSafeCpuScale: true,
    hdrMode: 'off',
    fps: 60,
    width: 1920,
    height: 1080,
    bitrateKbps: 20000,
    cqLevel: 20,
    outputPath: 'C:\\Videos\\Safe.mkv',
    crashSafeFragmented: true,
  });
  assert.equal(safe.captureBackend, 'gdigrab');
  assert.equal(safe.encoder, 'h264_nvenc');
  assert.equal(safe.bitDepth, 8);
});

test('buildNativeGpuCapturePlan places Windows dshow audio input before filter_complex and maps 0:a:0', () => {
  const plan = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['h264_nvenc'],
    preferredCodec: 'h264-8bit',
    supportsDdagrab: true,
    fps: 60,
    width: 1920,
    height: 1080,
    bitrateKbps: 28000,
    cqLevel: 18,
    outputPath: 'E:\\FastSSD\\Warzone.mp4',
    crashSafeFragmented: true,
    audioInputDevice: 'Stereo Mix (Realtek)',
  });

  const dshowIdx = plan.ffmpegArgs.indexOf('dshow');
  const fcIdx = plan.ffmpegArgs.indexOf('-filter_complex');
  assert.ok(dshowIdx > 0, 'Expected dshow input flag');
  assert.ok(fcIdx > dshowIdx, 'dshow input MUST precede -filter_complex in FFmpeg');
  assert.ok(plan.ffmpegArgs.includes('audio=Stereo Mix (Realtek)'));
  assert.ok(plan.ffmpegArgs.includes('0:a:0'));
  assert.ok(plan.ffmpegArgs.includes('aac'));
  assert.equal(plan.ffmpegArgs.includes('-extra_hw_frames'), false);
  assert.ok(plan.ffmpegArgs.includes('-max_muxing_queue_size'));
  assert.ok(plan.ffmpegArgs.includes('4096'));
  assert.ok(plan.ffmpegArgs.some((a) => a.includes('aresample=async=1')));
  assert.ok(plan.ffmpegArgs[fcIdx + 1].includes('setpts=PTS-STARTPTS'));
});

test('evaluateSessionHealth pinpoints GPU overload, SSD bottleneck, network congestion, warmup grace, and healthy states', () => {
  const baseSettings = {
    fps: 120,
    videoBitrateKbps: 32000,
    cqLevel: 16,
    zeroCopyCapture: false,
    resolution: '2560x1440' as const,
  };

  // Warmup grace period (<6s): never false-trigger GPU overload on encoder startup!
  const warmup = evaluateSessionHealth(
    {
      targetFps: 60,
      actualFps: 15,
      droppedFrames: 3,
      totalFrames: 60,
      pendingDiskQueueBytes: 0,
      diskWriteRateMBps: 10,
      isLive: false,
      uploadPacketLossPct: 0,
      uploadRttMs: 0,
      recordDurationSec: 4,
    },
    baseSettings
  );
  assert.equal(warmup.status, 'healthy');

  const healthy = evaluateSessionHealth(
    {
      targetFps: 120,
      actualFps: 119,
      droppedFrames: 1,
      totalFrames: 3600,
      pendingDiskQueueBytes: 1024 * 512,
      diskWriteRateMBps: 42,
      isLive: false,
      uploadPacketLossPct: 0,
      uploadRttMs: 25,
      recordDurationSec: 30,
    },
    baseSettings
  );
  assert.equal(healthy.status, 'healthy');
  assert.ok(healthy.score >= 95);
  assert.equal(healthy.autoTunePatch, null);

  const ssd = evaluateSessionHealth(
    {
      targetFps: 60,
      actualFps: 60,
      droppedFrames: 0,
      totalFrames: 1800,
      pendingDiskQueueBytes: 40 * 1024 * 1024,
      diskWriteRateMBps: 8,
      isLive: false,
      uploadPacketLossPct: 0,
      uploadRttMs: 0,
      recordDurationSec: 30,
    },
    baseSettings
  );
  assert.equal(ssd.status, 'ssd-bottleneck');
  assert.ok(ssd.autoTunePatch && (ssd.autoTunePatch.videoBitrateKbps ?? 99999) < baseSettings.videoBitrateKbps);

  const gpu = evaluateSessionHealth(
    {
      targetFps: 120,
      actualFps: 78,
      droppedFrames: 120,
      totalFrames: 1800,
      pendingDiskQueueBytes: 0,
      diskWriteRateMBps: 30,
      isLive: false,
      uploadPacketLossPct: 0,
      uploadRttMs: 0,
      recordDurationSec: 30,
    },
    baseSettings
  );
  assert.equal(gpu.status, 'gpu-overload');
  assert.equal(gpu.autoTunePatch?.zeroCopyCapture, true);
  assert.equal(gpu.autoTunePatch?.fps, 60);

  // 30 FPS game menu / VRR dip / static desktop VFR with 0 dropped frames & healthy encoderSpeed must NEVER false-trigger GPU overload!
  const vfrMenu = evaluateSessionHealth(
    {
      targetFps: 60,
      actualFps: 30,
      droppedFrames: 0,
      totalFrames: 1800,
      pendingDiskQueueBytes: 0,
      diskWriteRateMBps: 18,
      isLive: false,
      uploadPacketLossPct: 0,
      uploadRttMs: 0,
      recordDurationSec: 30,
      encoderSpeed: 1.0,
    },
    { ...baseSettings, fps: 60 }
  );
  assert.equal(vfrMenu.status, 'healthy');

  // Genuine hardware encoder lag (`encoderSpeed < 0.85x`) triggers gpu-overload even before droppedFrames accumulate
  const slowEncoder = evaluateSessionHealth(
    {
      targetFps: 60,
      actualFps: 42,
      droppedFrames: 0,
      totalFrames: 1800,
      pendingDiskQueueBytes: 0,
      diskWriteRateMBps: 18,
      isLive: false,
      uploadPacketLossPct: 0,
      uploadRttMs: 0,
      recordDurationSec: 30,
      encoderSpeed: 0.72,
    },
    { ...baseSettings, fps: 60 }
  );
  assert.equal(slowEncoder.status, 'gpu-overload');
});

test('resolveVocalChainConfig & summarizePerAppIsolation clamp DSP ranges and enforce DMCA defaults', () => {
  const broadcast = resolveVocalChainConfig('broadcast');
  assert.equal(broadcast.highPassHz, 90);
  assert.ok(broadcast.deEsserGainDb < 0);
  assert.equal(broadcast.aiVoiceIsolation, true);

  const clamped = resolveVocalChainConfig({
    preset: 'esports',
    highPassHz: 500,
    eqLowGainDb: 99,
    deEsserGainDb: 5,
  });
  assert.equal(clamped.highPassHz, 200);
  assert.equal(clamped.eqLowGainDb, 12);
  assert.equal(clamped.deEsserGainDb, 0);

  const summary = summarizePerAppIsolation(DEFAULT_APP_AUDIO_ROUTES);
  assert.equal(summary.totalApps, 4);
  assert.equal(summary.streamExcludedCount, 1); // Spotify excluded by default
  assert.equal(summary.isolatedStemsCount, 2); // Game + Discord
});

test('computeDiscordCompressionPlan keeps clips strictly under 10 MB and scales bitrate cleanly', () => {
  const shortClip = computeDiscordCompressionPlan(20, 1920, 1080);
  assert.equal(shortClip.fitsUnder10Mb, true);
  assert.ok(shortClip.estimatedOutputBytes < DISCORD_HARD_LIMIT_BYTES);
  assert.ok(shortClip.videoBitrateKbps > 2500);

  const longClip = computeDiscordCompressionPlan(120, 1920, 1080);
  assert.equal(longClip.fitsUnder10Mb, true);
  assert.ok(longClip.estimatedOutputBytes < DISCORD_HARD_LIMIT_BYTES);
  assert.ok(longClip.targetWidth <= 854);
  assert.equal(longClip.targetFps, 30);

  const outName = buildDiscordCompressFilename('Warzone_Clutch.mp4');
  assert.equal(outName, 'Warzone_Clutch_Discord10MB.mp4');

  const args = buildDiscordFfmpegArgs({
    inputPath: '/tmp/in.mp4',
    outputPath: '/tmp/out.mp4',
    plan: shortClip,
  });
  assert.ok(args.includes('libx264'));
  assert.ok(args.includes('+faststart'));
});

test('buildWordPopCaptionWindows & mergeUnifiedChatFeeds sync words and deduplicate multi-platform chat', () => {
  const windows = buildWordPopCaptionWindows('Insane clutch squad wipe let us go', 10, 17, 3);
  assert.equal(windows.length, 3);
  const active = findActiveWordPopWindow(windows, 11.2);
  assert.ok(active);
  assert.equal(active.window.words[active.activeWordIndex].text, 'clutch');

  const merged = mergeUnifiedChatFeeds([
    [
      { id: '1', platform: 'twitch', author: 'Ace', color: '#A855F7', text: 'GG!', timestampMs: 200 },
      { id: '2', platform: 'kick', author: 'Nova', color: '#53FC18', text: 'WHAT A SHOT', timestampMs: 100 },
    ],
    [
      { id: '1', platform: 'twitch', author: 'Ace', color: '#A855F7', text: 'GG!', timestampMs: 200 },
      { id: '3', platform: 'youtube', author: 'Kai', color: '#EF4444', text: 'Clip it!', timestampMs: 300 },
    ],
  ]);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].platform, 'kick');
  assert.equal(merged[2].platform, 'youtube');

  const hudLines = buildInGameChatHudLines(merged, 2);
  assert.equal(hudLines.length, 2);
  assert.equal(hudLines[0].tag, 'TW');
  assert.equal(hudLines[1].tag, 'YT');
});

test('buildNativeGpuCapturePlan supports 2K 60 FPS H.265 / HEVC 8-bit (.mp4) with official -tag:v hvc1 FourCC tag', () => {
  const sel = selectBestGpuCaptureEncoder(['h264_nvenc', 'hevc_nvenc'], 'hevc-8bit');
  assert.equal(sel.encoder, 'hevc_nvenc');
  assert.equal(sel.bitDepth, 8);

  const plan = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['hevc_nvenc', 'h264_nvenc'],
    preferredCodec: 'hevc-8bit',
    supportsDdagrab: true,
    containerMode: 'hybrid-mp4',
    fps: 60,
    width: 2560,
    height: 1440,
    bitrateKbps: 28000,
    cqLevel: 20,
    outputPath: 'D:\\Captures\\Gameplay_2K60.mp4',
    crashSafeFragmented: true,
  });

  assert.equal(plan.encoder, 'hevc_nvenc');
  assert.equal(plan.bitDepth, 8);
  assert.equal(plan.pixelFormat, 'nv12');
  const tagIdx = plan.ffmpegArgs.indexOf('-tag:v');
  assert.ok(tagIdx > 0, 'Expected -tag:v hvc1 flag for HEVC .mp4');
  assert.equal(plan.ffmpegArgs[tagIdx + 1], 'hvc1');
  assert.equal(plan.ffmpegArgs.includes('-filter_complex_threads'), false);
  assert.equal(plan.ffmpegArgs[plan.ffmpegArgs.indexOf('-surfaces') + 1], '12');
  assert.equal(plan.ffmpegArgs[plan.ffmpegArgs.indexOf('-forced-idr') + 1], '1');
  assert.equal(plan.ffmpegArgs.includes('-zerolatency'), false);

  const safeFallbackPlan = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['hevc_nvenc', 'h264_nvenc'],
    preferredCodec: 'hevc-8bit',
    supportsDdagrab: true,
    supportsDdagrabDupFrames: true,
    forceSafeCpuScale: false,
    minimalSafeEncoderFlags: true,
    fps: 60,
    width: 2560,
    height: 1440,
    bitrateKbps: 38000,
    cqLevel: 18,
    outputPath: 'D:\\Captures\\SafeFallback_2K60.mp4',
    crashSafeFragmented: true,
  });
  assert.equal(safeFallbackPlan.ffmpegArgs.includes('-surfaces'), false);
  assert.equal(safeFallbackPlan.ffmpegArgs.includes('-delay'), false);
  assert.ok(safeFallbackPlan.ffmpegArgs.includes('p3'));
  assert.ok(safeFallbackPlan.ffmpegArgs.includes('-cq'));
  assert.ok(safeFallbackPlan.ffmpegArgs.some((a) => a.includes('dup_frames=1')));
  assert.equal(safeFallbackPlan.ffmpegArgs.some((a) => a.includes('hwdownload')), false);

  const amfPlan = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['hevc_amf', 'h264_amf'],
    preferredCodec: 'hevc-8bit',
    supportsDdagrab: true,
    gameAudioPort: 49300,
    fps: 60,
    width: 2560,
    height: 1440,
    bitrateKbps: 28000,
    cqLevel: 20,
    outputPath: 'D:\\Captures\\AMF_2K60.mp4',
    crashSafeFragmented: true,
  });
  assert.equal(amfPlan.encoder, 'hevc_amf');
  assert.equal(amfPlan.ffmpegArgs[amfPlan.ffmpegArgs.indexOf('-quality') + 1], 'speed');
  assert.equal(amfPlan.ffmpegArgs[amfPlan.ffmpegArgs.indexOf('-aac_coder') + 1], 'fast');
  assert.equal(amfPlan.ffmpegArgs.includes('-filter_complex_threads'), false);

  const qsvPlan = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['hevc_qsv', 'h264_qsv'],
    preferredCodec: 'hevc-8bit',
    supportsDdagrab: true,
    fps: 60,
    width: 2560,
    height: 1440,
    bitrateKbps: 28000,
    cqLevel: 20,
    outputPath: 'D:\\Captures\\QSV_2K60.mp4',
    crashSafeFragmented: true,
  });
  assert.equal(qsvPlan.encoder, 'hevc_qsv');
  assert.equal(qsvPlan.ffmpegArgs.includes('-low_power'), false);
  assert.equal(qsvPlan.ffmpegArgs[qsvPlan.ffmpegArgs.indexOf('-async_depth') + 1], '2');
  assert.equal(qsvPlan.ffmpegArgs[qsvPlan.ffmpegArgs.indexOf('-bf') + 1], '0');
  assert.equal(qsvPlan.ffmpegArgs.includes('-global_quality'), false);

  const amfBalancedPlan = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['h264_amf'],
    preferredCodec: 'h264-8bit',
    supportsDdagrab: true,
    supportsDdagrabDupFrames: true,
    nvencProfile: 'balanced',
    fps: 60,
    width: 2560,
    height: 1440,
    bitrateKbps: 32000,
    cqLevel: 19,
    outputPath: 'D:\\Captures\\AMF_Balanced.mp4',
    crashSafeFragmented: true,
  });
  assert.equal(amfBalancedPlan.ffmpegArgs[amfBalancedPlan.ffmpegArgs.indexOf('-quality') + 1], 'balanced');
  assert.ok(amfBalancedPlan.ffmpegArgs.some((a) => a.includes('dup_frames=1')));

  const qsvBalancedPlan = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['h264_qsv'],
    preferredCodec: 'h264-8bit',
    supportsDdagrab: true,
    nvencProfile: 'balanced',
    fps: 60,
    width: 2560,
    height: 1440,
    bitrateKbps: 32000,
    cqLevel: 19,
    outputPath: 'D:\\Captures\\QSV_Balanced.mp4',
    crashSafeFragmented: true,
  });
  assert.equal(qsvBalancedPlan.ffmpegArgs[qsvBalancedPlan.ffmpegArgs.indexOf('-preset') + 1], 'medium');
  assert.equal(qsvBalancedPlan.ffmpegArgs[qsvBalancedPlan.ffmpegArgs.indexOf('-bf') + 1], '2');
});

