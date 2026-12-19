import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildIsolatedMicTrackFilename,
  computeDuckingGainLinear,
  formatAudioPipelineSummary,
} from './audioSmart';

test('computeDuckingGainLinear stays at 1.0 when silent/disabled/muted and ducks smoothly when speaking', () => {
  assert.equal(
    computeDuckingGainLinear({ micPeak: 0.4, enabled: false, duckAmountDb: -9 }),
    1.0
  );
  assert.equal(
    computeDuckingGainLinear({ micPeak: 0.4, enabled: true, duckAmountDb: -9, micMuted: true }),
    1.0
  );
  assert.equal(
    computeDuckingGainLinear({ micPeak: 0.03, enabled: true, duckAmountDb: -9 }),
    1.0
  );

  const mid = computeDuckingGainLinear({ micPeak: 0.15, enabled: true, duckAmountDb: -12 });
  const loud = computeDuckingGainLinear({ micPeak: 0.45, enabled: true, duckAmountDb: -12 });
  assert.ok(mid < 1.0 && mid > loud);
  assert.ok(loud < 0.3 && loud > 0.2); // -12dB ≈ 0.2512 linear
});

test('buildIsolatedMicTrackFilename and formatAudioPipelineSummary format outputs cleanly', () => {
  assert.equal(
    buildIsolatedMicTrackFilename('Valorant_2026-12-19_01-20-00.webm'),
    'Valorant_2026-12-19_01-20-00_MicTrack.webm'
  );
  const summary = formatAudioPipelineSummary({
    duckingEnabled: true,
    duckAmountDb: -9,
    splitTracksEnabled: true,
  });
  assert.ok(summary.includes('Auto-Duck -9 dB'));
  assert.ok(summary.includes('Split Mic Stem'));
});
