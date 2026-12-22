import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAudioStemTrackPlan,
  buildIsolatedGameTrackFilename,
  buildNativeRtmpFfmpegPlan,
  buildSanitizedRtmpUrl,
  computeMicNoiseGateGain,
  computeReconnectBackoffMs,
  evaluateNetworkAdaptiveBitrate,
  resolveCrashSafeMp4Config,
  resolveHdrToneMappingFilter,
} from './broadcastEnginePro';
import { createDefaultStreamConfig } from './livestreamEngine';
import { DEFAULT_AUDIO_CHANNELS } from '../data/defaultStudio';

test('evaluateNetworkAdaptiveBitrate steps down on congestion and ramps up when stable', () => {
  const drop = evaluateNetworkAdaptiveBitrate({
    currentBitrateKbps: 12000,
    targetBitrateKbps: 12000,
    droppedFramesDelta: 14,
    packetsLostDelta: 0,
    rttMs: 45,
    stableSeconds: 10,
  });
  assert.equal(drop.status, 'stepping-down');
  assert.ok(drop.nextBitrateKbps < 12000);
  assert.equal(drop.nextStableSeconds, 0);

  const recover = evaluateNetworkAdaptiveBitrate({
    currentBitrateKbps: 8000,
    targetBitrateKbps: 12000,
    droppedFramesDelta: 0,
    packetsLostDelta: 0,
    rttMs: 32,
    stableSeconds: 5,
  });
  assert.equal(recover.status, 'recovering');
  assert.ok(recover.nextBitrateKbps > 8000);
});

test('computeReconnectBackoffMs grows exponentially and caps at 20s', () => {
  assert.equal(computeReconnectBackoffMs(1), 1500);
  assert.equal(computeReconnectBackoffMs(2), 3000);
  assert.equal(computeReconnectBackoffMs(3), 6000);
  assert.equal(computeReconnectBackoffMs(6), 20000);
});

test('buildSanitizedRtmpUrl blocks injection characters and non-RTMP schemes', () => {
  assert.equal(
    buildSanitizedRtmpUrl('rtmps://live.twitch.tv/app/', 'live_123456789'),
    'rtmps://live.twitch.tv/app/live_123456789'
  );
  assert.equal(buildSanitizedRtmpUrl('rtmps://live.twitch.tv/app', 'bad; rm -rf /'), null);
  assert.equal(buildSanitizedRtmpUrl('https://example.com/whip', 'secret'), null);
});

test('buildNativeRtmpFfmpegPlan generates single FLV and multi-target tee simulcast args safely', () => {
  const cfg = createDefaultStreamConfig('twitch');
  cfg.streamKey = 'live_primary_key_9999';
  cfg.multistreamEnabled = false;

  const single = buildNativeRtmpFfmpegPlan({
    config: cfg,
    encoderName: 'h264_nvenc',
    width: 1920,
    height: 1080,
  });
  assert.equal(single.valid, true);
  assert.equal(single.targets.length, 1);
  assert.ok(single.ffmpegArgs.includes('h264_nvenc'));
  assert.ok(single.ffmpegArgs.includes('flv'));
  assert.ok(!single.redactedSummary.includes('live_primary_key_9999'));

  cfg.multistreamEnabled = true;
  cfg.secondaryPlatformIds = ['youtube', 'kick'];
  const multi = buildNativeRtmpFfmpegPlan({
    config: cfg,
    secondaryKeys: {
      youtube: 'yt_key_abcd',
      kick: 'kick_key_efgh',
    },
    encoderName: 'libx264',
    width: 1920,
    height: 1080,
  });
  assert.equal(multi.valid, true);
  assert.equal(multi.targets.length, 3);
  assert.ok(multi.ffmpegArgs.includes('tee'));
  const teeArg = multi.ffmpegArgs[multi.ffmpegArgs.length - 1];
  assert.ok(teeArg.includes('onfail=ignore'));
  assert.ok(!multi.redactedSummary.includes('yt_key_abcd'));
});

test('crash-safe fMP4, HDR tone mapping, multi-track stems, and noise gate behave deterministically', () => {
  const fmp4 = resolveCrashSafeMp4Config(true);
  assert.equal(fmp4.fastStart, 'fragmented');
  assert.equal(fmp4.minFragmentDuration, 2);

  assert.equal(resolveHdrToneMappingFilter('off'), '');
  assert.ok(resolveHdrToneMappingFilter('auto-sdr').includes('brightness'));
  assert.ok(resolveHdrToneMappingFilter('filmic').includes('contrast'));

  const stemPlan = buildAudioStemTrackPlan(
    {
      splitAudioTracksEnabled: true,
      vodAudioTrackExclusion: true,
      micNoiseGateEnabled: true,
      micNoiseGateThresholdDb: -44,
    },
    DEFAULT_AUDIO_CHANNELS
  );
  assert.equal(stemPlan.recordMasterMix, true);
  assert.equal(stemPlan.recordIsolatedMicStem, true);
  assert.equal(stemPlan.recordIsolatedGameStem, true);
  assert.equal(stemPlan.excludeMediaFromVodBroadcast, true);
  assert.ok(stemPlan.micNoiseGateThresholdLinear > 0);
  assert.equal(buildIsolatedGameTrackFilename('Warzone_2026.mp4'), 'Warzone_2026_Game_Track.webm');

  const closed = computeMicNoiseGateGain({
    micPeakLinear: 0.001,
    thresholdLinear: 0.02,
    enabled: true,
    isGateOpen: false,
  });
  assert.equal(closed.nextGateOpen, false);
  assert.ok(closed.gain < 0.1);

  const opened = computeMicNoiseGateGain({
    micPeakLinear: 0.08,
    thresholdLinear: 0.02,
    enabled: true,
    isGateOpen: false,
  });
  assert.equal(opened.nextGateOpen, true);
  assert.equal(opened.gain, 1.0);
});
