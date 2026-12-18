import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildServerUpdateManifest,
  compareSemver,
  evaluateUpdateStatus,
  isNewerVersion,
  parseSemverTuple,
} from './appUpdater';
import { KEXO_APP_VERSION } from './desktopInstaller';

test('parseSemverTuple and compareSemver handle standard and prefixed versions', () => {
  assert.deepEqual(parseSemverTuple('v2.2.0'), [2, 2, 0]);
  assert.equal(compareSemver('2.0.0', '2.2.0'), -1);
  assert.equal(compareSemver('2.2.0', '2.2.0'), 0);
  assert.equal(isNewerVersion('2.0.0', '2.2.0'), true);
  assert.equal(isNewerVersion('2.2.0', '2.1.9'), false);
});

test('evaluateUpdateStatus flags web, service worker, and companion updates accurately', () => {
  const manifest = buildServerUpdateManifest('build-1', 'stable');
  const upToDate = evaluateUpdateStatus({
    currentAppVersion: KEXO_APP_VERSION,
    currentBuildId: 'build-1',
    companionConnected: true,
    companionVersion: KEXO_APP_VERSION,
    serviceWorkerWaiting: false,
    manifest,
  });
  assert.equal(upToDate.hasAnyUpdate, false);

  const swReady = evaluateUpdateStatus({
    currentAppVersion: KEXO_APP_VERSION,
    currentBuildId: 'build-1',
    companionConnected: false,
    companionVersion: null,
    serviceWorkerWaiting: true,
    manifest,
  });
  assert.equal(swReady.hasWebUpdate, true);

  const compOld = evaluateUpdateStatus({
    currentAppVersion: KEXO_APP_VERSION,
    currentBuildId: 'build-1',
    companionConnected: true,
    companionVersion: '2.0.0',
    serviceWorkerWaiting: false,
    manifest,
  });
  assert.equal(compOld.hasCompanionUpdate, true);
  assert.equal(compOld.hasWebUpdate, false);
});
