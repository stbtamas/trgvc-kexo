import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_STUDIO_STATE, SAMPLE_OBS_SCENE_COLLECTION } from '../data/defaultStudio';
import {
  dbToObsLinearVolume,
  dispatchObsWebSocketRequest,
  exportObsSceneCollection,
  hexToObsInt,
  importObsSceneCollection,
  obsIntToHex,
  obsLinearVolumeToDb,
  parseObsVideoFilters,
} from './obsCompat';

test('OBS ABGR integer color conversion and audio dB conversion round-trip cleanly', () => {
  const intVal = hexToObsInt('#3b82f6');
  const hexBack = obsIntToHex(intVal);
  assert.equal(hexBack, '#3b82f6');

  assert.equal(obsLinearVolumeToDb(1), 0);
  assert.equal(obsLinearVolumeToDb(0), -60);
  const linear = dbToObsLinearVolume(-6);
  assert.ok(Math.abs(obsLinearVolumeToDb(linear) - -6) <= 0.2);
});

test('importObsSceneCollection parses sample OBS Studio JSON including groups, sources, and filters', () => {
  const result = importObsSceneCollection(SAMPLE_OBS_SCENE_COLLECTION);
  assert.equal(result.error, undefined);
  assert.equal(result.collectionName, 'OBS Creator Kit');
  assert.equal(result.scenes.length, 2);
  assert.equal(result.summary.groupCount, 1);
  assert.equal(result.summary.transitionKind, 'move');
  assert.equal(result.summary.transitionDurationMs, 350);

  const mainScene = result.scenes[0];
  assert.equal(mainScene.name, 'OBS Coding Stream');
  assert.equal(mainScene.sources.length, 4);
  assert.equal(mainScene.sources[0].kind, 'display');

  // Flattened group child preserves group offset + reconstructed video filters
  const cam = mainScene.sources[1];
  assert.equal(cam.kind, 'camera');
  assert.equal(cam.name, 'Webcam Rig / Facecam Capture');
  assert.equal(cam.transform.x, 1440);
  assert.equal(cam.transform.y, 690);
  assert.equal(cam.transform.cornerRadius, 28);
  assert.equal(cam.filters.chromaKeyEnabled, true);
  assert.equal(cam.filters.chromaKeyColor, '#00FF00');
  assert.equal(cam.filters.chromaKeySimilarity, 42);
  assert.equal(cam.filters.brightness, 110);
  assert.equal(cam.filters.contrast, 108);
  assert.equal(cam.filters.saturation, 115);
  assert.equal(cam.filters.borderWidth, 3);
  assert.equal(cam.obsFilters?.length, 3);

  // Text & Browser sources with blur filter
  const banner = mainScene.sources[2];
  assert.equal(banner.kind, 'text');
  assert.equal(banner.settings.text, 'OBS Imported Overlay · Live Coding');
  assert.equal(banner.settings.fontSize, 38);

  const browser = mainScene.sources[3];
  assert.equal(browser.kind, 'browser');
  assert.equal(browser.filters.blur, 4);

  // Audio capture source reconstructed cleanly into audioPatches
  assert.equal(result.audioPatches.length, 1);
  assert.equal(result.audioPatches[0].channelKind, 'microphone');
  assert.equal(result.audioPatches[0].filters.noiseSuppression, true);
  assert.equal(result.audioPatches[0].filters.compressor, true);
});

test('parseObsVideoFilters maps chroma, color correction, blur, SDF borders, crop, and ignores disabled filters', () => {
  const parsed = parseObsVideoFilters([
    {
      name: 'Disabled Chroma',
      id: 'chroma_key_filter_v2',
      enabled: false,
      settings: { key_color_type: 'blue', similarity: 500 },
    },
    {
      name: 'Color Grade',
      id: 'color_filter_v2',
      enabled: true,
      settings: { brightness: -0.4, contrast: 1.0, saturation: 0.5, opacity: 0.8 },
    },
    {
      name: 'Composite Blur',
      id: 'obs_composite_blur',
      enabled: true,
      settings: { radius: 9 },
    },
    {
      name: 'Crop Insets',
      id: 'crop_filter',
      enabled: true,
      settings: { left: 40, right: 60, top: 20, bottom: 20 },
    },
    {
      name: 'Custom LUT',
      id: 'clut_filter',
      enabled: true,
      settings: {},
    },
  ]);

  assert.equal(parsed.filters.chromaKeyEnabled, false);
  assert.equal(parsed.filters.brightness, 80);
  assert.equal(parsed.filters.contrast, 125);
  assert.equal(parsed.filters.saturation, 150);
  assert.equal(parsed.opacityOverride, 0.8);
  assert.equal(parsed.filters.blur, 9);
  assert.equal(parsed.cropDeltaW, 100);
  assert.equal(parsed.cropDeltaH, 40);
  assert.equal(parsed.records.length, 5);
  assert.equal(parsed.records[4].obsId, 'clut_filter');
  assert.equal(parsed.records[4].mappedTo, undefined);
});

test('importObsSceneCollection sanitizes unsafe browser URLs and guards against cyclic nested scenes', () => {
  const tricky = JSON.stringify({
    name: 'Security & Cycle Test',
    scene_order: [{ name: 'Scene A' }],
    sources: [
      {
        name: 'Scene A',
        id: 'scene',
        settings: {
          items: [
            { name: 'Scene A', visible: true, pos: { x: 0, y: 0 } },
            { name: 'Malicious Widget', visible: true, pos: { x: 10, y: 20 }, rot: 15 },
          ],
        },
      },
      {
        name: 'Malicious Widget',
        id: 'browser_source',
        settings: {
          url: 'javascript:alert(1)',
          width: 600,
          height: 200,
        },
      },
    ],
  });

  const res = importObsSceneCollection(tricky);
  assert.equal(res.error, undefined);
  assert.equal(res.scenes.length, 1);
  assert.equal(res.scenes[0].sources.length, 1);
  assert.equal(res.scenes[0].sources[0].settings.url, 'https://obs.local/widgets/alerts');
  assert.equal(res.scenes[0].sources[0].transform.rotation, 15);
  assert.equal(res.scenes[0].sources[0].transform.width, 600);
});

test('importObsSceneCollection returns clear errors for invalid JSON', () => {
  const badSyntax = importObsSceneCollection('not-json');
  assert.ok(badSyntax.error);

  const missingSources = importObsSceneCollection(JSON.stringify({ name: 'Empty' }));
  assert.ok(missingSources.error);
});

test('exportObsSceneCollection round-trips scenes, filters, and audio channels through importer', () => {
  const customizedScenes = INITIAL_STUDIO_STATE.scenes.map((scene, sIdx) =>
    sIdx === 0
      ? {
          ...scene,
          sources: scene.sources.map((src) =>
            src.kind === 'camera'
              ? {
                  ...src,
                  filters: {
                    ...src.filters,
                    chromaKeyEnabled: true,
                    chromaKeySimilarity: 55,
                    brightness: 120,
                    blur: 6,
                  },
                }
              : src
          ),
        }
      : scene
  );

  const exported = exportObsSceneCollection(
    customizedScenes,
    INITIAL_STUDIO_STATE.settings,
    'Roundtrip Test',
    INITIAL_STUDIO_STATE.audioChannels
  );
  const reimported = importObsSceneCollection(exported);
  assert.equal(reimported.error, undefined);
  assert.equal(reimported.collectionName, 'Roundtrip Test');
  assert.equal(reimported.scenes.length, customizedScenes.length);
  assert.equal(reimported.scenes[0].name, customizedScenes[0].name);
  assert.equal(reimported.scenes[0].sources.length, customizedScenes[0].sources.length);

  const cam = reimported.scenes[0].sources.find((s) => s.kind === 'camera');
  assert.ok(cam);
  assert.equal(cam.filters.chromaKeyEnabled, true);
  assert.equal(cam.filters.chromaKeySimilarity, 55);
  assert.equal(cam.filters.brightness, 120);
  assert.equal(cam.filters.blur, 6);
  assert.ok(reimported.audioPatches.length >= 2);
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

  const statsRes = dispatchObsWebSocketRequest(
    'GetStats',
    {},
    INITIAL_STUDIO_STATE,
    {
      isRecording: true,
      recordDurationSec: 120,
      activeFps: 59,
      renderSkippedFrames: 2,
      renderTotalFrames: 7200,
      outputSkippedFrames: 1,
      outputTotalFrames: 7200,
    }
  );
  assert.equal(statsRes.ok, true);
  assert.equal(statsRes.responseData.activeFps, 59);
  assert.equal(statsRes.responseData.renderSkippedFrames, 2);
  assert.equal(statsRes.responseData.outputSkippedFrames, 1);

  let savedReplay = false;
  const replayRes = dispatchObsWebSocketRequest(
    'SaveReplayBuffer',
    {},
    INITIAL_STUDIO_STATE,
    { isRecording: false, recordDurationSec: 0, replayBufferActive: true },
    { saveReplayBuffer: () => (savedReplay = true) }
  );
  assert.equal(replayRes.ok, true);
  assert.equal(savedReplay, true);

  let volDb = 0;
  const volRes = dispatchObsWebSocketRequest(
    'SetInputVolume',
    { inputName: 'Microphone / Aux', inputVolumeDb: -8.5 },
    INITIAL_STUDIO_STATE,
    { isRecording: false, recordDurationSec: 0 },
    { setChannelVolumeDb: (_id, db) => (volDb = db) }
  );
  assert.equal(volRes.ok, true);
  assert.equal(volDb, -8.5);
});

test('importObsSceneCollection converts OBS nanosecond sync offset to milliseconds', () => {
  const json = JSON.stringify({
    name: 'Sync Offset Test',
    scene_order: [{ name: 'Main' }],
    sources: [
      { name: 'Main', id: 'scene', settings: { items: [] } },
      { name: 'Mic', id: 'wasapi_input_capture', volume: 1, muted: false, sync: 120_000_000 },
    ],
  });
  const res = importObsSceneCollection(json);
  assert.equal(res.error, undefined);
  assert.equal(res.audioPatches.length, 1);
  assert.equal(res.audioPatches[0].syncOffsetMs, 120);
});
