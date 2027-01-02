import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyze16x9Compliance,
  buildFfmpeg16x9CpuScaleFilter,
  compute16x9SnapTransform,
  computeAspectFitRect,
} from './widescreen16x9';

test('computeAspectFitRect letterboxes 21:9 ultrawide and pillarboxes 16:10 cleanly into 16:9 without distortion', () => {
  // Exact 16:9 2560x1440 into 1920x1080 -> full bleed, no bars
  const exact = computeAspectFitRect(2560, 1440, 0, 0, 1920, 1080, 'contain');
  assert.equal(exact.needsBackdropBars, false);
  assert.equal(exact.dx, 0);
  assert.equal(exact.dy, 0);
  assert.equal(exact.dw, 1920);
  assert.equal(exact.dh, 1080);

  // 21:9 Ultrawide (3440x1440) into 1920x1080 -> fits full width 1920, centered height ~804
  const ultrawide = computeAspectFitRect(3440, 1440, 0, 0, 1920, 1080, 'contain');
  assert.equal(ultrawide.needsBackdropBars, true);
  assert.equal(ultrawide.dw, 1920);
  assert.equal(ultrawide.dh, 804);
  assert.equal(ultrawide.dy, 138);

  // 16:10 Laptop (2560x1600) into 1920x1080 -> fits full height 1080, centered width 1728
  const laptop16x10 = computeAspectFitRect(2560, 1600, 0, 0, 1920, 1080, 'contain');
  assert.equal(laptop16x10.needsBackdropBars, true);
  assert.equal(laptop16x10.dh, 1080);
  assert.equal(laptop16x10.dw, 1728);
  assert.equal(laptop16x10.dx, 96);

  // Cover mode on 21:9 Ultrawide center-crops source width to 16:9 (2560x1440) with zero bars
  const cover = computeAspectFitRect(3440, 1440, 0, 0, 1920, 1080, 'cover');
  assert.equal(cover.needsBackdropBars, false);
  assert.equal(cover.sw, 2560);
  assert.equal(cover.sh, 1440);
  assert.equal(cover.sx, 440);
  assert.equal(cover.dw, 1920);
  assert.equal(cover.dh, 1080);

  // Stretch mode fills destination directly (e.g. CS2 4:3 1440x1080 -> 1920x1080 stretched)
  const stretch = computeAspectFitRect(1440, 1080, 0, 0, 1920, 1080, 'stretch');
  assert.equal(stretch.needsBackdropBars, false);
  assert.equal(stretch.sw, 1440);
  assert.equal(stretch.sh, 1080);
  assert.equal(stretch.dw, 1920);
  assert.equal(stretch.dh, 1080);
});

test('compute16x9SnapTransform positions full-screen and exact 16:9 PiP corners inside safe margins', () => {
  const full = compute16x9SnapTransform('full-16x9', 'display');
  assert.deepEqual(full, { x: 0, y: 0, width: 1920, height: 1080, cornerRadius: 0 });

  const camBr = compute16x9SnapTransform('pip-bottom-right', 'camera');
  assert.equal(camBr.width, 448);
  assert.equal(camBr.height, 252); // exact 16:9!
  assert.equal(camBr.x, 1920 - 448 - 48);
  assert.equal(camBr.y, 1080 - 252 - 43);
  assert.equal(camBr.cornerRadius, 20);
});

test('analyze16x9Compliance identifies true 16:9 vs 9:16 / 16:10 / 21:9 and recommends nearest 16:9 master', () => {
  const fhd = analyze16x9Compliance(1920, 1080);
  assert.equal(fhd.isExact16x9, true);
  assert.equal(fhd.ratioLabel, '16:9');

  const vert = analyze16x9Compliance(1080, 1920);
  assert.equal(vert.isExact16x9, false);
  assert.equal(vert.ratioLabel, '9:16 Vertical');
  assert.equal(vert.nearest16x9.resolutionId, '1920x1080');

  const uw = analyze16x9Compliance(3440, 1440);
  assert.equal(uw.isExact16x9, false);
  assert.equal(uw.ratioLabel, '21:9 Ultrawide');
  assert.equal(uw.nearest16x9.resolutionId, '3840x2160');

  const qhd16x10 = analyze16x9Compliance(2560, 1600);
  assert.equal(qhd16x10.isExact16x9, false);
  assert.equal(qhd16x10.ratioLabel, '16:10');
  assert.equal(qhd16x10.nearest16x9.resolutionId, '2560x1440');
});

test('buildFfmpeg16x9CpuScaleFilter preserves aspect ratio with centered pad only when source aspect differs', () => {
  assert.equal(
    buildFfmpeg16x9CpuScaleFilter({
      targetWidth: 1920,
      targetHeight: 1080,
      sourceWidth: 2560,
      sourceHeight: 1440,
    }),
    'scale=1920:1080:flags=fast_bilinear'
  );

  assert.equal(
    buildFfmpeg16x9CpuScaleFilter({
      targetWidth: 1920,
      targetHeight: 1080,
      sourceWidth: 3440,
      sourceHeight: 1440,
    }),
    'scale=1920:1080:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black'
  );
});
