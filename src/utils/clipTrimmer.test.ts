import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClipFilename,
  clampTrimRange,
  computeClipDrawPlan,
  estimateClipSizeBytes,
  jumpToChapterTrimWindow,
} from './clipTrimmer';

test('clampTrimRange enforces valid bounds and minimum clip length', () => {
  const r1 = clampTrimRange(-5, 120, 45, 2);
  assert.equal(r1.startSec, 0);
  assert.equal(r1.endSec, 45);
  assert.equal(r1.durationSec, 45);

  const r2 = clampTrimRange(20, 20.2, 60, 2);
  assert.equal(r2.startSec, 20);
  assert.equal(r2.endSec, 22);
  assert.equal(r2.durationSec, 2);
});

test('jumpToChapterTrimWindow centers clip around chapter marker with lead-in', () => {
  const win = jumpToChapterTrimWindow(95, 300, 5, 30);
  assert.equal(win.startSec, 90);
  assert.equal(win.endSec, 120);
  assert.equal(win.durationSec, 30);

  const nearStart = jumpToChapterTrimWindow(2, 40, 5, 30);
  assert.equal(nearStart.startSec, 0);
  assert.equal(nearStart.endSec, 30);
});

test('computeClipDrawPlan outputs 9:16 single-layer center crop and dual-layer split-cam layout', () => {
  const center = computeClipDrawPlan(1920, 1080, 'vertical-9-16', 'center');
  assert.equal(center.outputWidth, 720);
  assert.equal(center.outputHeight, 1280);
  assert.equal(center.layers.length, 1);
  assert.ok(center.layers[0].sw < 1920);
  assert.equal(center.layers[0].dw, 720);
  assert.equal(center.layers[0].dh, 1280);

  const split = computeClipDrawPlan(1920, 1080, 'vertical-9-16', 'split-cam');
  assert.equal(split.layers.length, 2);
  assert.equal(split.layers[0].dy, 0);
  assert.equal(split.layers[1].dy, split.layers[0].dh);
  assert.equal(split.layers[0].dh + split.layers[1].dh, 1280);
});

test('buildClipFilename and estimateClipSizeBytes produce sanitized filenames and realistic byte estimates', () => {
  const fn = buildClipFilename('Valorant Ace!!', 'vertical-9-16', 12.4, 42.6, 'webm');
  assert.equal(fn, 'Valorant_Ace_Short9x16_12s-43s.webm');
  assert.ok(estimateClipSizeBytes(30, 8000) > 25_000_000);
});
