import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const rules = fs.readFileSync('firestore.rules', 'utf8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8'));

test('firestore.rules starts with rules_version 2 and default-deny catch-all', () => {
  assert.match(rules, /rules_version = '2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test('all blueprint collections are explicitly matched and secured in firestore.rules', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.equal(paths.length, 8);
  for (const collectionPath of [
    'match /users/{userId}',
    'match /friends/{friendUid}',
    'match /profiles/{userId}',
    'match /tagDirectory/{tagKey}',
    'match /friendRequests/{requestId}',
    'match /squadInvites/{inviteId}',
    'match /chatRooms/{roomId}',
    'match /messages/{messageId}',
  ]) {
    assert.ok(rules.includes(collectionPath), `Missing match block: ${collectionPath}`);
  }
});

test('Dirty Dozen security invariants are strictly enforced in rules', () => {
  // 1. PII Isolation & No blanket list on users/profiles/tagDirectory
  assert.match(rules, /match \/users\/\{userId\}[\s\S]*?allow list: if false;/);
  assert.match(rules, /match \/profiles\/\{userId\}[\s\S]*?allow list: if false;/);
  assert.match(rules, /match \/tagDirectory\/\{tagKey\}[\s\S]*?allow list: if false;/);

  // 2. Verified email required for writes
  assert.ok(rules.includes('request.auth.token.email_verified == true'));

  // 3. Strict schema keys (hasAll + hasOnly) + affectedKeys().hasOnly() on updates
  assert.ok(rules.includes('data.keys().hasAll('));
  assert.ok(rules.includes('data.keys().hasOnly('));
  assert.ok(rules.includes('incoming().diff(existing()).affectedKeys().hasOnly('));

  // 4. Server timestamp integrity
  assert.ok(rules.includes('incoming().createdAt == request.time'));
  assert.ok(rules.includes('incoming().updatedAt == request.time'));

  // 5. Terminal state locking on friendRequests and squadInvites
  assert.ok(rules.includes("existing().status == 'pending'"));

  // 6. Atomic friendship creation via existsAfter & getAfter
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/users/$(request.auth.uid)/friends/$(existing().fromUid))'));
  assert.ok(rules.includes('getAfter(/databases/$(database)/documents/friendRequests/$(incoming().requestId)).data.status == \'accepted\''));

  // 7. Friend-only squad invites
  assert.ok(rules.includes('exists(/databases/$(database)/documents/users/$(request.auth.uid)/friends/$(incoming().toUid))'));

  // 8. Path variable poisoning guard
  assert.ok(rules.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"));

  // 9. Chat room master gate & host-role anti-spoofing
  assert.ok(rules.includes('exists(/databases/$(database)/documents/chatRooms/$(roomId))'));
  assert.ok(rules.includes("incoming().role == 'host'"));
});
