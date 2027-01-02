import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSessionDebriefReport,
  clampSyncOffsetMs,
  peakLinearToDb,
} from './sessionReport';

test('buildSessionDebriefReport grades flawless sessions cleanly with zero unnecessary warnings', () => {
  const report = buildSessionDebriefReport({
    recordingId: 'rec-1',
    title: 'Warzone Ranked Win',
    gameName: 'Call of Duty: Warzone',
    durationSec: 600,
    sizeBytes: 1_800_000_000,
    resolution: '2560x1440',
    targetFps: 60,
    averageFps: 60,
    droppedFrames: 0,
    encodedFrames: 36000,
    writeRateMBps: 3.1,
    captureEngineLabel: 'Zero-Copy GPU',
    savedPathHint: 'E:\\FastSSD\\Clips',
    chapters: [{ timeSec: 120, label: 'Squad Wipe', eventKind: 'clutch' }],
    lowOverheadPreview: true,
    captureMode: 'direct-game',
  });

  assert.equal(report.grade, 'flawless');
  assert.equal(report.dropPercent, 0);
  assert.equal(report.suggestions.length, 0);
  assert.equal(report.chapters.length, 1);
});

test('buildSessionDebriefReport flags genuinely bottlenecked scene sessions without destructive -20% bitrate cuts or PC Scan nag loops', () => {
  const report = buildSessionDebriefReport({
    recordingId: 'rec-2',
    title: 'Heavy Fight Test',
    gameName: 'Cyberpunk 2077',
    durationSec: 120,
    sizeBytes: 420_000_000,
    resolution: '3840x2160',
    targetFps: 60,
    averageFps: 42,
    droppedFrames: 340,
    encodedFrames: 5000,
    writeRateMBps: 0,
    captureEngineLabel: 'Studio Scene',
    savedPathHint: 'Browser Storage',
    chapters: [],
    lowOverheadPreview: false,
    captureMode: 'scene-compositor',
  });

  assert.equal(report.grade, 'bottlenecked');
  assert.ok(report.dropPercent > 5);
  assert.ok(report.writeRateMBps > 0);
  assert.ok(report.suggestions.some((s) => s.id === 'switch-direct-game'));
  assert.ok(report.suggestions.some((s) => s.id === 'enable-low-overhead'));
  assert.ok(report.suggestions.some((s) => s.id === 'enable-safe-nvenc'));
  assert.equal(report.suggestions.some((s) => (s.id as string) === 'lower-bitrate'), false);
  assert.equal(report.suggestions.some((s) => (s.id as string) === 'open-autoconfig'), false);

  // Zero-drop recording that dipped during an Alt-Tab / menu VFR pause must NEVER be branded "bottlenecked"
  const zeroDropSession = buildSessionDebriefReport({
    recordingId: 'rec-3',
    title: 'Valorant Match',
    gameName: 'VALORANT',
    durationSec: 180,
    sizeBytes: 810_000_000,
    resolution: '2560x1440',
    targetFps: 60,
    averageFps: 44,
    droppedFrames: 0,
    encodedFrames: 7920,
    writeRateMBps: 4.5,
    captureEngineLabel: 'Native DXGI GPU',
    savedPathHint: 'C:\\Videos\\Kexo',
    chapters: [],
    lowOverheadPreview: true,
    captureMode: 'direct-game',
  });
  assert.notEqual(zeroDropSession.grade, 'bottlenecked');
  assert.equal(zeroDropSession.suggestions.length, 0);
});

test('clampSyncOffsetMs and peakLinearToDb bound values deterministically', () => {
  assert.equal(clampSyncOffsetMs(-40), 0);
  assert.equal(clampSyncOffsetMs(125.6), 126);
  assert.equal(clampSyncOffsetMs(900), 500);
  assert.equal(peakLinearToDb(0), -60);
  assert.equal(peakLinearToDb(1), 0);
  assert.ok(peakLinearToDb(0.5) < -5 && peakLinearToDb(0.5) > -7);
});
