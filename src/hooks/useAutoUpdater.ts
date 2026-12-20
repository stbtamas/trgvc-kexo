import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppUpdateManifest,
  DEFAULT_UPDATER_PREFERENCES,
  evaluateUpdateStatus,
  KEXO_RELEASE_HIGHLIGHTS,
  UpdateChannel,
  UpdateCheckState,
  UpdaterPreferences,
} from '../utils/appUpdater';
import { KEXO_APP_VERSION, KEXO_SETUP_EXE_FILENAME } from '../utils/desktopInstaller';
import type {
  NativeUpdaterCheckResult,
  NativeUpdaterInfo,
  NativeUpdaterProgress,
} from './useNativeDesktopBridge';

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

function getNativeDesktopUpdaterApi() {
  if (typeof window === 'undefined') return null;
  const api = window.kexoDesktop;
  if (api?.isNativeDesktop && typeof api.checkForNativeUpdate === 'function') {
    return api;
  }
  return null;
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
  const isNativeUpdater = Boolean(getNativeDesktopUpdaterApi());
  const [prefs, setPrefs] = useState<UpdaterPreferences>(loadUpdaterPrefs);
  const [status, setStatus] = useState<UpdateCheckState>('idle');
  const [manifest, setManifest] = useState<AppUpdateManifest | null>(null);
  const [summary, setSummary] = useState<string>(`Kexo Studio v${KEXO_APP_VERSION} is up to date`);
  const [hasWebUpdate, setHasWebUpdate] = useState(false);
  const [hasCompanionUpdate, setHasCompanionUpdate] = useState(false);
  const [hasNativeUpdate, setHasNativeUpdate] = useState(false);
  const [nativeUpdaterInfo, setNativeUpdaterInfo] = useState<NativeUpdaterInfo | null>(null);
  const [nativeUpdateResult, setNativeUpdateResult] = useState<NativeUpdaterCheckResult | null>(
    null
  );
  const [nativeDownloadProgress, setNativeDownloadProgress] =
    useState<NativeUpdaterProgress | null>(null);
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

  const applyNativeCheckResult = useCallback(
    (res: NativeUpdaterCheckResult, targetChannel: UpdateChannel) => {
      const nowIso = new Date().toISOString();
      setPrefs((prev) => ({ ...prev, lastCheckedAt: nowIso }));
      setNativeUpdateResult(res);

      if (!res.ok || res.status === 'error') {
        const msg = res.error || 'Unable to reach built-in update feed.';
        setErrorMsg(msg);
        setStatus('error');
        setHasNativeUpdate(false);
        return { hasUpdate: false, error: msg, summary: msg };
      }

      const nextManifest: AppUpdateManifest = {
        version: res.latestVersion || KEXO_APP_VERSION,
        buildId: `native-${res.latestVersion || KEXO_APP_VERSION}`,
        channel: targetChannel,
        releasedAt: res.publishedAt || nowIso,
        installerFilename: res.assetName || KEXO_SETUP_EXE_FILENAME,
        installerUrl: res.downloadUrl || '',
        companionScriptUrl: '/api/download/KexoCompanion.ps1',
        highlights: res.highlights?.length ? res.highlights : KEXO_RELEASE_HIGHLIGHTS,
        source: res.configuredRepo ? 'github' : 'local',
        releaseUrl: res.releaseUrl,
      };
      setManifest(nextManifest);

      const available = res.status === 'available' && Boolean(res.downloadUrl);
      const nextSummary = available
        ? `Kexo Studio v${res.latestVersion} native update is ready to install`
        : res.message || `Kexo Studio v${res.currentVersion || KEXO_APP_VERSION} is up to date`;

      setHasNativeUpdate(available);
      setHasWebUpdate(false);
      setHasCompanionUpdate(false);
      setSummary(nextSummary);
      setErrorMsg(null);
      setStatus(available ? 'update-available' : 'up-to-date');

      return { hasUpdate: available, error: null, summary: nextSummary };
    },
    []
  );

  // Subscribe to native Electron updater events (info, background update found, streaming download progress)
  useEffect(() => {
    const api = getNativeDesktopUpdaterApi();
    if (!api) return;

    void api
      .getUpdaterInfo?.()
      .then((info) => {
        if (info) setNativeUpdaterInfo(info);
      })
      .catch(() => {});

    const unsubAvailable = api.onNativeUpdateAvailable?.((payload) => {
      if (!payload) return;
      const applied = applyNativeCheckResult(payload, stateRef.current.prefs.channel);
      if (applied.hasUpdate) {
        stateRef.current.onNotice?.(applied.summary);
      }
    });

    const unsubProgress = api.onNativeUpdateProgress?.((progress) => {
      if (!progress) return;
      setNativeDownloadProgress(progress);
      if (progress.phase === 'downloading' || progress.phase === 'installing') {
        setStatus('applying');
        setErrorMsg(null);
      } else if (progress.phase === 'error') {
        setStatus('error');
        setErrorMsg(progress.error || 'Update download failed.');
      }
    });

    return () => {
      unsubAvailable?.();
      unsubProgress?.();
    };
  }, [applyNativeCheckResult]);

  // Service worker watcher (browser / PWA mode only)
  useEffect(() => {
    if (isNativeUpdater) return;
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
  }, [isNativeUpdater]);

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

  const downloadAndInstallNativeUpdate = useCallback(async () => {
    const api = getNativeDesktopUpdaterApi();
    if (!api?.downloadAndInstallNativeUpdate) return;
    if (stateRef.current.isRecording || stateRef.current.isLive) {
      stateRef.current.onNotice?.(
        'Stop recording or livestream first before installing the update.'
      );
      return;
    }

    setStatus('applying');
    setErrorMsg(null);
    setNativeDownloadProgress({
      phase: 'downloading',
      percent: 0,
      downloadedBytes: 0,
      totalBytes: nativeUpdateResult?.assetSizeBytes || 0,
      assetName: nativeUpdateResult?.assetName || KEXO_SETUP_EXE_FILENAME,
    });

    try {
      const res = await api.downloadAndInstallNativeUpdate({
        downloadUrl: nativeUpdateResult?.downloadUrl || undefined,
        assetName: nativeUpdateResult?.assetName || undefined,
        channel: stateRef.current.prefs.channel,
        repo: stateRef.current.githubReleaseRepo?.trim() || undefined,
      });
      if (!res.ok) {
        const msg = res.error || 'Unable to download native installer.';
        setErrorMsg(msg);
        setStatus('error');
        stateRef.current.onNotice?.(`Update failed: ${msg}`);
      } else {
        stateRef.current.onNotice?.('Update downloaded! Launching Kexo installer…');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to download native update.';
      setErrorMsg(msg);
      setStatus('error');
      stateRef.current.onNotice?.(`Update failed: ${msg}`);
    }
  }, [nativeUpdateResult]);

  const checkForUpdates = useCallback(
    async (opts?: { manual?: boolean; channelOverride?: UpdateChannel }) => {
      setStatus('checking');
      setErrorMsg(null);
      const targetChannel = opts?.channelOverride ?? stateRef.current.prefs.channel;

      // Zero-Config Built-In Native Desktop Updater (Windows / macOS / Linux)
      const nativeApi = getNativeDesktopUpdaterApi();
      if (nativeApi && nativeApi.checkForNativeUpdate) {
        try {
          const res = await nativeApi.checkForNativeUpdate({
            channel: targetChannel,
            repo: stateRef.current.githubReleaseRepo?.trim() || undefined,
          });
          const applied = applyNativeCheckResult(res, targetChannel);
          if (opts?.manual) {
            stateRef.current.onNotice?.(
              applied.error ? `Update check failed: ${applied.error}` : applied.summary
            );
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to reach update server.';
          setErrorMsg(msg);
          setStatus('error');
          if (opts?.manual) {
            stateRef.current.onNotice?.(`Update check failed: ${msg}`);
          }
        }
        return;
      }

      // Browser / Web Studio Updater fallback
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
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.toLowerCase().includes('application/json')) {
          throw new Error('Update feed unavailable in offline web preview.');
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
    [applyNativeCheckResult, applyWebUpdate]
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
    if (isNativeUpdater || !manifest) return;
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
  }, [companionConnected, companionVersion, isNativeUpdater, manifest, swWaiting]);

  const dismissBanner = useCallback(() => {
    if (manifest) {
      setPrefs((prev) => ({ ...prev, dismissedVersion: `${manifest.version}-${manifest.buildId}` }));
    }
  }, [manifest]);

  const hasAnyUpdate = hasNativeUpdate || hasWebUpdate || hasCompanionUpdate;
  const bannerDismissed = Boolean(
    manifest && prefs.dismissedVersion === `${manifest.version}-${manifest.buildId}`
  );

  return {
    currentVersion: nativeUpdaterInfo?.currentVersion || KEXO_APP_VERSION,
    prefs,
    status,
    manifest,
    summary,
    errorMsg,
    isNativeUpdater,
    hasNativeUpdate,
    nativeUpdaterInfo,
    nativeUpdateResult,
    nativeDownloadProgress,
    hasAnyUpdate,
    hasWebUpdate,
    hasCompanionUpdate,
    showUpdateBanner: hasAnyUpdate && !bannerDismissed,
    checkForUpdates,
    applyWebUpdate,
    downloadAndInstallNativeUpdate,
    updatePreferences,
    dismissBanner,
  };
}
