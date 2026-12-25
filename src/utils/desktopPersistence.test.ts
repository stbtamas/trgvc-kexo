import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectPersistedLocalStorageSnapshot,
  FIXED_DESKTOP_PORTS,
  hydrateLocalStorageFromNativeVault,
  isAllowedPersistedStorageKey,
  StorageLike,
} from './desktopPersistence';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      map.set(k, String(v));
    },
    removeItem(k: string) {
      map.delete(k);
    },
  };
}

test('FIXED_DESKTOP_PORTS provides deterministic localhost port list starting at 41731', () => {
  assert.equal(FIXED_DESKTOP_PORTS[0], 41731);
  assert.ok(FIXED_DESKTOP_PORTS.length >= 5);
  assert.equal(new Set(FIXED_DESKTOP_PORTS).size, FIXED_DESKTOP_PORTS.length);
});

test('isAllowedPersistedStorageKey allows Kexo/TRGVC settings keys and rejects arbitrary unrelated keys', () => {
  assert.equal(isAllowedPersistedStorageKey('trgvc_capvyr_state_v1'), true);
  assert.equal(isAllowedPersistedStorageKey('kexo-studio-game-profiles-v1'), true);
  assert.equal(isAllowedPersistedStorageKey('kexo_native_recording_dir_v1'), true);
  assert.equal(isAllowedPersistedStorageKey('kexo_custom_pref'), true);
  assert.equal(isAllowedPersistedStorageKey('firebase:host:foo'), false);
  assert.equal(isAllowedPersistedStorageKey(''), false);
});

test('hydrateLocalStorageFromNativeVault restores missing settings after app update without overwriting existing ones', () => {
  const storage = createMemoryStorage({
    kexo_native_recording_dir_v1: 'D:\\Captures',
  });

  const vault = {
    trgvc_capvyr_state_v1: JSON.stringify({ settings: { fps: 120, resolution: '2560x1440' } }),
    'kexo-studio-game-profiles-v1': JSON.stringify([{ id: 'gp-1', gameName: 'Valorant' }]),
    kexo_native_recording_dir_v1: 'C:\\OldCaptures',
    unrelated_secret: 'ignore-me',
  };

  const res = hydrateLocalStorageFromNativeVault(storage, vault);

  // Missing keys restored from disk vault
  assert.deepEqual(
    res.restoredKeys.sort(),
    ['kexo-studio-game-profiles-v1', 'trgvc_capvyr_state_v1']
  );
  assert.equal(storage.getItem('trgvc_capvyr_state_v1'), vault.trgvc_capvyr_state_v1);
  assert.equal(storage.getItem('unrelated_secret'), null);

  // Existing newer localStorage key preserved and scheduled for backfill into vault
  assert.equal(storage.getItem('kexo_native_recording_dir_v1'), 'D:\\Captures');
  assert.equal(res.backfillToVault.kexo_native_recording_dir_v1, 'D:\\Captures');
});

test('collectPersistedLocalStorageSnapshot exports only allowlisted Kexo keys', () => {
  const storage = createMemoryStorage({
    trgvc_capvyr_state_v1: '{"ok":true}',
    kexo_auto_cloud_sync_v1: 'true',
    random_third_party: 'nope',
  });

  const snap = collectPersistedLocalStorageSnapshot(storage);
  assert.deepEqual(snap, {
    trgvc_capvyr_state_v1: '{"ok":true}',
    kexo_auto_cloud_sync_v1: 'true',
  });
});
