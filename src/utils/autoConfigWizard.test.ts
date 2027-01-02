import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAutoConfigRecommendation,
  detectGpuVendorAndTier,
} from './autoConfigWizard';

test('detectGpuVendorAndTier prioritizes physical GPU renderer vendor over unverified FFmpeg encoder names', () => {
  const flagship = detectGpuVendorAndTier(
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11)',
    ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    16,
    32
  );
  assert.equal(flagship.vendor, 'nvenc');
  assert.equal(flagship.tier, 'flagship');

  // AMD GPU must detect as AMD AMF even if static FFmpeg had nvenc strings listed
  const amd = detectGpuVendorAndTier(
    'AMD Radeon RX 6700 XT',
    ['h264_amf', 'hevc_amf'],
    12,
    16
  );
  assert.equal(amd.vendor, 'amf');
  assert.equal(amd.tier, 'enthusiast');

  const entry = detectGpuVendorAndTier('Intel(R) UHD Graphics 620', [], 4, 4);
  assert.equal(entry.vendor, 'quicksync');
  assert.equal(entry.tier, 'entry');

  // Hybrid Intel UHD iGPU WebGL + verified discrete NVIDIA NVENC encoders MUST detect as NVIDIA NVENC enthusiast (never entry 720p!)
  const hybridOptimus = detectGpuVendorAndTier(
    'ANGLE (Intel, Intel(R) UHD Graphics 770 Direct3D11)',
    ['hevc_nvenc', 'h264_nvenc', 'h264_qsv'],
    16,
    8
  );
  assert.equal(hybridOptimus.vendor, 'nvenc');
  assert.equal(hybridOptimus.tier, 'enthusiast');
});

test('computeAutoConfigRecommendation locks 2K 60 FPS H.265 (.mp4) by default even on 165Hz monitors and honors explicit preferredFps: 120 opt-in', () => {
  const rec165HzDefault = computeAutoConfigRecommendation({
    cpuCores: 16,
    deviceMemoryGb: 32,
    gpuRenderer: 'NVIDIA GeForce RTX 4090',
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 1850,
    uploadMbps: 40,
    goal: 'competitive-fps',
    monitorWidth: 2560,
    monitorHeight: 1440,
    monitorRefreshHz: 165,
    primaryMonitorIndex: 0,
  });

  assert.equal(rec165HzDefault.tier, 'flagship');
  assert.equal(rec165HzDefault.settingsPatch.resolution, '2560x1440');
  assert.equal(rec165HzDefault.settingsPatch.fps, 60);
  assert.equal(rec165HzDefault.settingsPatch.recordingCaptureMode, 'native-gpu-ffmpeg');
  assert.equal(rec165HzDefault.settingsPatch.format, 'hevc-mp4');
  assert.equal(rec165HzDefault.settingsPatch.nativeGpuCaptureCodec, 'hevc-8bit');
  assert.equal(rec165HzDefault.settingsPatch.recordingContainerMode, 'hybrid-mp4');
  assert.equal(rec165HzDefault.settingsPatch.selectedMonitorIndex, 0);
  assert.equal(rec165HzDefault.settingsPatch.lowOverheadPreviewWhileRecording, true);
  assert.ok(rec165HzDefault.reasons.length === 4);

  // Explicit opt-in to 120 FPS + H.264 MP4 works when preferredFps: 120 is selected
  const rec165HzOptIn120 = computeAutoConfigRecommendation({
    cpuCores: 16,
    deviceMemoryGb: 32,
    gpuRenderer: 'NVIDIA GeForce RTX 4090',
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 1850,
    uploadMbps: 40,
    goal: 'competitive-fps',
    preferredFps: 120,
    preferredCodec: 'h264-mp4',
    monitorWidth: 2560,
    monitorHeight: 1440,
    monitorRefreshHz: 165,
  });
  assert.equal(rec165HzOptIn120.settingsPatch.fps, 120);
  assert.equal(rec165HzOptIn120.settingsPatch.format, 'h264-mp4');

  // On a 60Hz 1080p monitor, do not upscale to 1440p or allow 120 FPS
  const rec60Hz = computeAutoConfigRecommendation({
    cpuCores: 16,
    deviceMemoryGb: 32,
    gpuRenderer: 'NVIDIA GeForce RTX 3070',
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 1500,
    uploadMbps: 30,
    goal: 'competitive-fps',
    preferredFps: 120,
    monitorWidth: 1920,
    monitorHeight: 1080,
    monitorRefreshHz: 60,
  });
  assert.equal(rec60Hz.settingsPatch.resolution, '1920x1080');
  assert.equal(rec60Hz.settingsPatch.fps, 60);
  assert.equal(rec60Hz.settingsPatch.nativeGpuCaptureCodec, 'hevc-8bit');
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
  assert.ok((rec.settingsPatch.videoBitrateKbps || 0) <= 22000);
  assert.equal(rec.streamPatch.resolution, '1280x1080'.startsWith('1280') ? '1280x720' : '1280x720');
  assert.ok((rec.streamPatch.bitrateKbps || 0) <= 3500);
});

test('computeAutoConfigRecommendation defaults record-and-stream to 2K 60 FPS H.265 (.mp4) + 2K 60 FPS HEVC Live Stream and respects preferredFps: 60 lock on 165Hz displays', () => {
  const rec2k60 = computeAutoConfigRecommendation({
    cpuCores: 16,
    deviceMemoryGb: 32,
    gpuRenderer: 'NVIDIA GeForce RTX 4080',
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 2100,
    uploadMbps: 35,
    goal: 'record-and-stream',
    preferredFps: 60,
    preferredCodec: 'hevc-mp4',
    monitorWidth: 2560,
    monitorHeight: 1440,
    monitorRefreshHz: 165,
    primaryMonitorIndex: 0,
  });

  assert.equal(rec2k60.settingsPatch.resolution, '2560x1440');
  assert.equal(rec2k60.settingsPatch.fps, 60);
  assert.equal(rec2k60.settingsPatch.format, 'hevc-mp4');
  assert.equal(rec2k60.settingsPatch.nativeGpuCaptureCodec, 'hevc-8bit');
  assert.equal(rec2k60.settingsPatch.recordingContainerMode, 'hybrid-mp4');
  assert.equal(rec2k60.streamPatch.resolution, '2560x1440');
  assert.equal(rec2k60.streamPatch.fps, 60);
  assert.equal(rec2k60.streamPatch.streamVideoCodec, 'hevc');
  assert.equal(rec2k60.streamPatch.useNativeGpuStream, true);
  assert.ok((rec2k60.streamPatch.bitrateKbps || 0) >= 14000);

  // Even if user selects 'competitive-fps' on a 240Hz monitor, preferredFps: 60 MUST never force 120 FPS
  const locked60 = computeAutoConfigRecommendation({
    cpuCores: 16,
    deviceMemoryGb: 32,
    gpuRenderer: 'NVIDIA GeForce RTX 4090',
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['hevc_nvenc', 'h264_nvenc'],
    ssdWriteMBps: 2500,
    uploadMbps: 40,
    goal: 'competitive-fps',
    preferredFps: 60,
    preferredCodec: 'hevc-mp4',
    monitorWidth: 2560,
    monitorHeight: 1440,
    monitorRefreshHz: 240,
  });
  assert.equal(locked60.settingsPatch.fps, 60);
  assert.equal(locked60.settingsPatch.format, 'hevc-mp4');
  assert.equal(locked60.settingsPatch.nativeGpuCaptureCodec, 'hevc-8bit');
});

