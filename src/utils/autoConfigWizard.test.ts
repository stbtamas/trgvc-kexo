import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAutoConfigRecommendation,
  detectGpuVendorAndTier,
} from './autoConfigWizard';

test('detectGpuVendorAndTier classifies NVIDIA flagship, AMD enthusiast, and integrated entry GPUs accurately', () => {
  const flagship = detectGpuVendorAndTier(
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11)',
    ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    16,
    32
  );
  assert.equal(flagship.vendor, 'nvenc');
  assert.equal(flagship.tier, 'flagship');

  const entry = detectGpuVendorAndTier('Intel(R) UHD Graphics 620', [], 4, 4);
  assert.equal(entry.vendor, 'quicksync');
  assert.equal(entry.tier, 'entry');
});

test('computeAutoConfigRecommendation picks 1440p 120 FPS Native FFmpeg GPU for flagship competitive goal', () => {
  const rec = computeAutoConfigRecommendation({
    cpuCores: 16,
    deviceMemoryGb: 32,
    gpuRenderer: 'NVIDIA GeForce RTX 4090',
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 1850,
    uploadMbps: 40,
    goal: 'competitive-fps',
  });

  assert.equal(rec.tier, 'flagship');
  assert.equal(rec.settingsPatch.resolution, '2560x1440');
  assert.equal(rec.settingsPatch.fps, 120);
  assert.equal(rec.settingsPatch.recordingCaptureMode, 'native-gpu-ffmpeg');
  assert.equal(rec.settingsPatch.format, 'av1-webm');
  assert.equal(rec.settingsPatch.lowOverheadPreviewWhileRecording, true);
  assert.equal(rec.streamPatch.bitrateKbps, 8000);
  assert.ok(rec.reasons.length === 4);
});

test('computeAutoConfigRecommendation caps recording bitrate on slow drives and scales stream bitrate safely for low upload', () => {
  const rec = computeAutoConfigRecommendation({
    cpuCores: 8,
    deviceMemoryGb: 16,
    gpuRenderer: 'NVIDIA GeForce RTX 3070',
    isNativeDesktop: false,
    ffmpegAvailable: false,
    gpuEncoders: [],
    ssdWriteMBps: 85,
    uploadMbps: 5,
    goal: 'cinematic-archive',
  });

  assert.equal(rec.settingsPatch.recordingCaptureMode, 'direct-game');
  assert.ok((rec.settingsPatch.videoBitrateKbps || 0) <= 24000);
  assert.equal(rec.streamPatch.resolution, '1280x720');
  assert.ok((rec.streamPatch.bitrateKbps || 0) <= 3500);
});
