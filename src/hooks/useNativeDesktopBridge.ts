import { useEffect, useRef, useState } from 'react';
import { StudioSettings } from '../types/studio';
import { CompanionHotkeyAction } from '../utils/companionBridge';
import { CaptureSourceItem, DetectedGamePayload } from '../utils/gameCaptureHelper';

export interface NativeDesktopSyncState {
  isRecording: boolean;
  isPaused: boolean;
  isLive: boolean;
  recordDurationSec: number;
  liveFps: number;
  targetFps?: number;
  gameFps?: number | null;
  recFps?: number | null;
  frameTimeMs?: number;
  fpsIsLiveMeasured?: boolean;
  fpsBadgeLabel?: string;
  droppedFrames?: number;
  remainingDiskTimeLabel?: string;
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
  hudShowInGameChat?: boolean;
  inGameChatLines?: Array<{
    id: string;
    tag: string;
    tagColor: string;
    author: string;
    text: string;
  }>;
  healthWarning?: string;
  hardwareTelemetryLine?: string;
}

export interface NativeCrashRecoveryInfo {
  reason: string;
  savedFiles: Array<{ filePath: string; totalBytes: number }>;
  ts: number;
}

export interface NativeUpdaterInfo {
  supported: boolean;
  currentVersion: string;
  configuredRepo: string;
  builtAt: string;
  platform: string;
  arch: string;
}

export interface NativeUpdaterCheckResult {
  ok: boolean;
  status: 'available' | 'up-to-date' | 'error';
  currentVersion: string;
  latestVersion: string;
  configuredRepo: string;
  releaseName?: string;
  publishedAt?: string | null;
  releaseUrl?: string;
  assetName?: string;
  assetSizeBytes?: number;
  downloadUrl?: string;
  highlights?: string[];
  message?: string;
  error?: string;
}

export interface NativeUpdaterProgress {
  phase: 'downloading' | 'installing' | 'error';
  percent: number;
  downloadedBytes?: number;
  totalBytes?: number;
  assetName?: string;
  filePath?: string;
  error?: string;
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
  getCaptureSources: () => Promise<CaptureSourceItem[]>;
  selectCaptureSource?: (
    sourceId: string | null
  ) => Promise<{ ok: boolean; sourceId?: string | null }>;
  prepareAudioLoopback?: () => Promise<{ ok: boolean }>;
  getDetectedGame?: () => Promise<DetectedGamePayload>;
  onGameDetected?: (callback: (payload: DetectedGamePayload) => void) => () => void;
  pickRecordingFolder: () => Promise<{ ok: boolean; path?: string }>;
  getRecordingFolder?: () => Promise<{ ok: boolean; path: string | null; defaultPath?: string }>;
  setRecordingFolder?: (dirPath: string | null) => Promise<{ ok: boolean; path: string | null }>;
  loadPersistentStorageSync?: () => Record<string, string>;
  savePersistentStorage?: (entries: Record<string, string>) => Promise<{ ok: boolean }>;
  flushPersistentStorageSync?: (entries: Record<string, string>) => boolean;
  removePersistentStorageKey?: (key: string) => Promise<{ ok: boolean }>;
  openRecordingsFolder?: (
    dirPath?: string
  ) => Promise<{ ok: boolean; path?: string; error?: string }>;
  listDshowAudioDevices?: () => Promise<{ ok: boolean; devices: string[] }>;
  benchmarkSsd?: (dirPath?: string) => Promise<{
    ok: boolean;
    writeMBps?: number;
    elapsedMs?: number;
    path?: string;
    error?: string;
  }>;
  queryDiskFreeSpace?: (dirPath?: string) => Promise<{
    ok: boolean;
    path?: string;
    freeBytes?: number | null;
  }>;
  openFile?: (filePath: string) => Promise<{ ok: boolean; error?: string }>;
  showInFolder?: (filePath: string) => Promise<{ ok: boolean; error?: string }>;
  openDiskStream?: (opts: {
    filename: string;
    directoryPath?: string;
  }) => Promise<{ ok: boolean; streamId?: string; filePath?: string; error?: string }>;
  writeDiskChunk?: (
    streamId: string,
    bytes: Uint8Array,
    position?: number
  ) => Promise<{ ok: boolean; error?: string }>;
  closeDiskStream?: (
    streamId: string
  ) => Promise<{ ok: boolean; filePath?: string; totalBytes?: number }>;
  consumeCrashRecovery?: () => Promise<NativeCrashRecoveryInfo | null>;
  getUpdaterInfo?: () => Promise<NativeUpdaterInfo>;
  checkForNativeUpdate?: (opts?: {
    channel?: 'stable' | 'beta';
    repo?: string;
  }) => Promise<NativeUpdaterCheckResult>;
  downloadAndInstallNativeUpdate?: (opts?: {
    downloadUrl?: string;
    assetName?: string;
    channel?: 'stable' | 'beta';
    repo?: string;
  }) => Promise<{ ok: boolean; filePath?: string; downloadedBytes?: number; error?: string }>;
  onNativeUpdateProgress?: (callback: (payload: NativeUpdaterProgress) => void) => () => void;
  onNativeUpdateAvailable?: (callback: (payload: NativeUpdaterCheckResult) => void) => () => void;
  onHotkey: (callback: (payload: { action: CompanionHotkeyAction; ts: number }) => void) => () => void;
  checkRtmpEngine?: () => Promise<{
    available: boolean;
    ffmpegPath: string;
    preferredEncoder: 'h264_nvenc' | 'h264_amf' | 'h264_qsv' | 'h264_videotoolbox' | 'libx264';
    encoders: string[];
    supportsAv1Gpu?: boolean;
    supportsHevc10Bit?: boolean;
    supportsDdagrab?: boolean;
    supportsDdagrabDupFrames?: boolean;
    supportsScaleCuda?: boolean;
    supportsScaleD3d11?: boolean;
  }>;
  listMonitors?: () => Promise<{
    ok: boolean;
    monitors: Array<{
      index: number;
      id: number;
      label: string;
      width: number;
      height: number;
      refreshRate: number;
      scaleFactor: number;
      isPrimary: boolean;
    }>;
    error?: string;
  }>;
  openNativeAudioPipe?: (opts: {
    channel: 'game' | 'mic';
  }) => Promise<{ ok: boolean; port?: number; channel?: 'game' | 'mic'; error?: string }>;
  writeNativeAudioPcm?: (channel: 'game' | 'mic', bytes: Uint8Array) => void;
  closeNativeAudioPipes?: () => Promise<{ ok: boolean }>;
  startRtmpStream?: (opts: {
    ffmpegArgs: string[];
  }) => Promise<{ ok: boolean; encoder?: string; error?: string }>;
  writeRtmpChunk?: (
    bytes: Uint8Array
  ) => Promise<{ ok: boolean; dropped?: boolean; bytesPiped?: number; error?: string }>;
  stopRtmpStream?: () => Promise<{ ok: boolean }>;
  onRtmpStatus?: (
    callback: (payload: {
      state: 'ended' | 'disconnected' | 'error';
      code?: number | null;
      signal?: string | null;
      message?: string;
    }) => void
  ) => () => void;
  startGpuStream?: (opts: {
    ffmpegArgs: string[];
    localMasterFilename?: string;
    directoryPath?: string;
  }) => Promise<{ ok: boolean; encoder?: string; localMasterPath?: string | null; error?: string }>;
  getGpuStreamStats?: () => Promise<{
    ok: boolean;
    active: boolean;
    fps: number;
    frames: number;
    droppedFrames: number;
    totalBytes: number;
    speed: number;
    bitrateKbps: number;
  }>;
  stopGpuStream?: () => Promise<{ ok: boolean; localMasterPath?: string | null }>;
  onGpuStreamStatus?: (
    callback: (payload: {
      state: 'ended' | 'disconnected' | 'error';
      code?: number | null;
      signal?: string | null;
      intentional?: boolean;
      message?: string;
    }) => void
  ) => () => void;
  startGpuCapture?: (opts: {
    filename: string;
    directoryPath?: string;
    ffmpegArgs: string[];
    fallbackFfmpegArgs?: string[];
    lastResortFfmpegArgs?: string[];
    autoRemuxToMp4?: boolean;
    hybridFaststart?: boolean;
    deleteMkvAfterRemux?: boolean;
  }) => Promise<{
    ok: boolean;
    filePath?: string;
    encoder?: string;
    usedFallback?: boolean;
    usedLastResort?: boolean;
    fallbackReason?: string;
    error?: string;
  }>;
  getGpuCaptureStats?: () => Promise<{
    ok: boolean;
    active: boolean;
    fps: number;
    frames: number;
    droppedFrames: number;
    totalBytes: number;
    speed: number;
    bitrateKbps: number;
    freeDiskBytes?: number | null;
  }>;
  stopGpuCapture?: () => Promise<{
    ok: boolean;
    filePath?: string;
    totalBytes?: number;
    remuxed?: boolean;
    remuxMs?: number;
    frames?: number;
    droppedFrames?: number;
    averageFps?: number;
    bitrateKbps?: number;
  }>;
  onGpuCaptureStatus?: (
    callback: (payload: {
      state: 'ended' | 'error';
      code?: number | null;
      signal?: string | null;
      intentional?: boolean;
      usedFallback?: boolean;
      filePath?: string | null;
      totalBytes?: number;
      freeDiskBytes?: number | null;
      message?: string;
    }) => void
  ) => () => void;
  remuxMkvToMp4?: (opts: {
    inputPath: string;
    deleteMkv?: boolean;
  }) => Promise<{ ok: boolean; filePath?: string; totalBytes?: number; remuxMs?: number; error?: string }>;
  compressForDiscord?: (opts: {
    inputPath: string;
    videoBitrateKbps: number;
    audioBitrateKbps: number;
    targetWidth: number;
    targetHeight: number;
    targetFps: number;
  }) => Promise<{ ok: boolean; filePath?: string; filename?: string; sizeBytes?: number; error?: string }>;
  listAudioApps?: () => Promise<{
    ok: boolean;
    apps: Array<{ processName: string; label: string; category: 'game' | 'comms' | 'music' | 'browser' }>;
  }>;
  installFfmpegEngine?: () => Promise<{
    ok: boolean;
    probe?: {
      available: boolean;
      ffmpegPath: string;
      preferredEncoder: 'h264_nvenc' | 'h264_amf' | 'h264_qsv' | 'h264_videotoolbox' | 'libx264';
      encoders: string[];
      supportsAv1Gpu?: boolean;
      supportsHevc10Bit?: boolean;
      supportsDdagrab?: boolean;
      supportsDdagrabDupFrames?: boolean;
      supportsScaleCuda?: boolean;
      supportsScaleD3d11?: boolean;
    };
    error?: string;
  }>;
  onFfmpegInstallProgress?: (
    callback: (payload: {
      phase: 'downloading' | 'extracting' | 'verifying' | 'done' | 'error';
      percent: number;
      message: string;
    }) => void
  ) => () => void;
  getHardwareTelemetry?: () => Promise<{
    ok: boolean;
    cpuLoadPct: number;
    ramUsedGb: number;
    ramTotalGb: number;
    gpuName: string;
    gpuLoadPct: number | null;
    gpuTempC: number | null;
    vramUsedGb: number | null;
    vramTotalGb: number | null;
    timestamp: number;
  }>;
  deleteRecordingFile?: (filePath: string) => Promise<{
    ok: boolean;
    deletedPath?: string;
    alreadyMissing?: boolean;
    error?: string;
  }>;
  trimAutoClip?: (opts: {
    inputPath: string;
    startSec: number;
    endSec: number;
    label: string;
    lossless?: boolean;
  }) => Promise<{
    ok: boolean;
    filePath?: string;
    filename?: string;
    sizeBytes?: number;
    durationSec?: number;
    lossless?: boolean;
    error?: string;
  }>;
  startNativeReplayBuffer?: (opts: {
    ffmpegArgs: string[];
    segmentSeconds?: number;
  }) => Promise<{ ok: boolean; segmentSeconds?: number; error?: string }>;
  saveNativeReplayBuffer?: (opts: {
    filename: string;
    directoryPath?: string;
    targetSeconds: number;
  }) => Promise<{
    ok: boolean;
    filePath?: string;
    filename?: string;
    sizeBytes?: number;
    durationSec?: number;
    error?: string;
  }>;
  stopNativeReplayBuffer?: () => Promise<{ ok: boolean }>;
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
  onCrashRecovery?: (info: NativeCrashRecoveryInfo) => void;
  onGameDetected?: (payload: DetectedGamePayload) => void;
}

export function useNativeDesktopBridge({
  syncState,
  hotkeysEnabled,
  hotkeys,
  onHotkeyAction,
  onCrashRecovery,
  onGameDetected,
}: UseNativeDesktopBridgeOptions) {
  const [isNativeDesktop, setIsNativeDesktop] = useState(false);
  const [nativePlatform, setNativePlatform] = useState<string | null>(null);
  const [detectedDesktopGame, setDetectedDesktopGame] = useState<DetectedGamePayload | null>(null);
  const recoveryCheckedRef = useRef(false);
  const onCrashRecoveryRef = useRef(onCrashRecovery);
  onCrashRecoveryRef.current = onCrashRecovery;
  const onGameDetectedRef = useRef(onGameDetected);
  onGameDetectedRef.current = onGameDetected;

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api || !api.isNativeDesktop) return;

    setIsNativeDesktop(true);
    setNativePlatform(api.platform || null);

    if (!recoveryCheckedRef.current && api.consumeCrashRecovery) {
      recoveryCheckedRef.current = true;
      void api
        .consumeCrashRecovery()
        .then((info) => {
          if (info) {
            onCrashRecoveryRef.current?.(info);
          }
        })
        .catch(() => {});
    }

    if (api.getDetectedGame) {
      void api
        .getDetectedGame()
        .then((payload) => {
          if (payload) {
            setDetectedDesktopGame(payload);
            if (payload.detectedGame) {
              onGameDetectedRef.current?.(payload);
            }
          }
        })
        .catch(() => {});
    }

    const unsubscribeHotkey = api.onHotkey((payload) => {
      if (payload?.action) {
        onHotkeyAction(payload.action);
      }
    });

    const unsubscribeGame = api.onGameDetected?.((payload) => {
      if (!payload) return;
      setDetectedDesktopGame(payload);
      onGameDetectedRef.current?.(payload);
    });

    return () => {
      unsubscribeHotkey?.();
      unsubscribeGame?.();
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
    syncState.targetFps,
    syncState.gameFps,
    syncState.recFps,
    syncState.frameTimeMs,
    syncState.fpsIsLiveMeasured,
    syncState.fpsBadgeLabel,
    syncState.droppedFrames,
    syncState.remainingDiskTimeLabel,
    syncState.micMuted,
    syncState.privacyShieldActive,
    syncState.recordDurationSec,
    syncState.resolutionLabel,
    syncState.hudShowInGameChat,
    syncState.healthWarning,
    syncState.hardwareTelemetryLine,
    syncState.inGameChatLines?.length,
    syncState.inGameChatLines?.[syncState.inGameChatLines.length - 1]?.id,
  ]);

  return {
    isNativeDesktop,
    nativePlatform,
    detectedDesktopGame,
  };
}
