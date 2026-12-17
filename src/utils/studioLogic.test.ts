import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_STUDIO_STATE } from '../data/defaultStudio';
import {
  addScene,
  createSource,
  dbToGain,
  deleteScene,
  formatBytes,
  formatDb,
  formatTimecode,
  reorderSources,
  snapTransform,
  updateAudioChannel,
  validateCustomPluginManifest,
} from './studioLogic';

test('audio dB to gain conversion and formatting', () => {
  assert.equal(dbToGain(0, false), 1);
  assert.equal(dbToGain(-60, false), 0);
  assert.equal(dbToGain(0, true), 0);
  assert.ok(Math.abs(dbToGain(-6, false) - 0.501187) < 0.001);
  assert.equal(formatDb(-60, false), '-∞ dB');
  assert.equal(formatDb(0, true), '-∞ dB');
  assert.equal(formatDb(3.5, false), '+3.5 dB');
  assert.equal(formatDb(-4.2, false), '-4.2 dB');
});

test('timecode and byte formatting', () => {
  assert.equal(formatTimecode(0), '00:00:00');
  assert.equal(formatTimecode(65), '00:01:05');
  assert.equal(formatTimecode(3661), '01:01:01');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
});

test('transform snapping snaps near edges and centerlines', () => {
  const base = { x: 10, y: 8, width: 400, height: 300, opacity: 1, cornerRadius: 0, rotation: 0 };
  const snapped = snapTransform(base, true, 18);
  assert.equal(snapped.transform.x, 0);
  assert.equal(snapped.transform.y, 0);
  assert.equal(snapped.guides.x, 0);
  assert.equal(snapped.guides.y, 0);

  // Center X snap (1920/2 = 960; width=400 -> x=760)
  const nearCenter = { ...base, x: 768, y: 395 };
  const snappedCenter = snapTransform(nearCenter, true, 18);
  assert.equal(snappedCenter.transform.x, 760);
  assert.equal(snappedCenter.transform.y, 390);
  assert.equal(snappedCenter.guides.x, 960);
  assert.equal(snappedCenter.guides.y, 540);
});

test('scene CRUD and source z-order reordering', () => {
  const added = addScene(INITIAL_STUDIO_STATE, 'Podcast Interview');
  assert.equal(added.scenes.length, INITIAL_STUDIO_STATE.scenes.length + 1);
  const newScene = added.scenes[added.scenes.length - 1];
  assert.equal(newScene.name, 'Podcast Interview');

  const deleted = deleteScene(added, newScene.id);
  assert.equal(deleted.scenes.length, INITIAL_STUDIO_STATE.scenes.length);

  // Cannot delete last remaining scene
  const single = { ...INITIAL_STUDIO_STATE, scenes: [INITIAL_STUDIO_STATE.scenes[0]] };
  assert.equal(deleteScene(single, single.scenes[0].id).scenes.length, 1);

  const s1 = createSource('color', 'Bg', 0);
  const s2 = createSource('text', 'Title', 1);
  const s3 = createSource('camera', 'Cam', 2);
  const movedUp = reorderSources([s1, s2, s3], s1.id, 'up');
  assert.equal(movedUp[1].id, s1.id);
  const movedDown = reorderSources(movedUp, s3.id, 'down');
  assert.equal(movedDown[1].id, s3.id);
});

test('audio channel updates clamp dB range', () => {
  const updated = updateAudioChannel(INITIAL_STUDIO_STATE.audioChannels, 'ch-mic', {
    volumeDb: 24,
    muted: true,
  });
  const mic = updated.find((c) => c.id === 'ch-mic')!;
  assert.equal(mic.volumeDb, 6);
  assert.equal(mic.muted, true);
});

test('custom plugin manifest validation', () => {
  const invalid = validateCustomPluginManifest('{bad json');
  assert.ok(invalid.error);

  const missingName = validateCustomPluginManifest(JSON.stringify({ effect: 'tint' }));
  assert.ok(missingName.error);

  const valid = validateCustomPluginManifest(
    JSON.stringify({
      name: 'Studio Broadcast Frame',
      author: 'Creator',
      effect: 'frame',
      color: '#3B82F6',
      intensity: 45,
      label: 'LIVE FEED',
    })
  );
  assert.equal(valid.error, undefined);
  assert.equal(valid.plugin?.name, 'Studio Broadcast Frame');
  assert.equal(valid.plugin?.customHook?.effect, 'frame');
  assert.equal(valid.plugin?.enabled, true);
});
