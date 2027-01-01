import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHybridMp4FinalizeArgs,
  buildObsNvencArgs,
  computeAudioDriftCorrection,
  computeObsThreeTierStats,
  createDynamicBitrateState,
  resolveHybridMp4Config,
  resolveObsNvencProfile,
  stepDynamicBitrate,
} from './obsArchitecture';

test('buildObsNvencArgs mirrors OBS Studio NVENC profiles including split encode and VBR Target Quality', () => {
  const safe = buildObsNvencArgs({
    profile: 'safe-gaming',
    encoder: 'h264_nvenc',
    fps: 120,
    rateControl: 'vbr',
    bitrateKbps: 28000,
    cqLevel: 20,
  });
  assert.ok(safe.includes('p1'));
  assert.ok(safe.includes('-rc-lookahead'));
  assert.equal(safe[safe.indexOf('-rc-lookahead') + 1], '0');
  assert.equal(safe[safe.indexOf('-bf') + 1], '0');
  assert.equal(safe[safe.indexOf('-surfaces') + 1], '12');
  assert.equal(safe[safe.indexOf('-forced-idr') + 1], '1');
  assert.equal(safe[safe.indexOf('-delay') + 1], '0');
  assert.equal(safe.includes('-zerolatency'), false);
  assert.equal(safe.includes('-no-scenecut'), false);
  assert.equal(safe.includes('-multipass'), false);
  assert.equal(safe.includes('-split_encode_mode'), false);

  const safeAv1 = buildObsNvencArgs({
    profile: 'safe-gaming',
    encoder: 'av1_nvenc',
    fps: 60,
    rateControl: 'vbr',
    bitrateKbps: 28000,
    cqLevel: 20,
  });
  assert.equal(safeAv1.includes('-delay'), false);
  assert.equal(safeAv1.includes('-zerolatency'), false);
  assert.equal(safeAv1.includes('-no-scenecut'), false);

  const split = buildObsNvencArgs({
    profile: 'dual-nvenc-split',
    encoder: 'av1_nvenc',
    fps: 60,
    rateControl: 'vbr_tq',
    bitrateKbps: 36000,
    cqLevel: 18,
  });
  assert.ok(split.includes('p4'));
  assert.ok(split.includes('-multipass'));
  assert.ok(split.includes('qres'));
  assert.ok(split.includes('-split_encode_mode'));
  assert.ok(split.includes('forced'));
  assert.equal(split[split.indexOf('-spatial-aq') + 1], '1');
  assert.equal(split[split.indexOf('-aq-strength') + 1], '8');

  const balancedCqp = buildObsNvencArgs({
    profile: 'balanced',
    encoder: 'h264_nvenc',
    fps: 60,
    rateControl: 'cqp',
    bitrateKbps: 22000,
    cqLevel: 19,
  });
  assert.ok(balancedCqp.includes('p4'));
  assert.equal(balancedCqp[balancedCqp.indexOf('-multipass') + 1], 'qres');
  assert.equal(balancedCqp[balancedCqp.indexOf('-spatial-aq') + 1], '1');
  assert.equal(balancedCqp[balancedCqp.indexOf('-aq-strength') + 1], '8');
  assert.equal(balancedCqp[balancedCqp.indexOf('-bf') + 1], '2');
  const maxRateVal = Number.parseInt(balancedCqp[balancedCqp.indexOf('-maxrate') + 1], 10);
  assert.ok(maxRateVal >= 60000, `Expected CQP burst maxrate >= 60000k, got ${maxRateVal}`);

  assert.equal(resolveObsNvencProfile('unknown-value').id, 'safe-gaming');
});

test('resolveHybridMp4Config and buildHybridMp4FinalizeArgs implement OBS 30.2+ Hybrid MP4', () => {
  const safeMux = resolveHybridMp4Config(true);
  assert.equal(safeMux.extension, 'mp4');
  assert.equal(safeMux.requiresFinalizeOnStop, true);
  assert.ok(safeMux.movflags.includes('frag_keyframe'));
  assert.ok(safeMux.movflags.includes('negative_cts_offsets'));

  const finalize = buildHybridMp4FinalizeArgs('C:/Rec/match.frag.mp4', 'C:/Rec/match.mp4');
  assert.ok(finalize.includes('copy'));
  assert.ok(finalize.includes('+faststart'));
  assert.equal(finalize[finalize.length - 1], 'C:/Rec/match.mp4');
});

test('stepDynamicBitrate steps down on congestion, holds during cooldown, and recovers slowly', () => {
  const initial = createDynamicBitrateState(10000);
  const drop1 = stepDynamicBitrate(initial, {
    nowMs: 1000,
    speed: 0.85,
    rttMs: 280,
    droppedDelta: 8,
    actualBitrateKbps: 8000,
  });
  assert.equal(drop1.changed, true);
  assert.equal(drop1.state.status, 'stepping-down');
  assert.ok(drop1.state.currentBitrateKbps < 10000);

  // Too soon for another mild step-down (cooldown)
  const hold = stepDynamicBitrate(drop1.state, {
    nowMs: 2500,
    speed: 0.88,
    rttMs: 270,
    droppedDelta: 6,
    actualBitrateKbps: 8000,
  });
  assert.equal(hold.changed, false);
  assert.equal(hold.state.status, 'holding');

  // Clean uplink starts stability timer, still holding before 12s
  const cleanEarly = stepDynamicBitrate(hold.state, {
    nowMs: 5000,
    speed: 1.0,
    rttMs: 24,
    droppedDelta: 0,
    actualBitrateKbps: drop1.state.currentBitrateKbps,
  });
  assert.equal(cleanEarly.changed, false);

  // After 12s+ clean uplink, step back up gradually
  const recover = stepDynamicBitrate(cleanEarly.state, {
    nowMs: 18000,
    speed: 1.0,
    rttMs: 22,
    droppedDelta: 0,
    actualBitrateKbps: cleanEarly.state.currentBitrateKbps,
  });
  assert.equal(recover.changed, true);
  assert.ok(recover.state.currentBitrateKbps > drop1.state.currentBitrateKbps);
});

test('computeObsThreeTierStats separates rendering, encoding, and network bottlenecks', () => {
  const clean = computeObsThreeTierStats({
    activeFps: 60,
    targetFps: 60,
    totalFrames: 3600,
    encoderDroppedFrames: 0,
    networkDroppedFrames: 0,
    gpuLoadPct: 72,
  });
  assert.equal(clean.primaryBottleneck, 'none');

  // 1-2 startup frames must NEVER flash false "Encoder overloaded"
  const minorStartupDrop = computeObsThreeTierStats({
    activeFps: 59,
    targetFps: 60,
    totalFrames: 120,
    encoderDroppedFrames: 4,
    networkDroppedFrames: 0,
    gpuLoadPct: 55,
  });
  assert.equal(minorStartupDrop.primaryBottleneck, 'none');

  const renderLag = computeObsThreeTierStats({
    activeFps: 52,
    targetFps: 60,
    totalFrames: 1000,
    encoderDroppedFrames: 80,
    networkDroppedFrames: 0,
    gpuLoadPct: 99,
  });
  assert.equal(renderLag.primaryBottleneck, 'rendering');
  assert.ok(renderLag.renderMissedFrames > 0);

  const encLag = computeObsThreeTierStats({
    activeFps: 48,
    targetFps: 60,
    totalFrames: 1000,
    encoderDroppedFrames: 90,
    networkDroppedFrames: 0,
    gpuLoadPct: 68,
  });
  assert.equal(encLag.primaryBottleneck, 'encoding');

  const netLag = computeObsThreeTierStats({
    activeFps: 60,
    targetFps: 60,
    totalFrames: 1000,
    encoderDroppedFrames: 0,
    networkDroppedFrames: 120,
    gpuLoadPct: 65,
  });
  assert.equal(netLag.primaryBottleneck, 'network');
});

test('computeAudioDriftCorrection keeps multi-hour recordings in lip sync', () => {
  const ok = computeAudioDriftCorrection({ expectedSamples: 48000, actualSamples: 48200 });
  assert.equal(ok.action, 'none');

  const ahead = computeAudioDriftCorrection({ expectedSamples: 48000, actualSamples: 50400 });
  assert.equal(ahead.action, 'trim');
  assert.ok(ahead.adjustmentSamples < 0);

  const behind = computeAudioDriftCorrection({ expectedSamples: 48000, actualSamples: 45600 });
  assert.equal(behind.action, 'pad-silence');
  assert.ok(behind.adjustmentSamples > 0);

  const severe = computeAudioDriftCorrection({ expectedSamples: 48000, actualSamples: 60000 });
  assert.equal(severe.action, 'hard-resync');
});
