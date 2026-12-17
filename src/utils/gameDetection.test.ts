import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecordingFilename,
  detectGameTitleFromTrackLabel,
  estimateStorageMetrics,
  keyboardEventToBinding,
  matchesHotkey,
  RESOLUTION_SPECS,
} from './gameDetection';

test('detectGameTitleFromTrackLabel extracts clean game names from window labels', () => {
  assert.equal(
    detectGameTitleFromTrackLabel('window:4412:0:Cyberpunk 2077 (C) 2020 - DirectX 12'),
    'Cyberpunk 2077'
  );
  assert.equal(
    detectGameTitleFromTrackLabel('Counter-Strike 2 - Direct3D 11 (64-bit)'),
    'Counter-Strike 2'
  );
  assert.equal(detectGameTitleFromTrackLabel('ELDEN RING™'), 'Elden Ring');
  assert.equal(
    detectGameTitleFromTrackLabel('window:901:My Custom Indie Game.exe'),
    'My Custom Indie Game'
  );
  assert.equal(detectGameTitleFromTrackLabel('Entire Screen'), null);
  assert.equal(detectGameTitleFromTrackLabel('screen:0:0'), null);
});

test('buildRecordingFilename formats game name with ISO date and time', () => {
  const fixedDate = new Date(2026, 11, 17, 14, 5, 9); // 2026-12-17 14:05:09
  const res = buildRecordingFilename('Cyberpunk 2077', fixedDate, 'webm');
  assert.equal(res.filename, 'Cyberpunk_2077_2026-12-17_14-05-09.webm');
  assert.equal(res.displayTitle, 'Cyberpunk 2077 — 2026-12-17 14:05:09');

  const withSymbols = buildRecordingFilename("Baldur's Gate 3: Act II", fixedDate, '.mp4');
  assert.equal(withSymbols.filename, "Baldur's_Gate_3_Act_II_2026-12-17_14-05-09.mp4");
});

test('resolution specs include 8K UHD landscape and vertical 9:16 options', () => {
  const has8kLandscape = RESOLUTION_SPECS.some(
    (r) => r.id === '7680x4320' && r.orientation === 'landscape'
  );
  const has8kVertical = RESOLUTION_SPECS.some(
    (r) => r.id === '4320x7680' && r.orientation === 'vertical'
  );
  const has4kVertical = RESOLUTION_SPECS.some(
    (r) => r.id === '2160x3840' && r.orientation === 'vertical'
  );
  assert.equal(has8kLandscape, true);
  assert.equal(has8kVertical, true);
  assert.equal(has4kVertical, true);
});

test('storage estimator reflects AV1 efficiency savings vs H.264', () => {
  const av1 = estimateStorageMetrics(10000, 'av1-webm', 'ultra-efficiency', 10 * 1024 * 1024 * 1024);
  const h264 = estimateStorageMetrics(10000, 'h264-mp4', 'balanced', 10 * 1024 * 1024 * 1024);
  assert.ok(av1.mbPerMinute < h264.mbPerMinute);
  assert.ok(av1.gbPerHour < h264.gbPerHour);
  assert.ok(av1.minutesRemaining !== null && av1.minutesRemaining > (h264.minutesRemaining ?? 0));
});

test('hotkey parser and matcher handle function keys and modifier combos', () => {
  assert.equal(keyboardEventToBinding({ key: 'F9' }), 'F9');
  assert.equal(keyboardEventToBinding({ key: 'r', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+R');
  assert.equal(keyboardEventToBinding({ key: ' ' }), 'Space');
  assert.equal(keyboardEventToBinding({ key: 'Shift', shiftKey: true }), null);

  assert.equal(matchesHotkey({ key: 'F10' }, 'F10'), true);
  assert.equal(matchesHotkey({ key: 'p', altKey: true }, 'Alt+P'), true);
  assert.equal(matchesHotkey({ key: 'p', altKey: false }, 'Alt+P'), false);
});
