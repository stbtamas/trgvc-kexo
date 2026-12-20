import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidRemoteCommand,
  RemoteRelayStore,
  sanitizeRemoteSessionId,
  selectPreferredRemoteOrigin,
} from './remoteRelay';
import type { RemoteDeckStateSnapshot } from './studioProFeatures';

const SAMPLE_SNAPSHOT: RemoteDeckStateSnapshot = {
  isRecording: true,
  isPaused: false,
  micMuted: false,
  privacyShield: false,
  replayBufferActive: true,
  activeSceneId: 'scene-main',
  activeSceneName: 'Gameplay Main',
  recordDurationSec: 42,
  scenes: [{ id: 'scene-main', name: 'Gameplay Main' }],
  soundPads: [{ id: 'pad-1', label: 'Airhorn', accent: '#E11D48' }],
  wins: 2,
  kills: 15,
  deaths: 4,
};

test('sanitizeRemoteSessionId and isValidRemoteCommand reject invalid inputs', () => {
  assert.equal(sanitizeRemoteSessionId('kexo_abc123'), 'kexo_abc123');
  assert.equal(sanitizeRemoteSessionId('../bad'), null);
  assert.equal(sanitizeRemoteSessionId('ab'), null);
  assert.equal(isValidRemoteCommand('toggle_record'), true);
  assert.equal(isValidRemoteCommand('drop_database'), false);
});

test('selectPreferredRemoteOrigin picks LAN IPv4 when running on localhost, keeps public HTTPS origins', () => {
  assert.equal(
    selectPreferredRemoteOrigin('http://localhost:3000', ['http://192.168.1.42:3000']),
    'http://192.168.1.42:3000'
  );
  assert.equal(
    selectPreferredRemoteOrigin('http://127.0.0.1:45123', ['http://192.168.0.18:45123']),
    'http://192.168.0.18:45123'
  );
  assert.equal(
    selectPreferredRemoteOrigin('https://kexo.trgvc.club', ['http://192.168.1.42:3000']),
    'https://kexo.trgvc.club'
  );
});

test('RemoteRelayStore delivers live state to phones and commands to Studio host across devices', () => {
  const store = new RemoteRelayStore();
  const phoneEvents: Array<{ type: string; data: unknown }> = [];
  const hostEvents: Array<{ type: string; data: unknown }> = [];

  const unsubPhone = store.subscribe('kexo_test01', 'phone', (ev) => phoneEvents.push(ev));
  const unsubHost = store.subscribe('kexo_test01', 'host', (ev) => hostEvents.push(ev));

  const res = store.updateHostState('kexo_test01', SAMPLE_SNAPSHOT);
  assert.equal(res.connectedPhones, 1);
  assert.ok(phoneEvents.some((e) => e.type === 'state'));

  const fetched = store.getState('kexo_test01');
  assert.equal(fetched.hostConnected, true);
  assert.equal(fetched.connectedPhones, 1);
  assert.equal(fetched.snapshot?.activeSceneName, 'Gameplay Main');

  const cmd = store.pushCommand('kexo_test01', 'toggle_record', '', 1001);
  assert.equal(cmd.seq, 1);
  assert.equal(cmd.command, 'toggle_record');
  assert.ok(hostEvents.some((e) => e.type === 'command'));

  const replay = store.getCommandsSince('kexo_test01', 0);
  assert.equal(replay.length, 1);
  assert.equal(replay[0].nonce, 1001);

  unsubPhone();
  unsubHost();
  assert.equal(store.getState('kexo_test01').connectedPhones, 0);
});
