import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSoundCheckCalibration,
  describeSceneVisualLayout,
  evaluateAutoProtectFpsGuard,
  getDestinationExportOptions,
  runSilentAutoPilotTune,
  translatePresetToPlainEnglish,
} from './creatorAutopilot';
import { DEFAULT_SCENES } from '../data/defaultStudio';
import { HostHardwareSnapshot } from './hardwareOptimizer';

function makeMockHw(overrides: Partial<HostHardwareSnapshot> = {}): HostHardwareSnapshot {
  return {
    gpuRenderer: 'NVIDIA GeForce RTX 4070',
    gpuVendor: 'NVIDIA',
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
    encoderLabel: 'NVIDIA NVENC',
    tier: 'performance',
    readinessScore: 78,
    ...overrides,
  };
}

test('runSilentAutoPilotTune auto-selects crisp 16:9 60 FPS profile and marks autoPilotInitialized', () => {
  const res = runSilentAutoPilotTune({
    hw: makeMockHw(),
    isNativeDesktop: true,
    ffmpegAvailable: true,
    gpuEncoders: ['h264_nvenc', 'hevc_nvenc'],
    ssdWriteMBps: 420,
    monitorWidth: 2560,
    monitorRefreshHz: 165,
  });

  assert.equal(res.presetId, 'preset-balanced');
  assert.equal(res.fps, 60);
  assert.equal(res.settingsPatch.autoPilotInitialized, true);
  assert.equal(res.settingsPatch.autoProtectFps, true);
  assert.match(res.plainSummary, /Auto-Tuned for Your PC/);
  assert.match(res.plainSummary, /16:9/);
});

test('runSilentAutoPilotTune protects ultralight laptops with Low PC preset', () => {
  const res = runSilentAutoPilotTune({
    hw: makeMockHw({
      gpuRenderer: 'Intel UHD Graphics 620',
      cpuThreads: 4,
      memoryGb: 8,
      screenWidth: 1920,
      screenHeight: 1080,
      tier: 'ultralight',
      readinessScore: 34,
    }),
    isNativeDesktop: false,
    ffmpegAvailable: false,
    gpuEncoders: [],
    ssdWriteMBps: 90,
  });

  assert.equal(res.presetId, 'preset-low-pc');
  assert.equal(res.presetName, 'Low PC');
  assert.match(res.humanQualityLabel, /Zero FPS Drop/);
});

test('translatePresetToPlainEnglish produces calm zero-jargon readiness copy', () => {
  const info = translatePresetToPlainEnglish({
    activePresetId: 'preset-balanced',
    resolutionShort: '2K 1440p',
    aspectRatioLabel: '16:9',
    fps: 60,
    remainingTimeLabel: '~6h 20m left',
    autoProtectEnabled: true,
  });

  assert.equal(info.outcomeBadge, 'Auto-Tuned for Your PC');
  assert.match(info.readinessLine, /2K 1440p 16:9 · 60 FPS/);
  assert.match(info.readinessLine, /Auto-Protect FPS On/);
  assert.match(info.readinessLine, /Space for ~6h 20m/);
});

test('computeSoundCheckCalibration boosts a quiet microphone and enables cleanup + ducking', () => {
  const cal = computeSoundCheckCalibration({
    voicePeakDb: -24,
    ambientNoiseDb: -50,
    currentMicDb: -4,
    currentGameDb: 0,
  });

  assert.equal(cal.voiceStatus, 'quiet-boosted');
  assert.ok(cal.recommendedMicDb > -4, 'quiet mic should receive positive gain adjustment');
  assert.ok(cal.recommendedGameDb <= -2.5, 'game sound should tuck slightly below 0 dB for voice clarity');
  assert.equal(cal.enableNoiseCleanup, true);
  assert.equal(cal.enableBroadcastPolish, true);
  assert.equal(cal.enableAutoDucking, true);
  assert.equal(cal.recommendedGateThresholdDb, -44);
});

test('computeSoundCheckCalibration attenuates a clipping microphone safely', () => {
  const cal = computeSoundCheckCalibration({
    voicePeakDb: -0.5,
    ambientNoiseDb: -46,
    currentMicDb: 3,
    currentGameDb: -2,
  });

  assert.equal(cal.voiceStatus, 'hot-tamed');
  assert.ok(cal.recommendedMicDb < 3, 'clipping mic should be turned down');
});

test('evaluateAutoProtectFpsGuard triggers self-healing Safe Gaming mode on sustained encoder lag', () => {
  const idle = evaluateAutoProtectFpsGuard({
    isRecording: true,
    autoProtectEnabled: true,
    recordDurationSec: 12,
    targetFps: 60,
    recFps: 60,
    droppedFramesDelta: 0,
    encoderSpeed: 1.02,
    alreadyProtectedThisSession: false,
  });
  assert.equal(idle.shouldTrigger, false);

  const triggered = evaluateAutoProtectFpsGuard({
    isRecording: true,
    autoProtectEnabled: true,
    recordDurationSec: 10,
    targetFps: 60,
    recFps: 42,
    droppedFramesDelta: 16,
    encoderSpeed: 0.81,
    alreadyProtectedThisSession: false,
  });
  assert.equal(triggered.shouldTrigger, true);
  assert.equal(triggered.nextNvencProfile, 'safe-gaming');
  assert.equal(triggered.enableLowOverheadPreview, true);
  assert.ok(triggered.plainEnglishNotice && triggered.plainEnglishNotice.includes('Auto-Protect'));

  const suppressedRepeat = evaluateAutoProtectFpsGuard({
    isRecording: true,
    autoProtectEnabled: true,
    recordDurationSec: 18,
    targetFps: 60,
    recFps: 44,
    droppedFramesDelta: 20,
    alreadyProtectedThisSession: true,
  });
  assert.equal(suppressedRepeat.shouldTrigger, false);
});

test('describeSceneVisualLayout classifies default 16:9 scenes accurately for visual cards', () => {
  const gameplayCam = describeSceneVisualLayout(DEFAULT_SCENES[0]);
  assert.equal(gameplayCam.layoutKind, 'gameplay-cam');
  assert.equal(gameplayCam.hasDisplay, true);
  assert.equal(gameplayCam.hasCamera, true);
  assert.equal(gameplayCam.cameraCorner, 'bottom-right');

  const deck = describeSceneVisualLayout(DEFAULT_SCENES[1]);
  assert.equal(deck.layoutKind, 'presentation');
  assert.equal(deck.cameraCorner, 'top-right');
});

test('getDestinationExportOptions exposes YouTube 16:9, Discord <10 MB, and Shorts / TikTok 9:16', () => {
  const opts = getDestinationExportOptions();
  assert.deepEqual(
    opts.map((o) => o.id),
    ['youtube-16x9', 'discord-10mb', 'shorts-9x16']
  );
});
