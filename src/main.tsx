import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installNativeStorageMirror } from './utils/desktopPersistence';
import './index.css';

// Synchronously hydrate settings from Electron's permanent %APPDATA%\Kexo Studio disk vault
// before React initializes state so updates/restarts never wipe settings.
installNativeStorageMirror();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
