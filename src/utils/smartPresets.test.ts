import test from 'node:test';
import assert from 'node:assert/strict';
import { HostHardwareSnapshot } from './hardwareOptimizer';
import { buildHardwareSmartPresets } from './smartPresets';

const FLAGSHIP_HW: HostHardwareSnapshot = {
  cpuThreads: 16,
  memoryGb: 32,
  gpuRenderer: 'NVIDIA GeForce RTX 4080',
  gpuVendor: 'nvidia',
  detectedEncoder: 'nvenc',
  encoderLabel: 'NVIDIA NVENC',
  screenWidth: 2560,
  screenHeight: 1440,
  devicePixelRatio: 1,
  supportsWebCodecs: true,
  supportsAv1: true,
  supportsVp9: true,
  supportsHevc: true,
  tier: 'flagship',
  readinessScore: 98,
};

const ENTRY_HW: HostHardwareSnapshot = {
  cpuThreads: 4,
  memoryGb: 8,
  gpuRenderer: 'Intel(R) UHD Graphics 620',
  gpuVendor: 'intel',
  detectedEncoder: 'quicksync',
  encoderLabel: 'Intel QuickSync',
  screenWidth: 1920,
  screenHeight: 1080,
  devicePixelRatio: 1,
  supportsWebCodecs: true,
  supportsAv1: false,
  supportsVp9: true,
  supportsHevc: false,
  tier: 'ultralight',
  readinessScore: 54,
};

test('buildHardwareSmartPresets builds 4 hardware-tailored presets with Optimal recommended first', () => {
  const presets = buildHardwareSmartPresets({
    hw: FLAGSHIP_HW,
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 1800,
  });

  assert.equal(presets.length, 4);
  assert.equal(presets[0].id, 'smart-optimal');
  assert.equal(presets[0].recommended, true);
  assert.equal(presets[0].fps, 60);
  assert.equal(presets[0].recordingPreset.settings.resolution, '2560x1440');
  assert.equal(presets[0].recordingPreset.settings.fps, 60);
  assert.equal(presets[0].recordingPreset.settings.format, 'hevc-mp4');
  assert.equal(presets[0].recordingPreset.settings.nativeGpuCaptureCodec, 'hevc-8bit');
  assert.equal(presets[0].recordingPreset.settings.recordingContainerMode, 'hybrid-mp4');
  assert.equal(presets[0].recordingPreset.settings.recordingCaptureMode, 'native-gpu-ffmpeg');
  assert.equal(presets[0].recordingPreset.settings.nvencProfile, 'safe-gaming');
  assert.equal(presets[0].recordingPreset.settings.autoPausePreviewWhileGaming, true);
  assert.equal(presets[0].recordingPreset.settings.downscaleFilter, 'bilinear');
  assert.equal(presets[0].recordingPreset.settings.cqLevel, 20);
  assert.equal(presets[1].id, 'smart-competitive');
  assert.equal(presets[1].fps, 60);
  assert.equal(presets[1].recordingPreset.settings.fps, 60);
  assert.equal(presets[1].recordingPreset.settings.format, 'hevc-mp4');
  assert.equal(presets[2].id, 'smart-quality');
  assert.equal(presets[2].fps, 60);
  assert.equal(presets[2].recordingPreset.settings.format, 'hevc-mp4');
  assert.equal(presets[2].recordingPreset.settings.nativeGpuCaptureCodec, 'hevc-8bit');
  assert.equal(presets[3].id, 'smart-compact');
  assert.equal(presets[3].fps, 60);
  assert.equal(presets[3].recordingPreset.settings.format, 'h264-mp4');
});

test('buildHardwareSmartPresets scales safely down for entry hardware and slow disks', () => {
  const presets = buildHardwareSmartPresets({
    hw: ENTRY_HW,
    isNativeDesktop: false,
    ffmpegAvailable: false,
    gpuEncoders: [],
    ssdWriteMBps: 75,
  });

  assert.equal(presets[0].recordingPreset.settings.resolution, '1280x720');
  assert.equal(presets[0].recordingPreset.settings.recordingCaptureMode, 'direct-game');
  assert.equal(presets[1].fps, 60);
  // Quality archive should not upscale past 1080p display
  assert.equal(presets[2].recordingPreset.settings.resolution, '1920x1080');
  assert.ok((presets[2].recordingPreset.settings.videoBitrateKbps || 0) <= 24000);
});
