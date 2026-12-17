import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDeterministicPairId,
  generateKexoTag,
  KEXO_TAG_PATTERN,
  kexoTagToDirectoryKey,
  sanitizeProfileInput,
  VALID_ID_PATTERN,
} from './friendsLogic';

test('generateKexoTag produces deterministic blueprint-compliant tags', () => {
  const tag = generateKexoTag('Alex Rivera!', 'uid_abc123');
  assert.ok(KEXO_TAG_PATTERN.test(tag), `Tag did not match pattern: ${tag}`);
  assert.equal(tag, generateKexoTag('Alex Rivera!', 'uid_abc123'));
  assert.ok(KEXO_TAG_PATTERN.test(generateKexoTag('!', 'u1')));
});

test('kexoTagToDirectoryKey converts valid tags and rejects malformed inputs', () => {
  assert.equal(kexoTagToDirectoryKey('Alex#4821'), 'alex_4821');
  assert.equal(kexoTagToDirectoryKey('invalid-tag'), null);
  assert.equal(kexoTagToDirectoryKey('../admin#1234'), null);
});

test('sanitizeProfileInput enforces blueprint maxLength and color pattern', () => {
  const out = sanitizeProfileInput({
    displayName: 'A'.repeat(100),
    bio: 'B'.repeat(300),
    currentGame: 'C'.repeat(150),
    streamPlatform: 'D'.repeat(80),
    avatarColor: 'not-a-color',
  });
  assert.equal(out.displayName.length, 48);
  assert.equal(out.bio.length, 160);
  assert.equal(out.currentGame.length, 80);
  assert.equal(out.streamPlatform.length, 32);
  assert.equal(out.avatarColor, '#E11D48');
});

test('buildDeterministicPairId is order-independent and valid Firestore ID', () => {
  const id1 = buildDeterministicPairId('userA', 'userB');
  const id2 = buildDeterministicPairId('userB', 'userA');
  assert.equal(id1, id2);
  assert.ok(VALID_ID_PATTERN.test(id1));
});
