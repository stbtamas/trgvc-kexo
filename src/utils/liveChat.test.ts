import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildYouTubeLiveChatEmbedUrl,
  extractYouTubeVideoId,
  parseTwitchIrcMessage,
  resolveStudioLayoutMode,
  sanitizeChatMessageText,
  sanitizeChatRoomId,
  sanitizeTwitchChannel,
} from './liveChat';

test('extractYouTubeVideoId parses watch, live, short, embed, and raw IDs', () => {
  assert.equal(extractYouTubeVideoId('jfKfPfyJRdk'), 'jfKfPfyJRdk');
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/watch?v=jfKfPfyJRdk&feature=share'),
    'jfKfPfyJRdk'
  );
  assert.equal(extractYouTubeVideoId('https://youtube.com/live/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/9bZkp7q19f0'), '9bZkp7q19f0');
  assert.equal(
    extractYouTubeVideoId('https://studio.youtube.com/video/AbC_123-xyZ/livestreaming'),
    'AbC_123-xyZ'
  );
  assert.equal(extractYouTubeVideoId('not-a-valid-id'), null);
  assert.equal(extractYouTubeVideoId('https://example.com/watch?v=jfKfPfyJRdk'), null);
});

test('buildYouTubeLiveChatEmbedUrl formats official dark-theme live_chat URL', () => {
  const url = buildYouTubeLiveChatEmbedUrl('https://youtu.be/jfKfPfyJRdk', 'kexo.trgvc.club');
  assert.equal(
    url,
    'https://www.youtube.com/live_chat?v=jfKfPfyJRdk&embed_domain=kexo.trgvc.club&dark_theme=1'
  );
  assert.equal(buildYouTubeLiveChatEmbedUrl('invalid', 'localhost'), '');
});

test('sanitizeTwitchChannel normalizes URLs, @handles, and rejects invalid channels', () => {
  assert.equal(sanitizeTwitchChannel('https://www.twitch.tv/Shroud'), 'shroud');
  assert.equal(sanitizeTwitchChannel('@TRGVC_Live'), 'trgvc_live');
  assert.equal(sanitizeTwitchChannel('#caedrel'), 'caedrel');
  assert.equal(sanitizeTwitchChannel('a'), null);
  assert.equal(sanitizeTwitchChannel('bad channel!'), null);
});

test('parseTwitchIrcMessage extracts real IRCv3 tags, badges, color, and message text', () => {
  const raw =
    '@badge-info=;badges=moderator/1,subscriber/12;color=#1E90FF;display-name=AlexTRGVC;id=msg-981;mod=1;subscriber=1;tmi-sent-ts=1730000000000 :alextrgvc!alextrgvc@alextrgvc.tmi.twitch.tv PRIVMSG #trgvc :2K 60fps stream looks super crisp!';
  const parsed = parseTwitchIrcMessage(raw);
  assert.ok(parsed);
  assert.equal(parsed.id, 'msg-981');
  assert.equal(parsed.platform, 'twitch');
  assert.equal(parsed.author, 'AlexTRGVC');
  assert.equal(parsed.color, '#1E90FF');
  assert.equal(parsed.badge, 'MOD');
  assert.equal(parsed.text, '2K 60fps stream looks super crisp!');
  assert.equal(parsed.timestampMs, 1730000000000);
});

test('parseTwitchIrcMessage ignores non-PRIVMSG control lines and handles ACTION messages', () => {
  assert.equal(parseTwitchIrcMessage('PING :tmi.twitch.tv'), null);
  assert.equal(parseTwitchIrcMessage(':justinfan123!justinfan123@justinfan123.tmi.twitch.tv JOIN #trgvc'), null);

  const actionLine =
    '@badges=broadcaster/1;color=;display-name=HostUser;id=act-1 :hostuser!hostuser@hostuser.tmi.twitch.tv PRIVMSG #trgvc :\u0001ACTION dropped a chapter marker\u0001';
  const parsed = parseTwitchIrcMessage(actionLine);
  assert.ok(parsed);
  assert.equal(parsed.badge, 'HOST');
  assert.equal(parsed.text, 'dropped a chapter marker');
  assert.match(parsed.color, /^#[0-9A-Fa-f]{6}$/);
});

test('sanitizeChatRoomId and sanitizeChatMessageText enforce blueprint rules', () => {
  assert.equal(sanitizeChatRoomId('  TRGVC Live 2K!  '), 'trgvc-live-2k');
  assert.equal(sanitizeChatRoomId('ab'), null);
  assert.equal(sanitizeChatRoomId('!!!'), null);

  assert.equal(sanitizeChatMessageText('  GG\n\twell played!  '), 'GG well played!');
  assert.equal(sanitizeChatMessageText('   '), null);
  assert.equal(sanitizeChatMessageText('x'.repeat(400))?.length, 300);
});

test('resolveStudioLayoutMode auto-detects vertical monitors and respects manual overrides', () => {
  // Portrait 1080x1920 vertical monitor
  assert.equal(resolveStudioLayoutMode('auto', 1080, 1920), 'vertical');
  // Portrait 900x1600 vertical monitor
  assert.equal(resolveStudioLayoutMode('auto', 900, 1600), 'vertical');
  // Landscape 1440x900 widescreen monitor
  assert.equal(resolveStudioLayoutMode('auto', 1440, 900), 'widescreen');
  // Manual overrides
  assert.equal(resolveStudioLayoutMode('vertical', 1920, 1080), 'vertical');
  assert.equal(resolveStudioLayoutMode('widescreen', 1080, 1920), 'widescreen');
});
