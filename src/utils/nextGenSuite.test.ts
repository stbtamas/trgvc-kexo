import test from 'node:test';
import assert from 'node:assert/strict';
import type { RecordingItem } from '../types/studio';
import {
  applyAnalogDeadzone,
  buildAutoClipQueue,
  buildThumbnailFilename,
  computeFrameTimeStats,
  createMatchEventMarker,
  DEFAULT_DISK_QUOTA_CONFIG,
  DEFAULT_MULTI_MACROS,
  describeMacroStep,
  formatHardwareTelemetryLine,
  isAllowedFfmpegDownloadUrl,
  normalizeGamepadSnapshot,
  planDiskAutoCleanup,
  pushFrameTimeSample,
  resolveFfmpegInstallSpec,
  resolveThumbnailDimensions,
  validateMultiMacro,
} from './nextGenSuite';

test('FFmpeg auto-installer resolves verified specs and enforces strict HTTPS host allowlist', () => {
  const win = resolveFfmpegInstallSpec('win32');
  assert.equal(win.binaryName, 'ffmpeg.exe');
  assert.equal(isAllowedFfmpegDownloadUrl(win.downloadUrl), true);

  const mac = resolveFfmpegInstallSpec('darwin');
  assert.equal(isAllowedFfmpegDownloadUrl(mac.downloadUrl), true);

  const linux = resolveFfmpegInstallSpec('linux');
  assert.equal(isAllowedFfmpegDownloadUrl(linux.downloadUrl), true);

  // Reject insecure HTTP and arbitrary untrusted hosts
  assert.equal(isAllowedFfmpegDownloadUrl('http://www.gyan.dev/ffmpeg/builds/test.zip'), false);
  assert.equal(isAllowedFfmpegDownloadUrl('https://evil.example.com/ffmpeg.zip'), false);
  assert.equal(isAllowedFfmpegDownloadUrl('javascript:alert(1)'), false);
});

test('Auto-Clipper builds clamped highlight windows and merges rapid multi-kill combos', () => {
  const markers = [
    createMatchEventMarker('kill', 30, 'Entry Frag'),
    createMatchEventMarker('kill', 38, 'Double Kill'),
    createMatchEventMarker('victory', 120),
  ];
  const jobs = buildAutoClipQueue(markers, 130);
  // 30 (-12/+5 => 18..35) and 38 (-12/+5 => 26..43) overlap and merge into 1 combo clip (18..43)
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].startSec, 18);
  assert.equal(jobs[0].endSec, 43);
  assert.match(jobs[0].title, /Combo/);

  // Victory at 120 (-15/+10 => 105..130 clamped)
  assert.equal(jobs[1].eventKind, 'victory');
  assert.equal(jobs[1].startSec, 105);
  assert.equal(jobs[1].endSec, 130);
});

test('Gamepad normalization applies analog deadzone and maps standard buttons cleanly', () => {
  assert.equal(applyAnalogDeadzone(0.05), 0);
  assert.equal(applyAnalogDeadzone(-0.85), -0.85);
  assert.equal(applyAnalogDeadzone(2.5), 1);

  const snap = normalizeGamepadSnapshot({
    id: 'Xbox Wireless Controller',
    axes: [0.04, -0.9, 0.55, 0.01],
    buttons: [
      { pressed: true, value: 1 }, // A
      { pressed: false, value: 0 },
      { pressed: false, value: 0 },
      { pressed: true, value: 1 }, // Y
      { pressed: false, value: 0 },
      { pressed: true, value: 1 }, // RB
      { pressed: false, value: 0.2 },
      { pressed: true, value: 0.95 }, // RT
    ],
  });
  assert.equal(snap.gamepadConnected, true);
  assert.equal(snap.leftStick.x, 0);
  assert.equal(snap.leftStick.y, -0.9);
  assert.equal(snap.gamepadButtons.a, true);
  assert.equal(snap.gamepadButtons.y, true);
  assert.equal(snap.gamepadButtons.rb, true);
  assert.equal(snap.gamepadButtons.rt, 0.95);
});

test('Hardware telemetry computes frame-time stats, stutters, and compact HUD summary', () => {
  let samples: number[] = [];
  for (let i = 0; i < 40; i++) {
    samples = pushFrameTimeSample(samples, i === 20 ? 48.5 : 16.6, 30);
  }
  assert.equal(samples.length, 30);
  const stats = computeFrameTimeStats(samples);
  assert.ok(stats.p99FrameMs >= 48);
  assert.equal(stats.stutterCount, 1);

  const line = formatHardwareTelemetryLine({
    cpuLoadPct: 38,
    ramUsedGb: 14.2,
    ramTotalGb: 32,
    gpuName: 'RTX 4080',
    gpuLoadPct: 74,
    gpuTempC: 63,
    vramUsedMb: 7100,
    vramTotalMb: 16384,
    frameTimesMs: samples,
    avgFrameMs: stats.avgFrameMs,
    p99FrameMs: stats.p99FrameMs,
    source: 'desktop',
  });
  assert.match(line, /GPU 74% 63°C/);
  assert.match(line, /CPU 38%/);
  assert.match(line, /RAM 14\.2\/32GB/);
});

test('Thumbnail Studio resolves 16:9 & 9:16 dimensions and sanitizes filenames', () => {
  assert.deepEqual(resolveThumbnailDimensions('16:9'), { width: 1280, height: 720 });
  assert.deepEqual(resolveThumbnailDimensions('9:16'), { width: 1080, height: 1920 });
  assert.equal(buildThumbnailFilename('Warzone 25 Kill Win!!', '16:9'), 'Warzone_25_Kill_Win_YouTubeThumb.png');
  assert.equal(buildThumbnailFilename('Clutch Ace', '9:16'), 'Clutch_Ace_ShortCover.png');
});

test('Smart SSD Quota planner protects starred & clipped items and prunes oldest raw recordings first', () => {
  const GB = 1024 * 1024 * 1024;
  const makeRec = (id: string, gb: number, extra: Partial<RecordingItem> = {}): RecordingItem => ({
    id,
    title: id,
    filename: `${id}.mp4`,
    gameName: 'Warzone',
    createdAt: '10:00',
    durationSec: 600,
    sizeBytes: gb * GB,
    resolution: '2560x1440',
    fps: 60,
    codecLabel: 'H.264',
    mimeType: 'video/mp4',
    kind: 'recording',
    url: '',
    chapters: [],
    ...extra,
  });

  // Ordered newest -> oldest
  const list: RecordingItem[] = [
    makeRec('raw-newest', 5),
    makeRec('clip-protected', 4, { isClip: true, kind: 'replay' }),
    makeRec('raw-starred', 5, { starred: true }),
    makeRec('raw-oldest', 6),
  ];

  // Total = 20 GB, Budget = 12 GB -> over by 8 GB
  // Protected: clip-protected (4GB) + raw-starred (5GB) = 9GB
  // Prunable oldest-first: raw-oldest (6GB) then raw-newest (5GB) => 11GB reclaimed >= 8GB
  const plan = planDiskAutoCleanup(list, {
    ...DEFAULT_DISK_QUOTA_CONFIG,
    enabled: true,
    maxBudgetGb: 12,
  });
  assert.equal(plan.protectedCount, 2);
  assert.deepEqual(plan.toDeleteIds, ['raw-oldest', 'raw-newest']);
  assert.equal(plan.reclaimableBytes, 11 * GB);
});

test('Multi-Action Macros ship valid default sequences with human-readable descriptions', () => {
  assert.ok(DEFAULT_MULTI_MACROS.length >= 4);
  for (const m of DEFAULT_MULTI_MACROS) {
    assert.equal(validateMultiMacro(m), true);
    for (const st of m.steps) {
      assert.ok(describeMacroStep(st).length > 0);
    }
  }
});
