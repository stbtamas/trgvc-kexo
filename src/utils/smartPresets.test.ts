import test from 'node:test';
import assert from 'node:assert/strict';
import { HostHardwareSnapshot } from './hardwareOptimizer';
import {
  buildHardwareSmartPresets,
  computeRemainingRecordingTimeLabel,
  recommendPresetFromPcTest,
  resolveActiveSimplePresetId,
} from './smartPresets';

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

const MAINSTREAM_HW: HostHardwareSnapshot = {
  cpuThreads: 8,
  memoryGb: 16,
  gpuRenderer: 'NVIDIA GeForce RTX 3060',
  gpuVendor: 'nvidia',
  detectedEncoder: 'nvenc',
  encoderLabel: 'NVIDIA NVENC',
  screenWidth: 1920,
  screenHeight: 1080,
  devicePixelRatio: 1,
  supportsWebCodecs: true,
  supportsAv1: false,
  supportsVp9: true,
  supportsHevc: true,
  tier: 'balanced',
  readinessScore: 82,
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

test('buildHardwareSmartPresets builds 3 simple presets (Low PC, Balanced, Max Quality) and marks PC Test winner', () => {
  const presets = buildHardwareSmartPresets({
    hw: FLAGSHIP_HW,
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 1800,
  });

  assert.equal(presets.length, 3);
  assert.equal(presets[0].id, 'preset-low-pc');
  assert.equal(presets[0].name, 'Low PC');
  assert.equal(presets[0].recordingPreset.settings.format, 'h264-mp4');

  assert.equal(presets[1].id, 'preset-balanced');
  assert.equal(presets[1].name, 'Balanced');
  assert.equal(presets[1].fps, 60);
  assert.equal(presets[1].recordingPreset.settings.resolution, '2560x1440');
  assert.equal(presets[1].recordingPreset.settings.format, 'h264-mp4');
  assert.equal(presets[1].recordingPreset.settings.nativeGpuCaptureCodec, 'h264-8bit');
  assert.equal(presets[1].recordingPreset.settings.recordingContainerMode, 'hybrid-mp4');
  assert.equal(presets[1].recordingPreset.settings.recordingCaptureMode, 'native-gpu-ffmpeg');
  assert.equal(presets[1].recordingPreset.settings.nvencProfile, 'balanced');
  assert.equal(presets[1].recordingPreset.settings.cqLevel, 18);

  assert.equal(presets[2].id, 'preset-max-quality');
  assert.equal(presets[2].name, 'Max Quality');
  assert.equal(presets[2].recordingPreset.settings.nvencProfile, 'balanced');
  assert.equal(presets[2].recordingPreset.settings.cqLevel, 16);
  assert.equal(presets[2].recommended, true);

  // Hybrid Intel UHD WebGL + discrete NVIDIA NVENC encoders + 150% DPI scaling (1280 * 1.5 = 1920)
  // MUST select NVENC at full 1080p60/1440p60 — never Intel QuickSync 720p!
  const hybridPresets = buildHardwareSmartPresets({
    hw: {
      ...ENTRY_HW,
      cpuThreads: 12,
      screenWidth: 1280,
      screenHeight: 720,
      devicePixelRatio: 1.5,
    },
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 900,
  });
  assert.equal(hybridPresets[1].recordingPreset.settings.hardwareEncoder, 'nvenc');
  assert.equal(hybridPresets[1].recordingPreset.settings.resolution, '1920x1080');
  assert.ok((hybridPresets[1].recordingPreset.settings.videoBitrateKbps || 0) >= 30000);
});

test('recommendPresetFromPcTest recommends Low PC for entry rigs, Balanced for mainstream, and Max Quality for flagship', () => {
  const lowRec = recommendPresetFromPcTest({
    hw: ENTRY_HW,
    isNativeDesktop: false,
    ffmpegAvailable: false,
    gpuEncoders: [],
    ssdWriteMBps: 75,
  });
  assert.equal(lowRec.recommendedId, 'preset-low-pc');
  assert.equal(lowRec.recommendedName, 'Low PC');

  const balRec = recommendPresetFromPcTest({
    hw: MAINSTREAM_HW,
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 500,
  });
  assert.equal(balRec.recommendedId, 'preset-balanced');
  assert.equal(balRec.recommendedName, 'Balanced');

  const maxRec = recommendPresetFromPcTest({
    hw: FLAGSHIP_HW,
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 2400,
  });
  assert.equal(maxRec.recommendedId, 'preset-max-quality');
  assert.equal(maxRec.recommendedName, 'Max Quality');
});

test('buildHardwareSmartPresets scales safely down for entry hardware and 16:10 displays while keeping 60 FPS across all 3 gaming presets', () => {
  const presets = buildHardwareSmartPresets({
    hw: { ...ENTRY_HW, screenWidth: 1440, screenHeight: 900 },
    isNativeDesktop: false,
    ffmpegAvailable: false,
    gpuEncoders: [],
    ssdWriteMBps: 75,
  });

  assert.equal(presets[0].recommended, true);
  assert.equal(presets[0].recordingPreset.settings.resolution, '1280x720');
  assert.equal(presets[0].fps, 60);
  assert.equal(presets[1].recordingPreset.settings.recordingCaptureMode, 'direct-game');
  assert.equal(presets[1].recordingPreset.settings.resolution, '1920x1080');
  assert.equal(presets[1].fps, 60);
  assert.equal(presets[2].recordingPreset.settings.resolution, '1920x1080');
  assert.equal(presets[2].fps, 60);
  assert.ok((presets[2].recordingPreset.settings.videoBitrateKbps || 0) <= 24000);
});

test('resolveActiveSimplePresetId maps current and legacy preset IDs cleanly onto the 4 simple cards', () => {
  assert.equal(resolveActiveSimplePresetId('preset-low-pc'), 'preset-low-pc');
  assert.equal(resolveActiveSimplePresetId('smart-compact'), 'preset-low-pc');
  assert.equal(resolveActiveSimplePresetId('preset-balanced'), 'preset-balanced');
  assert.equal(resolveActiveSimplePresetId('preset-1440p-balanced'), 'preset-balanced');
  assert.equal(resolveActiveSimplePresetId('smart-optimal'), 'preset-balanced');
  assert.equal(resolveActiveSimplePresetId('preset-max-quality'), 'preset-max-quality');
  assert.equal(resolveActiveSimplePresetId('smart-quality'), 'preset-max-quality');
  assert.equal(resolveActiveSimplePresetId('custom'), 'custom');
  assert.equal(resolveActiveSimplePresetId('my-saved-custom-id'), 'custom');
});

test('computeRemainingRecordingTimeLabel formats SSD remaining recording hours and safety floor accurately', () => {
  assert.equal(computeRemainingRecordingTimeLabel(null, 150), null);
  assert.equal(computeRemainingRecordingTimeLabel(10 * 1024 * 1024 * 1024, 0), null);
  // Below or at 300 MB reserve -> <1m left
  assert.equal(computeRemainingRecordingTimeLabel(250 * 1024 * 1024, 150), '<1m left');
  // 5.3 GB total -> 5.0 GB usable @ 128 MB/min -> 40m
  assert.equal(
    computeRemainingRecordingTimeLabel(Math.round(5.3 * 1024 * 1024 * 1024), 128),
    '~40m left'
  );
  // 100.3 GB total -> 100 GB usable @ 256 MB/min -> 400m -> 6h 40m
  assert.equal(
    computeRemainingRecordingTimeLabel(Math.round(100.3 * 1024 * 1024 * 1024), 256),
    '~6h 40m left'
  );
});
