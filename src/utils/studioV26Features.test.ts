import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFullYouTubeDescription,
  buildGuestInviteUrl,
  buildYouTubeChaptersBlock,
  computeChromaKeyAlpha,
  computeDeadAirStats,
  DEFAULT_STREAM_TICKER,
  detectActiveSpeechSegments,
  extractWaveformPeaks,
  formatCountdownTimer,
  formatYouTubeTimestamp,
  generateFallbackWaveform,
  generateGuestRoomId,
  GUEST_ROOM_REGEX,
  parseGuestRouteParams,
  parseHexRgb,
  sanitizeGuestRoomId,
} from './studioV26Features';

describe('Kexo Studio v2.6.0 pure utilities', () => {
  it('formats countdown timers cleanly for minutes and hours', () => {
    assert.equal(formatCountdownTimer(0), '00:00');
    assert.equal(formatCountdownTimer(300), '05:00');
    assert.equal(formatCountdownTimer(65), '01:05');
    assert.equal(formatCountdownTimer(3661), '1:01:01');
    assert.equal(formatCountdownTimer(-12), '00:00');
  });

  it('extracts normalized waveform peaks and handles silent buffers', () => {
    const silence = new Float32Array(1000);
    const silentPeaks = extractWaveformPeaks(silence, 20);
    assert.equal(silentPeaks.length, 20);
    assert.ok(silentPeaks.every((v) => v === 0));

    const signal = new Float32Array(200);
    for (let i = 0; i < 100; i++) signal[i] = 0.8;
    for (let i = 100; i < 200; i++) signal[i] = 0.02;
    const peaks = extractWaveformPeaks(signal, 20);
    assert.equal(peaks.length, 20);
    assert.ok(peaks[2] > 0.9);
    assert.ok(peaks[15] < 0.05);
  });

  it('generates deterministic fallback waveforms with quiet and active regions', () => {
    const a = generateFallbackWaveform('rec-123', 80);
    const b = generateFallbackWaveform('rec-123', 80);
    assert.deepEqual(a, b);
    assert.equal(a.length, 80);
    assert.ok(a.some((v) => v < 0.1));
    assert.ok(a.some((v) => v > 0.4));
  });

  it('detects active speech segments and computes dead air savings accurately', () => {
    // 10 buckets = 10 seconds total: active [0..3s], silence [3..7s], active [7..10s]
    const peaks = [0.7, 0.8, 0.6, 0.01, 0.01, 0.02, 0.01, 0.75, 0.85, 0.6];
    const segments = detectActiveSpeechSegments(peaks, 10, 0.15, 0.8, 0.1);
    assert.equal(segments.length, 2);
    assert.ok(segments[0].startSec === 0);
    assert.ok(segments[0].endSec < 3.5);
    assert.ok(segments[1].startSec > 6.5);
    assert.ok(segments[1].endSec === 10);

    const stats = computeDeadAirStats(segments, 0, 10);
    assert.equal(stats.segmentCount, 2);
    assert.ok(stats.cutSec >= 3.0);
    assert.ok(stats.keptSec <= 7.0);
  });

  it('formats YouTube timestamps and guarantees 0:00 intro chapter', () => {
    assert.equal(formatYouTubeTimestamp(0), '0:00');
    assert.equal(formatYouTubeTimestamp(42), '0:42');
    assert.equal(formatYouTubeTimestamp(754), '12:34');
    assert.equal(formatYouTubeTimestamp(3848), '1:04:08');

    const block = buildYouTubeChaptersBlock({
      title: 'Ranked Match',
      gameName: 'Valorant',
      chapters: [
        { timeSec: 92.4, label: 'Ace Clutch' },
        { timeSec: 18.2, label: 'First Blood' },
      ],
    });
    const lines = block.split('\n');
    assert.equal(lines[0], '0:00 Intro — Valorant');
    assert.equal(lines[1], '0:18 First Blood');
    assert.equal(lines[2], '1:32 Ace Clutch');
  });

  it('builds a full YouTube description with chapters, socials, and hashtags', () => {
    const desc = buildFullYouTubeDescription(
      {
        title: 'Late Night Ranked',
        gameName: 'Valorant',
        resolution: '2560x1440',
        fps: 60,
        codecLabel: 'AV1',
        chapters: [{ timeSec: 45, label: '1v4 Clutch' }],
      },
      {
        streamTitle: 'Road to Radiant',
        streamCategory: 'Valorant',
        streamTags: 'Valorant, Clutch, 2K60',
        tickerItems: DEFAULT_STREAM_TICKER.items,
      }
    );
    assert.ok(desc.includes('Road to Radiant (2560x1440 @ 60fps)'));
    assert.ok(desc.includes('0:00 Intro — Valorant'));
    assert.ok(desc.includes('0:45 1v4 Clutch'));
    assert.ok(desc.includes('@KexoStudioLive'));
    assert.ok(desc.includes('#Valorant #Clutch #2K60'));
  });

  it('builds, validates, and parses Co-Stream Guest Room URLs safely', () => {
    const id = generateGuestRoomId();
    assert.match(id, GUEST_ROOM_REGEX);
    assert.equal(sanitizeGuestRoomId('bad/id?!!'), 'badid');
    assert.equal(sanitizeGuestRoomId('a'), 'kexo_guest_room');

    const url = buildGuestInviteUrl('https://kexo.studio/', id);
    assert.equal(url, `https://kexo.studio/?guest=1&room=${id}`);

    const parsed = parseGuestRouteParams(`?guest=1&room=${id}`);
    assert.equal(parsed.isGuest, true);
    assert.equal(parsed.roomId, id);
  });

  it('keys green-screen pixels transparent while preserving skin/foreground pixels', () => {
    const [kr, kg, kb] = parseHexRgb('#00B140');
    assert.deepEqual([kr, kg, kb], [0, 177, 64]);

    // Pure green screen pixel -> alpha 0
    assert.equal(computeChromaKeyAlpha(5, 178, 62, kr, kg, kb, 40, 18), 0);
    // Warm skin tone pixel -> fully opaque 255
    assert.equal(computeChromaKeyAlpha(220, 168, 140, kr, kg, kb, 40, 18), 255);
  });
});
