import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatViewerCount,
  mergeViewerSnapshot,
  parseTwitchViewerCountResponse,
  parseYouTubeViewerCountFromHtml,
  sanitizeViewerTarget,
} from './liveViewers';

test('sanitizeViewerTarget strictly validates YouTube, Twitch, and Kick identifiers', () => {
  assert.equal(
    sanitizeViewerTarget('youtube', 'https://www.youtube.com/watch?v=jfKfPfyJRdk'),
    'jfKfPfyJRdk'
  );
  assert.equal(sanitizeViewerTarget('youtube', 'https://evil.com/watch?v=jfKfPfyJRdk'), null);
  assert.equal(sanitizeViewerTarget('twitch', 'https://twitch.tv/Shroud'), 'shroud');
  assert.equal(sanitizeViewerTarget('twitch', '../etc/passwd'), null);
  assert.equal(sanitizeViewerTarget('kick', 'https://kick.com/xQc'), 'xqc');
  assert.equal(sanitizeViewerTarget('kick', 'bad channel!'), null);
});

test('parseYouTubeViewerCountFromHtml extracts concurrent viewers and offline state', () => {
  const liveHtml = '<html>"isLiveNow":true,"concurrentViewers":"14820"</html>';
  assert.deepEqual(parseYouTubeViewerCountFromHtml(liveHtml), {
    isLive: true,
    viewerCount: 14820,
  });

  const watchingHtml = '<html>"isLive":true,"text":"1,245 watching now"</html>';
  assert.deepEqual(parseYouTubeViewerCountFromHtml(watchingHtml), {
    isLive: true,
    viewerCount: 1245,
  });

  assert.deepEqual(parseYouTubeViewerCountFromHtml('<html>video offline</html>'), {
    isLive: false,
    viewerCount: null,
  });
});

test('parseTwitchViewerCountResponse handles numeric live count and offline text', () => {
  assert.deepEqual(parseTwitchViewerCountResponse('3842'), { isLive: true, viewerCount: 3842 });
  assert.deepEqual(parseTwitchViewerCountResponse('shroud is offline'), {
    isLive: false,
    viewerCount: null,
  });
});

test('formatViewerCount and mergeViewerSnapshot track session peak and deltas cleanly', () => {
  assert.equal(formatViewerCount(null), '—');
  assert.equal(formatViewerCount(842), '842');
  assert.equal(formatViewerCount(14500), '14.5K');
  assert.equal(formatViewerCount(1250000), '1.3M');

  const first = mergeViewerSnapshot(null, {
    platform: 'youtube',
    target: 'jfKfPfyJRdk',
    isLive: true,
    viewerCount: 520,
    checkedAt: 1000,
    statusText: 'Live on YouTube',
  });
  assert.equal(first.peakViewers, 520);
  assert.equal(first.previousCount, null);

  const second = mergeViewerSnapshot(first, {
    platform: 'youtube',
    target: 'jfKfPfyJRdk',
    isLive: true,
    viewerCount: 495,
    checkedAt: 2000,
    statusText: 'Live on YouTube',
  });
  assert.equal(second.peakViewers, 520);
  assert.equal(second.previousCount, 520);
  assert.equal(second.viewerCount, 495);
});
