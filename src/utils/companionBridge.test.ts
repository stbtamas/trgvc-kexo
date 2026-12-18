import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudioAudioConstraints,
  computeCompositorFrameIntervalMs,
  computePreviewBackingSize,
  normalizeDetectedProcessToGame,
  STUDIO_AUDIO_BITRATE_BPS,
  STUDIO_AUDIO_SAMPLE_RATE,
} from './companionBridge';

test('normalizeDetectedProcessToGame maps Windows game executables and ignores browsers/system processes', () => {
  assert.equal(normalizeDetectedProcessToGame('Cyberpunk2077.exe'), 'Cyberpunk 2077');
  assert.equal(normalizeDetectedProcessToGame('cs2'), 'Counter-Strike 2');
  assert.equal(normalizeDetectedProcessToGame('VALORANT-Win64-Shipping.exe'), 'Valorant');
  assert.equal(normalizeDetectedProcessToGame('chrome.exe', 'YouTube'), null);
  assert.equal(normalizeDetectedProcessToGame('explorer.exe', 'Program Manager'), null);
});

test('computeCompositorFrameIntervalMs delivers 60fps during capture/recording and saves CPU when idle or modal open', () => {
  const liveInterval = computeCompositorFrameIntervalMs({
    targetFps: 60,
    isRecording: false,
    isLive: false,
    displayLive: true,
    cameraLive: false,
    hasAnimatedMotion: false,
    isDraggingOrTransitioning: false,
    lowOverheadPreview: false,
  });
  assert.ok(liveInterval <= 17);

  const idleInterval = computeCompositorFrameIntervalMs({
    targetFps: 60,
    isRecording: false,
    isLive: false,
    displayLive: false,
    cameraLive: false,
    hasAnimatedMotion: false,
    isDraggingOrTransitioning: false,
    lowOverheadPreview: false,
  });
  assert.ok(idleInterval >= 200);

  const modalInterval = computeCompositorFrameIntervalMs({
    targetFps: 60,
    isRecording: false,
    isLive: false,
    displayLive: true,
    cameraLive: false,
    hasAnimatedMotion: true,
    isDraggingOrTransitioning: false,
    lowOverheadPreview: false,
    modalOpen: true,
  });
  assert.ok(modalInterval >= 300);
});

test('computePreviewBackingSize scales down cleanly in Eco Preview mode', () => {
  assert.deepEqual(computePreviewBackingSize(false, false), { width: 1280, height: 720 });
  assert.deepEqual(computePreviewBackingSize(false, true), { width: 960, height: 540 });
  assert.deepEqual(computePreviewBackingSize(true, true), { width: 540, height: 960 });
});

test('buildStudioAudioConstraints produces crisp 48kHz stereo unprocessed constraints', () => {
  const desktop = buildStudioAudioConstraints('desktop');
  assert.equal(desktop.echoCancellation, false);
  assert.equal(desktop.autoGainControl, false);
  assert.equal(desktop.noiseSuppression, false);
  assert.equal(desktop.sampleRate, STUDIO_AUDIO_SAMPLE_RATE);
  assert.equal(STUDIO_AUDIO_BITRATE_BPS, 320_000);
});
