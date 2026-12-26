import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installNativeStorageMirror } from './utils/desktopPersistence';
import './index.css';

// Synchronously hydrate settings from Electron's permanent %APPDATA%\Kexo Studio disk vault
// before React initializes state so updates/restarts never wipe settings.
installNativeStorageMirror();

// Inside the native Electron desktop shell, all assets are already served locally from disk;
// purge any legacy Service Worker / CacheStorage so updates never serve yesterday's UI.
if (typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop) {
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
  if ('caches' in window) {
    void window.caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
