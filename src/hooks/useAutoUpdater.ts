import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppUpdateManifest,
  DEFAULT_UPDATER_PREFERENCES,
  evaluateUpdateStatus,
  UpdateChannel,
  UpdateCheckState,
  UpdaterPreferences,
} from '../utils/appUpdater';
import { KEXO_APP_VERSION } from '../utils/desktopInstaller';

const UPDATER_PREFS_KEY = 'kexo_auto_updater_prefs_v1';
const AUTO_CHECK_INTERVAL_MS = 30 * 60 * 1000;

function loadUpdaterPrefs(): UpdaterPreferences {
  if (typeof window === 'undefined') return DEFAULT_UPDATER_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(UPDATER_PREFS_KEY);
    if (!raw) return DEFAULT_UPDATER_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UpdaterPreferences>;
    return {
      autoCheckEnabled: parsed.autoCheckEnabled ?? true,
      autoApplyWebUpdates: parsed.autoApplyWebUpdates ?? false,
      channel: parsed.channel === 'beta' ? 'beta' : 'stable',
      lastCheckedAt: typeof parsed.lastCheckedAt === 'string' ? parsed.lastCheckedAt : null,
      dismissedVersion:
        typeof parsed.dismissedVersion === 'string' ? parsed.dismissedVersion : null,
    };
  } catch {
    return DEFAULT_UPDATER_PREFERENCES;
  }
}

interface UseAutoUpdaterOptions {
  companionConnected: boolean;
  companionVersion: string | null;
  isRecording: boolean;
  isLive: boolean;
  githubReleaseRepo?: string;
  onNotice?: (message: string) => void;
}

export function useAutoUpdater({
  companionConnected,
  companionVersion,
  isRecording,
  isLive,
  githubReleaseRepo,
  onNotice,
}: UseAutoUpdaterOptions) {
  const [prefs, setPrefs] = useState<UpdaterPreferences>(loadUpdaterPrefs);
  const [status, setStatus] = useState<UpdateCheckState>('idle');
  const [manifest, setManifest] = useState<AppUpdateManifest | null>(null);
  const [summary, setSummary] = useState<string>(`Kexo Studio v${KEXO_APP_VERSION} is up to date`);
  const [hasWebUpdate, setHasWebUpdate] = useState(false);
  const [hasCompanionUpdate, setHasCompanionUpdate] = useState(false);
  const [swWaiting, setSwWaiting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const initialBuildIdRef = useRef<string | null>(null);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const stateRef = useRef({
    companionConnected,
    companionVersion,
    isRecording,
    isLive,
    githubReleaseRepo,
    prefs,
    swWaiting,
    onNotice,
  });
  stateRef.current = {
    companionConnected,
    companionVersion,
    isRecording,
    isLive,
    githubReleaseRepo,
    prefs,
    swWaiting,
    onNotice,
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(UPDATER_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore quota errors
    }
  }, [prefs]);

  const updatePreferences = useCallback((patch: Partial<UpdaterPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    let active = true;

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!active || !reg) return;
        if (reg.waiting) {
          waitingWorkerRef.current = reg.waiting;
          setSwWaiting(true);
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorkerRef.current = installing;
              setSwWaiting(true);
            }
          });
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const applyWebUpdate = useCallback(async () => {
    if (stateRef.current.isRecording || stateRef.current.isLive) {
      stateRef.current.onNotice?.(
        'Stop recording or livestream first before reloading to apply the update.'
      );
      return;
    }
    setStatus('applying');
    try {
      if (waitingWorkerRef.current) {
        waitingWorkerRef.current.postMessage({ type: 'SKIP_WAITING' });
      }
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
    } catch {
      // ignore
    }
    window.setTimeout(() => {
      window.location.reload();
    }, 320);
  }, []);

  const checkForUpdates = useCallback(
    async (opts?: { manual?: boolean; channelOverride?: UpdateChannel }) => {
      setStatus('checking');
      setErrorMsg(null);
      const targetChannel = opts?.channelOverride ?? stateRef.current.prefs.channel;

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) {
            await reg.update();
            if (reg.waiting) {
              waitingWorkerRef.current = reg.waiting;
              setSwWaiting(true);
            }
          }
        } catch {
          // ignore SW errors in dev
        }
      }

      try {
        const repoParam = stateRef.current.githubReleaseRepo?.trim()
          ? `&repo=${encodeURIComponent(stateRef.current.githubReleaseRepo.trim())}`
          : '';
        const res = await fetch(
          `/api/updates/latest?channel=${encodeURIComponent(targetChannel)}${repoParam}`,
          {
            cache: 'no-store',
          }
        );
        if (!res.ok) {
          throw new Error(`Update server returned HTTP ${res.status}`);
        }
        const data = (await res.json()) as AppUpdateManifest;
        if (!initialBuildIdRef.current && data.buildId) {
          initialBuildIdRef.current = data.buildId;
        }

        const nowIso = new Date().toISOString();
        setManifest(data);
        setPrefs((prev) => ({ ...prev, lastCheckedAt: nowIso }));

        const evalResult = evaluateUpdateStatus({
          currentAppVersion: KEXO_APP_VERSION,
          currentBuildId: initialBuildIdRef.current,
          companionConnected: stateRef.current.companionConnected,
          companionVersion: stateRef.current.companionVersion,
          serviceWorkerWaiting: stateRef.current.swWaiting || Boolean(waitingWorkerRef.current),
          manifest: data,
        });

        setHasWebUpdate(evalResult.hasWebUpdate);
        setHasCompanionUpdate(evalResult.hasCompanionUpdate);
        setSummary(evalResult.summary);
        setStatus(evalResult.hasAnyUpdate ? 'update-available' : 'up-to-date');

        if (evalResult.hasAnyUpdate) {
          if (
            evalResult.hasWebUpdate &&
            stateRef.current.prefs.autoApplyWebUpdates &&
            !stateRef.current.isRecording &&
            !stateRef.current.isLive &&
            !opts?.manual
          ) {
            void applyWebUpdate();
            return;
          }
          if (opts?.manual) {
            stateRef.current.onNotice?.(evalResult.summary);
          }
        } else if (opts?.manual) {
          stateRef.current.onNotice?.(`You're on the latest Kexo Studio v${KEXO_APP_VERSION}`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach update server.';
        setErrorMsg(msg);
        setStatus('error');
        if (opts?.manual) {
          stateRef.current.onNotice?.(`Update check failed: ${msg}`);
        }
      }
    },
    [applyWebUpdate]
  );

  useEffect(() => {
    if (!prefs.autoCheckEnabled) return;
    const bootTimer = window.setTimeout(() => {
      void checkForUpdates({ manual: false });
    }, 2200);
    const interval = window.setInterval(() => {
      void checkForUpdates({ manual: false });
    }, AUTO_CHECK_INTERVAL_MS);

    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(interval);
    };
  }, [prefs.autoCheckEnabled, prefs.channel, checkForUpdates]);

  useEffect(() => {
    if (!manifest) return;
    const evalResult = evaluateUpdateStatus({
      currentAppVersion: KEXO_APP_VERSION,
      currentBuildId: initialBuildIdRef.current,
      companionConnected,
      companionVersion,
      serviceWorkerWaiting: swWaiting,
      manifest,
    });
    setHasWebUpdate(evalResult.hasWebUpdate);
    setHasCompanionUpdate(evalResult.hasCompanionUpdate);
    setSummary(evalResult.summary);
    setStatus(evalResult.hasAnyUpdate ? 'update-available' : 'up-to-date');
  }, [companionConnected, companionVersion, manifest, swWaiting]);

  const dismissBanner = useCallback(() => {
    if (manifest) {
      setPrefs((prev) => ({ ...prev, dismissedVersion: `${manifest.version}-${manifest.buildId}` }));
    }
  }, [manifest]);

  const hasAnyUpdate = hasWebUpdate || hasCompanionUpdate;
  const bannerDismissed = Boolean(
    manifest && prefs.dismissedVersion === `${manifest.version}-${manifest.buildId}`
  );

  return {
    currentVersion: KEXO_APP_VERSION,
    prefs,
    status,
    manifest,
    summary,
    errorMsg,
    hasAnyUpdate,
    hasWebUpdate,
    hasCompanionUpdate,
    showUpdateBanner: hasAnyUpdate && !bannerDismissed,
    checkForUpdates,
    applyWebUpdate,
    updatePreferences,
    dismissBanner,
  };
}
