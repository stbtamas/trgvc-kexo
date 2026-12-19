import { useEffect, useState } from 'react';
import { CompanionHotkeyAction } from '../utils/companionBridge';

export interface NativeDesktopSyncState {
  isRecording: boolean;
  isPaused: boolean;
  isLive: boolean;
  recordDurationSec: number;
  liveFps: number;
  gameName: string;
  hudEnabled: boolean;
  hudCorner: string;
  privacyShieldActive: boolean;
}

export interface NativeDesktopBridgeApi {
  isNativeDesktop: true;
  platform: 'win32' | 'darwin' | 'linux' | string;
  arch: string;
  getPlatformInfo: () => Promise<{
    isNativeDesktop: boolean;
    platform: string;
    arch: string;
    appVersion: string;
    electronVersion?: string;
    hotkeysSupported: boolean;
    captureExcludedHudSupported: boolean;
  }>;
  syncState: (state: NativeDesktopSyncState) => Promise<{ ok: boolean }>;
  getCaptureSources: () => Promise<
    Array<{ id: string; name: string; isScreen: boolean; thumbnailDataUrl: string }>
  >;
  pickRecordingFolder: () => Promise<{ ok: boolean; path?: string }>;
  onHotkey: (callback: (payload: { action: CompanionHotkeyAction; ts: number }) => void) => () => void;
}

declare global {
  interface Window {
    kexoDesktop?: NativeDesktopBridgeApi;
  }
}

interface UseNativeDesktopBridgeOptions {
  syncState: NativeDesktopSyncState;
  onHotkeyAction: (action: CompanionHotkeyAction) => void;
}

export function useNativeDesktopBridge({
  syncState,
  onHotkeyAction,
}: UseNativeDesktopBridgeOptions) {
  const [isNativeDesktop, setIsNativeDesktop] = useState(false);
  const [nativePlatform, setNativePlatform] = useState<string | null>(null);

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api || !api.isNativeDesktop) return;

    setIsNativeDesktop(true);
    setNativePlatform(api.platform || null);

    const unsubscribe = api.onHotkey((payload) => {
      if (payload?.action) {
        onHotkeyAction(payload.action);
      }
    });

    return () => {
      unsubscribe?.();
    };
  }, [onHotkeyAction]);

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api || !api.isNativeDesktop) return;
    void api.syncState(syncState).catch(() => {});
  }, [
    syncState.gameName,
    syncState.hudCorner,
    syncState.hudEnabled,
    syncState.isLive,
    syncState.isPaused,
    syncState.isRecording,
    syncState.liveFps,
    syncState.privacyShieldActive,
    syncState.recordDurationSec,
  ]);

  return {
    isNativeDesktop,
    nativePlatform,
  };
}
