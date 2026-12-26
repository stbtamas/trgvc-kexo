import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCategoryTemplateProfile,
  classifyGameCategory,
  DEFAULT_GAME_PROFILES,
  deleteGameProfile,
  profileToSettingsPatch,
  resolveGameProfileForTitle,
  upsertGameProfile,
} from './gameProfiles';

test('classifyGameCategory categorizes FPS, AAA cinematic, sim racing, and co-op games accurately', () => {
  assert.equal(classifyGameCategory('Call of Duty: Warzone'), 'competitive-fps');
  assert.equal(classifyGameCategory('Counter-Strike 2'), 'competitive-fps');
  assert.equal(classifyGameCategory('Assetto Corsa Competizione'), 'sim-racing');
  assert.equal(classifyGameCategory('Lethal Company'), 'coop-indie');
  assert.equal(classifyGameCategory('Black Myth: Wukong'), 'aaa-cinematic');
});

test('resolveGameProfileForTitle prioritizes user custom overrides over built-in defaults and synthesizes unknown games', () => {
  const customWarzone = {
    ...DEFAULT_GAME_PROFILES[0],
    id: 'custom-wz',
    fps: 120 as const,
    videoBitrateKbps: 50000,
    isCustom: true,
  };
  const merged = upsertGameProfile(DEFAULT_GAME_PROFILES, customWarzone);

  const resolved = resolveGameProfileForTitle('Call of Duty: Warzone', merged);
  assert.equal(resolved.matchedExisting, true);
  assert.equal(resolved.profile.fps, 120);
  assert.equal(resolved.profile.videoBitrateKbps, 50000);

  // Unknown newly released title gets an auto-generated category template
  const unknown = resolveGameProfileForTitle('Horizon Zero Dawn Remastered', merged);
  assert.equal(unknown.matchedExisting, false);
  assert.equal(unknown.profile.category, 'aaa-cinematic');
  assert.equal(unknown.profile.recordingCaptureMode, 'native-gpu-ffmpeg');
});

test('profileToSettingsPatch maps profile fields to StudioSettings and clamps bounds', () => {
  const profile = buildCategoryTemplateProfile('iRacing');
  assert.equal(profile.category, 'sim-racing');
  const patch = profileToSettingsPatch({
    ...profile,
    videoBitrateKbps: 999999,
    replayBufferSeconds: 5,
  });

  assert.equal(patch.activeGameName, 'iRacing');
  assert.equal(patch.zeroCopyCapture, false);
  assert.equal(patch.nativeGpuDirectCapture, true);
  assert.equal(patch.videoBitrateKbps, 120000);
  assert.equal(patch.replayBufferSeconds, 15);
  assert.equal(patch.gameModePriority, true);
  assert.equal(patch.autoRecordOnGameLaunch, undefined);

  const autoRecPatch = profileToSettingsPatch({
    ...profile,
    autoRecord: true,
  });
  assert.equal(autoRecPatch.autoRecordOnGameLaunch, true);
});

test('deleteGameProfile resets built-in defaults and removes custom entries', () => {
  const added = upsertGameProfile(DEFAULT_GAME_PROFILES, {
    id: 'gp-custom-test',
    gameName: 'My Custom Speedrun',
    category: 'coop-indie',
    resolution: '1920x1080',
    fps: 60,
    recordingCaptureMode: 'direct-game',
    videoBitrateKbps: 24000,
    replayBufferSeconds: 30,
    autoRecord: false,
    recordSystemAudio: true,
    recordMicAudio: true,
    lowOverheadPreview: true,
    isCustom: true,
  });
  assert.ok(added.some((p) => p.id === 'gp-custom-test'));

  const afterRemove = deleteGameProfile(added, 'gp-custom-test');
  assert.ok(!afterRemove.some((p) => p.id === 'gp-custom-test'));
});
