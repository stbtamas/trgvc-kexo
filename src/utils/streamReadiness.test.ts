import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateRecordingReadiness,
  evaluateSsdBenchmarkVerdict,
  evaluateStreamResilience,
  selectPreferredWindowsAudioDevice,
} from './streamReadiness';

test('evaluateRecordingReadiness reports ready when source, audio, SSD folder, and GPU optimization are active', () => {
  const ready = evaluateRecordingReadiness({
    displayLive: true,
    hasDesktopAudio: true,
    recordSystemAudio: true,
    recordMicAudio: false,
    micLive: false,
    captureMode: 'direct-game',
    isNativeDesktop: true,
    hasDiskFolderSelected: true,
    diskFolderLabel: 'E:\\FastSSD\\Clips',
    supportsWebCodecs: true,
    lowOverheadPreview: true,
  });

  assert.equal(ready.status, 'ready');
  assert.equal(ready.passCount, ready.totalCount);

  // Missing audio track on an active capture triggers action-needed with pick-source fix
  const silent = evaluateRecordingReadiness({
    displayLive: true,
    hasDesktopAudio: false,
    recordSystemAudio: true,
    recordMicAudio: false,
    micLive: false,
    captureMode: 'direct-game',
    isNativeDesktop: true,
    hasDiskFolderSelected: true,
    diskFolderLabel: 'E:\\FastSSD\\Clips',
    supportsWebCodecs: true,
    lowOverheadPreview: true,
  });
  assert.equal(silent.status, 'action-needed');
  const audioCheck = silent.checks.find((c) => c.id === 'game-audio');
  assert.equal(audioCheck?.status, 'fail');
  assert.equal(audioCheck?.fixAction, 'pick-source');
});

test('evaluateSsdBenchmarkVerdict classifies NVMe, SATA SSD, and slow drives accurately', () => {
  assert.equal(evaluateSsdBenchmarkVerdict(1250).tier, 'nvme-ultra');
  assert.equal(evaluateSsdBenchmarkVerdict(220).tier, 'ssd-pro');
  assert.equal(evaluateSsdBenchmarkVerdict(75).tier, 'sata-solid');
  assert.equal(evaluateSsdBenchmarkVerdict(18).tier, 'slow-drive');
});

test('evaluateStreamResilience recommends safe bitrate step-down under congestion', () => {
  const ok = evaluateStreamResilience({
    targetBitrateKbps: 12000,
    actualBitrateKbps: 11800,
    packetLossPct: 0,
    rttMs: 24,
    droppedFramesPct: 0,
  });
  assert.equal(ok.grade, 'excellent');
  assert.equal(ok.recommendedBitrateKbps, null);

  const congested = evaluateStreamResilience({
    targetBitrateKbps: 12000,
    actualBitrateKbps: 5200,
    packetLossPct: 6.2,
    rttMs: 210,
    droppedFramesPct: 4.5,
  });
  assert.equal(congested.grade, 'critical');
  assert.ok(congested.recommendedBitrateKbps && congested.recommendedBitrateKbps < 12000);
});

test('selectPreferredWindowsAudioDevice prefers loopback game audio devices over raw microphones', () => {
  const best = selectPreferredWindowsAudioDevice([
    'Microphone (HyperX QuadCast)',
    'Stereo Mix (Realtek(R) Audio)',
    'Webcam Mic',
  ]);
  assert.equal(best, 'Stereo Mix (Realtek(R) Audio)');

  const sonar = selectPreferredWindowsAudioDevice([
    'Headset Mic',
    'SteelSeries Sonar - Gaming',
  ]);
  assert.equal(sonar, 'SteelSeries Sonar - Gaming');
});
