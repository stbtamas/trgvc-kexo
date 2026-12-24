import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateAltTabPrivacyTransition,
  buildHdrFfmpegSpec,
  buildThreeTrackAudioPlan,
  validateAndBuildSrtUrl,
  buildDualEncodeSummary,
  evaluateBandwidthFor2k60,
} from './captureStreamPro';

describe('captureStreamPro — Auto-Freeze on Alt+Tab', () => {
  it('freezes the last game frame when Alt+Tab happens during live or recording', () => {
    const res = evaluateAltTabPrivacyTransition({
      mode: 'freeze-frame',
      previousGameActive: true,
      currentGameActive: false,
      isRecording: true,
      isLive: false,
      activeSceneId: 'scene-gameplay',
      brbSceneId: 'scene-brb',
      savedSceneBeforeAltTab: null,
    });
    assert.equal(res.isProtected, true);
    assert.equal(res.shouldFreezeCanvas, true);
    assert.equal(res.targetSceneId, null);
    assert.match(res.bannerLabel || '', /Frozen/i);
  });

  it('switches to BRB scene on Alt+Tab and restores gameplay scene on return', () => {
    const away = evaluateAltTabPrivacyTransition({
      mode: 'switch-brb',
      previousGameActive: true,
      currentGameActive: false,
      isRecording: false,
      isLive: true,
      activeSceneId: 'scene-gameplay',
      brbSceneId: 'scene-brb',
      savedSceneBeforeAltTab: null,
    });
    assert.equal(away.isProtected, true);
    assert.equal(away.shouldFreezeCanvas, false);
    assert.equal(away.targetSceneId, 'scene-brb');
    assert.equal(away.nextSavedSceneId, 'scene-gameplay');

    const back = evaluateAltTabPrivacyTransition({
      mode: 'switch-brb',
      previousGameActive: false,
      currentGameActive: true,
      isRecording: false,
      isLive: true,
      activeSceneId: 'scene-brb',
      brbSceneId: 'scene-brb',
      savedSceneBeforeAltTab: away.nextSavedSceneId,
    });
    assert.equal(back.isProtected, false);
    assert.equal(back.targetSceneId, 'scene-gameplay');
    assert.equal(back.nextSavedSceneId, null);
  });

  it('does nothing when mode is off', () => {
    const res = evaluateAltTabPrivacyTransition({
      mode: 'off',
      previousGameActive: true,
      currentGameActive: false,
      isRecording: true,
      isLive: true,
      activeSceneId: 'scene-gameplay',
      brbSceneId: 'scene-brb',
      savedSceneBeforeAltTab: null,
    });
    assert.equal(res.isProtected, false);
    assert.equal(res.shouldFreezeCanvas, false);
  });
});

describe('captureStreamPro — HDR10 & Tone-Mapping', () => {
  it('produces true 10-bit PQ BT.2020 color tags for hdr10-passthrough on HEVC/AV1', () => {
    const spec = buildHdrFfmpegSpec('hdr10-passthrough', 'hevc_nvenc');
    assert.equal(spec.isHdr10, true);
    assert.equal(spec.pixelFormatHint, 'p010le');
    assert.ok(spec.colorArgs.includes('bt2020'));
    assert.ok(spec.colorArgs.includes('smpte2084'));
    assert.ok(spec.colorArgs.includes('bt2020nc'));
  });

  it('produces BT.709 SDR tone-mapping filter for auto-sdr and filmic modes', () => {
    const autoSdr = buildHdrFfmpegSpec('auto-sdr', 'h264_nvenc');
    assert.equal(autoSdr.isHdr10, false);
    assert.ok(autoSdr.colorArgs.includes('bt709'));
    assert.ok(autoSdr.videoFilterAppend && autoSdr.videoFilterAppend.includes('eq='));

    const filmic = buildHdrFfmpegSpec('filmic', 'av1_nvenc');
    assert.equal(filmic.isHdr10, false);
    assert.ok(filmic.videoFilterAppend && filmic.videoFilterAppend.includes('contrast=1.18'));
  });
});

describe('captureStreamPro — 3-Track Per-App Audio Isolation', () => {
  it('maps Game, Discord/Voice, and Microphone to 3 labeled tracks with deduplication', () => {
    const plan = buildThreeTrackAudioPlan({
      gameDevice: 'Game Capture Audio (WASAPI)',
      commsDevice: 'CABLE Output (Discord Voice)',
      micDevice: 'Shure MV7 USB Microphone',
      enabled: true,
      excludeBrowserMusic: true,
    });
    assert.equal(plan.trackCount, 3);
    assert.deepEqual(
      plan.tracks.map((t) => t.title),
      ['Game Audio', 'Discord & Voice', 'Microphone']
    );
    assert.ok(plan.metadataArgs.includes('-metadata:s:a:1'));
    assert.ok(plan.metadataArgs.includes('title=Discord & Voice'));
    assert.ok(plan.metadataArgs.includes('title=Microphone'));
    assert.equal(plan.browserMusicExcluded, true);
  });

  it('deduplicates identical devices and falls back to 1 track when disabled', () => {
    const dedup = buildThreeTrackAudioPlan({
      gameDevice: 'Stereo Mix',
      commsDevice: 'stereo mix',
      micDevice: 'USB Mic',
      enabled: true,
    });
    assert.equal(dedup.trackCount, 2);

    const single = buildThreeTrackAudioPlan({
      gameDevice: 'Stereo Mix',
      commsDevice: 'Discord Cable',
      micDevice: 'USB Mic',
      enabled: false,
    });
    assert.equal(single.trackCount, 1);
  });
});

describe('captureStreamPro — SRT Low-Latency Validation', () => {
  it('builds a valid encrypted SRT URL and redacts passphrase from safe output', () => {
    const res = validateAndBuildSrtUrl({
      rawUrl: 'srt://live-ingest.kexo.tv:9000',
      latencyMs: 180,
      passphrase: 'super-secret-kexo-key',
      streamId: 'publish/kexo2k60',
    });
    assert.equal(res.valid, true);
    assert.equal(res.encrypted, true);
    assert.equal(res.latencyMs, 180);
    assert.ok(res.fullUrl?.includes('latency=180000'));
    assert.ok(res.fullUrl?.includes('passphrase=super-secret-kexo-key'));
    assert.ok(res.redactedUrl?.includes('passphrase=%2A%2A%2A') || res.redactedUrl?.includes('passphrase=***'));
    assert.ok(!res.redactedUrl?.includes('super-secret-kexo-key'));
  });

  it('rejects non-srt schemes, shell injection chars, and short passphrases', () => {
    const badScheme = validateAndBuildSrtUrl({ rawUrl: 'javascript:alert(1)' });
    assert.equal(badScheme.valid, false);

    const badChars = validateAndBuildSrtUrl({ rawUrl: 'srt://host:9000;rm -rf /' });
    assert.equal(badChars.valid, false);

    const shortKey = validateAndBuildSrtUrl({
      rawUrl: 'srt://ingest.example.com:9000',
      passphrase: 'short',
    });
    assert.equal(shortKey.valid, false);
  });
});

describe('captureStreamPro — Dual-Encode & 2K60 Bandwidth Evaluator', () => {
  it('computes dual-encode summary with higher SSD usage for 4K CQP than 2K CQP', () => {
    const twoK = buildDualEncodeSummary({
      streamResolution: '2560x1440',
      streamFps: 60,
      streamBitrateKbps: 18000,
      recordResolution: '2560x1440',
      recordFps: 60,
      recordCqLevel: 18,
    });
    const fourK = buildDualEncodeSummary({
      streamResolution: '2560x1440',
      streamFps: 60,
      streamBitrateKbps: 18000,
      recordResolution: '3840x2160',
      recordFps: 60,
      recordCqLevel: 18,
    });
    assert.ok(fourK.estimatedSsdMbPerMin > twoK.estimatedSsdMbPerMin);
    assert.match(twoK.streamLegLabel, /2560x1440/);
    assert.match(fourK.recordLegLabel, /3840x2160/);
  });

  it('classifies upload speeds accurately into 2K60 Ultra, 2K60 Ready, 2K60 Balanced, and 1080p60', () => {
    const ultra = evaluateBandwidthFor2k60({ uploadMbps: 42, jitterMs: 8, rttMs: 22 });
    assert.equal(ultra.tier, '2k60-ultra');
    assert.equal(ultra.supports2k60, true);
    assert.equal(ultra.recommendedBitrateKbps, 24000);

    const ready = evaluateBandwidthFor2k60({ uploadMbps: 26, jitterMs: 14, rttMs: 30 });
    assert.equal(ready.tier, '2k60-ready');
    assert.equal(ready.supports2k60, true);
    assert.equal(ready.recommendedBitrateKbps, 18000);

    const balanced = evaluateBandwidthFor2k60({ uploadMbps: 19, jitterMs: 24, rttMs: 45 });
    assert.equal(balanced.tier, '2k60-balanced');
    assert.equal(balanced.supports2k60, true);
    assert.equal(balanced.recommendedBitrateKbps, 14000);
    assert.equal(balanced.suggestSrt, true);

    const hd = evaluateBandwidthFor2k60({ uploadMbps: 11, jitterMs: 12, rttMs: 28 });
    assert.equal(hd.tier, '1080p60-safe');
    assert.equal(hd.supports2k60, false);
    assert.equal(hd.recommendedResolution, '1920x1080');
  });
});
