import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTrgvcScene,
  formatCountdownDisplay,
  getCanonicalTrgvcScenes,
  hexToRgba,
  mergeTrgvcScenesWithSaved,
  sceneHasMotionLayer,
  TRGVC_SCENE_TEMPLATES,
} from './trgvcScenes';
import { Scene } from '../types/studio';

test('TRGVC_SCENE_TEMPLATES defines Starting Soon, BRB, Stream Ending, and Lobby scenes', () => {
  const variants = TRGVC_SCENE_TEMPLATES.map((t) => t.variant);
  assert.deepEqual(variants, ['starting-soon', 'brb', 'stream-ending', 'just-chatting']);
});

test('createTrgvcScene builds full-frame 1920x1080 motion scenes and detects motion layer', () => {
  const starting = createTrgvcScene('starting-soon', { useCanonicalId: true });
  assert.equal(starting.id, 'scene-trgvc-starting');
  assert.equal(starting.sources[0].kind, 'motion');
  assert.equal(starting.sources[0].transform.width, 1920);
  assert.equal(starting.sources[0].transform.height, 1080);
  assert.equal(sceneHasMotionLayer(starting), true);

  const lobby = createTrgvcScene('just-chatting', { useCanonicalId: true });
  assert.equal(lobby.sources.length, 3);
  assert.equal(lobby.sources.some((s) => s.kind === 'camera'), true);
});

test('mergeTrgvcScenesWithSaved upgrades legacy saved scenes without losing custom user scenes', () => {
  const legacySaved: Scene[] = [
    { id: 'scene-desktop-cam', name: 'Desktop + Webcam', sources: [] },
    { id: 'scene-starting-soon', name: 'Starting Soon', sources: [] },
    { id: 'scene-my-custom', name: 'My Custom Tournament', sources: [] },
  ];

  const merged = mergeTrgvcScenesWithSaved(legacySaved);
  assert.equal(merged.some((s) => s.id === 'scene-my-custom'), true);
  assert.equal(merged.some((s) => s.id === 'scene-trgvc-starting'), true);
  assert.equal(merged.some((s) => s.id === 'scene-trgvc-brb'), true);
  assert.equal(merged.some((s) => s.id === 'scene-trgvc-ending'), true);
  assert.equal(merged.some((s) => s.id === 'scene-trgvc-chatting'), true);
  assert.equal(merged.some((s) => s.id === 'scene-starting-soon'), false);

  // Calling merge again when motion scenes already exist is a no-op
  const secondPass = mergeTrgvcScenesWithSaved(getCanonicalTrgvcScenes());
  assert.equal(secondPass.length, 4);
});

test('formatCountdownDisplay formats mm:ss accurately and clamps at 00:00', () => {
  const start = formatCountdownDisplay(5, 0);
  assert.equal(start.formatted, '05:00');
  assert.equal(start.remainingSec, 300);
  assert.equal(start.progress, 0);

  const halfway = formatCountdownDisplay(5, 150_000);
  assert.equal(halfway.formatted, '02:30');
  assert.equal(halfway.progress, 0.5);

  const done = formatCountdownDisplay(5, 999_000);
  assert.equal(done.formatted, '00:00');
  assert.equal(done.remainingSec, 0);
  assert.equal(done.progress, 1);
});

test('hexToRgba converts 6-digit and 3-digit hex cleanly', () => {
  assert.equal(hexToRgba('#E11D48', 0.5), 'rgba(225, 29, 72, 0.5)');
  assert.equal(hexToRgba('#fff', 0.25), 'rgba(255, 255, 255, 0.25)');
});
