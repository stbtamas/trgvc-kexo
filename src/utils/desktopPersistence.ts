export const FIXED_DESKTOP_PORTS: ReadonlyArray<number> = [41731, 41732, 41733, 41734, 41735];

const PERSISTED_KEY_EXACT = new Set<string>([
  'trgvc_capvyr_state_v1',
  'kexo-studio-game-profiles-v1',
  'kexo_native_recording_dir_v1',
  'kexo_native_github_repo_v1',
  'kexo_auto_cloud_sync_v1',
  'kexo_studio_pane_sizes_v1',
  'kexo_simple_settings_mode_v1',
  'kexo_stream_config_v1',
  'kexo_obs_import_dismissed_v1',
  'kexo_updater_channel_v1',
]);

const PERSISTED_KEY_PREFIXES = ['kexo_', 'kexo-', 'trgvc_'];

export function isAllowedPersistedStorageKey(key: string): boolean {
  if (typeof key !== 'string') return false;
  const trimmed = key.trim();
  if (!trimmed || trimmed.length > 120) return false;
  if (PERSISTED_KEY_EXACT.has(trimmed)) return true;
  return PERSISTED_KEY_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

export interface StorageLike {
  length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface VaultHydrationResult {
  restoredKeys: string[];
  backfillToVault: Record<string, string>;
}

/**
 * Restores any missing allowlisted Kexo keys from the permanent desktop disk vault
 * into localStorage BEFORE React mounts, while collecting any existing localStorage keys
 * that aren't yet in the disk vault so they get backed up immediately.
 */
export function hydrateLocalStorageFromNativeVault(
  storage: StorageLike,
  vault: Record<string, string> | null | undefined
): VaultHydrationResult {
  const restoredKeys: string[] = [];
  const backfillToVault: Record<string, string> = {};
  const safeVault: Record<string, string> =
    vault && typeof vault === 'object' ? vault : {};

  // 1. Hydrate missing keys from disk vault -> localStorage
  for (const [key, val] of Object.entries(safeVault)) {
    if (!isAllowedPersistedStorageKey(key) || typeof val !== 'string') continue;
    const existing = storage.getItem(key);
    if (existing === null || existing === '') {
      storage.setItem(key, val);
      restoredKeys.push(key);
    }
  }

  // 2. Backfill any existing localStorage keys that are newer or missing from vault
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (!k || !isAllowedPersistedStorageKey(k)) continue;
    const current = storage.getItem(k);
    if (typeof current === 'string' && safeVault[k] !== current) {
      backfillToVault[k] = current;
    }
  }

  return { restoredKeys, backfillToVault };
}

export function collectPersistedLocalStorageSnapshot(
  storage: StorageLike
): Record<string, string> {
  const snapshot: Record<string, string> = {};
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (!k || !isAllowedPersistedStorageKey(k)) continue;
    const val = storage.getItem(k);
    if (typeof val === 'string') {
      snapshot[k] = val;
    }
  }
  return snapshot;
}

let mirrorInstalled = false;

/**
 * Installs a transparent, zero-overhead mirror between window.localStorage and
 * Electron's permanent %APPDATA%\Kexo Studio\kexo-studio-storage.json vault.
 * Must run synchronously BEFORE React renders so loadInitialState() sees restored settings.
 */
export function installNativeStorageMirror(): void {
  if (mirrorInstalled || typeof window === 'undefined') return;
  const desktopApi = window.kexoDesktop;
  if (!desktopApi?.isNativeDesktop || typeof desktopApi.loadPersistentStorageSync !== 'function') {
    return;
  }
  mirrorInstalled = true;

  try {
    const storage = window.localStorage;
    const vault = desktopApi.loadPersistentStorageSync();
    const { backfillToVault } = hydrateLocalStorageFromNativeVault(storage, vault);
    if (Object.keys(backfillToVault).length > 0) {
      void desktopApi.savePersistentStorage?.(backfillToVault);
    }

    const pendingWrites: Record<string, string> = {};
    let flushTimer: number | null = null;

    const flushPendingAsync = () => {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      const keys = Object.keys(pendingWrites);
      if (keys.length === 0) return;
      const batch: Record<string, string> = {};
      for (const k of keys) {
        batch[k] = pendingWrites[k];
        delete pendingWrites[k];
      }
      void desktopApi.savePersistentStorage?.(batch);
    };

    const scheduleFlush = () => {
      if (flushTimer !== null) window.clearTimeout(flushTimer);
      flushTimer = window.setTimeout(flushPendingAsync, 250);
    };

    const origSetItem = Storage.prototype.setItem;
    const origRemoveItem = Storage.prototype.removeItem;

    Storage.prototype.setItem = function patchedSetItem(key: string, value: string) {
      origSetItem.call(this, key, value);
      if (this === storage && isAllowedPersistedStorageKey(key)) {
        pendingWrites[key] = String(value);
        scheduleFlush();
      }
    };

    Storage.prototype.removeItem = function patchedRemoveItem(key: string) {
      origRemoveItem.call(this, key);
      if (this === storage && isAllowedPersistedStorageKey(key)) {
        delete pendingWrites[key];
        void desktopApi.removePersistentStorageKey?.(key);
      }
    };

    const flushSyncNow = () => {
      try {
        if (Object.keys(pendingWrites).length > 0 && desktopApi.flushPersistentStorageSync) {
          const snapshot = { ...pendingWrites };
          for (const k of Object.keys(pendingWrites)) {
            delete pendingWrites[k];
          }
          if (flushTimer !== null) {
            window.clearTimeout(flushTimer);
            flushTimer = null;
          }
          desktopApi.flushPersistentStorageSync(snapshot);
        }
      } catch {
        // ignore unload flush error
      }
    };

    window.addEventListener('beforeunload', flushSyncNow);
    window.addEventListener('pagehide', flushSyncNow);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushPendingAsync();
      }
    });
  } catch {
    // Never block app boot if storage mirroring fails
  }
}
