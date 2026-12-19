import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUDIO_SPIKE_COOLDOWN_MS,
  computeAlertBannerProgress,
  computeInstantReplayProgress,
  computeVirtualCamFraming,
  createCustomSoundboardPad,
  createStreamAlertEvent,
  DEFAULT_SOUNDBOARD_PADS,
  matchSoundboardHotkey,
  sanitizeSquadClipInput,
  shouldTriggerAudioSpikeHighlight,
  SQUAD_CLIP_MAX_POSTER_CHARS,
} from './broadcastFx';

test('shouldTriggerAudioSpikeHighlight respects threshold, recording state, pause, and cooldown', () => {
  assert.equal(
    shouldTriggerAudioSpikeHighlight({
      enabled: true,
      isRecording: true,
      isPaused: false,
      micPeak: 0.85,
      threshold: 0.72,
      nowMs: 20_000,
      lastTriggeredMs: 0,
    }),
    true
  );

  // Blocked while paused or not recording
  assert.equal(
    shouldTriggerAudioSpikeHighlight({
      enabled: true,
      isRecording: true,
      isPaused: true,
      micPeak: 0.95,
      threshold: 0.72,
      nowMs: 20_000,
      lastTriggeredMs: 0,
    }),
    false
  );

  // Blocked during cooldown window
  assert.equal(
    shouldTriggerAudioSpikeHighlight({
      enabled: true,
      isRecording: true,
      isPaused: false,
      micPeak: 0.95,
      threshold: 0.72,
      nowMs: 25_000,
      lastTriggeredMs: 20_000,
    }),
    false
  );

  // Allowed once cooldown elapses
  assert.equal(
    shouldTriggerAudioSpikeHighlight({
      enabled: true,
      isRecording: true,
      isPaused: false,
      micPeak: 0.78,
      threshold: 0.72,
      nowMs: 20_000 + AUDIO_SPIKE_COOLDOWN_MS + 100,
      lastTriggeredMs: 20_000,
    }),
    true
  );
});

test('computeInstantReplayProgress computes 0.5x slow-mo remaining time and bounds progress', () => {
  const slow = computeInstantReplayProgress(4, 10, 0.5);
  assert.equal(slow.progress, 0.4);
  assert.equal(slow.remainingSec, 12);
  assert.equal(slow.speedLabel, '0.5x SLOW-MO');

  const normal = computeInstantReplayProgress(12, 10, 1.0);
  assert.equal(normal.progress, 1);
  assert.equal(normal.remainingSec, 0);
  assert.equal(normal.speedLabel, '1.0x LIVE');
});

test('matchSoundboardHotkey matches Shift+1..6 across code and shifted symbol keys', () => {
  const pad1 = matchSoundboardHotkey(
    { key: '!', code: 'Digit1', shiftKey: true, ctrlKey: false, altKey: false, metaKey: false },
    DEFAULT_SOUNDBOARD_PADS
  );
  assert.equal(pad1?.id, 'sfx-airhorn');

  const pad3 = matchSoundboardHotkey(
    { key: '#', shiftKey: true, ctrlKey: false, altKey: false, metaKey: false },
    DEFAULT_SOUNDBOARD_PADS
  );
  assert.equal(pad3?.id, 'sfx-victory');

  // Ignored when Ctrl is also pressed
  const blocked = matchSoundboardHotkey(
    { key: '1', code: 'Digit1', shiftKey: true, ctrlKey: true, altKey: false, metaKey: false },
    DEFAULT_SOUNDBOARD_PADS
  );
  assert.equal(blocked, null);

  const custom = createCustomSoundboardPad('Boom_Drop.mp3', 'data:audio/mp3;base64,AA==', 6);
  assert.equal(custom.label, 'Boom_Drop');
  assert.equal(custom.hotkey, 'Shift+7');
  assert.equal(custom.synthPreset, 'custom');
});

test('computeAlertBannerProgress animates slide-in, steady hold, slide-out, and expiration', () => {
  const ev = createStreamAlertEvent('subscriber', 'NEW SUB', 'Alex subbed!', '#E11D48', 4000, 1000);

  const enter = computeAlertBannerProgress(ev, 1180);
  assert.equal(enter.visible, true);
  assert.ok(enter.alpha > 0 && enter.alpha < 1);
  assert.ok(enter.slideOffsetY < 0);

  const hold = computeAlertBannerProgress(ev, 2500);
  assert.equal(hold.visible, true);
  assert.equal(hold.alpha, 1);
  assert.equal(hold.slideOffsetY, 0);

  const exit = computeAlertBannerProgress(ev, 4850);
  assert.equal(exit.visible, true);
  assert.ok(exit.alpha > 0 && exit.alpha < 1);

  const done = computeAlertBannerProgress(ev, 5100);
  assert.equal(done.visible, false);
});

test('computeVirtualCamFraming calculates studio face-center framing and clamps blur/feather', () => {
  const f = computeVirtualCamFraming(100, 200, 400, 300, {
    mode: 'blur',
    blurPx: 40,
    featherPct: 90,
    autoFaceCenter: true,
  });
  assert.equal(f.mode, 'blur');
  assert.equal(f.blurPx, 24);
  assert.equal(f.featherRatio, 0.65);
  assert.ok(f.drawW > 400);
  assert.ok(f.drawH > 300);
});

test('sanitizeSquadClipInput enforces strict Firestore schema bounds and strips oversized posters', () => {
  const valid = sanitizeSquadClipInput({
    authorUid: 'user_abc123',
    authorName: 'Alex Rivera',
    authorTag: 'alex#1337',
    title: '1v5 Valorant Ace Clutch',
    gameName: 'Valorant',
    durationSec: 28.4,
    aspect: '9:16',
    resolution: '720x1280',
    posterDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    shareUrl: 'https://clips.example.com/ace',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.payload.durationSec, 28);
    assert.equal(valid.payload.aspect, '9:16');
    assert.equal(valid.payload.likesCount, 0);
    assert.equal(valid.payload.visibility, 'squad');
    assert.equal(valid.payload.posterDataUrl, 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    assert.equal(valid.payload.shareUrl, 'https://clips.example.com/ace');
  }

  // Oversized poster (>65KB) and non-HTTPS URL are cleanly stripped
  const oversized = sanitizeSquadClipInput({
    authorUid: 'user_abc123',
    authorName: 'Alex',
    authorTag: 'alex#1337',
    title: 'Big Poster Test',
    gameName: 'CS2',
    durationSec: 15,
    aspect: '16:9',
    resolution: '1920x1080',
    posterDataUrl: `data:image/jpeg;base64,${'A'.repeat(SQUAD_CLIP_MAX_POSTER_CHARS + 10)}`,
    shareUrl: 'javascript:alert(1)',
  });
  assert.equal(oversized.ok, true);
  if (oversized.ok) {
    assert.equal(oversized.payload.posterDataUrl, '');
    assert.equal(oversized.payload.shareUrl, '');
  }

  // Invalid UID rejected
  const invalidUid = sanitizeSquadClipInput({
    authorUid: 'bad uid with spaces!',
    authorName: 'Alex',
    authorTag: 'alex#1337',
    title: 'Clip',
    gameName: 'CS2',
    durationSec: 10,
    aspect: '16:9',
    resolution: '1920x1080',
  });
  assert.equal(invalidUid.ok, false);
});
