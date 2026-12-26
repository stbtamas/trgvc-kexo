import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CompanionEvent,
  CompanionHotkeyAction,
  CompanionStateSyncPayload,
  CompanionStatusPayload,
  KEXO_COMPANION_BASE_URL,
  normalizeDetectedProcessToGame,
} from '../utils/companionBridge';
import { KEXO_APP_VERSION, KEXO_SETUP_EXE_FILENAME } from '../utils/desktopInstaller';

const COMPANION_PREF_KEY = 'kexo_windows_companion_enabled_v1';

interface UseWindowsCompanionOptions {
  autoDetectGame: boolean;
  syncState: CompanionStateSyncPayload;
  onGameDetected: (gameName: string, processName: string | null) => void;
  onGameExited?: (previousGameName: string) => void;
  onHotkeyAction: (action: CompanionHotkeyAction) => void;
  onNotice?: (message: string) => void;
}

function shouldAutoEnableCompanion(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('companion') === '1') {
      window.localStorage.setItem(COMPANION_PREF_KEY, '1');
      return true;
    }
    return window.localStorage.getItem(COMPANION_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function useWindowsCompanion({
  autoDetectGame,
  syncState,
  onGameDetected,
  onGameExited,
  onHotkeyAction,
  onNotice,
}: UseWindowsCompanionOptions) {
  const [enabled, setEnabled] = useState<boolean>(() => shouldAutoEnableCompanion());
  const [connected, setConnected] = useState(false);
  const [companionVersion, setCompanionVersion] = useState<string | null>(null);
  const [hotkeysRegistered, setHotkeysRegistered] = useState(false);
  const [sharingBarHiddenCount, setSharingBarHiddenCount] = useState(0);
  const [lastDetectedGame, setLastDetectedGame] = useState<string | null>(null);

  const lastEventIdRef = useRef<number>(0);
  const lastReportedGameRef = useRef<string | null>(null);
  const syncStateRef = useRef(syncState);
  syncStateRef.current = syncState;
  const callbacksRef = useRef({
    onGameDetected,
    onGameExited,
    onHotkeyAction,
    onNotice,
    autoDetectGame,
  });
  callbacksRef.current = {
    onGameDetected,
    onGameExited,
    onHotkeyAction,
    onNotice,
    autoDetectGame,
  };

  const hasBootstrappedEventsRef = useRef(false);

  const pushStateToCompanion = useCallback(async () => {
    if (!connected) return;
    try {
      // Use CORS simple-request Content-Type so HTTPS -> http://127.0.0.1:4466 avoids OPTIONS preflight latency
      await fetch(`${KEXO_COMPANION_BASE_URL}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(syncStateRef.current),
      });
    } catch {
      // ignore transient disconnects
    }
  }, [connected]);

  const pollOnce = useCallback(async (): Promise<boolean> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 1100);
    try {
      const res = await fetch(`${KEXO_COMPANION_BASE_URL}/status?since=${lastEventIdRef.current}`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);
      if (!res.ok) {
        setConnected(false);
        return false;
      }
      const data = (await res.json()) as Partial<CompanionStatusPayload>;
      setConnected(true);
      setCompanionVersion(data.version || KEXO_APP_VERSION);
      setHotkeysRegistered(Boolean(data.hotkeysRegistered));
      setSharingBarHiddenCount(Number(data.sharingBarHiddenCount || 0));

      const resolvedGame =
        data.detectedGame ||
        normalizeDetectedProcessToGame(data.processName, data.windowTitle);

      if (resolvedGame && callbacksRef.current.autoDetectGame) {
        setLastDetectedGame(resolvedGame);
        if (resolvedGame !== lastReportedGameRef.current) {
          lastReportedGameRef.current = resolvedGame;
          callbacksRef.current.onGameDetected(resolvedGame, data.processName || null);
        }
      } else if (!resolvedGame && lastReportedGameRef.current) {
        const exitedGame = lastReportedGameRef.current;
        lastReportedGameRef.current = null;
        setLastDetectedGame(null);
        callbacksRef.current.onGameExited?.(exitedGame);
      }

      if (Array.isArray(data.events) && data.events.length > 0) {
        const validEvents = (data.events as CompanionEvent[]).filter(
          (ev) => ev && typeof ev.id === 'number' && typeof ev.action === 'string'
        );
        if (validEvents.length > 0) {
          const maxId = validEvents.reduce((m, ev) => Math.max(m, ev.id), 0);
          // Detect Companion daemon restart (nextEventId reset back to 1)
          if (maxId < lastEventIdRef.current) {
            lastEventIdRef.current = 0;
          }
          const nowMs = Date.now();
          for (const ev of validEvents) {
            if (ev.id > lastEventIdRef.current) {
              lastEventIdRef.current = ev.id;
              // On first connection, only fire hotkeys pressed within the last 3.5s so stale history isn't replayed
              const isFresh =
                hasBootstrappedEventsRef.current ||
                (typeof ev.ts === 'number' && Math.abs(nowMs - ev.ts) <= 3500);
              if (isFresh) {
                callbacksRef.current.onHotkeyAction(ev.action);
              }
            }
          }
        }
      }
      hasBootstrappedEventsRef.current = true;

      return true;
    } catch {
      window.clearTimeout(timeoutId);
      setConnected(false);
      return false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }
    let active = true;
    let consecutiveFailures = 0;
    let timerId: number | null = null;

    // CRITICAL: Never permanently disable polling after 3 fast retries!
    // Launch-Kexo.cmd spawns PowerShell `KexoCompanion.ps1` (Add-Type C# compile takes ~3.5-6s) alongside
    // Edge/Chrome, and KexoCompanion registers Win32 global F9. Adaptive backoff keeps F9 & HUD synced
    // automatically once PowerShell finishes compiling without spamming network requests if not installed.
    const scheduleNext = (delayMs: number) => {
      if (!active) return;
      timerId = window.setTimeout(() => {
        void run();
      }, delayMs);
    };

    const run = async () => {
      if (!active) return;
      const ok = await pollOnce();
      if (!active) return;
      if (ok) {
        consecutiveFailures = 0;
        scheduleNext(450);
      } else {
        consecutiveFailures += 1;
        const nextDelay =
          consecutiveFailures <= 15
            ? 900
            : consecutiveFailures <= 40
              ? 2500
              : 5000;
        scheduleNext(nextDelay);
      }
    };

    void run();

    return () => {
      active = false;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [enabled, pollOnce]);

  useEffect(() => {
    if (!connected) return;
    void pushStateToCompanion();
  }, [
    connected,
    syncState.isRecording,
    syncState.isPaused,
    syncState.isLive,
    syncState.recordDurationSec,
    syncState.liveFps,
    syncState.gameName,
    syncState.hudEnabled,
    syncState.hudCorner,
    syncState.privacyShieldActive,
    pushStateToCompanion,
  ]);

  const connectCompanion = useCallback(async () => {
    setEnabled(true);
    const ok = await pollOnce();
    if (ok) {
      try {
        window.localStorage.setItem(COMPANION_PREF_KEY, '1');
      } catch {
        // ignore
      }
      callbacksRef.current.onNotice?.(
        'Windows Companion connected — Auto Game Detect, In-Game HUD & Global Hotkeys active!'
      );
      return true;
    }
    setEnabled(false);
    callbacksRef.current.onNotice?.(
      `Windows Companion not running. Download & run ${KEXO_SETUP_EXE_FILENAME} to enable it.`
    );
    return false;
  }, [pollOnce]);

  return {
    companionConnected: connected,
    companionVersion,
    hotkeysRegistered,
    sharingBarHiddenCount,
    lastDetectedGame,
    connectCompanion,
  };
}
