import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_STUDIO_STATE } from '../data/defaultStudio';
import {
  applyCloudBackupToState,
  buildCloudBackupPayload,
  buildRemoteDeckUrl,
  buildSrtDocument,
  computeGoalProgress,
  computeKdRatio,
  computePollBreakdown,
  formatSrtTimestamp,
  parseRemoteRouteParams,
  validateLocalBackupJson,
  wrapCaptionLines,
} from './studioProFeatures';

test('formatSrtTimestamp and buildSrtDocument produce valid SubRip captions', () => {
  assert.equal(formatSrtTimestamp(0), '00:00:00,000');
  assert.equal(formatSrtTimestamp(65.432), '00:01:05,432');
  assert.equal(formatSrtTimestamp(3661.5), '01:01:01,500');

  const srt = buildSrtDocument([
    { index: 1, startSec: 1.2, endSec: 3.4, text: 'Watch this clutch!' },
    { index: 2, startSec: 4.0, endSec: 4.1, text: '   ' },
    { index: 3, startSec: 5.0, endSec: 5.2, text: 'GG everyone' },
  ]);
  assert.ok(srt.includes('1\n00:00:01,200 --> 00:00:03,400\nWatch this clutch!'));
  // Minimum 0.6s cue duration enforced
  assert.ok(srt.includes('2\n00:00:05,000 --> 00:00:05,600\nGG everyone'));
});

test('wrapCaptionLines preserves the latest spoken lines cleanly', () => {
  const lines = wrapCaptionLines(
    'This is a live spoken gameplay callout right before the final round clutch on site A',
    30,
    2
  );
  assert.equal(lines.length, 2);
  assert.ok(lines[0].length <= 30);
  assert.ok(lines[1].length <= 30);
  assert.ok(lines[1].includes('site A'));
});

test('Stream Widget math calculates Goal %, Poll leader %, and K/D ratio cleanly', () => {
  const goal = computeGoalProgress(84, 100);
  assert.equal(goal.pct, 84);
  assert.equal(goal.ratio, 0.84);
  assert.equal(goal.label, '84 / 100 (84%)');

  const poll = computePollBreakdown([
    { id: 'a', label: 'Ascent', votes: 15 },
    { id: 'b', label: 'Bind', votes: 5 },
  ]);
  assert.equal(poll[0].pct, 75);
  assert.equal(poll[0].isLeader, true);
  assert.equal(poll[1].pct, 25);
  assert.equal(poll[1].isLeader, false);

  assert.equal(computeKdRatio(24, 8), '3.00');
  assert.equal(computeKdRatio(5, 0), '5.00');
});

test('Remote Stream Deck URL builder and route parser round-trip safely', () => {
  const url = buildRemoteDeckUrl('https://kexo.trgvc.club/', 'kexo_abc123', 'user_99');
  assert.equal(url, 'https://kexo.trgvc.club/?remote=1&session=kexo_abc123&uid=user_99');

  const parsed = parseRemoteRouteParams('?remote=1&session=kexo_abc123&uid=user_99');
  assert.equal(parsed.isRemote, true);
  assert.equal(parsed.sessionId, 'kexo_abc123');
  assert.equal(parsed.uid, 'user_99');

  const invalidUid = parseRemoteRouteParams('?remote=1&session=bad!id&uid=bad%20uid');
  assert.equal(invalidUid.isRemote, true);
  assert.equal(invalidUid.sessionId, 'badid');
  assert.equal(invalidUid.uid, null);
});

test('Cloud Studio Backup builds native-Map payload and restores cleanly across reinstalls', () => {
  const customState = {
    ...INITIAL_STUDIO_STATE,
    settings: {
      ...INITIAL_STUDIO_STATE.settings,
      resolution: 'custom' as const,
      customWidth: 3440,
      customHeight: 1440,
      fps: 90,
      videoBitrateKbps: 42000,
      cqLevel: 16,
      downscaleFilter: 'bicubic' as const,
      hardwareEncoder: 'nvenc' as const,
      storagePreset: 'archive-quality' as const,
      dualCanvasVerticalEnabled: true,
      privateHud: {
        ...INITIAL_STUDIO_STATE.settings.privateHud,
        enabled: true,
        corner: 'bottom-left' as const,
        opacity: 72,
        compact: true,
      },
      replayBufferSeconds: 60 as const,
      splitAudioTracksEnabled: true,
      streamTitle: 'Ranked Grind Night',
      hotkeys: {
        ...INITIAL_STUDIO_STATE.settings.hotkeys,
        startRecord: 'Ctrl+Alt+R',
        pauseResume: 'Ctrl+Alt+P',
        toggleHud: 'F4',
      },
    },
    audioChannels: INITIAL_STUDIO_STATE.audioChannels.map((ch) =>
      ch.id === 'ch-mic'
        ? { ...ch, volumeDb: -2.5, muted: true, filters: { ...ch.filters, compressor: false } }
        : ch
    ),
    widgets: {
      ...INITIAL_STUDIO_STATE.widgets,
      counter: {
        ...INITIAL_STUDIO_STATE.widgets.counter,
        wins: 7,
        kills: 42,
        deaths: 10,
      },
    },
  };

  const payload = buildCloudBackupPayload(customState, 'user_abc', 'Tournament PC', '2.9.0');
  assert.equal(payload.ownerUid, 'user_abc');
  assert.equal(payload.profileName, 'Tournament PC');
  assert.equal(payload.settings.fps, 90);
  assert.equal(payload.settings.videoBitrateKbps, 42000);
  assert.equal(payload.settings.customWidth, 3440);
  assert.equal(payload.settings.customHeight, 1440);
  assert.equal(payload.settings.hudCorner, 'bottom-left');
  assert.equal(payload.hotkeys.startRecord, 'Ctrl+Alt+R');
  assert.equal(payload.widgets.wins, 7);
  assert.ok(typeof payload.fullSettingsJson === 'string' && payload.fullSettingsJson.length > 50);
  assert.ok(Array.isArray(payload.sceneNames) && payload.sceneNames.length > 0);

  const restored = applyCloudBackupToState(INITIAL_STUDIO_STATE, payload);
  assert.equal(restored.settings.resolution, 'custom');
  assert.equal(restored.settings.customWidth, 3440);
  assert.equal(restored.settings.customHeight, 1440);
  assert.equal(restored.settings.fps, 90);
  assert.equal(restored.settings.videoBitrateKbps, 42000);
  assert.equal(restored.settings.cqLevel, 16);
  assert.equal(restored.settings.hardwareEncoder, 'nvenc');
  assert.equal(restored.settings.privateHud.corner, 'bottom-left');
  assert.equal(restored.settings.privateHud.opacity, 72);
  assert.equal(restored.settings.privateHud.compact, true);
  assert.equal(restored.settings.replayBufferSeconds, 60);
  assert.equal(restored.settings.splitAudioTracksEnabled, true);
  assert.equal(restored.settings.streamTitle, 'Ranked Grind Night');
  assert.equal(restored.settings.hotkeys.startRecord, 'Ctrl+Alt+R');
  assert.equal(restored.settings.hotkeys.pauseResume, 'Ctrl+Alt+P');
  assert.equal(restored.settings.hotkeys.toggleHud, 'F4');
  assert.equal(restored.settings.dualCanvasVerticalEnabled, true);
  assert.equal(restored.audioChannels.find((c) => c.id === 'ch-mic')?.muted, true);
  assert.equal(restored.audioChannels.find((c) => c.id === 'ch-mic')?.filters.compressor, false);
  assert.equal(restored.widgets.counter.wins, 7);
  assert.equal(restored.widgets.counter.kills, 42);

  // Pre-v2.17.3 cloud backups that saved forced 120 FPS auto-normalize to 2K 60 FPS H.265 (.mp4)
  const legacy120Payload = buildCloudBackupPayload(
    {
      ...INITIAL_STUDIO_STATE,
      settings: {
        ...INITIAL_STUDIO_STATE.settings,
        resolution: '1920x1080',
        fps: 120,
        format: 'av1-webm',
        nativeGpuCaptureCodec: 'av1-10bit',
        recordingContainerMode: 'mkv-auto-remux',
      },
    },
    'u-120',
    'Default Rig',
    '2.17.1',
  );
  const migratedFromLegacy120 = applyCloudBackupToState(INITIAL_STUDIO_STATE, legacy120Payload);
  assert.equal(migratedFromLegacy120.settings.fps, 60);
  assert.equal(migratedFromLegacy120.settings.resolution, '2560x1440');
  assert.equal(migratedFromLegacy120.settings.format, 'hevc-mp4');
  assert.equal(migratedFromLegacy120.settings.nativeGpuCaptureCodec, 'hevc-8bit');
  assert.equal(migratedFromLegacy120.settings.recordingContainerMode, 'hybrid-mp4');

  // Pre-v2.17.4 cloud backups that saved forced 120 FPS or nativeOnlyMode: true auto-normalize to 2K 60 FPS H.265 (.mp4) & hybrid mode
  const legacy2173Payload = buildCloudBackupPayload(
    {
      ...INITIAL_STUDIO_STATE,
      settings: {
        ...INITIAL_STUDIO_STATE.settings,
        nativeOnlyMode: true,
        preRollCountdownSec: 3,
        hotkeysEnabled: false,
        resolution: '2560x1440',
        fps: 120,
      },
    },
    'u-120',
    'Default Rig',
    '2.17.3',
  );
  const migratedFrom2173 = applyCloudBackupToState(INITIAL_STUDIO_STATE, legacy2173Payload);
  assert.equal(migratedFrom2173.settings.fps, 60);
  assert.equal(migratedFrom2173.settings.nativeOnlyMode, false);
  assert.equal(migratedFrom2173.settings.preRollCountdownSec, 0);
  assert.equal(migratedFrom2173.settings.hotkeysEnabled, true);

  // Explicit 120 FPS saved on v2.17.4+ is preserved
  const explicit2174Payload = buildCloudBackupPayload(
    {
      ...INITIAL_STUDIO_STATE,
      settings: {
        ...INITIAL_STUDIO_STATE.settings,
        resolution: '2560x1440',
        fps: 120,
      },
    },
    'u-120',
    'Default Rig',
    '2.17.4',
  );
  const restoredExplicit120 = applyCloudBackupToState(INITIAL_STUDIO_STATE, explicit2174Payload);
  assert.equal(restoredExplicit120.settings.fps, 120);
});

test('validateLocalBackupJson rejects invalid JSON and accepts valid Studio backup', () => {
  assert.equal(validateLocalBackupJson('{not json').ok, false);
  assert.equal(validateLocalBackupJson('{"scenes":[]}').ok, false);
  const ok = validateLocalBackupJson(JSON.stringify(INITIAL_STUDIO_STATE));
  assert.equal(ok.ok, true);
});
