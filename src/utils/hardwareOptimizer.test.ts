import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS } from '../data/defaultStudio';
import {
  classifyGpuEncoder,
  computeHardwareTier,
  computeOptimizationProfile,
  computePerformanceBudget,
  HostHardwareSnapshot,
} from './hardwareOptimizer';

const MOCK_RTX_HW: HostHardwareSnapshot = {
  gpuRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11)',
  gpuVendor: 'NVIDIA Corporation',
  cpuThreads: 16,
  memoryGb: 32,
  screenWidth: 2560,
  screenHeight: 1440,
  devicePixelRatio: 1,
  supportsWebCodecs: true,
  supportsAv1: true,
  supportsHevc: true,
  supportsVp9: true,
  detectedEncoder: 'nvenc',
  encoderLabel: 'NVIDIA NVENC (Dual AV1 / HEVC)',
  tier: 'flagship',
  readinessScore: 100,
};

test('classifyGpuEncoder identifies NVENC, Apple VideoToolbox, AMD AMF, and Intel QSV', () => {
  assert.equal(classifyGpuEncoder('NVIDIA GeForce RTX 4090').encoder, 'nvenc');
  assert.equal(classifyGpuEncoder('Apple M3 Max').encoder, 'videotoolbox');
  assert.equal(classifyGpuEncoder('AMD Radeon RX 7900 XTX').encoder, 'amf');
  assert.equal(classifyGpuEncoder('Intel Arc A770').encoder, 'quicksync');
});

test('computeHardwareTier grades flagship vs ultralight systems accurately', () => {
  const high = computeHardwareTier(16, 32, 45, true);
  const low = computeHardwareTier(4, 4, 14, false);
  assert.equal(high.tier, 'flagship');
  assert.equal(low.tier, 'ultralight');
  assert.ok(high.readinessScore > low.readinessScore);
});

test('computeOptimizationProfile returns safe 60 FPS tailored patches for every goal', () => {
  const ultra2k = computeOptimizationProfile(MOCK_RTX_HW, 'ultra-2k');
  assert.equal(ultra2k.settingsPatch.resolution, '2560x1440');
  assert.equal(ultra2k.settingsPatch.fps, 60);
  assert.equal(ultra2k.settingsPatch.format, 'hevc-mp4');
  assert.equal(ultra2k.settingsPatch.cqLevel, 18);
  assert.equal(ultra2k.settingsPatch.downscaleFilter, 'bicubic');

  const esports = computeOptimizationProfile(MOCK_RTX_HW, 'esports-max-fps');
  assert.equal(esports.settingsPatch.fps, 60);
  assert.equal(esports.settingsPatch.resolution, '2560x1440');
  assert.equal(esports.settingsPatch.hardwareEncoder, 'nvenc');

  const cinematic = computeOptimizationProfile(MOCK_RTX_HW, 'cinematic-4k');
  assert.equal(cinematic.settingsPatch.resolution, '3840x2160');
  assert.equal(cinematic.settingsPatch.format, 'av1-webm');

  const vertical = computeOptimizationProfile(MOCK_RTX_HW, 'vertical-creator');
  assert.equal(vertical.settingsPatch.resolution, '2160x3840');
});

test('computePerformanceBudget flags 8K120 as heavier than 1080p60', () => {
  const light = computePerformanceBudget(DEFAULT_SETTINGS, MOCK_RTX_HW);
  const heavy = computePerformanceBudget(
    { ...DEFAULT_SETTINGS, resolution: '7680x4320', fps: 120 },
    { ...MOCK_RTX_HW, tier: 'ultralight' }
  );
  assert.equal(light.riskLevel, 'optimal');
  assert.equal(heavy.riskLevel, 'heavy');
  assert.ok(heavy.estimatedGpuPct > light.estimatedGpuPct);
});
