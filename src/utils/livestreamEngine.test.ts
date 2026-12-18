import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS } from '../data/defaultStudio';
import {
  applyStreamQualityProfile,
  buildSafeDesktopRtmpsCommand,
  createDefaultStreamConfig,
  evaluateStreamSafety,
  maskStreamKey,
  STREAM_PLATFORM_PRESETS,
  STREAM_QUALITY_PROFILES,
  validateStreamEndpointUrl,
} from './livestreamEngine';

test('STREAM_PLATFORM_PRESETS covers YouTube 2K60, Twitch, Kick, TikTok, Facebook, X, Trovo, and WHIP', () => {
  const ids = STREAM_PLATFORM_PRESETS.map((p) => p.id);
  for (const required of ['youtube', 'twitch', 'kick', 'tiktok', 'facebook', 'x-live', 'trovo', 'whip-direct']) {
    assert.ok(ids.includes(required as never), `Missing platform preset: ${required}`);
  }
  const yt = createDefaultStreamConfig('youtube');
  assert.equal(yt.resolution, '2560x1440');
  assert.equal(yt.fps, 60);
  assert.equal(yt.bitrateKbps, 18000);

  assert.ok(STREAM_QUALITY_PROFILES.some((p) => p.id === 'live-2k-max'));
  const ultra2k = applyStreamQualityProfile(yt, 'live-2k-ultra');
  assert.equal(ultra2k.resolution, '2560x1440');
  assert.equal(ultra2k.bitrateKbps, 24000);
});

test('maskStreamKey hides sensitive tokens while showing only last 4 chars', () => {
  assert.equal(maskStreamKey(''), 'Not set');
  assert.equal(maskStreamKey('short'), '••••••••');
  const masked = maskStreamKey('live_9812345_secretkey_ab9f');
  assert.ok(masked.endsWith('ab9f'));
  assert.ok(!masked.includes('secretkey'));
});

test('validateStreamEndpointUrl enforces encrypted transports and blocks unsafe/SSRF URLs', () => {
  assert.equal(validateStreamEndpointUrl('rtmps://a.rtmps.youtube.com/live2', 'rtmps').encrypted, true);
  assert.equal(validateStreamEndpointUrl('rtmp://live.example.com/app', 'rtmps').encrypted, false);
  assert.equal(validateStreamEndpointUrl('javascript:alert(1)', 'rtmps').valid, false);
  assert.equal(validateStreamEndpointUrl('http://live.example.com/whip', 'whip').valid, false);
  assert.equal(validateStreamEndpointUrl('https://127.0.0.1/whip', 'whip').valid, false);
  assert.equal(validateStreamEndpointUrl('https://169.254.169.254/latest', 'whip').valid, false);
  assert.equal(validateStreamEndpointUrl('https://customer.cloudflarestream.com/whip', 'whip').valid, true);
});

test('evaluateStreamSafety requires key & encrypted URL before broadcast readiness', () => {
  const cfg = createDefaultStreamConfig('youtube');
  const withoutKey = evaluateStreamSafety(cfg, DEFAULT_SETTINGS);
  assert.equal(withoutKey.readyToBroadcast, false);

  const withKey = evaluateStreamSafety(
    { ...cfg, streamKey: 'yt-live-1234-5678-90ab' },
    DEFAULT_SETTINGS
  );
  assert.equal(withKey.readyToBroadcast, true);
  assert.equal(withKey.score, 100);
});

test('buildSafeDesktopRtmpsCommand never embeds raw stream key into output', () => {
  const cfg = {
    ...createDefaultStreamConfig('twitch'),
    streamKey: 'live_super_secret_token_9999',
  };
  const cmd = buildSafeDesktopRtmpsCommand(cfg);
  assert.ok(cmd.includes('$KEXO_STREAM_KEY'));
  assert.ok(!cmd.includes('live_super_secret_token_9999'));
});
