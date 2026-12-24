import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLosslessTrimArgs,
  buildNativeReplayBufferArgs,
  computeReplayRingSlots,
  describeCqpQualityLevel,
  resolvePreviewPowerState,
  selectReplaySegmentsForWindow,
} from './performanceOpt';
import { buildNativeGpuCapturePlan } from './ultimateSuite';

test('resolvePreviewPowerState suspends preview when hidden or during Native GPU recording', () => {
  const hiddenIdle = resolvePreviewPowerState({
    documentHidden: true,
    isVisibleTab: true,
    isRecording: false,
    isLive: false,
    isNativeOrDirectPassthrough: true,
    autoPausePreviewWhileGaming: true,
    lowOverheadPreview: false,
  });
  assert.equal(hiddenIdle.mode, 'paused-hidden');
  assert.equal(hiddenIdle.shouldDrawCanvas, false);
  assert.equal(hiddenIdle.shouldAnimateMeters, false);

  // When canvas feeds a live stream, keep drawing even if hidden
  const hiddenLive = resolvePreviewPowerState({
    documentHidden: true,
    isVisibleTab: true,
    isRecording: false,
    isLive: true,
    isNativeOrDirectPassthrough: false,
    autoPausePreviewWhileGaming: true,
    lowOverheadPreview: false,
  });
  assert.equal(hiddenLive.shouldDrawCanvas, true);

  // Native GPU / direct game passthrough recording auto-pauses preview
  const nativeRec = resolvePreviewPowerState({
    documentHidden: false,
    isVisibleTab: true,
    isRecording: true,
    isLive: false,
    isNativeOrDirectPassthrough: true,
    autoPausePreviewWhileGaming: true,
    lowOverheadPreview: false,
  });
  assert.equal(nativeRec.mode, 'paused-native-gpu');
  assert.equal(nativeRec.shouldDrawCanvas, false);

  // If user disables auto-pause, falls back cleanly to eco or active
  const activeEco = resolvePreviewPowerState({
    documentHidden: false,
    isVisibleTab: true,
    isRecording: true,
    isLive: false,
    isNativeOrDirectPassthrough: true,
    autoPausePreviewWhileGaming: false,
    lowOverheadPreview: true,
  });
  assert.equal(activeEco.mode, 'eco');
  assert.equal(activeEco.shouldDrawCanvas, true);
});

test('buildLosslessTrimArgs builds shell-free stream-copy args and rejects invalid ranges', () => {
  const valid = buildLosslessTrimArgs({
    inputPath: '/recordings/match_4k60.mp4',
    outputPath: '/recordings/match_4k60_clip.mp4',
    startSec: 12.5,
    endSec: 45.0,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.durationSec, 32.5);
  assert.ok(valid.args.includes('-c'));
  assert.ok(valid.args.includes('copy'));
  assert.ok(valid.args.includes('-map'));
  assert.equal(valid.args[valid.args.indexOf('-ss') + 1], '12.500');
  assert.equal(valid.args[valid.args.indexOf('-t') + 1], '32.500');

  const badRange = buildLosslessTrimArgs({
    inputPath: '/a.mp4',
    outputPath: '/b.mp4',
    startSec: 40,
    endSec: 20,
  });
  assert.equal(badRange.ok, false);

  const badPath = buildLosslessTrimArgs({
    inputPath: '/a.mp4\nrm -rf /',
    outputPath: '/b.mp4',
    startSec: 0,
    endSec: 10,
  });
  assert.equal(badPath.ok, false);
});

test('native rolling replay buffer ring slots and chronological window selection', () => {
  assert.equal(computeReplayRingSlots(60, 5), 14);
  assert.equal(computeReplayRingSlots(30, 5), 8);

  const segs = [
    { filePath: '/tmp/seg_003.ts', mtimeMs: 3000, sizeBytes: 1000 },
    { filePath: '/tmp/seg_001.ts', mtimeMs: 1000, sizeBytes: 1000 },
    { filePath: '/tmp/seg_004.ts', mtimeMs: 4000, sizeBytes: 1000 },
    { filePath: '/tmp/seg_002.ts', mtimeMs: 2000, sizeBytes: 1000 },
    { filePath: '/tmp/seg_000.ts', mtimeMs: 500, sizeBytes: 0 }, // empty segment ignored
  ];
  const picked = selectReplaySegmentsForWindow(segs, 10, 5);
  assert.deepEqual(
    picked.map((s) => s.filePath),
    ['/tmp/seg_003.ts', '/tmp/seg_004.ts']
  );

  const base = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['av1_nvenc', 'hevc_nvenc', 'h264_nvenc'],
    preferredCodec: 'av1-10bit',
    supportsDdagrab: true,
    fps: 60,
    width: 2560,
    height: 1440,
    bitrateKbps: 28000,
    cqLevel: 18,
    outputPath: 'C:/Rec/out.mp4',
    crashSafeFragmented: true,
  });

  const ring = buildNativeReplayBufferArgs({
    baseCaptureArgs: base.ffmpegArgs,
    segmentPatternPath: 'C:/Temp/kexo_ring_%03d.ts',
    targetSeconds: 60,
    segmentSeconds: 5,
  });
  assert.equal(ring.ok, true);
  assert.equal(ring.segmentWrap, 14);
  assert.ok(ring.args.includes('-f'));
  assert.ok(ring.args.includes('segment'));
  assert.ok(ring.args.includes('-segment_wrap'));
  assert.equal(ring.args[ring.args.length - 1], 'C:/Temp/kexo_ring_%03d.ts');
  assert.ok(!ring.args.includes('mp4'));
});

test('buildNativeGpuCapturePlan supports GPU CQP Constant Quality and Multi-Track Game + Mic audio', () => {
  const plan = buildNativeGpuCapturePlan({
    platform: 'win32',
    availableEncoders: ['hevc_nvenc', 'h264_nvenc'],
    preferredCodec: 'hevc-10bit',
    supportsDdagrab: true,
    fps: 60,
    width: 2560,
    height: 1440,
    bitrateKbps: 30000,
    rateControl: 'cqp',
    cqLevel: 18,
    outputPath: 'C:/Rec/cqp_multitrack.mp4',
    crashSafeFragmented: true,
    audioInputDevice: 'Stereo Mix (Realtek)',
    micAudioInputDevice: 'HyperX QuadCast',
    multiTrackAudio: true,
  });

  // CQP mode sets -b:v 0 with -cq 18 on NVENC
  const bvIdx = plan.ffmpegArgs.indexOf('-b:v');
  assert.notEqual(bvIdx, -1);
  assert.equal(plan.ffmpegArgs[bvIdx + 1], '0');
  assert.equal(plan.ffmpegArgs[plan.ffmpegArgs.indexOf('-cq') + 1], '18');

  // Both audio devices are attached BEFORE -filter_complex and mapped to Track 0 (Game) & Track 1 (Mic)
  const fcIdx = plan.ffmpegArgs.indexOf('-filter_complex');
  const gameAudioIdx = plan.ffmpegArgs.indexOf('audio=Stereo Mix (Realtek)');
  const micAudioIdx = plan.ffmpegArgs.indexOf('audio=HyperX QuadCast');
  assert.ok(gameAudioIdx > 0 && gameAudioIdx < fcIdx);
  assert.ok(micAudioIdx > gameAudioIdx && micAudioIdx < fcIdx);
  assert.ok(plan.ffmpegArgs.includes('0:a:0'));
  assert.ok(plan.ffmpegArgs.includes('1:a:0'));
  assert.ok(plan.ffmpegArgs.includes('title=Game Audio'));
  assert.ok(plan.ffmpegArgs.includes('title=Microphone'));

  const cqpSummary = describeCqpQualityLevel(18);
  assert.equal(cqpSummary.tierLabel, 'Indistinguishable');
  assert.ok(cqpSummary.estimatedSavingsPct >= 30);
});
