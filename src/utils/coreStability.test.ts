import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignPcmByteLengthForStereoS16le,
  buildComfortSilencePcmChunk,
  computeAdaptiveRemuxTimeoutMs,
  computeAuthoritativeFfmpegFps,
  CRITICAL_DISK_FLOOR_MB,
  evaluateMidSessionCrashRecovery,
  evaluatePreflightDiskCheck,
  mapFormatToNativeGpuCodec,
  parseVaultWithBackupFallback,
  resolveEffectiveNativeCaptureCodec,
  shouldInjectComfortSilence,
  shouldShowNativeInGameHud,
  syncCodecSettingsPatch,
} from './coreStability';

test('evaluatePreflightDiskCheck blocks critically full drives and computes remaining minutes accurately', () => {
  // Unknown disk bytes (web fallback) -> allowed
  const unknown = evaluatePreflightDiskCheck({
    freeDiskBytes: null,
    estimatedBitrateKbps: 24000,
  });
  assert.equal(unknown.canStart, true);
  assert.equal(unknown.level, 'ok');

  // Critically full drive (120 MB < 256 MB floor) -> blocked cleanly
  const critical = evaluatePreflightDiskCheck({
    freeDiskBytes: 120 * 1024 * 1024,
    estimatedBitrateKbps: 24000,
  });
  assert.equal(critical.canStart, false);
  assert.equal(critical.level, 'critical');
  assert.ok(critical.reason?.includes(`${CRITICAL_DISK_FLOOR_MB} MB`));

  // Low disk warning (2.5 GB free) -> allowed with auto-save warning
  const low = evaluatePreflightDiskCheck({
    freeDiskBytes: 2.5 * 1024 * 1024 * 1024,
    estimatedBitrateKbps: 30000,
    lowWarningGb: 5,
  });
  assert.equal(low.canStart, true);
  assert.equal(low.level, 'low');
  assert.ok((low.availableMinutes ?? 0) > 0);

  // Healthy SSD (120 GB free) -> ok
  const healthy = evaluatePreflightDiskCheck({
    freeDiskBytes: 120 * 1024 * 1024 * 1024,
    estimatedBitrateKbps: 24000,
  });
  assert.equal(healthy.canStart, true);
  assert.equal(healthy.level, 'ok');
  assert.equal(healthy.reason, null);
  assert.ok((healthy.availableMinutes ?? 0) > 300);
});

test('evaluateMidSessionCrashRecovery classifies DXGI mode switches, GPU resets, and ENOSPC disk full', () => {
  // Disk full -> never auto-resume, preserve saved file
  const diskFull = evaluateMidSessionCrashRecovery({
    exitCode: 1,
    stderrMessage: 'av_interleaved_write_frame(): No space left on device',
    attemptCount: 0,
    recordedDurationSec: 1800,
    freeDiskBytes: 180 * 1024 * 1024,
  });
  assert.equal(diskFull.category, 'disk-full');
  assert.equal(diskFull.shouldAutoResume, false);

  // 1st DXGI display mode switch (exclusive fullscreen / HDR toggle) -> auto-resume primary
  const dxgiFirst = evaluateMidSessionCrashRecovery({
    exitCode: 1,
    stderrMessage: '[gf_ddagrab @ 0000] DXGI_ERROR_ACCESS_LOST (0x887A0026): output changes',
    attemptCount: 0,
    recordedDurationSec: 45,
    freeDiskBytes: 80 * 1024 * 1024 * 1024,
  });
  assert.equal(dxgiFirst.category, 'dxgi-mode-switch');
  assert.equal(dxgiFirst.shouldAutoResume, true);
  assert.equal(dxgiFirst.forceSafeMode, false);
  assert.equal(dxgiFirst.nextAttemptCount, 1);

  // GPU driver reset -> auto-resume directly in Safe Mode
  const gpuReset = evaluateMidSessionCrashRecovery({
    exitCode: 1,
    stderrMessage: 'CUDA error: device removed (0x887a0005)',
    attemptCount: 0,
    recordedDurationSec: 120,
    freeDiskBytes: 80 * 1024 * 1024 * 1024,
  });
  assert.equal(gpuReset.category, 'gpu-driver-reset');
  assert.equal(gpuReset.shouldAutoResume, true);
  assert.equal(gpuReset.forceSafeMode, true);

  // Max retries reached -> stop cleanly without infinite loop
  const exhausted = evaluateMidSessionCrashRecovery({
    exitCode: 1,
    stderrMessage: 'ddagrab failed',
    attemptCount: 2,
    maxAutoResumes: 2,
    recordedDurationSec: 10,
  });
  assert.equal(exhausted.shouldAutoResume, false);
});

test('computeAdaptiveRemuxTimeoutMs scales safely for 50GB+ marathon files and clamps bounds', () => {
  assert.equal(computeAdaptiveRemuxTimeoutMs(0), 120_000);
  assert.equal(computeAdaptiveRemuxTimeoutMs(500 * 1024 * 1024), 120_000);
  // 50 GB file should get > 4 minutes timeout so remux isn't killed mid-copy
  const fiftyGbTimeout = computeAdaptiveRemuxTimeoutMs(50 * 1024 * 1024 * 1024);
  assert.ok(fiftyGbTimeout >= 280_000 && fiftyGbTimeout <= 600_000);
  // Huge 500 GB file clamps to 600s max
  assert.equal(computeAdaptiveRemuxTimeoutMs(500 * 1024 * 1024 * 1024), 600_000);
});

test('comfort-silence audio watchdog uses disconnect-only 950ms default and enforces 4-byte stereo s16le alignment', () => {
  // Default disconnect-only threshold (950ms) ignores minor 250ms DX12 load-screen jitter so no extra samples drift PTS
  assert.equal(
    shouldInjectComfortSilence({ lastPcmTimestampMs: 1000, nowMs: 1350 }),
    false
  );
  assert.equal(
    shouldInjectComfortSilence({ lastPcmTimestampMs: 1000, nowMs: 1960 }),
    true
  );

  // 4-byte stereo s16le frame alignment trims trailing partial bytes cleanly
  assert.equal(alignPcmByteLengthForStereoS16le(4096), 4096);
  assert.equal(alignPcmByteLengthForStereoS16le(4099), 4096);
  assert.equal(alignPcmByteLengthForStereoS16le(3), 0);
  assert.equal(alignPcmByteLengthForStereoS16le(-12), 0);

  const silence = buildComfortSilencePcmChunk(48000, 2, 20);
  // 48000 * 0.020 = 960 frames * 2 channels * 2 bytes = 3840 bytes (divisible by 4-byte stereo frame)
  assert.equal(silence.byteLength, 3840);
  assert.equal(silence.byteLength % 4, 0);
  assert.equal(silence.every((b) => b === 0), true);
});

test('parseVaultWithBackupFallback recovers settings when primary JSON is truncated or zeroed by power loss', () => {
  const allow = (k: string) => k.startsWith('kexo_') || k.startsWith('trgvc_');
  const validBackup = JSON.stringify({
    trgvc_capvyr_state_v1: '{"fps":60}',
    kexo_native_recording_dir_v1: 'D:\\Captures',
    unrelated_key: 'ignored',
  });

  // Corrupt/truncated primary falls back to .bak cleanly
  const recovered = parseVaultWithBackupFallback('{"trgvc_capvyr_state_v1":', validBackup, allow);
  assert.equal(recovered.usedBackup, true);
  assert.equal(recovered.recoveredFromCorruption, true);
  assert.equal(recovered.vault.kexo_native_recording_dir_v1, 'D:\\Captures');
  assert.equal('unrelated_key' in recovered.vault, false);

  // Empty `{}` primary when backup has keys also recovers from backup
  const zeroed = parseVaultWithBackupFallback('{}', validBackup, allow);
  assert.equal(zeroed.usedBackup, true);
  assert.equal(zeroed.vault.trgvc_capvyr_state_v1, '{"fps":60}');

  // Valid primary is preferred over older backup
  const newerPrimary = JSON.stringify({ kexo_native_recording_dir_v1: 'E:\\FastNVMe' });
  const normal = parseVaultWithBackupFallback(newerPrimary, validBackup, allow);
  assert.equal(normal.usedBackup, false);
  assert.equal(normal.recoveredFromCorruption, false);
  assert.equal(normal.vault.kexo_native_recording_dir_v1, 'E:\\FastNVMe');
});

test('shouldShowNativeInGameHud shows strictly ONLY when a real game process is running and Kexo Studio is unfocused', () => {
  // Desktop idle (no running game) -> MUST be hidden even if HUD is enabled
  assert.equal(
    shouldShowNativeInGameHud({
      hudEnabled: true,
      detectedGameTitle: '',
      isStudioWindowFocused: false,
    }),
    false
  );
  assert.equal(
    shouldShowNativeInGameHud({
      hudEnabled: true,
      detectedGameTitle: null,
      isStudioWindowFocused: false,
    }),
    false
  );

  // Game actively running and game is in foreground (!isStudioWindowFocused) -> visible
  assert.equal(
    shouldShowNativeInGameHud({
      hudEnabled: true,
      detectedGameTitle: 'Counter-Strike 2',
      isStudioWindowFocused: false,
    }),
    true
  );

  // User Alt-Tabbed into Kexo Studio while game is open -> hidden so overlay never covers Kexo UI
  assert.equal(
    shouldShowNativeInGameHud({
      hudEnabled: true,
      detectedGameTitle: 'Counter-Strike 2',
      isStudioWindowFocused: true,
    }),
    false
  );

  // HUD toggled off via F8 -> hidden even in-game
  assert.equal(
    shouldShowNativeInGameHud({
      hudEnabled: false,
      detectedGameTitle: 'Counter-Strike 2',
      isStudioWindowFocused: false,
    }),
    false
  );
});

test('computeAuthoritativeFfmpegFps snaps minor pipe-flush jitter to locked 60/120 FPS while reporting genuine drops', () => {
  // 59 frames over 0.995s (~59.3 FPS pipe jitter) snaps cleanly to 60 FPS target instead of reading 55-58
  assert.equal(
    computeAuthoritativeFfmpegFps({
      prevFrames: 100,
      currFrames: 159,
      prevOutTimeUs: 1_666_666,
      currOutTimeUs: 2_650_000,
      prevWallMs: 1000,
      currWallMs: 1995,
      targetFps: 60,
    }),
    60
  );

  // 119 frames over 1.00s at 120 FPS target snaps cleanly to 120 FPS (never capped at 55 or 60!)
  assert.equal(
    computeAuthoritativeFfmpegFps({
      prevFrames: 240,
      currFrames: 359,
      prevOutTimeUs: 2_000_000,
      currOutTimeUs: 2_991_666,
      prevWallMs: 2000,
      currWallMs: 3000,
      targetFps: 120,
    }),
    120
  );

  // Genuine encoder overload (42 frames over 1.00s vs 60 FPS target) reports real 42 FPS drop
  assert.equal(
    computeAuthoritativeFfmpegFps({
      prevFrames: 100,
      currFrames: 142,
      prevOutTimeUs: 1_666_666,
      currOutTimeUs: 2_366_666,
      prevWallMs: 1000,
      currWallMs: 2000,
      targetFps: 60,
    }),
    42
  );
});

test('syncCodecSettingsPatch and resolveEffectiveNativeCaptureCodec keep H.265 (.mp4) format and nativeGpuCaptureCodec 100% synchronized', () => {
  assert.equal(mapFormatToNativeGpuCodec('hevc-mp4'), 'hevc-8bit');
  assert.equal(mapFormatToNativeGpuCodec('hevc-mp4', 'hdr10-passthrough'), 'hevc-10bit');

  // Changing Simple Settings format to 'hevc-mp4' automatically updates nativeGpuCaptureCodec to 'hevc-8bit'
  const fromFormat = syncCodecSettingsPatch(
    { format: 'h264-mp4', nativeGpuCaptureCodec: 'h264-8bit', hdrToneMapping: 'off' },
    { format: 'hevc-mp4' }
  );
  assert.equal(fromFormat.format, 'hevc-mp4');
  assert.equal(fromFormat.nativeGpuCaptureCodec, 'hevc-8bit');

  // Changing Advanced nativeGpuCaptureCodec to 'hevc-8bit' updates format to 'hevc-mp4'
  const fromNative = syncCodecSettingsPatch(
    { format: 'h264-mp4', nativeGpuCaptureCodec: 'h264-8bit', hdrToneMapping: 'off' },
    { nativeGpuCaptureCodec: 'hevc-8bit' }
  );
  assert.equal(fromNative.format, 'hevc-mp4');
  assert.equal(fromNative.nativeGpuCaptureCodec, 'hevc-8bit');

  // Legacy mismatched settings where format is 'hevc-mp4' but nativeGpuCaptureCodec remained 'h264-8bit' resolves to 'hevc-8bit'
  assert.equal(
    resolveEffectiveNativeCaptureCodec({
      format: 'hevc-mp4',
      nativeGpuCaptureCodec: 'h264-8bit',
      hdrToneMapping: 'off',
    }),
    'hevc-8bit'
  );
});

