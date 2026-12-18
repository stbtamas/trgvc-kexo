import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSegmentFilename,
  calculateMarathonCapacity,
  evaluateDiskWriteHealth,
  formatLargeBytes,
  getSegmentStrategy,
  MEMORY_FALLBACK_MAX_BYTES,
} from './diskRecording';

test('formatLargeBytes formats bytes cleanly past 100 GB and into TB', () => {
  assert.equal(formatLargeBytes(512), '512 B');
  assert.equal(formatLargeBytes(150 * 1024 * 1024), '150.0 MB');
  assert.equal(formatLargeBytes(128.5 * 1024 * 1024 * 1024), '128.50 GB');
  assert.equal(formatLargeBytes(1.5 * 1024 * 1024 * 1024 * 1024), '1.50 TB');
});

test('buildSegmentFilename preserves Part 1 and appends padded _PartNN for rollovers', () => {
  assert.equal(buildSegmentFilename('Cyberpunk_2026.webm', 1), 'Cyberpunk_2026.webm');
  assert.equal(buildSegmentFilename('Cyberpunk_2026.webm', 2), 'Cyberpunk_2026_Part02.webm');
  assert.equal(buildSegmentFilename('Raid_Master.mp4', 12), 'Raid_Master_Part12.mp4');
});

test('calculateMarathonCapacity accurately plans >100 GB and 1 TB sessions', () => {
  const est = calculateMarathonCapacity({
    baseBitrateKbps: 20000,
    formatId: 'av1-webm',
    preset: 'balanced',
    audioBitrateKbps: 320,
  });
  assert.ok(est.effectiveVideoKbps < 15000);
  assert.ok(est.gbPerHour > 3 && est.gbPerHour < 8);
  assert.ok(est.hoursPer100Gb > 15);
  assert.ok(est.hoursPer1Tb > 150);
  assert.ok(est.recommendedTimesliceMs >= 1000);
});

test('evaluateDiskWriteHealth marks direct-disk streaming optimal even well past 100 GB', () => {
  const res = evaluateDiskWriteHealth({
    storageMode: 'direct-disk',
    pendingQueueBytes: 2 * 1024 * 1024,
    totalBytesWritten: 185 * 1024 * 1024 * 1024,
    writeRateMBps: 4.5,
  });
  assert.equal(res.health, 'optimal');
  assert.match(res.healthNote, /100GB\+/i);

  const memWarn = evaluateDiskWriteHealth({
    storageMode: 'memory',
    pendingQueueBytes: 0,
    totalBytesWritten: MEMORY_FALLBACK_MAX_BYTES * 0.9,
    writeRateMBps: 2,
  });
  assert.equal(memWarn.health, 'warning');
});

test('getSegmentStrategy supports unlimited single >100 GB file and crash-safe parts', () => {
  const unlimited = getSegmentStrategy('unlimited-single');
  assert.equal(unlimited.maxSegmentBytes, 0);
  const parts25 = getSegmentStrategy('safe-25gb');
  assert.equal(parts25.maxSegmentBytes, 25 * 1024 * 1024 * 1024);
});
