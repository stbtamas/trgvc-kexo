import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_STUDIO_STATE, SAMPLE_OBS_SCENE_COLLECTION } from '../data/defaultStudio';
import {
  dispatchObsWebSocketRequest,
  exportObsSceneCollection,
  hexToObsInt,
  importObsSceneCollection,
  obsIntToHex,
} from './obsCompat';

test('OBS ABGR integer color conversion round-trips cleanly', () => {
  const intVal = hexToObsInt('#3b82f6');
  const hexBack = obsIntToHex(intVal);
  assert.equal(hexBack, '#3b82f6');
});

test('importObsSceneCollection parses sample OBS Studio JSON accurately', () => {
  const result = importObsSceneCollection(SAMPLE_OBS_SCENE_COLLECTION);
  assert.equal(result.error, undefined);
  assert.equal(result.collectionName, 'OBS Creator Kit');
  assert.equal(result.scenes.length, 2);
  assert.equal(result.scenes[0].name, 'OBS Coding Stream');
  assert.equal(result.scenes[0].sources.length, 3);
  assert.equal(result.scenes[0].sources[0].kind, 'display');
  assert.equal(result.scenes[0].sources[1].kind, 'camera');
  assert.equal(result.scenes[0].sources[2].kind, 'text');
  assert.equal(result.scenes[0].sources[2].settings.text, 'OBS Imported Overlay · Live Coding');
});

test('importObsSceneCollection returns clear errors for invalid JSON', () => {
  const badSyntax = importObsSceneCollection('not-json');
  assert.ok(badSyntax.error);

  const missingSources = importObsSceneCollection(JSON.stringify({ name: 'Empty' }));
  assert.ok(missingSources.error);
});

test('exportObsSceneCollection round-trips through importer', () => {
  const exported = exportObsSceneCollection(
    INITIAL_STUDIO_STATE.scenes,
    INITIAL_STUDIO_STATE.settings,
    'Roundtrip Test'
  );
  const reimported = importObsSceneCollection(exported);
  assert.equal(reimported.error, undefined);
  assert.equal(reimported.collectionName, 'Roundtrip Test');
  assert.equal(reimported.scenes.length, INITIAL_STUDIO_STATE.scenes.length);
  assert.equal(reimported.scenes[0].name, INITIAL_STUDIO_STATE.scenes[0].name);
  assert.equal(reimported.scenes[0].sources.length, INITIAL_STUDIO_STATE.scenes[0].sources.length);
});

test('OBS WebSocket v5 local dispatcher handles queries and mutations', () => {
  const sceneList = dispatchObsWebSocketRequest(
    'GetSceneList',
    {},
    INITIAL_STUDIO_STATE,
    { isRecording: false, recordDurationSec: 0 }
  );
  assert.equal(sceneList.ok, true);
  assert.equal(sceneList.responseData.currentProgramSceneName, 'Desktop + Webcam');

  let switchedId = '';
  const switchRes = dispatchObsWebSocketRequest(
    'SetCurrentProgramScene',
    { sceneName: 'Presentation Deck' },
    INITIAL_STUDIO_STATE,
    { isRecording: false, recordDurationSec: 0 },
    { setActiveScene: (id) => (switchedId = id) }
  );
  assert.equal(switchRes.ok, true);
  assert.equal(switchedId, 'scene-presentation');

  const missingScene = dispatchObsWebSocketRequest(
    'SetCurrentProgramScene',
    { sceneName: 'Nonexistent Scene' },
    INITIAL_STUDIO_STATE,
    { isRecording: false, recordDurationSec: 0 }
  );
  assert.equal(missingScene.ok, false);
  assert.equal(missingScene.requestStatus.code, 600);

  let mutedChannel = '';
  const muteRes = dispatchObsWebSocketRequest(
    'ToggleInputMute',
    { inputName: 'Microphone / Aux' },
    INITIAL_STUDIO_STATE,
    { isRecording: false, recordDurationSec: 0 },
    { toggleChannelMute: (id) => (mutedChannel = id) }
  );
  assert.equal(muteRes.ok, true);
  assert.equal(mutedChannel, 'ch-mic');
});
