import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { RefreshCw, X } from 'lucide-react';
import { AutoUpdaterModal } from './components/AutoUpdaterModal';
import { DesktopInstallerModal } from './components/DesktopInstallerModal';
import { FriendsView } from './components/FriendsView';
import { LiveStreamView } from './components/LiveStreamView';
import { ObsImportCommitPayload } from './components/ObsImportPanel';
import { PluginsView } from './components/PluginsView';
import { PresetsView } from './components/PresetsView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { RecordingsView } from './components/RecordingsView';
import { SettingsView } from './components/SettingsView';
import { StudioView } from './components/StudioView';
import { TopBar } from './components/TopBar';
import { INITIAL_STUDIO_STATE } from './data/defaultStudio';
import { DiskTargetInfo, StudioMediaEngine } from './engine/mediaEngine';
import { KexoWhipBroadcaster, LiveBroadcastStats } from './engine/whipBroadcaster';
import { useAutoUpdater } from './hooks/useAutoUpdater';
import { useFloatingHud } from './hooks/useFloatingHud';
import { useWindowsCompanion } from './hooks/useWindowsCompanion';
import { auth, db, testFirestoreConnection } from './lib/firebase';
import { CompanionHotkeyAction } from './utils/companionBridge';
import { DiskWriteTelemetry } from './utils/diskRecording';
import {
  AppTab,
  AudioChannel,
  AutomationMacro,
  ObsLogEntry,
  RecordingChapter,
  RecordingItem,
  RecordingPreset,
  Scene,
  SceneSource,
  SourceKind,
  StudioPlugin,
  StudioSettings,
  StudioState,
  TransitionKind,
} from './types/studio';
import {
  buildRecordingFilename,
  detectGameTitleFromTrackLabel,
  getFormatSpec,
  matchesHotkey,
  RECORDING_FORMATS,
  RESOLUTION_SPECS,
} from './utils/gameDetection';
import { useLiveViewers } from './hooks/useLiveViewers';
import { dispatchObsWebSocketRequest } from './utils/obsCompat';
import { PinnedChatOverlay, StudioLayoutPref } from './utils/liveChat';
import { ViewerPlatform } from './utils/liveViewers';
import {
  createDefaultStreamConfig,
  getStreamPlatformPreset,
  StreamDestinationConfig,
  StreamPlatformId,
} from './utils/livestreamEngine';
import {
  applyRecordingPreset,
  createCustomPreset,
  evaluateMacros,
} from './utils/presetsAndDesktop';
import {
  addScene,
  addSceneObject,
  createSource,
  deleteScene,
  reorderSources,
  updateAudioChannel,
  updateSceneById,
} from './utils/studioLogic';
import {
  createTrgvcMotionSource,
  createTrgvcScene,
  mergeTrgvcScenesWithSaved,
} from './utils/trgvcScenes';

const STORAGE_KEY = 'trgvc_capvyr_state_v1';

function loadInitialState(): StudioState {
  if (typeof window === 'undefined') return INITIAL_STUDIO_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STUDIO_STATE;
    const parsed = JSON.parse(raw) as Partial<StudioState>;
    if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
      return INITIAL_STUDIO_STATE;
    }

    const validResolution = RESOLUTION_SPECS.some((r) => r.id === parsed.settings?.resolution)
      ? parsed.settings!.resolution
      : INITIAL_STUDIO_STATE.settings.resolution;
    const validFormat = RECORDING_FORMATS.some((f) => f.id === parsed.settings?.format)
      ? parsed.settings!.format
      : INITIAL_STUDIO_STATE.settings.format;

    const mergedScenes = mergeTrgvcScenesWithSaved(parsed.scenes);
    const validActiveId = mergedScenes.some((s) => s.id === parsed.activeSceneId)
      ? parsed.activeSceneId!
      : mergedScenes[0].id;
    const validPreviewId = mergedScenes.some((s) => s.id === parsed.previewSceneId)
      ? parsed.previewSceneId!
      : (mergedScenes[1]?.id ?? mergedScenes[0].id);

    return {
      ...INITIAL_STUDIO_STATE,
      ...parsed,
      scenes: mergedScenes,
      activeSceneId: validActiveId,
      previewSceneId: validPreviewId,
      settings: {
        ...INITIAL_STUDIO_STATE.settings,
        ...(parsed.settings || {}),
        resolution: validResolution,
        format: validFormat,
        privateHud: {
          ...INITIAL_STUDIO_STATE.settings.privateHud,
          ...(parsed.settings?.privateHud || {}),
        },
        hotkeys: {
          ...INITIAL_STUDIO_STATE.settings.hotkeys,
          ...(parsed.settings?.hotkeys || {}),
        },
      },
      plugins:
        Array.isArray(parsed.plugins) && parsed.plugins.length > 0
          ? parsed.plugins
          : INITIAL_STUDIO_STATE.plugins,
      customPresets: Array.isArray(parsed.customPresets)
        ? parsed.customPresets
        : INITIAL_STUDIO_STATE.customPresets,
      macros:
        Array.isArray(parsed.macros) && parsed.macros.length > 0
          ? parsed.macros
          : INITIAL_STUDIO_STATE.macros,
      audioChannels:
        Array.isArray(parsed.audioChannels) && parsed.audioChannels.length > 0
          ? parsed.audioChannels
          : INITIAL_STUDIO_STATE.audioChannels,
    };
  } catch {
    return INITIAL_STUDIO_STATE;
  }
}

export default function App() {
  const [state, setState] = useState<StudioState>(loadInitialState);
  const [activeTab, setActiveTab] = useState<AppTab>('studio');
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [obsLogs, setObsLogs] = useState<ObsLogEntry[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Runtime capture & recording states
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordDurationSec, setRecordDurationSec] = useState(0);
  const [recordedBytes, setRecordedBytes] = useState(0);
  const [availableStorageBytes, setAvailableStorageBytes] = useState<number | null>(null);
  const [replayBufferActive, setReplayBufferActive] = useState(false);
  const [displayLive, setDisplayLive] = useState(false);
  const [cameraLive, setCameraLive] = useState(false);
  const [micLive, setMicLive] = useState(false);
  const [privacyShieldActive, setPrivacyShieldActive] = useState(false);
  const [preRollRemainingSec, setPreRollRemainingSec] = useState(0);

  // Livestream state (streamKey held STRICTLY in memory — NEVER persisted to storage)
  const [streamConfig, setStreamConfig] = useState<StreamDestinationConfig>(() =>
    createDefaultStreamConfig('youtube')
  );
  const [isLive, setIsLive] = useState(false);
  const [liveDurationSec, setLiveDurationSec] = useState(0);
  const [liveStats, setLiveStats] = useState<LiveBroadcastStats | null>(null);

  // Firebase Auth & pending friend request badge
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [pendingFriendCount, setPendingFriendCount] = useState(0);

  // Integrated Real-Time Chat, Live Viewer Tracking & Desktop Installer state
  const [youtubeVideoId, setYoutubeVideoId] = useState('');
  const [viewerPlatform, setViewerPlatform] = useState<ViewerPlatform>('youtube');
  const [viewerTarget, setViewerTarget] = useState('');
  const [pinnedChat, setPinnedChat] = useState<PinnedChatOverlay | null>(null);
  const [installerOpen, setInstallerOpen] = useState(false);
  const [updaterOpen, setUpdaterOpen] = useState(false);
  const [studioLiveFps, setStudioLiveFps] = useState<number>(() => INITIAL_STUDIO_STATE.settings.fps);
  const [diskTelemetry, setDiskTelemetry] = useState<DiskWriteTelemetry | null>(null);

  const {
    snapshot: viewerSnapshot,
    loading: viewerLoading,
    refresh: refreshViewers,
  } = useLiveViewers({
    platform: viewerPlatform,
    target: viewerTarget,
    enabled: Boolean(viewerTarget),
  });

  const handleSetViewerTrack = useCallback((platform: ViewerPlatform, target: string) => {
    setViewerPlatform(platform);
    setViewerTarget(target);
    if (platform === 'youtube') {
      setYoutubeVideoId(target);
    }
  }, []);

  const handleChangeYouTubeVideoId = useCallback((videoId: string) => {
    setYoutubeVideoId(videoId);
    if (videoId) {
      setViewerPlatform('youtube');
      setViewerTarget(videoId);
    } else if (viewerPlatform === 'youtube') {
      setViewerTarget('');
    }
  }, [viewerPlatform]);

  const [transitionTrigger, setTransitionTrigger] = useState<{
    id: number;
    fromScene: Scene;
    toScene: Scene;
  } | null>(null);

  const mediaEngineRef = useRef<StudioMediaEngine | null>(null);
  if (!mediaEngineRef.current) {
    mediaEngineRef.current = new StudioMediaEngine();
  }
  const broadcasterRef = useRef<KexoWhipBroadcaster | null>(null);
  if (!broadcasterRef.current) {
    broadcasterRef.current = new KexoWhipBroadcaster();
  }
  const programCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeChaptersRef = useRef<RecordingChapter[]>([]);
  const statusTimerRef = useRef<number | null>(null);
  const preRollTimerRef = useRef<number | null>(null);
  const recordDurationRef = useRef(0);
  recordDurationRef.current = recordDurationSec;
  const recordingStartDateRef = useRef<Date>(new Date());

  const [diskTargetInfo, setDiskTargetInfo] = useState<DiskTargetInfo>(() =>
    mediaEngineRef.current!.getDiskTargetInfo()
  );

  const formatStatuses = useMemo(
    () => mediaEngineRef.current?.getSupportedFormatStatuses() ?? [],
    []
  );

  const flashStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusMessage(null), 4000);
  }, []);

  const handlePickDiskDirectory = useCallback(async () => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    const res = await engine.pickRecordingDirectory();
    setDiskTargetInfo(engine.getDiskTargetInfo());
    if (res.ok) {
      flashStatus(`100GB+ Direct-to-Disk ready → folder "${res.name}" (0 MB RAM buffering)`);
    } else if (res.error && !res.error.toLowerCase().includes('cancel')) {
      flashStatus(res.error);
    }
  }, [flashStatus]);

  const handlePickDiskFile = useCallback(async () => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    const fmt = getFormatSpec(state.settings.format);
    const named = buildRecordingFilename(
      state.settings.activeGameName.trim() || 'Gameplay',
      new Date(),
      fmt.extension
    );
    const res = await engine.pickOutputFile(named.filename, fmt.extension);
    setDiskTargetInfo(engine.getDiskTargetInfo());
    if (res.ok) {
      flashStatus(`Direct-to-Disk single file armed → "${res.name}"`);
    } else if (res.error && !res.error.toLowerCase().includes('cancel')) {
      flashStatus(res.error);
    }
  }, [flashStatus, state.settings.activeGameName, state.settings.format]);

  const handleClearDiskTarget = useCallback(() => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    engine.clearDiskTarget();
    setDiskTargetInfo(engine.getDiskTargetInfo());
    flashStatus('Cleared direct folder — using automatic OPFS zero-RAM disk cache');
  }, [flashStatus]);

  // Query real available browser/disk storage quota for the Private HUD & Storage Calculator
  useEffect(() => {
    const queryStorage = async () => {
      if (navigator.storage && typeof navigator.storage.estimate === 'function') {
        try {
          const est = await navigator.storage.estimate();
          if (typeof est.quota === 'number') {
            const used = typeof est.usage === 'number' ? est.usage : 0;
            setAvailableStorageBytes(Math.max(0, est.quota - used));
          }
        } catch {
          // ignore
        }
      }
    };
    queryStorage();
  }, [recordings.length]);

  // Persist studio configuration to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Sync audio mixer channel gain/filters with Web Audio graph
  useEffect(() => {
    mediaEngineRef.current?.syncAudioChannels(state.audioChannels);
  }, [state.audioChannels]);

  // Cleanup media engine & broadcaster on unmount
  useEffect(() => {
    const engine = mediaEngineRef.current;
    const broadcaster = broadcasterRef.current;
    return () => {
      if (preRollTimerRef.current) window.clearInterval(preRollTimerRef.current);
      broadcaster?.stopBroadcast();
      engine?.dispose();
    };
  }, []);

  // Firebase Auth listener & startup connectivity check
  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      setAuthUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Track pending incoming friend request count for TopBar indicator when signed in
  useEffect(() => {
    if (!authReady || !authUser) {
      setPendingFriendCount(0);
      return;
    }
    const q = query(
      collection(db, 'friendRequests'),
      where('toUid', '==', authUser.uid),
      limit(20)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const pending = snap.docs.filter((d) => d.data().status === 'pending').length;
        setPendingFriendCount(pending);
      },
      () => {
        // Silent badge listener failure — FriendsView handles full error reporting
      }
    );
    return () => unsub();
  }, [authReady, authUser]);

  // Recording duration ticker
  useEffect(() => {
    if (!isRecording || isPaused) return;
    const id = window.setInterval(() => {
      setRecordDurationSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording, isPaused]);

  // Livestream duration ticker
  useEffect(() => {
    if (!isLive) return;
    const id = window.setInterval(() => {
      setLiveDurationSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isLive]);

  const handleSelectScene = useCallback(
    (sceneId: string) => {
      setState((prev) => {
        const target = prev.scenes.find((s) => s.id === sceneId);
        if (!target) return prev;
        if (prev.studioMode) {
          return {
            ...prev,
            previewSceneId: sceneId,
            selectedSourceId: target.sources[target.sources.length - 1]?.id ?? null,
          };
        }
        const current = prev.scenes.find((s) => s.id === prev.activeSceneId);
        if (current && current.id !== target.id) {
          setTransitionTrigger({ id: Date.now(), fromScene: current, toScene: target });
          const autoMark = prev.plugins.some(
            (p) => p.id === 'obs-source-record' && p.enabled && p.config.autoMarkSceneSwitch
          );
          if (isRecording && autoMark) {
            activeChaptersRef.current.push({
              timeSec: recordDurationRef.current,
              label: `Scene: ${target.name}`,
            });
          }
        }
        return {
          ...prev,
          activeSceneId: sceneId,
          selectedSourceId: target.sources[target.sources.length - 1]?.id ?? null,
        };
      });
    },
    [isRecording]
  );

  const handleTransitionToProgram = useCallback(() => {
    setState((prev) => {
      const fromScene = prev.scenes.find((s) => s.id === prev.activeSceneId);
      const toScene = prev.scenes.find((s) => s.id === prev.previewSceneId);
      if (!fromScene || !toScene) return prev;
      setTransitionTrigger({ id: Date.now(), fromScene, toScene });
      return {
        ...prev,
        activeSceneId: toScene.id,
      };
    });
    flashStatus('Transitioned Preview to Program');
  }, [flashStatus]);

  const handleTogglePrivacyShield = useCallback(() => {
    setPrivacyShieldActive((prev) => {
      const next = !prev;
      // Mute microphone automatically when Privacy Shield engages so private audio cannot leak
      setState((st) => ({
        ...st,
        audioChannels: st.audioChannels.map((c) =>
          c.id === 'ch-mic' ? { ...c, muted: next } : c
        ),
      }));
      flashStatus(
        next
          ? 'Privacy Shield ON — output blanked & mic muted'
          : 'Privacy Shield OFF — output restored'
      );
      return next;
    });
  }, [flashStatus]);

  const stopRecordingRef = useRef<() => Promise<void>>(async () => {});

  const startRecordingNow = useCallback(async () => {
    if (isRecording) return;
    const canvas = programCanvasRef.current;
    const engine = mediaEngineRef.current;
    if (!canvas || !engine) {
      flashStatus('Switch to Studio view to start recording.');
      setActiveTab('studio');
      return;
    }

    const res = await engine.startRecording(canvas, state.settings, {
      onBytesRecorded: (bytes) => {
        setRecordedBytes(bytes);
      },
      onTelemetry: (telemetry) => {
        setDiskTelemetry(telemetry);
      },
      onMemorySafetyLimit: () => {
        flashStatus('Safe 512 MB RAM chunk saved — starting next part cleanly...');
        void stopRecordingRef.current().then(() => {
          window.setTimeout(() => {
            void startRecordingNow();
          }, 260);
        });
      },
    });
    setDiskTargetInfo(engine.getDiskTargetInfo());

    if (!res.ok) {
      flashStatus(res.error || 'Unable to start recording.');
      return;
    }
    recordingStartDateRef.current = new Date();
    activeChaptersRef.current = [];
    setRecordDurationSec(0);
    setRecordedBytes(0);
    setIsPaused(false);
    setIsRecording(true);

    // Execute Advanced Scene Switcher macros for recording start
    const macroPluginActive = state.plugins.some(
      (p) => p.id === 'obs-advanced-scene-switcher' && p.installed && p.enabled
    );
    if (macroPluginActive) {
      const triggered = evaluateMacros(state.macros, 'on-record-start');
      for (const macro of triggered) {
        if (macro.action === 'switch-scene' && macro.targetSceneId) {
          setState((prev) =>
            prev.scenes.some((s) => s.id === macro.targetSceneId)
              ? { ...prev, activeSceneId: macro.targetSceneId! }
              : prev
          );
        } else if (macro.action === 'show-hud') {
          setState((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              privateHud: { ...prev.settings.privateHud, enabled: true },
            },
          }));
        }
      }
    }

    const fmt = getFormatSpec(state.settings.format);
    const modeTag =
      res.storageMode === 'direct-disk'
        ? 'Direct-to-Disk 100GB+'
        : res.storageMode === 'opfs'
          ? 'OPFS Disk Cache'
          : 'Memory Safe';
    flashStatus(
      `Recording ${state.settings.activeGameName || 'Gameplay'} (${fmt.codecLabel} · ${modeTag})`
    );
  }, [flashStatus, isRecording, state.macros, state.plugins, state.settings]);

  const handleStartRecording = useCallback(() => {
    if (isRecording || preRollRemainingSec > 0) return;
    const delay = state.settings.preRollCountdownSec;
    if (!delay || activeTab !== 'studio') {
      void startRecordingNow();
      return;
    }
    setPreRollRemainingSec(delay);
    let remaining = delay;
    if (preRollTimerRef.current) window.clearInterval(preRollTimerRef.current);
    preRollTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (preRollTimerRef.current) {
          window.clearInterval(preRollTimerRef.current);
          preRollTimerRef.current = null;
        }
        setPreRollRemainingSec(0);
        void startRecordingNow();
      } else {
        setPreRollRemainingSec(remaining);
      }
    }, 1000);
  }, [activeTab, isRecording, preRollRemainingSec, startRecordingNow, state.settings.preRollCountdownSec]);

  const handleStopRecording = useCallback(async () => {
    if (!isRecording) return;
    const engine = mediaEngineRef.current;
    if (!engine) return;
    const duration = Math.max(1, recordDurationRef.current);
    const chapters = [...activeChaptersRef.current];
    const startDate = recordingStartDateRef.current;
    const result = await engine.stopRecording();
    setIsRecording(false);
    setIsPaused(false);
    setRecordDurationSec(0);
    setRecordedBytes(0);
    setDiskTelemetry(null);
    setDiskTargetInfo(engine.getDiskTargetInfo());
    activeChaptersRef.current = [];

    if (result && (result.totalBytes > 0 || (result.blob && result.blob.size > 0))) {
      const sizeBytes = result.totalBytes > 0 ? result.totalBytes : result.blob?.size || 0;
      const url = result.blob ? URL.createObjectURL(result.blob) : '';
      const fmt = getFormatSpec(state.settings.format);
      const gameName = state.settings.activeGameName.trim() || 'Gameplay';
      const named = buildRecordingFilename(gameName, startDate, fmt.extension);
      const finalFilename = result.filename || named.filename;
      const item: RecordingItem = {
        id: `rec-${Date.now().toString(36)}`,
        title: named.displayTitle,
        filename: finalFilename,
        gameName,
        createdAt: startDate.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        durationSec: duration,
        sizeBytes,
        resolution: state.settings.resolution,
        fps: state.settings.fps,
        codecLabel: fmt.codecLabel,
        mimeType: result.mimeType,
        kind: 'recording',
        url,
        chapters,
        storageMode: result.storageMode,
        segmentCount: result.segmentCount,
        savedPathHint: result.savedPathHint,
      };
      setRecordings((prev) => [item, ...prev]);
      flashStatus(
        result.savedPathHint
          ? `Saved to disk: ${result.savedPathHint}`
          : `Saved ${finalFilename}`
      );
    } else {
      flashStatus('Recording stopped');
    }
  }, [
    flashStatus,
    isRecording,
    state.settings.activeGameName,
    state.settings.format,
    state.settings.fps,
    state.settings.resolution,
  ]);
  stopRecordingRef.current = handleStopRecording;

  // Auto-Split long recordings cleanly to protect marathon gameplay sessions
  useEffect(() => {
    const splitMins = state.settings.autoSplitMinutes;
    if (!isRecording || isPaused || splitMins <= 0) return;
    if (recordDurationSec > 0 && recordDurationSec >= splitMins * 60) {
      handleStopRecording().then(() => {
        window.setTimeout(() => startRecordingNow(), 250);
      });
    }
  }, [
    handleStopRecording,
    isPaused,
    isRecording,
    recordDurationSec,
    startRecordingNow,
    state.settings.autoSplitMinutes,
  ]);

  const handleSelectStreamPlatform = useCallback((platformId: StreamPlatformId) => {
    const preset = getStreamPlatformPreset(platformId);
    setStreamConfig((prev) => ({
      ...prev,
      platformId: preset.id,
      ingestUrl: preset.defaultIngestUrl,
      bitrateKbps: preset.recommendedBitrateKbps,
      fps: preset.recommendedFps,
      resolution: preset.recommendedResolution,
      vodDmcaProtection: preset.requiresVodExclusion ? true : prev.vodDmcaProtection,
    }));
  }, []);

  const handleStartBroadcast = useCallback(
    async (testMode: boolean) => {
      const canvas = programCanvasRef.current;
      const broadcaster = broadcasterRef.current;
      const engine = mediaEngineRef.current;
      if (!canvas || !broadcaster) {
        flashStatus('Open Studio once to initialize the video canvas.');
        return;
      }

      if (streamConfig.privacyShieldOnStart && !privacyShieldActive) {
        setPrivacyShieldActive(true);
      }

      const audioStream = engine?.getMixedAudioStream() || null;
      const res = await broadcaster.startBroadcast(
        canvas,
        audioStream,
        streamConfig,
        testMode,
        (stats) => setLiveStats(stats)
      );

      if (!res.ok) {
        flashStatus(res.error || 'Could not start broadcast.');
        return;
      }

      setLiveDurationSec(0);
      setIsLive(true);
      if (streamConfig.autoRecordWhileLive && !isRecording) {
        startRecordingNow();
      }
      const preset = getStreamPlatformPreset(streamConfig.platformId);
      flashStatus(
        testMode
          ? `Safe Test Broadcast live (${preset.shortName} profile)`
          : `Live on ${preset.name} via encrypted WebRTC`
      );
    },
    [flashStatus, isRecording, privacyShieldActive, startRecordingNow, streamConfig]
  );

  const handleStopBroadcast = useCallback(() => {
    broadcasterRef.current?.stopBroadcast();
    setIsLive(false);
    setLiveDurationSec(0);
    setLiveStats(null);
    flashStatus('Broadcast ended safely');
  }, [flashStatus]);

  const handleToggleRecord = useCallback(() => {
    if (isRecording) {
      handleStopRecording();
    } else {
      handleStartRecording();
    }
  }, [handleStartRecording, handleStopRecording, isRecording]);

  const handleTogglePause = useCallback(() => {
    const engine = mediaEngineRef.current;
    if (!engine || !isRecording) return;
    if (isPaused) {
      engine.resumeRecording();
      setIsPaused(false);
      flashStatus('Recording resumed');
    } else {
      engine.pauseRecording();
      setIsPaused(true);
      flashStatus('Recording paused');
    }
  }, [flashStatus, isPaused, isRecording]);

  const handleTakeScreenshot = useCallback(async () => {
    const canvas = programCanvasRef.current;
    const engine = mediaEngineRef.current;
    if (!canvas || !engine) return;
    const snap = await engine.captureCanvasSnapshot(canvas);
    if (!snap) {
      flashStatus('Could not capture screenshot.');
      return;
    }
    const now = new Date();
    const gameName = state.settings.activeGameName.trim() || 'Gameplay';
    const named = buildRecordingFilename(gameName, now, 'png');
    const item: RecordingItem = {
      id: `snap-${Date.now().toString(36)}`,
      title: named.displayTitle,
      filename: named.filename,
      gameName,
      createdAt: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      durationSec: 0,
      sizeBytes: snap.blob.size,
      resolution: state.settings.resolution,
      fps: state.settings.fps,
      codecLabel: 'PNG Lossless',
      mimeType: 'image/png',
      kind: 'screenshot',
      url: snap.dataUrl,
      chapters: [],
    };
    setRecordings((prev) => [item, ...prev]);
    flashStatus(`Saved ${named.filename}`);
  }, [flashStatus, state.settings.activeGameName, state.settings.fps, state.settings.resolution]);

  const handleToggleReplayBuffer = useCallback(() => {
    const canvas = programCanvasRef.current;
    const engine = mediaEngineRef.current;
    if (!engine) return;
    if (replayBufferActive) {
      engine.stopReplayBuffer();
      setReplayBufferActive(false);
      flashStatus('Replay Buffer stopped');
    } else if (canvas) {
      const started = engine.startReplayBuffer(canvas, state.settings);
      if (started) {
        setReplayBufferActive(true);
        flashStatus(`Replay Buffer active (rolling ${state.settings.replayBufferSeconds}s)`);
      } else {
        flashStatus('Replay Buffer unavailable in this browser.');
      }
    }
  }, [flashStatus, replayBufferActive, state.settings]);

  const handleSaveReplay = useCallback(() => {
    const engine = mediaEngineRef.current;
    if (!engine || !replayBufferActive) return;
    const clip = engine.saveReplayClip();
    if (!clip || clip.blob.size === 0) {
      flashStatus('Buffering replay frames... try again in a second.');
      return;
    }
    const url = URL.createObjectURL(clip.blob);
    const now = new Date();
    const fmt = getFormatSpec(state.settings.format);
    const gameName = state.settings.activeGameName.trim() || 'Gameplay';
    const named = buildRecordingFilename(`${gameName}_Replay`, now, fmt.extension);
    const item: RecordingItem = {
      id: `rep-${Date.now().toString(36)}`,
      title: named.displayTitle,
      filename: named.filename,
      gameName,
      createdAt: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      durationSec: clip.durationSec,
      sizeBytes: clip.blob.size,
      resolution: state.settings.resolution,
      fps: state.settings.fps,
      codecLabel: fmt.codecLabel,
      mimeType: clip.mimeType,
      kind: 'replay',
      url,
      chapters: [],
    };
    setRecordings((prev) => [item, ...prev]);
    flashStatus(`Saved replay ${named.filename}`);
  }, [
    flashStatus,
    replayBufferActive,
    state.settings.activeGameName,
    state.settings.format,
    state.settings.fps,
    state.settings.resolution,
  ]);

  const handleToggleDisplayCapture = useCallback(async () => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    if (displayLive) {
      engine.stopDisplayCapture();
      setDisplayLive(false);
      flashStatus('Game / screen capture stopped');
      return;
    }
    const desktopCh = state.audioChannels.find((c) => c.id === 'ch-desktop');
    const res = await engine.startDisplayCapture(desktopCh, () => {
      setDisplayLive(false);
      flashStatus('Capture window closed');
    });
    if (res.ok) {
      setDisplayLive(true);
      if (state.settings.autoDetectGame && res.label) {
        const detected = detectGameTitleFromTrackLabel(res.label);
        if (detected) {
          setState((prev) => ({
            ...prev,
            settings: { ...prev.settings, activeGameName: detected },
          }));
          flashStatus(`Detected game: ${detected}`);
          return;
        }
      }
      flashStatus(`Capturing: ${res.label}`);
    } else {
      flashStatus(res.error || 'Screen capture cancelled');
    }
  }, [displayLive, flashStatus, state.audioChannels, state.settings.autoDetectGame]);

  const handleToggleCameraCapture = useCallback(async () => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    if (cameraLive) {
      engine.stopCameraCapture();
      setCameraLive(false);
      flashStatus('Camera stopped');
      return;
    }
    const res = await engine.startCameraCapture();
    if (res.ok) {
      setCameraLive(true);
      flashStatus(`Camera live: ${res.label}`);
    } else {
      flashStatus(res.error || 'Camera access unavailable');
    }
  }, [cameraLive, flashStatus]);

  const handleToggleMicCapture = useCallback(async () => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    if (micLive) {
      engine.stopMicCapture();
      setMicLive(false);
      flashStatus('Microphone disconnected');
      return;
    }
    const micCh = state.audioChannels.find((c) => c.id === 'ch-mic');
    const res = await engine.startMicCapture(micCh);
    if (res.ok) {
      setMicLive(true);
      flashStatus(`Microphone live: ${res.label}`);
    } else {
      flashStatus(res.error || 'Microphone access unavailable');
    }
  }, [flashStatus, micLive, state.audioChannels]);

  const handleAddChapterMarker = useCallback(() => {
    const plugin = state.plugins.find((p) => p.id === 'obs-source-record');
    const prefix = String(plugin?.config.defaultMarkerPrefix || 'Highlight');
    const count = activeChaptersRef.current.length + 1;
    activeChaptersRef.current.push({
      timeSec: recordDurationRef.current,
      label: `${prefix} ${count}`,
    });
    flashStatus(`Marked chapter "${prefix} ${count}"`);
  }, [flashStatus, state.plugins]);

  const handleExecuteObsCommand = useCallback(
    (requestType: string, requestData: Record<string, unknown>) => {
      const now = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const reqEntry: ObsLogEntry = {
        id: `log-req-${Date.now()}-${Math.random()}`,
        timestamp: now,
        direction: 'request',
        requestType,
        payload: JSON.stringify(requestData, null, 2),
        ok: true,
      };

      const res = dispatchObsWebSocketRequest(
        requestType,
        requestData,
        state,
        { isRecording, recordDurationSec: recordDurationRef.current },
        {
          setActiveScene: (sceneId) => handleSelectScene(sceneId),
          toggleChannelMute: (channelId) =>
            setState((prev) => ({
              ...prev,
              audioChannels: prev.audioChannels.map((c) =>
                c.id === channelId ? { ...c, muted: !c.muted } : c
              ),
            })),
          setSourceVisibility: (sceneId, sourceId, visible) =>
            setState((prev) => ({
              ...prev,
              scenes: updateSceneById(prev.scenes, sceneId, (sc) => ({
                ...sc,
                sources: sc.sources.map((s) => (s.id === sourceId ? { ...s, visible } : s)),
              })),
            })),
          startRecording: handleStartRecording,
          stopRecording: handleStopRecording,
          takeScreenshot: handleTakeScreenshot,
        }
      );

      const resEntry: ObsLogEntry = {
        id: `log-res-${Date.now()}-${Math.random()}`,
        timestamp: now,
        direction: 'response',
        requestType,
        payload: JSON.stringify(
          { requestStatus: res.requestStatus, responseData: res.responseData },
          null,
          2
        ),
        ok: res.ok,
      };

      setObsLogs((prev) => [resEntry, reqEntry, ...prev].slice(0, 40));
    },
    [
      handleSelectScene,
      handleStartRecording,
      handleStopRecording,
      handleTakeScreenshot,
      isRecording,
      state,
    ]
  );

  const handleCompanionHotkey = useCallback(
    (action: CompanionHotkeyAction) => {
      if (action === 'toggle_record') {
        handleToggleRecord();
      } else if (action === 'start_record') {
        if (!isRecording) handleStartRecording();
      } else if (action === 'pause_resume') {
        if (isRecording) handleTogglePause();
      } else if (action === 'stop_record') {
        if (isRecording) void handleStopRecording();
      } else if (action === 'toggle_hud') {
        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            privateHud: {
              ...prev.settings.privateHud,
              enabled: !prev.settings.privateHud.enabled,
            },
          },
        }));
      } else if (action === 'privacy_shield') {
        handleTogglePrivacyShield();
      } else if (action === 'save_replay') {
        if (replayBufferActive) handleSaveReplay();
      }
    },
    [
      handleSaveReplay,
      handleStartRecording,
      handleStopRecording,
      handleTogglePause,
      handleTogglePrivacyShield,
      handleToggleRecord,
      isRecording,
      replayBufferActive,
    ]
  );

  const handleCompanionGameDetected = useCallback(
    (gameName: string) => {
      setState((prev) => {
        if (prev.settings.activeGameName === gameName) return prev;
        return {
          ...prev,
          settings: { ...prev.settings, activeGameName: gameName },
        };
      });
      flashStatus(`Game detected automatically: ${gameName}`);
    },
    [flashStatus]
  );

  const {
    companionConnected,
    companionVersion,
    connectCompanion,
  } = useWindowsCompanion({
    autoDetectGame: state.settings.autoDetectGame,
    syncState: {
      isRecording,
      isPaused,
      isLive,
      recordDurationSec,
      liveFps: studioLiveFps,
      gameName: state.settings.activeGameName,
      hudEnabled: state.settings.privateHud.enabled,
      hudCorner: state.settings.privateHud.corner,
      privacyShieldActive,
      hotkeys: {
        startRecord: state.settings.hotkeys.startRecord,
        pauseResume: state.settings.hotkeys.pauseResume,
        stopRecord: state.settings.hotkeys.stopRecord,
        toggleHud: state.settings.hotkeys.toggleHud,
      },
    },
    onGameDetected: handleCompanionGameDetected,
    onHotkeyAction: handleCompanionHotkey,
    onNotice: flashStatus,
  });

  const { isFloatingHudOpen, toggleFloatingHud } = useFloatingHud({
    isRecording,
    isPaused,
    isLive,
    recordDurationSec,
    recordedBytes,
    liveFps: studioLiveFps,
    gameName: state.settings.activeGameName,
    hotkeyStart: state.settings.hotkeys.startRecord,
    hotkeyPause: state.settings.hotkeys.pauseResume,
    onToggleRecord: handleToggleRecord,
    onTogglePause: handleTogglePause,
  });

  const updater = useAutoUpdater({
    companionConnected,
    companionVersion,
    isRecording,
    isLive,
    onNotice: flashStatus,
  });

  // Global capture-phase shortcuts so F9/F10/Shift+F9 work reliably even when buttons/selects have focus
  useEffect(() => {
    if (!state.settings.hotkeysEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      const isTextField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      const isFunctionKey = /^F([1-9]|1[0-2])$/i.test(e.key) || /^F([1-9]|1[0-2])$/i.test(e.code);
      if (isTextField && !isFunctionKey) {
        return;
      }
      const hk = state.settings.hotkeys;

      // Number keys 1-9 switch scenes instantly (only without modifiers & outside inputs)
      if (
        !isTextField &&
        target?.tagName !== 'SELECT' &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        ['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(e.key)
      ) {
        const idx = Number(e.key) - 1;
        if (state.scenes[idx]) {
          handleSelectScene(state.scenes[idx].id);
        }
        return;
      }

      // Check Shift+F9 (Stop) BEFORE F9 (Start/Stop toggle) so modifier combos match accurately
      if (matchesHotkey(e, hk.stopRecord)) {
        e.preventDefault();
        e.stopPropagation();
        if (isRecording) {
          void handleStopRecording();
        }
      } else if (matchesHotkey(e, hk.startRecord)) {
        e.preventDefault();
        e.stopPropagation();
        if (isRecording) {
          void handleStopRecording();
        } else {
          handleStartRecording();
        }
      } else if (matchesHotkey(e, hk.pauseResume)) {
        e.preventDefault();
        e.stopPropagation();
        if (isRecording) {
          handleTogglePause();
        }
      } else if (matchesHotkey(e, hk.toggleHud)) {
        e.preventDefault();
        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            privateHud: {
              ...prev.settings.privateHud,
              enabled: !prev.settings.privateHud.enabled,
            },
          },
        }));
      } else if (matchesHotkey(e, hk.privacyShield)) {
        e.preventDefault();
        handleTogglePrivacyShield();
      } else if (matchesHotkey(e, hk.screenshot)) {
        e.preventDefault();
        handleTakeScreenshot();
      } else if (matchesHotkey(e, hk.saveReplay) && replayBufferActive) {
        e.preventDefault();
        handleSaveReplay();
      } else if (matchesHotkey(e, hk.toggleMuteMic)) {
        e.preventDefault();
        setState((prev) => ({
          ...prev,
          audioChannels: prev.audioChannels.map((c) =>
            c.id === 'ch-mic' ? { ...c, muted: !c.muted } : c
          ),
        }));
      } else if (matchesHotkey(e, hk.transition) && state.studioMode) {
        e.preventDefault();
        handleTransitionToProgram();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    handleSaveReplay,
    handleSelectScene,
    handleStartRecording,
    handleStopRecording,
    handleTakeScreenshot,
    handleTogglePause,
    handleTogglePrivacyShield,
    handleTransitionToProgram,
    isRecording,
    replayBufferActive,
    state.scenes,
    state.settings.hotkeys,
    state.settings.hotkeysEnabled,
    state.studioMode,
  ]);

  const handleImportObsCollection = useCallback(
    (payload: ObsImportCommitPayload) => {
      if (payload.scenes.length === 0) return;
      setState((prev) => {
        const nextScenes =
          payload.mode === 'replace' ? payload.scenes : [...prev.scenes, ...payload.scenes];

        const preferredActive =
          (payload.currentSceneName &&
            payload.scenes.find((s) => s.name === payload.currentSceneName)) ||
          payload.scenes[0];

        const nextAudio = prev.audioChannels.map((ch) => {
          const patch = payload.audioPatches.find((p) => p.channelKind === ch.kind);
          if (!patch) return ch;
          return {
            ...ch,
            volumeDb: patch.volumeDb,
            muted: patch.muted,
            filters: {
              noiseSuppression: patch.filters.noiseSuppression || ch.filters.noiseSuppression,
              compressor: patch.filters.compressor || ch.filters.compressor,
              highPassFilter: patch.filters.highPassFilter || ch.filters.highPassFilter,
            },
          };
        });

        const firstInterestingSource =
          preferredActive.sources.find((s) => (s.obsFilters?.length || 0) > 0) ||
          preferredActive.sources[preferredActive.sources.length - 1] ||
          null;

        return {
          ...prev,
          scenes: nextScenes,
          activeSceneId: preferredActive.id,
          previewSceneId:
            payload.mode === 'replace'
              ? (nextScenes[1]?.id ?? preferredActive.id)
              : prev.previewSceneId,
          selectedSourceId: firstInterestingSource?.id ?? null,
          audioChannels: nextAudio,
          transitionKind: payload.transitionKind ?? prev.transitionKind,
          transitionDurationMs: payload.transitionDurationMs ?? prev.transitionDurationMs,
        };
      });
      flashStatus(
        `Imported "${payload.collectionName}" (${payload.scenes.length} scenes${
          payload.mode === 'replace' ? ', replaced workspace' : ''
        })`
      );
    },
    [flashStatus]
  );

  const activePluginsCount = state.plugins.filter((p) => p.installed && p.enabled).length;

  return (
    <div
      className="h-screen w-full flex flex-col bg-[#09090B] text-[#FAFAFA] overflow-hidden"
      data-recording={isRecording ? 'true' : 'false'}
      data-paused={isPaused ? 'true' : 'false'}
      data-active-tab={activeTab}
    >
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isRecording={isRecording}
        isPaused={isPaused}
        isLive={isLive}
        recordDurationSec={recordDurationSec}
        recordingsCount={recordings.length}
        activePluginsCount={activePluginsCount}
        pendingFriendCount={pendingFriendCount}
        viewerSnapshot={viewerSnapshot}
        appVersion={updater.currentVersion}
        hasUpdateAvailable={updater.hasAnyUpdate}
        checkingUpdates={updater.status === 'checking'}
        onToggleRecord={handleToggleRecord}
        onOpenInstaller={() => setInstallerOpen(true)}
        onOpenUpdater={() => setUpdaterOpen(true)}
      />

      {updater.showUpdateBanner && !isRecording && !isLive && (
        <div
          data-testid="auto-update-banner"
          className="px-4 py-2 bg-[#14141A] border-b border-emerald-500/30 flex items-center justify-between gap-3 text-xs shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <RefreshCw className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-[#FAFAFA] font-medium truncate">{updater.summary}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                updater.hasWebUpdate ? updater.applyWebUpdate() : setUpdaterOpen(true)
              }
              className="px-2.5 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#09090B] font-semibold transition-colors"
            >
              {updater.hasWebUpdate ? 'Update Now' : 'View Update'}
            </button>
            <button
              type="button"
              onClick={updater.dismissBanner}
              aria-label="Dismiss update banner"
              className="p-1 text-[#71717A] hover:text-[#FAFAFA]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className={activeTab === 'studio' ? 'flex-1 flex min-h-0' : 'hidden'}>
        <StudioView
          state={state}
          mediaEngine={mediaEngineRef.current}
          programCanvasRef={programCanvasRef}
          isVisible={activeTab === 'studio'}
          isRecording={isRecording}
          isPaused={isPaused}
          recordDurationSec={recordDurationSec}
          recordedBytes={recordedBytes}
          availableStorageBytes={availableStorageBytes}
          replayBufferActive={replayBufferActive}
          displayLive={displayLive}
          cameraLive={cameraLive}
          micLive={micLive}
          transitionTrigger={transitionTrigger}
          statusMessage={statusMessage}
          authUser={authUser}
          authReady={authReady}
          streamConfig={streamConfig}
          liveDurationSec={liveDurationSec}
          liveStats={liveStats}
          viewerPlatform={viewerPlatform}
          viewerTarget={viewerTarget}
          viewerSnapshot={viewerSnapshot}
          viewerLoading={viewerLoading}
          youtubeVideoId={youtubeVideoId}
          pinnedChat={pinnedChat}
          onSetViewerTrack={handleSetViewerTrack}
          onRefreshViewers={() => {
            void refreshViewers();
          }}
          onChangeYouTubeVideoId={handleChangeYouTubeVideoId}
          onPinChat={setPinnedChat}
          onStatusNotice={flashStatus}
          onChangeStudioLayout={(pref: StudioLayoutPref) => {
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, studioLayout: pref },
            }));
          }}
          onSelectScene={handleSelectScene}
          onAddScene={(name) => setState((prev) => addScene(prev, name))}
          onAddTrgvcScene={(variant) => {
            const scene = createTrgvcScene(variant);
            setState((prev) => addSceneObject(prev, scene));
            flashStatus(`Added TRGVC scene "${scene.name}"`);
          }}
          onImportObsCollection={handleImportObsCollection}
          onDeleteScene={(sceneId) => setState((prev) => deleteScene(prev, sceneId))}
          onSelectSource={(sourceId) => setState((prev) => ({ ...prev, selectedSourceId: sourceId }))}
          onAddSource={(kind: SourceKind, name: string, extra) => {
            setState((prev) => {
              const targetSceneId = prev.studioMode ? prev.previewSceneId : prev.activeSceneId;
              const targetScene = prev.scenes.find((s) => s.id === targetSceneId);
              if (!targetScene) return prev;
              const src =
                kind === 'motion' && extra?.motionVariant
                  ? {
                      ...createTrgvcMotionSource(extra.motionVariant),
                      name: name.trim() || `TRGVC ${extra.motionVariant}`,
                    }
                  : createSource(kind, name, targetScene.sources.length);
              if (extra?.text && kind === 'text') src.settings.text = extra.text;
              if (extra?.url && kind === 'browser') src.settings.url = extra.url;
              if (extra?.color && kind === 'color') src.settings.color = extra.color;
              return {
                ...prev,
                scenes: updateSceneById(prev.scenes, targetSceneId, (sc) => ({
                  ...sc,
                  sources: [...sc.sources, src],
                })),
                selectedSourceId: src.id,
              };
            });
            flashStatus(`Added source "${name}"`);
          }}
          onUpdateSource={(sceneId: string, sourceId: string, patch: Partial<SceneSource>) => {
            setState((prev) => ({
              ...prev,
              scenes: updateSceneById(prev.scenes, sceneId, (sc) => ({
                ...sc,
                sources: sc.sources.map((s) => (s.id === sourceId ? { ...s, ...patch } : s)),
              })),
            }));
          }}
          onReorderSource={(sceneId: string, sourceId: string, dir: 'up' | 'down') => {
            setState((prev) => ({
              ...prev,
              scenes: updateSceneById(prev.scenes, sceneId, (sc) => ({
                ...sc,
                sources: reorderSources(sc.sources, sourceId, dir),
              })),
            }));
          }}
          onDeleteSource={(sceneId: string, sourceId: string) => {
            setState((prev) => ({
              ...prev,
              scenes: updateSceneById(prev.scenes, sceneId, (sc) => ({
                ...sc,
                sources: sc.sources.filter((s) => s.id !== sourceId),
              })),
              selectedSourceId: prev.selectedSourceId === sourceId ? null : prev.selectedSourceId,
            }));
          }}
          onToggleStudioMode={() =>
            setState((prev) => ({
              ...prev,
              studioMode: !prev.studioMode,
              previewSceneId: prev.previewSceneId || prev.activeSceneId,
            }))
          }
          onTransitionToProgram={handleTransitionToProgram}
          onChangeTransition={(kind: TransitionKind, durationMs: number) =>
            setState((prev) => ({
              ...prev,
              transitionKind: kind,
              transitionDurationMs: durationMs,
            }))
          }
          onToggleDisplayCapture={handleToggleDisplayCapture}
          onToggleCameraCapture={handleToggleCameraCapture}
          onToggleMicCapture={handleToggleMicCapture}
          onUpdateAudioChannel={(channelId: string, patch: Partial<AudioChannel>) =>
            setState((prev) => ({
              ...prev,
              audioChannels: updateAudioChannel(prev.audioChannels, channelId, patch),
            }))
          }
          onToggleRecord={handleToggleRecord}
          onStopRecording={handleStopRecording}
          onTogglePause={handleTogglePause}
          onToggleReplayBuffer={handleToggleReplayBuffer}
          onSaveReplay={handleSaveReplay}
          onTakeScreenshot={handleTakeScreenshot}
          onAddChapterMarker={handleAddChapterMarker}
          onChangeGameName={(name) =>
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, activeGameName: name },
            }))
          }
          onTogglePrivateHud={() =>
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                privateHud: {
                  ...prev.settings.privateHud,
                  enabled: !prev.settings.privateHud.enabled,
                },
              },
            }))
          }
          privacyShieldActive={privacyShieldActive}
          onTogglePrivacyShield={handleTogglePrivacyShield}
          preRollRemainingSec={preRollRemainingSec}
          isLive={isLive}
          onStartBroadcast={handleStartBroadcast}
          onStopBroadcast={handleStopBroadcast}
          onOpenManageBroadcast={() => setActiveTab('live')}
          onOpenSettings={() => setActiveTab('settings')}
          companionConnected={companionConnected}
          isFloatingHudOpen={isFloatingHudOpen}
          modalOpen={installerOpen || updaterOpen}
          diskTargetInfo={diskTargetInfo}
          diskTelemetry={diskTelemetry}
          onToggleFloatingHud={() => {
            void toggleFloatingHud();
          }}
          onConnectCompanion={() => {
            void connectCompanion();
          }}
          onOpenInstaller={() => setInstallerOpen(true)}
          onPickDiskDirectory={() => {
            void handlePickDiskDirectory();
          }}
          onLiveFpsChange={setStudioLiveFps}
        />
      </div>

      {activeTab === 'live' && (
        <LiveStreamView
          config={streamConfig}
          settings={state.settings}
          isLive={isLive}
          liveDurationSec={liveDurationSec}
          liveStats={liveStats}
          privacyShieldActive={privacyShieldActive}
          onUpdateConfig={(patch) => setStreamConfig((prev) => ({ ...prev, ...patch }))}
          onSelectPlatform={handleSelectStreamPlatform}
          onStartBroadcast={handleStartBroadcast}
          onStopBroadcast={handleStopBroadcast}
          onTogglePrivacyShield={handleTogglePrivacyShield}
          onSyncStudioToStream={() => {
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                resolution: streamConfig.resolution,
                fps: streamConfig.fps,
                videoBitrateKbps: streamConfig.bitrateKbps,
                vodAudioTrackExclusion: streamConfig.vodDmcaProtection,
              },
            }));
            flashStatus(`Synced Studio output to ${streamConfig.resolution} @ ${streamConfig.fps}fps`);
          }}
        />
      )}

      {activeTab === 'friends' && (
        <FriendsView
          user={authUser}
          authReady={authReady}
          activeGameName={state.settings.activeGameName}
          isRecording={isRecording}
          isLive={isLive}
          livePlatformName={getStreamPlatformPreset(streamConfig.platformId).shortName}
          onStatusNotice={flashStatus}
        />
      )}

      {activeTab === 'presets' && (
        <PresetsView
          settings={state.settings}
          customPresets={state.customPresets}
          macros={state.macros}
          scenes={state.scenes}
          availableStorageBytes={availableStorageBytes}
          onApplyPreset={(preset: RecordingPreset) => {
            setState((prev) => ({
              ...prev,
              settings: applyRecordingPreset(prev.settings, preset),
            }));
            flashStatus(`Applied preset "${preset.name}"`);
          }}
          onUpdateSettings={(patch: Partial<StudioSettings>) => {
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, ...patch },
            }));
            flashStatus('Applied hardware optimization profile');
          }}
          onSaveCustomPreset={(name: string, tagline: string) => {
            const created = createCustomPreset(name, tagline, state.settings);
            setState((prev) => ({
              ...prev,
              customPresets: [created, ...prev.customPresets],
              settings: { ...prev.settings, activePresetId: created.id },
            }));
            flashStatus(`Saved custom preset "${created.name}"`);
          }}
          onDeleteCustomPreset={(presetId: string) => {
            setState((prev) => ({
              ...prev,
              customPresets: prev.customPresets.filter((p) => p.id !== presetId),
              settings:
                prev.settings.activePresetId === presetId
                  ? { ...prev.settings, activePresetId: 'custom' }
                  : prev.settings,
            }));
          }}
          onToggleMacro={(macroId: string) => {
            setState((prev) => ({
              ...prev,
              macros: prev.macros.map((m) =>
                m.id === macroId ? { ...m, enabled: !m.enabled } : m
              ),
            }));
          }}
          onAddMacro={(macro: Omit<AutomationMacro, 'id'>) => {
            setState((prev) => ({
              ...prev,
              macros: [
                ...prev.macros,
                { ...macro, id: `macro-${Date.now().toString(36)}` },
              ],
            }));
            flashStatus('Added automation macro');
          }}
          onDeleteMacro={(macroId: string) => {
            setState((prev) => ({
              ...prev,
              macros: prev.macros.filter((m) => m.id !== macroId),
            }));
          }}
          onGoToStudio={() => setActiveTab('studio')}
        />
      )}

      {activeTab === 'plugins' && (
        <PluginsView
          state={state}
          obsLogs={obsLogs}
          onTogglePluginEnabled={(pluginId) =>
            setState((prev) => ({
              ...prev,
              plugins: prev.plugins.map((p) =>
                p.id === pluginId ? { ...p, enabled: !p.enabled } : p
              ),
            }))
          }
          onTogglePluginInstalled={(pluginId) =>
            setState((prev) => ({
              ...prev,
              plugins: prev.plugins.map((p) =>
                p.id === pluginId
                  ? { ...p, installed: !p.installed, enabled: !p.installed }
                  : p
              ),
            }))
          }
          onUpdatePluginConfig={(pluginId, key, value) =>
            setState((prev) => ({
              ...prev,
              plugins: prev.plugins.map((p) =>
                p.id === pluginId ? { ...p, config: { ...p.config, [key]: value } } : p
              ),
            }))
          }
          onAddCustomPlugin={(plugin: StudioPlugin) =>
            setState((prev) => ({
              ...prev,
              plugins: [plugin, ...prev.plugins],
            }))
          }
          onRemoveCustomPlugin={(pluginId) =>
            setState((prev) => ({
              ...prev,
              plugins: prev.plugins.filter((p) => p.id !== pluginId),
            }))
          }
          onImportObsCollection={handleImportObsCollection}
          onExecuteObsCommand={handleExecuteObsCommand}
          onClearObsLogs={() => setObsLogs([])}
        />
      )}

      {activeTab === 'recordings' && (
        <RecordingsView
          recordings={recordings}
          onRename={(id, title) =>
            setRecordings((prev) => prev.map((r) => (r.id === id ? { ...r, title } : r)))
          }
          onDelete={(id) => {
            setRecordings((prev) => {
              const found = prev.find((r) => r.id === id);
              if (found && found.url.startsWith('blob:')) {
                URL.revokeObjectURL(found.url);
              }
              return prev.filter((r) => r.id !== id);
            });
          }}
          onBackToStudio={() => setActiveTab('studio')}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsView
          settings={state.settings}
          formatStatuses={formatStatuses}
          availableStorageBytes={availableStorageBytes}
          diskTargetInfo={diskTargetInfo}
          onPickDiskDirectory={() => {
            void handlePickDiskDirectory();
          }}
          onPickDiskFile={() => {
            void handlePickDiskFile();
          }}
          onClearDiskTarget={handleClearDiskTarget}
          onUpdateSettings={(patch: Partial<StudioSettings>) =>
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, ...patch },
            }))
          }
          onResetStudio={() => {
            setState(INITIAL_STUDIO_STATE);
            window.localStorage.removeItem(STORAGE_KEY);
            flashStatus('Kexo reset to defaults');
          }}
        />
      )}

      <DesktopInstallerModal
        open={installerOpen}
        onClose={() => setInstallerOpen(false)}
        defaultVerticalMonitor={
          typeof window !== 'undefined'
            ? window.innerHeight > window.innerWidth || state.settings.studioLayout === 'vertical'
            : true
        }
        onNotice={flashStatus}
      />

      <AutoUpdaterModal
        open={updaterOpen}
        onClose={() => setUpdaterOpen(false)}
        currentVersion={updater.currentVersion}
        prefs={updater.prefs}
        status={updater.status}
        manifest={updater.manifest}
        summary={updater.summary}
        errorMsg={updater.errorMsg}
        hasWebUpdate={updater.hasWebUpdate}
        hasCompanionUpdate={updater.hasCompanionUpdate}
        companionConnected={companionConnected}
        companionVersion={companionVersion}
        isRecording={isRecording}
        isLive={isLive}
        onCheckNow={(ch) => {
          void updater.checkForUpdates({ manual: true, channelOverride: ch });
        }}
        onApplyWebUpdate={updater.applyWebUpdate}
        onUpdatePrefs={updater.updatePreferences}
        onOpenInstaller={() => {
          setUpdaterOpen(false);
          setInstallerOpen(true);
        }}
      />

      <OfflineIndicator />
    </div>
  );
}
