import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRawDesktopAudioConstraints,
  computeNextAudioTimestampUs,
  evaluateEncodeBackpressure,
  parseFfmpegProgressBlock,
  resolveAuthoritativeHudFps,
  resolveAuthoritativeRecordingFps,
  resolveHudFpsTelemetry,
  shouldBypassWebAudioForGameTrack,
} from './captureStability';

test('buildRawDesktopAudioConstraints disables all WebRTC voice processing without rigid WASAPI constraints on native desktop', () => {
  const native = buildRawDesktopAudioConstraints(true);
  assert.equal(native.echoCancellation, false);
  assert.equal(native.noiseSuppression, false);
  assert.equal(native.autoGainControl, false);
  assert.equal(native.googEchoCancellation, false);
  assert.equal(native.googNoiseSuppression, false);
  assert.equal(native.googAutoGainControl, false);
  assert.equal(native.googHighpassFilter, false);
  // Must NOT set rigid sampleRate/channelCount on native Electron WASAPI loopback
  assert.equal(native.sampleRate, undefined);
  assert.equal(native.channelCount, undefined);

  const web = buildRawDesktopAudioConstraints(false);
  assert.equal(web.echoCancellation, false);
  assert.deepEqual(web.channelCount, { ideal: 2 });
  assert.deepEqual(web.sampleRate, { ideal: 48000 });
});

test('shouldBypassWebAudioForGameTrack enables bit-exact native game audio bypass when only clean game sound is recorded', () => {
  assert.equal(
    shouldBypassWebAudioForGameTrack({
      hasLiveDisplayAudioTrack: true,
      recordSystemAudio: true,
      micActive: false,
      recordMicAudio: false,
      desktopMuted: false,
      desktopVolumeDb: 0,
      desktopHasFilters: false,
      desktopSyncOffsetMs: 0,
      mediaChannelActive: false,
    }),
    true
  );

  // Must NOT bypass if mic is active or user enabled filters/volume adjustment
  assert.equal(
    shouldBypassWebAudioForGameTrack({
      hasLiveDisplayAudioTrack: true,
      recordSystemAudio: true,
      micActive: true,
      recordMicAudio: true,
      desktopMuted: false,
      desktopVolumeDb: 0,
      desktopHasFilters: false,
      desktopSyncOffsetMs: 0,
      mediaChannelActive: false,
    }),
    false
  );

  assert.equal(
    shouldBypassWebAudioForGameTrack({
      hasLiveDisplayAudioTrack: true,
      recordSystemAudio: true,
      micActive: false,
      recordMicAudio: false,
      desktopMuted: false,
      desktopVolumeDb: -6,
      desktopHasFilters: false,
      desktopSyncOffsetMs: 0,
      mediaChannelActive: false,
    }),
    false
  );
});

test('computeNextAudioTimestampUs produces exact gapless sample-accurate timestamps at 48kHz and 44.1kHz', () => {
  let state = { totalFramesEncoded: 0, sampleRate: 48000 };
  const r1 = computeNextAudioTimestampUs(state, 480, 48000);
  assert.equal(r1.timestampUs, 0);
  state = r1.nextState;

  const r2 = computeNextAudioTimestampUs(state, 480, 48000);
  assert.equal(r2.timestampUs, 10_000); // exact 10ms!
  state = r2.nextState;

  const r3 = computeNextAudioTimestampUs(state, 960, 48000);
  assert.equal(r3.timestampUs, 20_000);
  assert.equal(r3.nextState.totalFramesEncoded, 1920);
});

test('evaluateEncodeBackpressure absorbs transient GPU spikes and avoids cascading keyframe spirals', () => {
  // Queue depth 20 is absorbed cleanly without dropping
  const ok = evaluateEncodeBackpressure({ encodeQueueSize: 20, consecutiveDrops: 0 });
  assert.equal(ok.shouldDrop, false);
  assert.equal(ok.shouldForceKeyframeNext, false);

  // Single transient drop must NOT force a huge I-frame (prevents overload cascade!)
  const singleDrop = evaluateEncodeBackpressure({ encodeQueueSize: 26, consecutiveDrops: 0 });
  assert.equal(singleDrop.shouldDrop, true);
  assert.equal(singleDrop.shouldForceKeyframeNext, false);
  assert.equal(singleDrop.nextConsecutiveDrops, 1);

  // Sustained burst (>=12 consecutive drops) triggers a clean recovery keyframe
  const burst = evaluateEncodeBackpressure({ encodeQueueSize: 28, consecutiveDrops: 11 });
  assert.equal(burst.shouldDrop, true);
  assert.equal(burst.shouldForceKeyframeNext, true);
});

test('parseFfmpegProgressBlock parses live FFmpeg -progress pipe:1 telemetry accurately', () => {
  const initial = {
    fps: 0,
    frames: 0,
    droppedFrames: 0,
    totalBytes: 0,
    speed: 0,
    bitrateKbps: 0,
    outTimeMs: 0,
  };
  const parsed = parseFfmpegProgressBlock(
    [
      'frame=360',
      'fps=59.94',
      'bitrate=28450.2kbits/s',
      'total_size=21540096',
      'out_time_us=6000000',
      'drop_frames=0',
      'speed=1.00x',
      'progress=continue',
    ].join('\n'),
    initial
  );
  assert.equal(parsed.fps, 60);
  assert.equal(parsed.frames, 360);
  assert.equal(parsed.droppedFrames, 0);
  assert.equal(parsed.totalBytes, 21540096);
  assert.equal(parsed.speed, 1);
  assert.equal(parsed.bitrateKbps, 28450);
  assert.equal(parsed.outTimeMs, 6000);
});

test('resolveAuthoritativeRecordingFps never reports 4 FPS throttled preview canvas as encoder overload', () => {
  // Preview throttled to 4 FPS while Native FFmpeg reports 60 FPS -> returns 60 FPS!
  assert.equal(
    resolveAuthoritativeRecordingFps({
      isRecording: true,
      targetFps: 60,
      webCodecsEncodedFps: 0,
      nativeFfmpegFps: 60,
      previewCanvasFps: 4,
      isDirectOrNativeCapture: true,
      recordDurationSec: 20,
    }),
    60
  );

  // Preview paused behind fullscreen game during WebCodecs warmup -> returns target 60 FPS, NOT 4 FPS!
  assert.equal(
    resolveAuthoritativeRecordingFps({
      isRecording: true,
      targetFps: 60,
      webCodecsEncodedFps: 0,
      nativeFfmpegFps: 0,
      previewCanvasFps: 4,
      isDirectOrNativeCapture: true,
      recordDurationSec: 1,
    }),
    60
  );

  // Real WebCodecs drop to 42 FPS IS reported honestly!
  assert.equal(
    resolveAuthoritativeRecordingFps({
      isRecording: true,
      targetFps: 60,
      webCodecsEncodedFps: 42,
      nativeFfmpegFps: 0,
      previewCanvasFps: 4,
      isDirectOrNativeCapture: true,
      recordDurationSec: 15,
    }),
    42
  );
});

test('resolveAuthoritativeHudFps reports real capture/encoder FPS across recording, preview, live, and idle states', () => {
  // Recording via Native FFmpeg at 60 FPS while background preview canvas is 2 FPS -> HUD shows 60 FPS
  assert.equal(
    resolveAuthoritativeHudFps({
      isRecording: true,
      isLive: false,
      targetFps: 60,
      webCodecsEncodedFps: 0,
      nativeFfmpegFps: 60,
      liveCaptureStreamFps: 0,
      previewCanvasFps: 2,
      isDirectOrNativeCapture: true,
      hasLiveVideoSource: false,
      recordDurationSec: 10,
    }),
    60
  );

  // Previewing captured game before pressing Record: incoming stream is 144 FPS -> HUD shows real 144 FPS!
  assert.equal(
    resolveAuthoritativeHudFps({
      isRecording: false,
      isLive: false,
      targetFps: 60,
      webCodecsEncodedFps: 0,
      nativeFfmpegFps: 0,
      liveCaptureStreamFps: 144,
      previewCanvasFps: 30,
      isDirectOrNativeCapture: false,
      hasLiveVideoSource: true,
      recordDurationSec: 0,
    }),
    144
  );

  // Idle Studio with no capture active -> HUD shows configured targetFps (60) instead of 4 FPS power-save redraw
  assert.equal(
    resolveAuthoritativeHudFps({
      isRecording: false,
      isLive: false,
      targetFps: 60,
      webCodecsEncodedFps: 0,
      nativeFfmpegFps: 0,
      liveCaptureStreamFps: 0,
      previewCanvasFps: 4,
      isDirectOrNativeCapture: false,
      hasLiveVideoSource: false,
      recordDurationSec: 0,
    }),
    60
  );
});

test('resolveHudFpsTelemetry distinguishes real uncapped In-Game FPS, dual Game+Rec FPS, and idle REC READY', () => {
  // 1. Idle with NO active game capture: marks isLiveMeasured=false and shows "60 REC READY"
  const idleNoStream = resolveHudFpsTelemetry({
    isRecording: false,
    isLive: false,
    targetFps: 60,
    webCodecsEncodedFps: 0,
    nativeFfmpegFps: 0,
    liveCaptureStreamFps: 0,
    previewCanvasFps: 4,
    isDirectOrNativeCapture: false,
    hasLiveVideoSource: false,
    recordDurationSec: 0,
  });
  assert.equal(idleNoStream.isLiveMeasured, false);
  assert.equal(idleNoStream.gameFps, null);
  assert.equal(idleNoStream.badgeLabel, '60 REC READY');
  assert.equal(idleNoStream.statusTone, 'idle');

  // 2. Gaming at 144 FPS before pressing Record: shows real 144 GAME FPS + 6.9 ms frame time!
  const inGame144 = resolveHudFpsTelemetry({
    isRecording: false,
    isLive: false,
    targetFps: 60,
    webCodecsEncodedFps: 0,
    nativeFfmpegFps: 0,
    liveCaptureStreamFps: 144,
    previewCanvasFps: 30,
    isDirectOrNativeCapture: false,
    hasLiveVideoSource: true,
    recordDurationSec: 0,
  });
  assert.equal(inGame144.isLiveMeasured, true);
  assert.equal(inGame144.displayFps, 144);
  assert.equal(inGame144.gameFps, 144);
  assert.equal(inGame144.frameTimeMs, 6.9);
  assert.equal(inGame144.badgeLabel, '144 GAME FPS');

  // 3. Gaming at 165 FPS while recording 60 FPS: displays BOTH 165 GAME and 60 REC!
  const recDual = resolveHudFpsTelemetry({
    isRecording: true,
    isLive: false,
    targetFps: 60,
    webCodecsEncodedFps: 60,
    webCodecsSourceFps: 165,
    nativeFfmpegFps: 0,
    liveCaptureStreamFps: 165,
    previewCanvasFps: 4,
    isDirectOrNativeCapture: true,
    hasLiveVideoSource: true,
    recordDurationSec: 25,
  });
  assert.equal(recDual.isLiveMeasured, true);
  assert.equal(recDual.displayFps, 165);
  assert.equal(recDual.gameFps, 165);
  assert.equal(recDual.recFps, 60);
  assert.equal(recDual.badgeLabel, '165 GAME · 60 REC');
  assert.equal(recDual.statusTone, 'healthy');

  // 4. Native GPU FFmpeg recording dip to 44 FPS during heavy scene: explicitly labeled 44 REC FPS
  const recDip = resolveHudFpsTelemetry({
    isRecording: true,
    isLive: false,
    targetFps: 60,
    webCodecsEncodedFps: 0,
    nativeFfmpegFps: 44,
    liveCaptureStreamFps: 0,
    previewCanvasFps: 0,
    isDirectOrNativeCapture: true,
    hasLiveVideoSource: false,
    recordDurationSec: 18,
  });
  assert.equal(recDip.isLiveMeasured, true);
  assert.equal(recDip.displayFps, 44);
  assert.equal(recDip.recFps, 44);
  assert.equal(recDip.badgeLabel, '44 REC FPS');
  assert.equal(recDip.statusTone, 'warn');
});

