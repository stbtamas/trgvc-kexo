import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignEncoderDimensions,
  buildHardenedMediaRecorderFallback,
  buildNativeRecordingPlaybackUrl,
  buildVideoEncoderCodecCandidates,
  computePreviewThrottleIntervalMs,
  computeProVideoBitrateBps,
  shouldUseDirectDisplayPassthrough,
} from './recordingPipeline';

test('computeProVideoBitrateBps enforces crisp OBS-grade bitrate floors for 1080p, 1440p, and 4K gameplay', () => {
  // 1440p60 H.264 balanced should be >= 30 Mbps even if a low stale slider (12 Mbps) is passed
  const qhd60H264 = computeProVideoBitrateBps({
    width: 2560,
    height: 1440,
    fps: 60,
    requestedBitrateKbps: 12000,
    formatId: 'h264-mp4',
    storagePreset: 'balanced',
  });
  assert.ok(qhd60H264 >= 30_000_000, `Expected >=30Mbps for 1440p60 H.264, got ${qhd60H264}`);

  // 1440p120 scales up significantly for smooth high-refresh motion
  const qhd120H264 = computeProVideoBitrateBps({
    width: 2560,
    height: 1440,
    fps: 120,
    requestedBitrateKbps: 20000,
    formatId: 'h264-mp4',
    storagePreset: 'balanced',
  });
  assert.ok(qhd120H264 > qhd60H264 * 1.35);

  // Higher user slider value is always respected up to 120 Mbps cap
  const customHigh = computeProVideoBitrateBps({
    width: 2560,
    height: 1440,
    fps: 60,
    requestedBitrateKbps: 65000,
    formatId: 'h264-mp4',
    storagePreset: 'balanced',
  });
  assert.equal(customHigh, 65_000_000);

  // 4K60 archive stays well above 48 Mbps and <= 120 Mbps
  const uhd60 = computeProVideoBitrateBps({
    width: 3840,
    height: 2160,
    fps: 60,
    requestedBitrateKbps: 24000,
    formatId: 'h264-mp4',
    storagePreset: 'archive-quality',
  });
  assert.ok(uhd60 >= 55_000_000 && uhd60 <= 120_000_000);
});

test('buildVideoEncoderCodecCandidates prioritizes GPU hardware profiles matching selected format', () => {
  const h264 = buildVideoEncoderCodecCandidates('h264-mp4', 2560, 1440, 60);
  assert.equal(h264[0].muxerCodec, 'avc');
  assert.equal(h264[0].hardwareAcceleration, 'prefer-hardware');
  assert.ok(h264[0].codec.startsWith('avc1.64'));

  const hevc = buildVideoEncoderCodecCandidates('hevc-mp4', 3840, 2160, 60);
  assert.equal(hevc[0].muxerCodec, 'hevc');
  assert.ok(hevc.some((c) => c.muxerCodec === 'avc')); // always includes universal H.264 fallback

  const av1 = buildVideoEncoderCodecCandidates('av1-webm', 2560, 1440, 60);
  assert.equal(av1[0].muxerCodec, 'av1');
  assert.ok(av1.some((c) => c.muxerCodec === 'avc'));
});

test('shouldUseDirectDisplayPassthrough respects direct-game vs scene-compositor modes', () => {
  const base = {
    displayLive: true,
    zeroCopyCapture: true,
    privacyShieldActive: false,
    cameraLive: false,
    secondaryCameraLive: false,
    guestLive: false,
    hasVisibleOverlaySources: false,
    hasActiveWidgetsOrCaptions: false,
    hasActiveAlertsOrReplay: false,
    isVerticalOutput: false,
  };
  assert.equal(shouldUseDirectDisplayPassthrough(base), true);
  assert.equal(shouldUseDirectDisplayPassthrough({ ...base, cameraLive: true }), false);
  assert.equal(shouldUseDirectDisplayPassthrough({ ...base, hasVisibleOverlaySources: true }), false);
  assert.equal(shouldUseDirectDisplayPassthrough({ ...base, zeroCopyCapture: false }), false);
  assert.equal(shouldUseDirectDisplayPassthrough({ ...base, privacyShieldActive: true }), false);
  assert.equal(shouldUseDirectDisplayPassthrough({ ...base, isVerticalOutput: true }), false);

  // Direct Game Capture stays zero-copy even when default Studio demo overlays/widgets exist
  assert.equal(
    shouldUseDirectDisplayPassthrough({
      ...base,
      recordingCaptureMode: 'direct-game',
      hasVisibleOverlaySources: true,
      hasActiveWidgetsOrCaptions: true,
    }),
    true
  );

  // Studio Scene mode always routes through the 2D compositor
  assert.equal(
    shouldUseDirectDisplayPassthrough({
      ...base,
      recordingCaptureMode: 'scene-compositor',
    }),
    false
  );

  // native-gpu-ffmpeg browser fallback stays zero-copy when no live camera/widgets/alerts are active
  assert.equal(
    shouldUseDirectDisplayPassthrough({
      ...base,
      recordingCaptureMode: 'native-gpu-ffmpeg',
      hasVisibleOverlaySources: true,
    }),
    true
  );
});

test('computePreviewThrottleIntervalMs throttles hidden/background preview to save game GPU/CPU FPS', () => {
  // Recording in Direct Passthrough with low-overhead enabled -> 4 FPS (250ms) when visible
  assert.equal(
    computePreviewThrottleIntervalMs({
      isRecording: true,
      isDirectPassthrough: true,
      isNativeGpuCapture: false,
      isLive: false,
      lowOverheadPreview: true,
      isWindowHidden: false,
      targetFps: 60,
    }),
    250
  );

  // Window behind fullscreen game -> 1 FPS (1000ms)
  assert.equal(
    computePreviewThrottleIntervalMs({
      isRecording: true,
      isDirectPassthrough: true,
      isNativeGpuCapture: false,
      isLive: false,
      lowOverheadPreview: true,
      isWindowHidden: true,
      targetFps: 60,
    }),
    1000
  );

  // Native FFmpeg GPU capture -> 4 FPS (250ms) visible, 1 FPS (1000ms) hidden
  assert.equal(
    computePreviewThrottleIntervalMs({
      isRecording: true,
      isDirectPassthrough: false,
      isNativeGpuCapture: true,
      isLive: false,
      lowOverheadPreview: true,
      isWindowHidden: false,
      targetFps: 60,
    }),
    250
  );

  // Scene compositor recording or livestreaming feeds the encoder -> must stay full 60 FPS (16ms)
  assert.equal(
    computePreviewThrottleIntervalMs({
      isRecording: true,
      isDirectPassthrough: false,
      isNativeGpuCapture: false,
      isLive: false,
      lowOverheadPreview: true,
      isWindowHidden: true,
      targetFps: 60,
    }),
    16
  );
});

test('buildHardenedMediaRecorderFallback avoids glitchy fMP4 when WebM H.264 is supported and enforces 2s keyframes', () => {
  const fallback = buildHardenedMediaRecorderFallback(
    'h264-mp4',
    32_000_000,
    320_000,
    (m) => m === 'video/webm;codecs=h264,opus' || m === 'video/mp4;codecs=avc1.640033,mp4a.40.2'
  );
  assert.equal(fallback.mimeType, 'video/webm;codecs=h264,opus');
  assert.equal(fallback.extension, 'webm');
  assert.equal(fallback.videoKeyFrameIntervalDuration, 2000);
  assert.equal(fallback.videoBitsPerSecond, 32_000_000);
});

test('alignEncoderDimensions and buildNativeRecordingPlaybackUrl produce clean valid outputs', () => {
  assert.deepEqual(alignEncoderDimensions(2561, 1441), { width: 2560, height: 1440 });
  assert.equal(
    buildNativeRecordingPlaybackUrl('http://localhost:51234/', 'D:\\Warzone\\clip 1.mp4'),
    'http://localhost:51234/api/recording-file?path=D%3A%5CWarzone%5Cclip%201.mp4'
  );
});
