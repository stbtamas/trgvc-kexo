/**
 * Persists user-selected recording folders across restarts:
 * - Native Desktop (Electron): exact SSD folder path saved in localStorage (and Cloud Sync).
 * - Web Browser (Chrome/Edge/Brave): FileSystemDirectoryHandle saved in IndexedDB so users
 *   don't have to re-pick their SSD folder every time they refresh Kexo.
 */

const NATIVE_DIR_STORAGE_KEY = 'kexo_native_recording_dir_v1';
const IDB_NAME = 'kexo_disk_handles_db';
const IDB_STORE = 'handles';
const DIR_HANDLE_KEY = 'recording_dir_handle';

export function loadPersistedNativeDirPath(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(NATIVE_DIR_STORAGE_KEY);
    return raw && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function savePersistedNativeDirPath(dirPath: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (!dirPath || !dirPath.trim()) {
      window.localStorage.removeItem(NATIVE_DIR_STORAGE_KEY);
    } else {
      window.localStorage.setItem(NATIVE_DIR_STORAGE_KEY, dirPath.trim());
    }
  } catch {
    // ignore storage errors
  }
}

function openHandleDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePersistedWebDirHandle<T>(handle: T | null): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      if (handle) {
        store.put(handle, DIR_HANDLE_KEY);
      } else {
        store.delete(DIR_HANDLE_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

export async function loadPersistedWebDirHandle<T>(): Promise<T | null> {
  const db = await openHandleDb();
  if (!db) return null;
  const result = await new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(DIR_HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as T) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  db.close();
  return result;
}
