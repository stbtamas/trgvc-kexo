import { useEffect, useState } from 'react';
import { StudioSettings } from '../types/studio';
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
  hudOpacity: number;
  hudShowFps: boolean;
  hudShowTimer: boolean;
  hudShowGameName: boolean;
  resolutionLabel: string;
  bitrateKbps: number;
  codecLabel: string;
  micMuted: boolean;
  privacyShieldActive: boolean;
  hotkeyStart: string;
  hotkeyPause: string;
  hotkeyStop: string;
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
    lanOrigins?: string[];
  }>;
  syncState: (state: NativeDesktopSyncState) => Promise<{ ok: boolean }>;
  registerHotkeys?: (config: {
    enabled: boolean;
    hotkeys: StudioSettings['hotkeys'];
  }) => Promise<{ ok: boolean; registered: Record<string, boolean> }>;
  getCaptureSources: () => Promise<
    Array<{ id: string; name: string; isScreen: boolean; thumbnailDataUrl: string }>
  >;
  pickRecordingFolder: () => Promise<{ ok: boolean; path?: string }>;
  openDiskStream?: (opts: {
    filename: string;
    directoryPath?: string;
  }) => Promise<{ ok: boolean; streamId?: string; filePath?: string; error?: string }>;
  writeDiskChunk?: (
    streamId: string,
    bytes: Uint8Array
  ) => Promise<{ ok: boolean; error?: string }>;
  closeDiskStream?: (
    streamId: string
  ) => Promise<{ ok: boolean; filePath?: string; totalBytes?: number }>;
  onHotkey: (callback: (payload: { action: CompanionHotkeyAction; ts: number }) => void) => () => void;
}

declare global {
  interface Window {
    kexoDesktop?: NativeDesktopBridgeApi;
  }
}

interface UseNativeDesktopBridgeOptions {
  syncState: NativeDesktopSyncState;
  hotkeysEnabled: boolean;
  hotkeys: StudioSettings['hotkeys'];
  onHotkeyAction: (action: CompanionHotkeyAction) => void;
}

export function useNativeDesktopBridge({
  syncState,
  hotkeysEnabled,
  hotkeys,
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

  // Sync user-configured global hotkeys dynamically to the native OS shortcut daemon
  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api || !api.isNativeDesktop || !api.registerHotkeys) return;
    void api.registerHotkeys({ enabled: hotkeysEnabled, hotkeys }).catch(() => {});
  }, [
    hotkeysEnabled,
    hotkeys.startRecord,
    hotkeys.pauseResume,
    hotkeys.stopRecord,
    hotkeys.toggleHud,
    hotkeys.privacyShield,
    hotkeys.screenshot,
    hotkeys.saveReplay,
    hotkeys.toggleMuteMic,
    hotkeys.transition,
  ]);

  // Sync live telemetry and HUD preferences to the capture-excluded native in-game HUD
  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api || !api.isNativeDesktop) return;
    void api.syncState(syncState).catch(() => {});
  }, [
    syncState.bitrateKbps,
    syncState.codecLabel,
    syncState.gameName,
    syncState.hotkeyPause,
    syncState.hotkeyStart,
    syncState.hotkeyStop,
    syncState.hudCorner,
    syncState.hudEnabled,
    syncState.hudOpacity,
    syncState.hudShowFps,
    syncState.hudShowGameName,
    syncState.hudShowTimer,
    syncState.isLive,
    syncState.isPaused,
    syncState.isRecording,
    syncState.liveFps,
    syncState.micMuted,
    syncState.privacyShieldActive,
    syncState.recordDurationSec,
    syncState.resolutionLabel,
  ]);

  return {
    isNativeDesktop,
    nativePlatform,
  };
}
