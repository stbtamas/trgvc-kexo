import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { AlertTriangle, RefreshCw, RotateCcw, X } from 'lucide-react';
import type { ExecutableCommandAction } from './components/CommandPaletteModal';
import { ObsImportCommitPayload } from './components/ObsImportPanel';
import { OfflineIndicator } from './components/PWAInstallButton';
import { TopBar } from './components/TopBar';
import {
  deleteGameProfile,
  GameRecordingProfile,
  loadSavedGameProfiles,
  profileToSettingsPatch,
  resolveGameProfileForTitle,
  saveGameProfiles,
  upsertGameProfile,
} from './utils/gameProfiles';
import {
  buildSessionDebriefReport,
  SessionDebriefAction,
  SessionDebriefReport,
} from './utils/sessionReport';
import { buildNativeReplayBufferArgs } from './utils/performanceOpt';
import {
  createDynamicBitrateState,
  DynamicBitrateState,
  stepDynamicBitrate,
} from './utils/obsArchitecture';

// Code-split Studio, secondary views & modals so both Promo and Studio boot fast with sub-500 kB chunks
const StudioView = lazy(() =>
  import('./components/StudioView').then((m) => ({ default: m.StudioView }))
);
const CommandPaletteModal = lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);
const AutoConfigWizardModal = lazy(() =>
  import('./components/AutoConfigWizardModal').then((m) => ({ default: m.AutoConfigWizardModal }))
);
const AutoUpdaterModal = lazy(() =>
  import('./components/AutoUpdaterModal').then((m) => ({ default: m.AutoUpdaterModal }))
);
const CaptureSourcePickerModal = lazy(() =>
  import('./components/CaptureSourcePickerModal').then((m) => ({ default: m.CaptureSourcePickerModal }))
);
const DesktopInstallerModal = lazy(() =>
  import('./components/DesktopInstallerModal').then((m) => ({ default: m.DesktopInstallerModal }))
);
const FriendsView = lazy(() =>
  import('./components/FriendsView').then((m) => ({ default: m.FriendsView }))
);
const GameProfilesModal = lazy(() =>
  import('./components/GameProfilesModal').then((m) => ({ default: m.GameProfilesModal }))
);
const GuestJoinView = lazy(() =>
  import('./components/GuestJoinView').then((m) => ({ default: m.GuestJoinView }))
);
const GuestRoomModal = lazy(() =>
  import('./components/GuestRoomModal').then((m) => ({ default: m.GuestRoomModal }))
);
const LiveStreamView = lazy(() =>
  import('./components/LiveStreamView').then((m) => ({ default: m.LiveStreamView }))
);
const MobileRemoteDeckView = lazy(() =>
  import('./components/MobileRemoteDeckView').then((m) => ({ default: m.MobileRemoteDeckView }))
);
const PluginsView = lazy(() =>
  import('./components/PluginsView').then((m) => ({ default: m.PluginsView }))
);
const PresetsView = lazy(() =>
  import('./components/PresetsView').then((m) => ({ default: m.PresetsView }))
);
const PromoLandingPage = lazy(() =>
  import('./components/PromoLandingPage').then((m) => ({ default: m.PromoLandingPage }))
);
const RecordingSetupModal = lazy(() =>
  import('./components/RecordingSetupModal').then((m) => ({ default: m.RecordingSetupModal }))
);
const RecordingsView = lazy(() =>
  import('./components/RecordingsView').then((m) => ({ default: m.RecordingsView }))
);
const RemoteDeckModal = lazy(() =>
  import('./components/RemoteDeckModal').then((m) => ({ default: m.RemoteDeckModal }))
);
const SessionSummaryModal = lazy(() =>
  import('./components/SessionSummaryModal').then((m) => ({ default: m.SessionSummaryModal }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const SoundCheckModal = lazy(() =>
  import('./components/SoundCheckModal').then((m) => ({ default: m.SoundCheckModal }))
);
import { DEFAULT_FILTERS, INITIAL_STUDIO_STATE } from './data/defaultStudio';
import { LiveInstantReplayFeed } from './engine/canvasCompositor';
import { DiskTargetInfo, StudioMediaEngine } from './engine/mediaEngine';
import { KexoWhipBroadcaster, LiveBroadcastStats } from './engine/whipBroadcaster';
import { useAutoUpdater } from './hooks/useAutoUpdater';
import { useFloatingHud } from './hooks/useFloatingHud';
import { useLiveInputAndTelemetry } from './hooks/useLiveInputAndTelemetry';
import { useNativeDesktopBridge } from './hooks/useNativeDesktopBridge';
import { useWindowsCompanion } from './hooks/useWindowsCompanion';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from './lib/firebase';
import { CompanionHotkeyAction } from './utils/companionBridge';
import { DiskWriteTelemetry } from './utils/diskRecording';
import {
  CaptureSourceItem,
  DetectedGamePayload,
  selectAutoGameCaptureSource,
} from './utils/gameCaptureHelper';
import {
  evaluateDiskSpaceHealth,
  formatRecoveredOpfsName,
  RecoverableOpfsRecording,
} from './utils/marathonSafety';
import {
  AppTab,
  AudioChannel,
  AutomationMacro,
  CaptionCue,
  LiveCaptionsConfig,
  ObsLogEntry,
  RecordingChapter,
  RecordingItem,
  RecordingPreset,
  Scene,
  SceneSource,
  SoundboardPad,
  SourceKind,
  StreamAlertEvent,
  StreamAlertKind,
  StreamWidgetsConfig,
  StudioPlugin,
  StudioSettings,
  StudioState,
  TransitionKind,
} from './types/studio';
import {
  createCustomSoundboardPad,
  createStreamAlertEvent,
  matchSoundboardHotkey,
  sanitizeSquadClipInput,
  STREAM_ALERT_TEMPLATES,
} from './utils/broadcastFx';
import { generateKexoTag } from './utils/friendsLogic';
import {
  buildRecordingFilename,
  detectGameTitleFromTrackLabel,
  getFormatSpec,
  getResolutionSpec,
  matchesHotkey,
  RECORDING_FORMATS,
  RESOLUTION_SPECS,
  resolveOutputResolution,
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
  buildNativeRecordingPlaybackUrl,
  shouldUseDirectDisplayPassthrough,
} from './utils/recordingPipeline';
import {
  computeRemainingRecordingTimeLabel,
  resolveActiveSimplePresetId,
} from './utils/smartPresets';
import {
  addScene,
  addSceneObject,
  createSource,
  deleteScene,
  formatBytes,
  reorderSources,
  updateAudioChannel,
  updateSceneById,
} from './utils/studioLogic';
import { KEXO_APP_VERSION } from './utils/desktopInstaller';
import {
  applyCloudBackupToState,
  buildCloudBackupPayload,
  buildSrtDocument,
  computeCloudBackupSignature,
  DEFAULT_LIVE_CAPTIONS,
  DEFAULT_STREAM_WIDGETS,
  generateRemoteSessionId,
  parseRemoteRouteParams,
  RemoteCommandType,
  RemoteDeckCommandMessage,
  RemoteDeckStateSnapshot,
  StudioCloudBackupPayload,
  validateLocalBackupJson,
} from './utils/studioProFeatures';
import { PresetsSubTabId, SettingsCategoryId } from './utils/menuConfig';
import {
  createTrgvcMotionSource,
  createTrgvcScene,
  mergeTrgvcScenesWithSaved,
} from './utils/trgvcScenes';
import {
  generateGuestRoomId,
  parseGuestRouteParams,
} from './utils/studioV26Features';
import {
  buildInGameChatHudLines,
  buildNativeGpuCapturePlan,
  DEFAULT_APP_AUDIO_ROUTES,
  evaluateSessionHealth,
  resolveVocalChainConfig,
  UnifiedChatMessage,
} from './utils/ultimateSuite';
import {
  evaluateAltTabPrivacyTransition,
  validateAndBuildSrtUrl,
  type AltTabPrivacyMode,
} from './utils/captureStreamPro';
import {
  resolveAuthoritativeHudFps,
  resolveAuthoritativeRecordingFps,
  resolveHudFpsTelemetry,
} from './utils/captureStability';
import {
  evaluateAutoProtectFpsGuard,
  runSilentAutoPilotTune,
} from './utils/creatorAutopilot';
import { probeHostHardware } from './utils/hardwareOptimizer';
import { analyze16x9Compliance } from './utils/widescreen16x9';
import {
  buildNativeGpuStreamPlan,
  computeReconnectDecision,
  evaluateNativeEngineAvailability,
  evaluateStreamCongestion,
  getEffectiveStreamCodec,
  resolveNativeContainerExtension,
  type NativeMonitorInfo,
  type StreamCongestionReport,
} from './utils/nativeGpuPipeline';
import { NativeWasapiAudioPipe } from './engine/nativeWasapiAudioPipe';
import {
  evaluateMidSessionCrashRecovery,
  evaluatePreflightDiskCheck,
  resolveEffectiveNativeCaptureCodec,
  RUNTIME_CRITICAL_AUTO_STOP_MB,
  syncCodecSettingsPatch,
} from './utils/coreStability';
import {
  createMatchEventMarker,
  DEFAULT_DISK_QUOTA_CONFIG,
  DEFAULT_HARDWARE_TELEMETRY_CONFIG,
  DEFAULT_INPUT_OVERLAY_CONFIG,
  DEFAULT_MULTI_MACROS,
  HardwareTelemetryConfig,
  InputOverlayConfig,
  MATCH_EVENT_SPECS,
  MatchEventKind,
  MultiActionMacro,
  planDiskAutoCleanup,
} from './utils/nextGenSuite';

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

    const validResolution =
      parsed.settings?.resolution === 'custom' ||
      RESOLUTION_SPECS.some((r) => r.id === parsed.settings?.resolution)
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

    const needsV2173Migration = !window.localStorage.getItem('kexo_2k60_hevc_migrated_v2173');
    if (needsV2173Migration) {
      try {
        window.localStorage.setItem('kexo_2k60_hevc_migrated_v2173', '1');
      } catch {
        // ignore storage quota errors
      }
    }

    const needsV2174HybridUnblock = !window.localStorage.getItem('kexo_hybrid_record_unblock_v2174');
    if (needsV2174HybridUnblock) {
      try {
        window.localStorage.setItem('kexo_hybrid_record_unblock_v2174', '1');
      } catch {
        // ignore storage quota errors
      }
    }

    const needsV2174bRecordHudFix = !window.localStorage.getItem('kexo_record_hud_unblock_v2174b');
    if (needsV2174bRecordHudFix) {
      try {
        window.localStorage.setItem('kexo_record_hud_unblock_v2174b', '1');
      } catch {
        // ignore storage quota errors
      }
    }

    const needsV2180SimplifiedUpgrade = !window.localStorage.getItem('kexo_simplified_v2180');
    if (needsV2180SimplifiedUpgrade) {
      try {
        window.localStorage.setItem('kexo_simplified_v2180', '1');
      } catch {
        // ignore storage quota errors
      }
    }

    const cleanedScenes = needsV2180SimplifiedUpgrade
      ? mergedScenes.map((scene, idx) =>
          idx === 0
            ? {
                ...scene,
                sources: scene.sources.map((src) => {
                  if (
                    src.id === 'src-browser-clock' ||
                    (src.id === 'src-lower-third' && (src.settings?.text || '').includes('Alex Rivera'))
                  ) {
                    return { ...src, visible: false };
                  }
                  return src;
                }),
              }
            : scene
        )
      : mergedScenes;

    const needsV2190ObsQualityUpgrade = !window.localStorage.getItem('kexo_obs_quality_v2190');
    if (needsV2190ObsQualityUpgrade) {
      try {
        window.localStorage.setItem('kexo_obs_quality_v2190', '1');
      } catch {
        // ignore storage quota errors
      }
    }

    const normalizedActivePresetId = parsed.settings?.activePresetId
      ? parsed.customPresets?.some((cp) => cp.id === parsed.settings?.activePresetId)
        ? parsed.settings.activePresetId
        : resolveActiveSimplePresetId(parsed.settings.activePresetId)
      : INITIAL_STUDIO_STATE.settings.activePresetId;

    const shouldUpgradeBalancedObsQuality =
      needsV2190ObsQualityUpgrade &&
      (normalizedActivePresetId === 'preset-balanced' || !parsed.settings?.activePresetId);

    const effectiveFormat = shouldUpgradeBalancedObsQuality
      ? 'h264-mp4'
      : needsV2173Migration
        ? 'hevc-mp4'
        : validFormat;
    const effectiveNativeCodec = shouldUpgradeBalancedObsQuality
      ? 'h264-8bit'
      : needsV2173Migration
        ? 'hevc-8bit'
        : resolveEffectiveNativeCaptureCodec({
            format: effectiveFormat,
            nativeGpuCaptureCodec: parsed.settings?.nativeGpuCaptureCodec,
          });
    const savedFps = parsed.settings?.fps ?? INITIAL_STUDIO_STATE.settings.fps;
    const effectiveFps =
      needsV2173Migration || (needsV2174bRecordHudFix && savedFps === 120) ? 60 : savedFps;
    const effectiveRes = needsV2173Migration ? '2560x1440' : validResolution;
    const v2190QualityPatch = needsV2190ObsQualityUpgrade
      ? {
          nvencProfile:
            normalizedActivePresetId === 'preset-max-quality'
              ? ('quality' as const)
              : normalizedActivePresetId === 'preset-low-pc'
                ? ('safe-gaming' as const)
                : ('balanced' as const),
          ...(shouldUpgradeBalancedObsQuality
            ? {
                rateControl: 'cqp' as const,
                cqLevel: 19,
                videoBitrateKbps: Math.max(
                  effectiveRes === '3840x2160' ? 52000 : effectiveRes === '2560x1440' ? 32000 : 22000,
                  parsed.settings?.videoBitrateKbps || 32000
                ),
                splitAudioTracksEnabled: false,
              }
            : {}),
        }
      : {};

    return {
      ...INITIAL_STUDIO_STATE,
      ...parsed,
      scenes: cleanedScenes,
      activeSceneId: validActiveId,
      previewSceneId: validPreviewId,
      settings: {
        ...INITIAL_STUDIO_STATE.settings,
        ...(parsed.settings || {}),
        activePresetId: normalizedActivePresetId,
        autoCaptureOnGameLaunch: parsed.settings?.autoCaptureOnGameLaunch ?? true,
        ...(parsed.settings?.nativeOnlyMode === undefined ||
        needsV2174HybridUnblock ||
        needsV2174bRecordHudFix
          ? {
              nativeOnlyMode: false,
              hotkeysEnabled: true,
              preRollCountdownSec: 0,
              recordingCaptureMode: 'native-gpu-ffmpeg' as const,
              nativeGpuDirectCapture: true,
              recordingContainerMode: 'hybrid-mp4' as const,
              ...(parsed.settings?.lowDiskWarningGb === undefined ||
              parsed.settings?.lowDiskWarningGb === 15
                ? { lowDiskWarningGb: 4 }
                : {}),
            }
          : {}),
        resolution: effectiveRes,
        fps: effectiveFps,
        format: effectiveFormat,
        nativeGpuCaptureCodec: effectiveNativeCodec,
        ...v2190QualityPatch,
        ...(needsV2173Migration ? { recordingContainerMode: 'hybrid-mp4' as const } : {}),
        privateHud: {
          ...INITIAL_STUDIO_STATE.settings.privateHud,
          ...(parsed.settings?.privateHud || {}),
          ...(needsV2174bRecordHudFix ? { enabled: true, showFps: true, showTimer: true } : {}),
        },
        hotkeys: {
          ...INITIAL_STUDIO_STATE.settings.hotkeys,
          ...(parsed.settings?.hotkeys || {}),
        },
        vocalChain: resolveVocalChainConfig(
          parsed.settings?.vocalChain || INITIAL_STUDIO_STATE.settings.vocalChain
        ),
        appAudioRoutes:
          Array.isArray(parsed.settings?.appAudioRoutes) &&
          parsed.settings!.appAudioRoutes!.length > 0
            ? parsed.settings!.appAudioRoutes!
            : DEFAULT_APP_AUDIO_ROUTES,
        inputOverlay: {
          ...DEFAULT_INPUT_OVERLAY_CONFIG,
          ...(parsed.settings?.inputOverlay || {}),
        },
        hardwareTelemetry: {
          ...DEFAULT_HARDWARE_TELEMETRY_CONFIG,
          ...(parsed.settings?.hardwareTelemetry || {}),
        },
        diskQuota: {
          ...DEFAULT_DISK_QUOTA_CONFIG,
          ...(parsed.settings?.diskQuota || {}),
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
      multiMacros:
        Array.isArray(parsed.multiMacros) && parsed.multiMacros.length > 0
          ? parsed.multiMacros
          : DEFAULT_MULTI_MACROS,
      audioChannels:
        Array.isArray(parsed.audioChannels) && parsed.audioChannels.length > 0
          ? parsed.audioChannels.map((ch) =>
              ch.id === 'ch-desktop' && ch.volumeDb === -6.5 ? { ...ch, volumeDb: 0.0 } : ch
            )
          : INITIAL_STUDIO_STATE.audioChannels,
      soundboardPads:
        Array.isArray(parsed.soundboardPads) && parsed.soundboardPads.length > 0
          ? parsed.soundboardPads
          : INITIAL_STUDIO_STATE.soundboardPads,
      captions: {
        ...DEFAULT_LIVE_CAPTIONS,
        ...(parsed.captions || {}),
      },
      widgets: {
        goal: {
          ...DEFAULT_STREAM_WIDGETS.goal,
          ...(parsed.widgets?.goal || {}),
        },
        poll: {
          ...DEFAULT_STREAM_WIDGETS.poll,
          ...(parsed.widgets?.poll || {}),
          options:
            Array.isArray(parsed.widgets?.poll?.options) && parsed.widgets!.poll!.options.length > 0
              ? parsed.widgets!.poll!.options
              : DEFAULT_STREAM_WIDGETS.poll.options,
        },
        counter: {
          ...DEFAULT_STREAM_WIDGETS.counter,
          ...(parsed.widgets?.counter || {}),
        },
        ticker: {
          ...DEFAULT_STREAM_WIDGETS.ticker,
          ...(parsed.widgets?.ticker || {}),
          items:
            Array.isArray(parsed.widgets?.ticker?.items) && parsed.widgets!.ticker!.items.length > 0
              ? parsed.widgets!.ticker!.items
              : DEFAULT_STREAM_WIDGETS.ticker.items,
        },
        timer: {
          ...DEFAULT_STREAM_WIDGETS.timer,
          ...(parsed.widgets?.timer || {}),
          running: false,
        },
      },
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
  const [isStartingRecord, setIsStartingRecord] = useState(false);
  const isStartingRecordRef = useRef(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordDurationSec, setRecordDurationSec] = useState(0);
  const [recordedBytes, setRecordedBytes] = useState(0);
  const [availableStorageBytes, setAvailableStorageBytes] = useState<number | null>(null);
  const [replayBufferActive, setReplayBufferActive] = useState(false);
  const [displayLive, setDisplayLive] = useState(false);
  const [cameraLive, setCameraLive] = useState(false);
  const [micLive, setMicLive] = useState(false);
  const [privacyShieldActive, setPrivacyShieldActive] = useState(false);
  const [altTabFrozen, setAltTabFrozen] = useState(false);
  const [altTabBannerLabel, setAltTabBannerLabel] = useState<string | null>(null);
  const altTabSavedSceneRef = useRef<string | null>(null);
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
  const [capturePickerOpen, setCapturePickerOpen] = useState(false);
  const [recordingSetupOpen, setRecordingSetupOpen] = useState(false);
  const [gameProfilesOpen, setGameProfilesOpen] = useState(false);
  const [autoConfigOpen, setAutoConfigOpen] = useState(false);
  const [soundCheckOpen, setSoundCheckOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const autoProtectedSessionRef = useRef(false);
  const lastAutoProtectDropsRef = useRef(0);
  const [lastSessionReport, setLastSessionReport] = useState<SessionDebriefReport | null>(null);
  const [sessionSummaryOpen, setSessionSummaryOpen] = useState(false);
  const [gameProfiles, setGameProfiles] = useState<GameRecordingProfile[]>(() =>
    loadSavedGameProfiles()
  );
  const [autoApplyGameProfiles, setAutoApplyGameProfiles] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = window.localStorage.getItem('kexo_auto_apply_game_profiles_v2');
    return saved === null ? false : saved === 'true';
  });
  const [activeCaptureLabel, setActiveCaptureLabel] = useState<string | null>(null);
  const [captureSources, setCaptureSources] = useState<CaptureSourceItem[]>([]);
  const [captureSourcesLoading, setCaptureSourcesLoading] = useState(false);
  const [captureSourcesError, setCaptureSourcesError] = useState<string | null>(null);
  const [capturingSourceId, setCapturingSourceId] = useState<string | null>(null);
  const lastDesktopDetectedGameRef = useRef<string | null>(null);
  const [studioLiveFps, setStudioLiveFps] = useState<number>(() => INITIAL_STUDIO_STATE.settings.fps);
  const [diskTelemetry, setDiskTelemetry] = useState<DiskWriteTelemetry | null>(null);
  const [recoverableSessions, setRecoverableSessions] = useState<RecoverableOpfsRecording[]>([]);
  const [recoveringOpfs, setRecoveringOpfs] = useState<string | null>(null);

  // v2.4.0 Broadcast FX: Live Stream Alerts, On-Stream Instant Replay & Squad Clip Sharing
  const [activeAlert, setActiveAlert] = useState<StreamAlertEvent | null>(null);
  const [instantReplayFeed, setInstantReplayFeed] = useState<LiveInstantReplayFeed | null>(null);
  const [instantReplaySlowMo, setInstantReplaySlowMo] = useState(true);
  const [sharingClipId, setSharingClipId] = useState<string | null>(null);

  // v2.5.0: Phone Stream Deck Remote, Live Captions + .SRT, and Cloud Studio Sync
  const [remoteRoute, setRemoteRoute] = useState(() =>
    parseRemoteRouteParams(typeof window !== 'undefined' ? window.location.search : '')
  );
  const [remoteDeckOpen, setRemoteDeckOpen] = useState(false);
  const [remoteSessionId, setRemoteSessionId] = useState<string>(() => generateRemoteSessionId());
  const [connectedRemotePhones, setConnectedRemotePhones] = useState(0);
  const [liveCaptionText, setLiveCaptionText] = useState('');
  const [speechListening, setSpeechListening] = useState(false);
  const [recordedCuesCount, setRecordedCuesCount] = useState(0);
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);
  const [lastCloudSyncLabel, setLastCloudSyncLabel] = useState<string | null>(null);
  const [autoCloudSync, setAutoCloudSync] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('kexo_auto_cloud_sync_v1');
    return saved === null ? true : saved === 'true';
  });
  const [presetsSubTab, setPresetsSubTab] = useState<PresetsSubTabId>('presets');
  const [focusCustomBuilderToken, setFocusCustomBuilderToken] = useState(0);
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategoryId>('video');
  const autoRestoredUidRef = useRef<string | null>(null);
  const cloudHydratedRef = useRef<boolean>(false);
  const lastSyncedSignatureRef = useRef<string>('');

  // v2.6.0: Dual-Cam (2nd/Hand Cam) & Built-in WebRTC Co-Stream Guest Cam
  const [secondaryCameraLive, setSecondaryCameraLive] = useState(false);
  const [guestRoute, setGuestRoute] = useState(() =>
    parseGuestRouteParams(typeof window !== 'undefined' ? window.location.search : '')
  );
  const [guestRoomOpen, setGuestRoomOpen] = useState(false);
  const [guestRoomId, setGuestRoomId] = useState<string>(() => generateGuestRoomId());
  const [guestConnected, setGuestConnected] = useState(false);
  const [guestLabel, setGuestLabel] = useState('Duo Teammate');

  // v2.16.0 Native Full-Hardware Engine refs & telemetry
  const [unifiedChatMessages, setUnifiedChatMessages] = useState<UnifiedChatMessage[]>([]);
  const [nativeMonitors, setNativeMonitors] = useState<NativeMonitorInfo[]>([]);
  const [streamReconnectStatus, setStreamReconnectStatus] = useState<string | null>(null);
  const [streamCongestion, setStreamCongestion] = useState<StreamCongestionReport | null>(null);
  const wasapiAudioPipeRef = useRef<NativeWasapiAudioPipe | null>(null);
  const nativeGpuStreamActiveRef = useRef(false);
  const nativeGpuStreamIntentionalStopRef = useRef(false);
  const streamDbrStateRef = useRef<DynamicBitrateState | null>(null);
  const streamDbrLastDropsRef = useRef(0);
  const streamReconnectAttemptRef = useRef(0);
  const streamReconnectTimerRef = useRef<number | null>(null);
  const nativeGpuCaptureRef = useRef<{
    active: boolean;
    filename: string;
    encoderLabel: string;
    filePath?: string;
    remuxToMp4?: boolean;
    usedFallback?: boolean;
  }>({ active: false, filename: '', encoderLabel: '' });
  const captureAutoResumeAttemptsRef = useRef(0);
  const captureAutoResumeTimerRef = useRef<number | null>(null);
  const captureForceSafeNextRef = useRef(false);
  const startRecordingNowRef = useRef<() => Promise<void>>(async () => {});
  const [liveEncoderStats, setLiveEncoderStats] = useState<{
    fps: number;
    sourceFps?: number;
    frames: number;
    droppedFrames: number;
    bitrateKbps: number;
    speed?: number;
    encodeQueueSize?: number;
  }>({ fps: 0, sourceFps: 0, frames: 0, droppedFrames: 0, bitrateKbps: 0 });
  const [liveCaptureFps, setLiveCaptureFps] = useState<number>(0);
  const nativeReplayActiveRef = useRef(false);

  // Show Promo Landing Page on clean root `/`; go directly into Studio on ?studio=1, ?companion=1, or native Electron shell
  const [showPromo, setShowPromo] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (window.kexoDesktop?.isNativeDesktop) return false;
    const params = new URLSearchParams(window.location.search);
    if (
      params.get('studio') === '1' ||
      params.get('companion') === '1' ||
      params.get('remote') === '1' ||
      params.get('guest') === '1'
    ) {
      return false;
    }
    return true;
  });

  useEffect(() => {
    if (showPromo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPromo]);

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
  const alertTimerRef = useRef<number | null>(null);
  const instantReplayUrlRef = useRef<string | null>(null);
  const instantReplayVideoRef = useRef<HTMLVideoElement | null>(null);
  const recordDurationRef = useRef(0);
  recordDurationRef.current = recordDurationSec;
  const recordingStartDateRef = useRef<Date>(new Date());
  const autoStartedByGameRef = useRef(false);
  const autoPausedForDiskRef = useRef(false);
  const activeCaptionCuesRef = useRef<CaptionCue[]>([]);
  const captionClearTimerRef = useRef<number | null>(null);
  const isRecordingLiveRef = useRef(isRecording);
  isRecordingLiveRef.current = isRecording;
  const autoExportSrtRef = useRef(state.captions.autoExportSrt);
  autoExportSrtRef.current = state.captions.autoExportSrt;
  const remoteChannelRef = useRef<BroadcastChannel | null>(null);
  const lastRemoteNonceRef = useRef<number>(0);
  const remoteRelayLastSeqRef = useRef<number>(0);
  const guestPcRef = useRef<RTCPeerConnection | null>(null);
  const guestPollSeqRef = useRef<number>(0);

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as Record<string, unknown>;
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  const [diskTargetInfo, setDiskTargetInfo] = useState<DiskTargetInfo>(() =>
    mediaEngineRef.current!.getDiskTargetInfo()
  );

  // Hydrate persisted SSD folder (Electron desktop prefs + localStorage/Cloud Sync or Web IndexedDB DirectoryHandle) on startup
  useEffect(() => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    if (state.settings.recordingFolderPath) {
      engine.setNativeDiskDirectoryPath(state.settings.recordingFolderPath);
    }
    const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    const hydrate = async () => {
      if (desktopApi?.isNativeDesktop && desktopApi.getRecordingFolder) {
        try {
          const saved = await desktopApi.getRecordingFolder();
          if (saved?.ok && saved.path) {
            engine.setNativeDiskDirectoryPath(saved.path);
            setState((prev) =>
              prev.settings.recordingFolderPath === saved.path
                ? prev
                : {
                    ...prev,
                    settings: { ...prev.settings, recordingFolderPath: saved.path! },
                  }
            );
          } else if (state.settings.recordingFolderPath && desktopApi.setRecordingFolder) {
            void desktopApi.setRecordingFolder(state.settings.recordingFolderPath);
          }
        } catch {
          // ignore
        }
      }
      const info = await engine.hydratePersistedDiskTarget();
      setDiskTargetInfo(info);
    };
    void hydrate();
  }, [state.settings.recordingFolderPath]);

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
      if (typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop && res.name) {
        setState((prev) => ({
          ...prev,
          settings: { ...prev.settings, recordingFolderPath: res.name },
        }));
      }
      flashStatus(`Direct-to-SSD folder saved → "${res.name}" (remembered across restarts)`);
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
    void window.kexoDesktop?.setRecordingFolder?.(null).catch(() => {});
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, recordingFolderPath: undefined },
    }));
    setDiskTargetInfo(engine.getDiskTargetInfo());
    flashStatus(
      typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop
        ? 'Reset to default SSD folder (Videos/Kexo Recordings)'
        : 'Cleared direct folder — using automatic OPFS zero-RAM disk cache'
    );
  }, [flashStatus]);

  // Query real available OS SSD / browser storage quota for the Private HUD, Stats Bar & Storage Calculator
  useEffect(() => {
    const queryStorage = async () => {
      const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
      if (desktopApi?.isNativeDesktop && desktopApi.queryDiskFreeSpace) {
        try {
          const diskRes = await desktopApi.queryDiskFreeSpace(state.settings.recordingFolderPath);
          if (diskRes?.ok && typeof diskRes.freeBytes === 'number' && diskRes.freeBytes >= 0) {
            setAvailableStorageBytes(diskRes.freeBytes);
            return;
          }
        } catch {
          // fall back to navigator.storage
        }
      }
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
    void queryStorage();
  }, [recordings.length, state.settings.recordingFolderPath]);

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

  // Sync Smart Audio Voice Auto-Ducking & Mic Noise Gate with Web Audio graph
  useEffect(() => {
    mediaEngineRef.current?.configureAudioDucking(
      state.settings.audioDuckingEnabled,
      state.settings.audioDuckingAmountDb
    );
  }, [state.settings.audioDuckingEnabled, state.settings.audioDuckingAmountDb]);

  useEffect(() => {
    mediaEngineRef.current?.configureMicNoiseGate(
      state.settings.micNoiseGateEnabled !== false,
      state.settings.micNoiseGateThresholdDb ?? -44
    );
  }, [state.settings.micNoiseGateEnabled, state.settings.micNoiseGateThresholdDb]);

  // Sync 1-Click Pro Broadcast Vocal Chain DSP (HPF + 3-Band EQ + De-Esser + Brickwall Limiter)
  useEffect(() => {
    mediaEngineRef.current?.configureVocalChain(
      resolveVocalChainConfig(state.settings.vocalChain || 'broadcast')
    );
  }, [state.settings.vocalChain]);

  // Scan OPFS on launch for unfinalized recordings from a browser crash or power loss
  useEffect(() => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    let cancelled = false;
    engine
      .scanRecoverableOpfsSessions()
      .then((sessions) => {
        if (!cancelled && sessions.length > 0) {
          setRecoverableSessions(sessions);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Compute live Marathon Safety disk space health
  const diskSpaceHealth = useMemo(
    () =>
      evaluateDiskSpaceHealth({
        availableBytes: availableStorageBytes,
        recordedBytes,
        warningThresholdGb: state.settings.lowDiskWarningGb,
        autoPauseOnLowDisk: state.settings.autoPauseOnLowDisk,
      }),
    [
      availableStorageBytes,
      recordedBytes,
      state.settings.lowDiskWarningGb,
      state.settings.autoPauseOnLowDisk,
    ]
  );

  // Poll authoritative hardware encoder telemetry at 2 Hz (500ms) while recording (100% decoupled from throttled/paused preview!)
  useEffect(() => {
    if (!isRecording) {
      setLiveEncoderStats({ fps: 0, sourceFps: 0, frames: 0, droppedFrames: 0, bitrateKbps: 0 });
      return;
    }
    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
      if (nativeGpuCaptureRef.current.active && desktopApi?.getGpuCaptureStats) {
        try {
          const st = await desktopApi.getGpuCaptureStats();
          if (!cancelled && st?.ok) {
            setLiveEncoderStats({
              fps: st.fps || 0,
              sourceFps: mediaEngineRef.current?.getLiveCaptureFps() || 0,
              frames: st.frames || 0,
              droppedFrames: st.droppedFrames || 0,
              bitrateKbps: st.bitrateKbps || 0,
              speed: typeof st.speed === 'number' && st.speed > 0 ? st.speed : undefined,
            });
            if (st.totalBytes > 0) {
              setRecordedBytes(st.totalBytes);
            }
            if (typeof st.freeDiskBytes === 'number' && st.freeDiskBytes >= 0) {
              setAvailableStorageBytes(st.freeDiskBytes);
              const freeMb = st.freeDiskBytes / (1024 * 1024);
              if (freeMb < RUNTIME_CRITICAL_AUTO_STOP_MB && !autoPausedForDiskRef.current) {
                autoPausedForDiskRef.current = true;
                flashStatus(
                  `SSD reached ${Math.round(freeMb)} MB free — finalizing & saving recording cleanly to prevent corruption.`
                );
                void stopRecordingRef.current();
              }
            }
          }
        } catch {
          // ignore transient IPC error
        }
        return;
      }
      const wc = mediaEngineRef.current?.getActiveWebCodecsMetrics();
      if (!cancelled && wc) {
        setLiveEncoderStats({
          fps: wc.encodedFps || 0,
          sourceFps: wc.sourceFps || mediaEngineRef.current?.getLiveCaptureFps() || 0,
          frames: wc.encodedFrames || 0,
          droppedFrames: wc.droppedFrames || 0,
          bitrateKbps: 0,
          encodeQueueSize: wc.encodeQueueSize ?? 0,
        });
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isRecording]);

  // Silent First-Launch Auto-Pilot: automatically tunes 16:9 60 FPS for host GPU/CPU/display without asking technical questions
  const handleRunSilentAutoPilot = useCallback(
    async (announce = false) => {
      let hw = probeHostHardware();
      let isNativeDesktop = false;
      let ffmpegAvailable = false;
      let gpuEncoders: string[] = [];
      let monitorWidth: number | null = null;
      let monitorRefreshHz: number | null = null;

      const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
      if (desktopApi?.isNativeDesktop) {
        isNativeDesktop = true;
        try {
          const [rtmp, monRes, hwTel] = await Promise.all([
            desktopApi.checkRtmpEngine ? desktopApi.checkRtmpEngine().catch(() => null) : Promise.resolve(null),
            desktopApi.listMonitors ? desktopApi.listMonitors().catch(() => null) : Promise.resolve(null),
            desktopApi.getHardwareTelemetry ? desktopApi.getHardwareTelemetry().catch(() => null) : Promise.resolve(null),
          ]);
          ffmpegAvailable = Boolean(rtmp?.available);
          gpuEncoders = Array.isArray(rtmp?.encoders) ? rtmp.encoders : [];
          if (hwTel?.ok && hwTel.gpuName && hwTel.gpuName.trim()) {
            hw = {
              ...hw,
              gpuRenderer: hwTel.gpuName.trim(),
              memoryGb:
                typeof hwTel.ramTotalGb === 'number' && hwTel.ramTotalGb > 0
                  ? Math.round(hwTel.ramTotalGb)
                  : hw.memoryGb,
            };
          }
          const primary =
            monRes?.ok && Array.isArray(monRes.monitors)
              ? monRes.monitors.find((m) => m.isPrimary) || monRes.monitors[0] || null
              : null;
          monitorWidth = primary?.width ?? null;
          monitorRefreshHz = primary?.refreshRate ?? null;
        } catch {
          // fall back to WebGL hardware snapshot
        }
      }

      const tuned = runSilentAutoPilotTune({
        hw,
        isNativeDesktop,
        ffmpegAvailable,
        gpuEncoders,
        ssdWriteMBps: null,
        monitorWidth,
        monitorRefreshHz,
      });

      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...tuned.settingsPatch,
        },
      }));

      if (announce) {
        flashStatus(`${tuned.plainSummary} (${tuned.humanQualityLabel})`);
      }
    },
    [flashStatus]
  );

  useEffect(() => {
    if (showPromo || state.settings.autoPilotInitialized) return;
    void handleRunSilentAutoPilot(false);
  }, [handleRunSilentAutoPilot, showPromo, state.settings.autoPilotInitialized]);

  // Live Self-Healing FPS Guardrail ("Auto-Protect Game FPS"): steps encoder effort down to Safe Gaming if sustained lag occurs
  useEffect(() => {
    if (!isRecording) {
      autoProtectedSessionRef.current = false;
      lastAutoProtectDropsRef.current = 0;
      return;
    }
    const droppedDelta = Math.max(0, liveEncoderStats.droppedFrames - lastAutoProtectDropsRef.current);
    lastAutoProtectDropsRef.current = liveEncoderStats.droppedFrames;

    const decision = evaluateAutoProtectFpsGuard({
      isRecording,
      autoProtectEnabled: state.settings.autoProtectFps !== false,
      recordDurationSec,
      targetFps: state.settings.fps,
      recFps: liveEncoderStats.fps,
      droppedFramesDelta: droppedDelta,
      encoderSpeed: liveEncoderStats.speed,
      encodeQueueSize: liveEncoderStats.encodeQueueSize,
      currentNvencProfile: state.settings.nvencProfile,
      alreadyProtectedThisSession: autoProtectedSessionRef.current,
    });

    if (decision.shouldTrigger) {
      autoProtectedSessionRef.current = true;
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          nvencProfile: decision.nextNvencProfile,
          lowOverheadPreviewWhileRecording: true,
        },
      }));
      if (decision.plainEnglishNotice) {
        flashStatus(decision.plainEnglishNotice);
      }
    }
  }, [
    flashStatus,
    isRecording,
    liveEncoderStats.droppedFrames,
    liveEncoderStats.encodeQueueSize,
    liveEncoderStats.fps,
    liveEncoderStats.speed,
    recordDurationSec,
    state.settings.autoProtectFps,
    state.settings.fps,
    state.settings.nvencProfile,
  ]);

  // Sample real-time incoming Game / Display capture FPS at 2 Hz (500ms) while capturing, streaming, or recording
  useEffect(() => {
    if (!displayLive && !isRecording && !isLive) {
      setLiveCaptureFps(0);
      return;
    }
    const sample = () => {
      const measured = mediaEngineRef.current?.getLiveCaptureFps() || 0;
      setLiveCaptureFps(measured);
    };
    sample();
    const timer = window.setInterval(sample, 500);
    return () => window.clearInterval(timer);
  }, [displayLive, isRecording, isLive]);

  // Enumerate PC monitors on native desktop for multi-monitor DXGI ddagrab (`output_idx`) targeting
  useEffect(() => {
    const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!desktopApi?.isNativeDesktop || !desktopApi.listMonitors) return;
    let cancelled = false;
    void desktopApi
      .listMonitors()
      .then((res) => {
        if (!cancelled && res?.ok && Array.isArray(res.monitors)) {
          setNativeMonitors(res.monitors);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll Direct Native GPU Stream socket health & congestion at 1 Hz while live
  useEffect(() => {
      if (!isLive || !nativeGpuStreamActiveRef.current) {
      streamDbrStateRef.current = null;
      streamDbrLastDropsRef.current = 0;
      setStreamCongestion(null);
      return;
    }
    const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!desktopApi?.getGpuStreamStats) return;
    let cancelled = false;
    const pollStream = async () => {
      if (cancelled) return;
      try {
        const st = await desktopApi.getGpuStreamStats?.();
        if (!cancelled && st?.ok) {
          const rttMs = st.speed > 0 && st.speed < 0.95 ? Math.round((1 - st.speed) * 450) : 24;
          const totalDrops = st.droppedFrames || 0;
          const dropDelta = Math.max(0, totalDrops - streamDbrLastDropsRef.current);
          streamDbrLastDropsRef.current = totalDrops;

          if (!streamDbrStateRef.current || streamDbrStateRef.current.originalBitrateKbps !== streamConfig.bitrateKbps) {
            streamDbrStateRef.current = createDynamicBitrateState(streamConfig.bitrateKbps);
          }
          const dbrRes = streamConfig.adaptiveBitrate
            ? stepDynamicBitrate(streamDbrStateRef.current, {
                nowMs: Date.now(),
                speed: st.speed || 1.0,
                rttMs,
                droppedDelta: dropDelta,
                actualBitrateKbps: st.bitrateKbps || 0,
              })
            : { state: streamDbrStateRef.current, changed: false, reason: null };
          streamDbrStateRef.current = dbrRes.state;
          if (dbrRes.changed && dbrRes.reason) {
            flashStatus(dbrRes.reason);
          }

          setLiveStats({
            mode: 'rtmp-native',
            bitrateKbps: st.bitrateKbps || streamConfig.bitrateKbps,
            targetBitrateKbps: dbrRes.state.currentBitrateKbps,
            fps: st.fps || streamConfig.fps,
            droppedFrames: totalDrops,
            rttMs,
            abrStatus:
              dbrRes.state.status === 'stepping-down' || (st.speed > 0 && st.speed < 0.85)
                ? 'stepping-down'
                : 'optimal',
            reconnectAttempts: streamReconnectAttemptRef.current,
            activeTargets: [streamConfig.platformId],
            encoderLabel: 'Direct Native GPU FFmpeg',
            connectionState: 'connected',
            encrypted:
              streamConfig.platformId === 'srt-2k60'
                ? Boolean(streamConfig.srtPassphrase)
                : streamConfig.ingestUrl.trim().toLowerCase().startsWith('rtmps://'),
          });
          setStreamCongestion(
            evaluateStreamCongestion({
              speed: st.speed || 1.0,
              actualBitrateKbps: st.bitrateKbps || 0,
              targetBitrateKbps: dbrRes.state.currentBitrateKbps,
              elapsedSec: liveDurationSec,
            })
          );
        }
      } catch {
        // ignore transient IPC error
      }
    };
    void pollStream();
    const timer = window.setInterval(() => {
      void pollStream();
    }, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isLive, liveDurationSec, streamConfig.adaptiveBitrate, streamConfig.bitrateKbps, streamConfig.fps, streamConfig.platformId]);

  // Compute live Session Encoding Health & Bottleneck Guard score using authoritative encoder metrics
  const sessionHealth = useMemo(() => {
    const engine = mediaEngineRef.current;
    const diskSnap = engine?.getDiskHealthSnapshot() || {
      pendingQueueBytes: 0,
      writeRateMBps: diskTelemetry?.writeRateMBps || 0,
    };
    const isDirectOrNative = Boolean(
      nativeGpuCaptureRef.current.active || engine?.isUsingDirectPassthrough()
    );
    const authoritativeFps = resolveAuthoritativeRecordingFps({
      isRecording,
      targetFps: state.settings.fps,
      webCodecsEncodedFps: nativeGpuCaptureRef.current.active ? 0 : liveEncoderStats.fps,
      nativeFfmpegFps: nativeGpuCaptureRef.current.active ? liveEncoderStats.fps : 0,
      liveCaptureStreamFps: engine?.getLiveCaptureFps() || 0,
      previewCanvasFps: studioLiveFps,
      isDirectOrNativeCapture: isDirectOrNative,
      hasLiveVideoSource: displayLive || cameraLive,
      recordDurationSec,
    });
    const droppedFrames = isRecording
      ? Math.max(liveEncoderStats.droppedFrames, engine?.getActiveDroppedFrames() || 0)
      : 0;
    const totalFrames = Math.max(
      1,
      liveEncoderStats.frames + droppedFrames,
      recordDurationSec * Math.max(30, state.settings.fps)
    );
    return evaluateSessionHealth(
      {
        targetFps: state.settings.fps,
        actualFps: authoritativeFps,
        droppedFrames,
        totalFrames,
        pendingDiskQueueBytes: diskSnap.pendingQueueBytes,
        diskWriteRateMBps: diskTelemetry?.writeRateMBps || diskSnap.writeRateMBps,
        isLive,
        uploadPacketLossPct:
          liveStats?.abrStatus === 'stepping-down'
            ? 3.5
            : Math.min(10, ((liveStats?.droppedFrames || 0) / Math.max(60, (liveDurationSec || 1) * 30)) * 100),
        uploadRttMs: liveStats?.rttMs || 0,
        recordDurationSec,
        encoderSpeed: nativeGpuCaptureRef.current.active ? liveEncoderStats.speed : undefined,
        encodeQueueSize: !nativeGpuCaptureRef.current.active ? liveEncoderStats.encodeQueueSize : undefined,
      },
      {
        fps: state.settings.fps,
        videoBitrateKbps: state.settings.videoBitrateKbps,
        cqLevel: state.settings.cqLevel,
        zeroCopyCapture: state.settings.zeroCopyCapture,
        resolution: state.settings.resolution,
      }
    );
  }, [
    diskTelemetry?.writeRateMBps,
    isLive,
    isRecording,
    liveDurationSec,
    liveEncoderStats.droppedFrames,
    liveEncoderStats.encodeQueueSize,
    liveEncoderStats.fps,
    liveEncoderStats.frames,
    liveEncoderStats.speed,
    liveStats?.abrStatus,
    liveStats?.droppedFrames,
    liveStats?.rttMs,
    recordDurationSec,
    state.settings.cqLevel,
    state.settings.fps,
    state.settings.resolution,
    state.settings.videoBitrateKbps,
    state.settings.zeroCopyCapture,
    studioLiveFps,
  ]);

  const healthWarning = sessionHealth.status !== 'healthy' ? sessionHealth.headline : null;

  const inGameChatLines = useMemo(
    () => buildInGameChatHudLines(unifiedChatMessages, 4),
    [unifiedChatMessages]
  );

  // Protect marathon recordings by auto-pausing if disk space hits critical low threshold
  useEffect(() => {
    if (!isRecording) {
      autoPausedForDiskRef.current = false;
      return;
    }
    if (!isPaused && diskSpaceHealth.shouldAutoPause && !autoPausedForDiskRef.current) {
      autoPausedForDiskRef.current = true;
      mediaEngineRef.current?.pauseRecording();
      setIsPaused(true);
      flashStatus('CRITICAL LOW DISK — Recording auto-paused to protect your file!');
    }
  }, [diskSpaceHealth.shouldAutoPause, flashStatus, isPaused, isRecording]);

  // Cleanup media engine & broadcaster on unmount
  useEffect(() => {
    const engine = mediaEngineRef.current;
    const broadcaster = broadcasterRef.current;
    return () => {
      if (preRollTimerRef.current) window.clearInterval(preRollTimerRef.current);
      if (alertTimerRef.current) window.clearTimeout(alertTimerRef.current);
      if (instantReplayVideoRef.current) {
        instantReplayVideoRef.current.pause();
        instantReplayVideoRef.current.src = '';
        instantReplayVideoRef.current = null;
      }
      if (instantReplayUrlRef.current) {
        URL.revokeObjectURL(instantReplayUrlRef.current);
        instantReplayUrlRef.current = null;
      }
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
    if (isRecording || isStartingRecordRef.current) return;

    isStartingRecordRef.current = true;
    setIsStartingRecord(true);
    const unlockWatchdog = window.setTimeout(() => {
      isStartingRecordRef.current = false;
      setIsStartingRecord(false);
    }, 12000);

    try {
      let canvas = programCanvasRef.current;
      let engine = mediaEngineRef.current;
      if (!canvas || !engine || showPromo) {
        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', '/?studio=1');
        }
        setShowPromo(false);
        setActiveTab('studio');
        for (let attempt = 0; attempt < 45; attempt += 1) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 18));
          canvas = programCanvasRef.current;
          engine = mediaEngineRef.current;
          if (canvas && engine) break;
        }
      }
      if (!canvas || !engine) {
        flashStatus('Studio video engine is still initializing — press Record or F9 again.');
        return;
      }

      const activeSceneObj = state.scenes.find((s) => s.id === state.activeSceneId) || state.scenes[0];
      const outRes = resolveOutputResolution(state.settings);
      const hasVisibleOverlaySources = Boolean(
        activeSceneObj?.sources.some(
          (s) =>
            s.visible &&
            (s.kind === 'text' ||
              s.kind === 'browser' ||
              s.kind === 'image' ||
              s.kind === 'motion' ||
              s.kind === 'color')
        )
      );
      const hasActiveWidgetsOrCaptions = Boolean(
        state.captions.enabled ||
          state.widgets.goal.enabled ||
          state.widgets.poll.enabled ||
          state.widgets.counter.enabled ||
          state.widgets.ticker.enabled ||
          state.widgets.timer.enabled
      );
      const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
      const captureMode =
        state.settings.recordingCaptureMode ||
        (state.settings.nativeGpuDirectCapture ? 'native-gpu-ffmpeg' : 'direct-game');
      const chosenNativeDir =
        engine.getNativeDiskDirectoryPath() || state.settings.recordingFolderPath || undefined;

      // Auto-connect Microphone if user enabled "Record Microphone", bounded strictly to 1.4s so
      // a background permission prompt on F9 NEVER blocks or wedges video + game audio recording!
      if (state.settings.recordMicAudio && !engine.isMicLive()) {
        let canAutoOpenMic = Boolean(desktopApi?.isNativeDesktop);
        if (!canAutoOpenMic && typeof navigator !== 'undefined') {
          const hasGesture = Boolean(
            (navigator as Navigator & { userActivation?: { isActive?: boolean } }).userActivation?.isActive
          );
          if (navigator.permissions?.query) {
            try {
              const micPerm = await Promise.race([
                navigator.permissions.query({ name: 'microphone' as PermissionName }),
                new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 250)),
              ]);
              canAutoOpenMic = micPerm?.state === 'granted' || (micPerm?.state === 'prompt' && hasGesture);
            } catch {
              canAutoOpenMic = hasGesture;
            }
          } else {
            canAutoOpenMic = hasGesture;
          }
        }
        if (canAutoOpenMic) {
          const micCh = state.audioChannels.find((c) => c.id === 'ch-mic');
          const micRes = await Promise.race([
            engine.startMicCapture(micCh, state.settings.selectedMicDeviceId || undefined),
            new Promise<{ ok: boolean }>((resolve) =>
              window.setTimeout(() => resolve({ ok: false }), 1400)
            ),
          ]);
          if (micRes.ok) {
            setMicLive(true);
          }
        }
      }

      // Hybrid Hardware GPU Engine: prefer zero-copy Native FFmpeg GPU capture on Desktop PC,
      // and automatically fall back to Hardware GPU WebCodecs .mp4 instead of silently aborting!
      const nativeOnly = Boolean(state.settings.nativeOnlyMode);
      const wantsNativeGpu =
        nativeOnly ||
        captureMode === 'native-gpu-ffmpeg' ||
        Boolean(state.settings.nativeGpuDirectCapture);
      let nativeFallbackNotice: string | null = null;

      if (wantsNativeGpu) {
        if (!desktopApi?.isNativeDesktop || !desktopApi.startGpuCapture || !desktopApi.checkRtmpEngine) {
          const availability = evaluateNativeEngineAvailability({
            isNativeDesktop: Boolean(desktopApi?.isNativeDesktop),
            ffmpegAvailable: false,
            nativeOnlyMode: nativeOnly,
          });
          if (!availability.canRunNative && nativeOnly) {
            nativeFallbackNotice = 'Browser Hardware WebCodecs fallback active';
          }
        } else {
          let clonedGameAudioStream: MediaStream | null = null;
          try {
            const caps = await desktopApi.checkRtmpEngine();
            if (!caps?.available) {
              nativeFallbackNotice = 'Built-in Hardware WebCodecs active (install Native FFmpeg in Settings for DXGI Direct)';
            } else {
              // Preflight SSD disk space guard: verify target drive has >= 256 MB free before spawning FFmpeg
              if (desktopApi.queryDiskFreeSpace) {
                const diskRes = await desktopApi.queryDiskFreeSpace(chosenNativeDir).catch(() => null);
                if (diskRes?.ok && typeof diskRes.freeBytes === 'number') {
                  setAvailableStorageBytes(diskRes.freeBytes);
                  const preflight = evaluatePreflightDiskCheck({
                    freeDiskBytes: diskRes.freeBytes,
                    estimatedBitrateKbps: state.settings.videoBitrateKbps,
                    lowWarningGb: state.settings.lowDiskWarningGb,
                  });
                  if (!preflight.canStart) {
                    flashStatus(preflight.reason || 'Insufficient SSD space to start recording.');
                    return;
                  }
                  if (preflight.level === 'low' && preflight.reason) {
                    flashStatus(preflight.reason);
                  }
                }
              }

              // Refresh monitors so ddagrab targets the exact selected monitor & native dimensions
              let monitors = nativeMonitors;
              if (monitors.length === 0 && desktopApi.listMonitors) {
                const mRes = await desktopApi.listMonitors().catch(() => null);
                if (mRes?.ok && Array.isArray(mRes.monitors)) {
                  monitors = mRes.monitors;
                  setNativeMonitors(monitors);
                }
              }
              const monitorIdx = Math.max(0, state.settings.selectedMonitorIndex ?? 0);
              const activeMonitor = monitors.find((m) => m.index === monitorIdx) || monitors[0];

              // Clone any already-live WASAPI system audio tracks BEFORE releasing the Chromium video stream
              // so NativeWasapiAudioPipe reuses live audio instantly without expiring userActivation!
              const existingDisplayAudioTracks =
                engine
                  .getDisplayStream()
                  ?.getAudioTracks()
                  .filter((t) => t.readyState === 'live') || [];
              if (existingDisplayAudioTracks.length > 0) {
                clonedGameAudioStream = new MediaStream(
                  existingDisplayAudioTracks.map((t) => t.clone())
                );
              }

              // CRITICAL ANTI-LAG FIX: Release any active browser/Chromium screen capture video stream BEFORE spawning
              // FFmpeg `ddagrab`! Two simultaneous DXGI Desktop Duplication sessions (Chromium 60-120Hz + FFmpeg ddagrab)
              // contend on the Windows DWM swapchain mutex during >100 FPS DX12 games and starve ddagrab frame pacing.
              if (engine.isDisplayLive()) {
                engine.stopDisplayCapture();
                setDisplayLive(false);
                setActiveCaptureLabel(null);
              }

              // Start zero-setup native WASAPI audio pipes so Windows FFmpeg ALWAYS records bit-exact native game audio
              // (+ optional separate Mic track) with ZERO virtual cables or Stereo Mix needed!
              let gameAudioPort: number | null = null;
              let micAudioPort: number | null = null;
              const wantsGameAudio = state.settings.recordSystemAudio !== false;
              const wantsMicAudio = Boolean(state.settings.recordMicAudio);
              const hasManualDshowGame = Boolean(state.settings.selectedNativeAudioDevice?.trim());
              const hasManualDshowMic = Boolean(state.settings.selectedNativeMicDevice?.trim());

              if ((wantsGameAudio && !hasManualDshowGame) || (wantsMicAudio && !hasManualDshowMic)) {
                if (!wasapiAudioPipeRef.current) {
                  wasapiAudioPipeRef.current = new NativeWasapiAudioPipe();
                }
                const pipeRes = await wasapiAudioPipeRef.current.start({
                  captureGameAudio: wantsGameAudio && !hasManualDshowGame,
                  captureMicAudio: wantsMicAudio && !hasManualDshowMic,
                  existingGameStream: clonedGameAudioStream,
                  ownsExistingGameStream: Boolean(clonedGameAudioStream),
                  existingMicStream: engine.getMicStream(),
                  micDeviceId: state.settings.selectedMicDeviceId || undefined,
                });
                clonedGameAudioStream = null;
                if (pipeRes.ok) {
                  gameAudioPort = pipeRes.gamePort;
                  micAudioPort = pipeRes.micPort;
                }
              } else if (clonedGameAudioStream) {
                clonedGameAudioStream.getTracks().forEach((t) => t.stop());
                clonedGameAudioStream = null;
              }

              const containerMode = state.settings.recordingContainerMode || 'hybrid-mp4';
              const fileExt = resolveNativeContainerExtension(containerMode);
              const gameName = state.settings.activeGameName.trim() || 'Gameplay';
              const named = buildRecordingFilename(gameName, new Date(), fileExt);
              const preferredCodec = resolveEffectiveNativeCaptureCodec(state.settings);
              const plan = buildNativeGpuCapturePlan({
                platform: desktopApi.platform,
                availableEncoders: caps.encoders || [],
                preferredCodec,
                supportsDdagrab: Boolean(caps.supportsDdagrab),
                supportsDdagrabDupFrames: Boolean(caps.supportsDdagrabDupFrames),
                supportsScaleD3d11: Boolean(caps.supportsScaleD3d11),
                supportsScaleCuda: Boolean(caps.supportsScaleCuda),
                monitorIndex: monitorIdx,
                sourceWidth: activeMonitor?.width,
                sourceHeight: activeMonitor?.height,
                fps: state.settings.fps,
                width: outRes.width,
                height: outRes.height,
                bitrateKbps: state.settings.videoBitrateKbps,
                rateControl: state.settings.rateControl,
                cqLevel: state.settings.cqLevel,
                outputPath: named.filename,
                crashSafeFragmented: state.settings.crashSafeFragmentedMp4 !== false,
                containerMode,
                gameAudioPort,
                micAudioPort,
                audioInputDevice:
                  wantsGameAudio && hasManualDshowGame
                    ? state.settings.selectedNativeAudioDevice || undefined
                    : undefined,
                commsAudioInputDevice: state.settings.threeTrackAudioEnabled
                  ? state.settings.selectedNativeCommsAudioDevice || undefined
                  : undefined,
                micAudioInputDevice:
                  wantsMicAudio && hasManualDshowMic
                    ? state.settings.selectedNativeMicDevice || undefined
                    : undefined,
                multiTrackAudio: Boolean(state.settings.splitAudioTracksEnabled),
                threeTrackAudio: Boolean(state.settings.threeTrackAudioEnabled),
                hdrMode: state.settings.hdrToneMapping || 'off',
                nvencProfile: state.settings.nvencProfile || 'balanced',
              });

              // Tier 2 Safe Mode fallback: STAY IN 100% ZERO-COPY D3D11 GPU VRAM (`forceSafeCpuScale: false`)
              // with `dup_frames=1` and full CQP/bitrate quality while stripping only optional encoder driver flags!
              const hasVerifiedHevc = (caps.encoders || []).some((e) => e.startsWith('hevc_'));
              const safeFallbackCodec =
                preferredCodec.startsWith('hevc') && hasVerifiedHevc ? 'hevc-8bit' : 'h264-8bit';
              const ddagrabSafeFallbackPlan = buildNativeGpuCapturePlan({
                platform: desktopApi.platform,
                availableEncoders: caps.encoders || [],
                preferredCodec: safeFallbackCodec,
                supportsDdagrab: Boolean(caps.supportsDdagrab),
                supportsDdagrabDupFrames: Boolean(caps.supportsDdagrabDupFrames),
                supportsScaleD3d11: Boolean(caps.supportsScaleD3d11),
                supportsScaleCuda: Boolean(caps.supportsScaleCuda),
                forceSafeCpuScale: false,
                forceGdigrab: false,
                minimalSafeEncoderFlags: true,
                monitorIndex: monitorIdx,
                sourceWidth: activeMonitor?.width,
                sourceHeight: activeMonitor?.height,
                fps: state.settings.fps,
                width: outRes.width,
                height: outRes.height,
                bitrateKbps: state.settings.videoBitrateKbps,
                rateControl: state.settings.rateControl,
                cqLevel: state.settings.cqLevel,
                outputPath: named.filename,
                crashSafeFragmented: state.settings.crashSafeFragmentedMp4 !== false,
                containerMode,
                gameAudioPort,
                micAudioPort,
                audioInputDevice:
                  wantsGameAudio && hasManualDshowGame
                    ? state.settings.selectedNativeAudioDevice || undefined
                    : undefined,
                commsAudioInputDevice: state.settings.threeTrackAudioEnabled
                  ? state.settings.selectedNativeCommsAudioDevice || undefined
                  : undefined,
                micAudioInputDevice:
                  wantsMicAudio && hasManualDshowMic
                    ? state.settings.selectedNativeMicDevice || undefined
                    : undefined,
                multiTrackAudio: Boolean(state.settings.splitAudioTracksEnabled !== false),
                threeTrackAudio: Boolean(state.settings.threeTrackAudioEnabled),
                hdrMode: 'off',
                nvencProfile: 'safe-gaming',
              });

              // Tier 3 Last-Resort fallback: Keep DXGI ddagrab + dup_frames=1 enabled whenever supported (1080p60 H.264 GPU)
              // with minimalSafeEncoderFlags and crisp 30+ Mbps bitrate so compatibility fallback still looks sharp.
              const hasDdagrab = Boolean(caps.supportsDdagrab);
              const lastResortGdigrabPlan = buildNativeGpuCapturePlan({
                platform: desktopApi.platform,
                availableEncoders: caps.encoders || [],
                preferredCodec: 'h264-8bit',
                supportsDdagrab: hasDdagrab,
                supportsDdagrabDupFrames: Boolean(caps.supportsDdagrabDupFrames),
                supportsScaleD3d11: false,
                supportsScaleCuda: false,
                forceSafeCpuScale: true,
                forceGdigrab: !hasDdagrab,
                minimalSafeEncoderFlags: true,
                monitorIndex: monitorIdx,
                sourceWidth: activeMonitor?.width,
                sourceHeight: activeMonitor?.height,
                fps: Math.min(60, state.settings.fps),
                width: Math.min(1920, outRes.width),
                height:
                  outRes.width > 1920
                    ? Math.round((outRes.height * 1920) / outRes.width) & ~1
                    : outRes.height,
                bitrateKbps: Math.min(35000, Math.max(28000, state.settings.videoBitrateKbps)),
                rateControl: 'vbr',
                cqLevel: Math.min(19, Math.max(16, state.settings.cqLevel)),
                outputPath: named.filename,
                crashSafeFragmented: state.settings.crashSafeFragmentedMp4 !== false,
                containerMode,
                gameAudioPort,
                micAudioPort,
                audioInputDevice:
                  wantsGameAudio && hasManualDshowGame
                    ? state.settings.selectedNativeAudioDevice || undefined
                    : undefined,
                commsAudioInputDevice: state.settings.threeTrackAudioEnabled
                  ? state.settings.selectedNativeCommsAudioDevice || undefined
                  : undefined,
                micAudioInputDevice:
                  wantsMicAudio && hasManualDshowMic
                    ? state.settings.selectedNativeMicDevice || undefined
                    : undefined,
                multiTrackAudio: Boolean(state.settings.splitAudioTracksEnabled !== false),
                threeTrackAudio: Boolean(state.settings.threeTrackAudioEnabled),
                hdrMode: 'off',
                nvencProfile: 'safe-gaming',
              });

              const forceSafeThisAttempt = captureForceSafeNextRef.current;
              captureForceSafeNextRef.current = false;

              const nativeRes = await desktopApi.startGpuCapture({
                filename: named.filename,
                directoryPath: chosenNativeDir,
                ffmpegArgs: forceSafeThisAttempt
                  ? ddagrabSafeFallbackPlan.ffmpegArgs
                  : plan.ffmpegArgs,
                fallbackFfmpegArgs: forceSafeThisAttempt
                  ? lastResortGdigrabPlan.ffmpegArgs
                  : ddagrabSafeFallbackPlan.ffmpegArgs,
                lastResortFfmpegArgs: forceSafeThisAttempt
                  ? undefined
                  : lastResortGdigrabPlan.ffmpegArgs,
                autoRemuxToMp4: containerMode === 'mkv-auto-remux',
                hybridFaststart: containerMode === 'hybrid-mp4',
                deleteMkvAfterRemux: state.settings.autoDeleteMkvAfterRemux !== false,
              });
              if (nativeRes?.ok) {
                const usedSafe = Boolean(forceSafeThisAttempt || nativeRes.usedFallback);
                const activeLabel = nativeRes.usedLastResort
                  ? `${lastResortGdigrabPlan.summaryLabel} (Compatibility Mode)`
                  : usedSafe
                    ? `${ddagrabSafeFallbackPlan.summaryLabel} (DXGI Safe Mode)`
                    : plan.summaryLabel;
                nativeGpuCaptureRef.current = {
                  active: true,
                  filename: named.filename,
                  encoderLabel: activeLabel,
                  filePath: nativeRes.filePath,
                  remuxToMp4: containerMode === 'mkv-auto-remux',
                  usedFallback: usedSafe,
                };
                recordingStartDateRef.current = new Date();
                activeChaptersRef.current = [];
                activeCaptionCuesRef.current = [];
                setRecordedCuesCount(0);
                setRecordDurationSec(0);
                setRecordedBytes(0);
                setIsPaused(false);
                setIsRecording(true);
                flashStatus(
                  nativeRes.usedFallback
                    ? `Switched to ${activeLabel} for locked frame rate.`
                    : `Native GPU Capture (${activeLabel}${plan.usesWasapiPipe ? ' · WASAPI Native Audio' : ''}) → ${nativeRes.filePath || chosenNativeDir || 'SSD'}`
                );
                return;
              }
              await wasapiAudioPipeRef.current?.stop();
              nativeFallbackNotice = 'Built-in Hardware WebCodecs fallback active';
            }
          } catch {
            if (clonedGameAudioStream) {
              clonedGameAudioStream.getTracks().forEach((t) => t.stop());
            }
            await wasapiAudioPipeRef.current?.stop();
            nativeFallbackNotice = 'Built-in Hardware WebCodecs fallback active';
          }
        }
      }

      // On Native Desktop, if no game/display capture is live yet (e.g. Auto-Record on Game Launch or 1-click Record),
      // automatically attach to the running game window (or primary display for exclusive fullscreen) + system audio!
      if (!engine.isDisplayLive() && desktopApi?.isNativeDesktop && typeof desktopApi.getCaptureSources === 'function') {
        try {
          const sources = await desktopApi.getCaptureSources();
          const activeName = state.settings.activeGameName.trim().toLowerCase();
          const matchedGame =
            sources.find(
              (s) =>
                !s.isScreen &&
                ((activeName &&
                  (s.name.toLowerCase().includes(activeName) ||
                    (s.detectedGameTitle || '').toLowerCase().includes(activeName))) ||
                  s.isLikelyGame)
            ) || null;
          const primaryScreenSource = sources.find((s) => s.isScreen) || null;
          // Prefer full native screen capture over logical DPI-scaled window capture when not using Studio Scene mode
          // so 125%/150% Windows DPI or borderless fullscreen games always record at full physical monitor resolution.
          const autoTarget =
            captureMode !== 'scene-compositor' && primaryScreenSource
              ? primaryScreenSource
              : matchedGame || primaryScreenSource || sources[0] || null;
          if (autoTarget) {
            const desktopCh = state.audioChannels.find((c) => c.id === 'ch-desktop');
            const autoCap = await engine.startDisplayCapture(
              desktopCh,
              () => {
                setDisplayLive(false);
                setActiveCaptureLabel(null);
                flashStatus('Capture window closed');
              },
              {
                width: outRes.width,
                height: outRes.height,
                fps: state.settings.fps,
                sourceId: autoTarget.id,
                sourceLabel: autoTarget.detectedGameTitle || autoTarget.name,
              }
            );
            if (autoCap.ok) {
              setDisplayLive(true);
              setActiveCaptureLabel(autoCap.label || autoTarget.name);
            }
          }
        } catch {
          // Continue cleanly
        }
      }

      const directPassthrough =
        state.settings.hdrToneMapping === 'off' &&
        shouldUseDirectDisplayPassthrough({
          displayLive: engine.isDisplayLive(),
          zeroCopyCapture: state.settings.zeroCopyCapture,
          recordingCaptureMode: captureMode,
          privacyShieldActive,
          cameraLive: engine.isCameraLive(),
          secondaryCameraLive: engine.isSecondaryCameraLive(),
          guestLive: engine.isGuestLive(),
          hasVisibleOverlaySources,
          hasActiveWidgetsOrCaptions,
          hasActiveAlertsOrReplay: Boolean(activeAlert || instantReplayFeed || pinnedChat),
          isVerticalOutput: outRes.height > outRes.width,
        });

      const res = await engine.startRecording(canvas, state.settings, {
        directPassthrough,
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
      activeCaptionCuesRef.current = [];
      setRecordedCuesCount(0);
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
      const encTag = res.encoderLabel || fmt.codecLabel;
      const modeTag =
        res.storageMode === 'direct-disk'
          ? res.directPassthrough
            ? 'Zero-Copy Direct SSD'
            : 'Direct-to-SSD'
          : res.storageMode === 'opfs'
            ? 'OPFS Disk Cache'
            : 'Memory Safe';
      flashStatus(
        nativeFallbackNotice
          ? `Recording ${state.settings.activeGameName || 'Gameplay'} (${encTag} · ${modeTag} — ${nativeFallbackNotice})`
          : `Recording ${state.settings.activeGameName || 'Gameplay'} (${encTag} · ${modeTag})`
      );
    } finally {
      window.clearTimeout(unlockWatchdog);
      isStartingRecordRef.current = false;
      setIsStartingRecord(false);
    }
  }, [
    activeAlert,
    flashStatus,
    instantReplayFeed,
    isRecording,
    nativeMonitors,
    pinnedChat,
    privacyShieldActive,
    showPromo,
    state.activeSceneId,
    state.audioChannels,
    state.captions.enabled,
    state.macros,
    state.plugins,
    state.scenes,
    state.settings,
    state.widgets.counter.enabled,
    state.widgets.goal.enabled,
    state.widgets.poll.enabled,
    state.widgets.ticker.enabled,
    state.widgets.timer.enabled,
  ]);

  startRecordingNowRef.current = startRecordingNow;

  const handleStartRecording = useCallback(() => {
    if (isRecording) return;
    if (preRollRemainingSec > 0) {
      if (preRollTimerRef.current) {
        window.clearInterval(preRollTimerRef.current);
        preRollTimerRef.current = null;
      }
      setPreRollRemainingSec(0);
      void startRecordingNow();
      return;
    }
    captureAutoResumeAttemptsRef.current = 0;
    captureForceSafeNextRef.current = false;
    if (captureAutoResumeTimerRef.current) {
      window.clearTimeout(captureAutoResumeTimerRef.current);
      captureAutoResumeTimerRef.current = null;
    }
    const delay = state.settings.preRollCountdownSec;
    if (!delay || activeTab !== 'studio' || showPromo) {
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
  }, [activeTab, isRecording, preRollRemainingSec, showPromo, startRecordingNow, state.settings.preRollCountdownSec]);

  const handleStopRecording = useCallback(async () => {
    if (captureAutoResumeTimerRef.current) {
      window.clearTimeout(captureAutoResumeTimerRef.current);
      captureAutoResumeTimerRef.current = null;
    }
    captureAutoResumeAttemptsRef.current = 0;
    captureForceSafeNextRef.current = false;
    if (!isRecording) return;
    const engine = mediaEngineRef.current;
    const duration = Math.max(1, recordDurationRef.current);
    const chapters = [...activeChaptersRef.current];
    const startDate = recordingStartDateRef.current;

    // Handle active Native GPU Direct Capture (FFmpeg ddagrab -> Crash-Proof MKV + Instant MP4 Auto-Remux)
    if (nativeGpuCaptureRef.current.active) {
      const capMeta = { ...nativeGpuCaptureRef.current };
      nativeGpuCaptureRef.current = { active: false, filename: '', encoderLabel: '' };
      if (!nativeGpuStreamActiveRef.current) {
        await wasapiAudioPipeRef.current?.stop();
      }
      const stopRes = await window.kexoDesktop?.stopGpuCapture?.();
      setIsRecording(false);
      setIsPaused(false);
      setRecordDurationSec(0);
      setRecordedBytes(0);
      setDiskTelemetry(null);
      activeChaptersRef.current = [];
      autoStartedByGameRef.current = false;
      autoPausedForDiskRef.current = false;
      if (stopRes?.ok && stopRes.filePath) {
        const gameName = state.settings.activeGameName.trim() || 'Gameplay';
        const isFinalMp4 = stopRes.filePath.toLowerCase().endsWith('.mp4');
        const named = buildRecordingFilename(gameName, startDate, isFinalMp4 ? 'mp4' : 'mkv');
        const finalFilename = stopRes.filePath.split(/[\\/]/).pop() || capMeta.filename || named.filename;
        const item: RecordingItem = {
          id: `rec-gpu-${Date.now().toString(36)}`,
          title: named.displayTitle,
          filename: finalFilename,
          gameName,
          createdAt: startDate.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          durationSec: duration,
          sizeBytes: stopRes.totalBytes || 0,
          resolution: state.settings.resolution,
          fps: state.settings.fps,
          codecLabel: capMeta.encoderLabel || 'Native GPU',
          mimeType: isFinalMp4 ? 'video/mp4' : 'video/x-matroska',
          kind: 'recording',
          url: buildNativeRecordingPlaybackUrl(
            typeof window !== 'undefined' ? window.location.origin : '',
            stopRes.filePath
          ),
          chapters,
          storageMode: 'direct-disk',
          savedPathHint: stopRes.filePath,
          nativeFilePath: stopRes.filePath,
        };
        setRecordings((prev) => [item, ...prev]);
        const finalFrames =
          (typeof stopRes.frames === 'number' && stopRes.frames > 0
            ? stopRes.frames
            : liveEncoderStats.frames) || duration * state.settings.fps;
        const finalDrops =
          typeof stopRes.droppedFrames === 'number'
            ? stopRes.droppedFrames
            : liveEncoderStats.droppedFrames || 0;
        const finalAvgFps =
          (typeof stopRes.averageFps === 'number' && stopRes.averageFps > 0
            ? stopRes.averageFps
            : finalFrames > 0 && duration >= 2
              ? Math.round(finalFrames / duration)
              : liveEncoderStats.fps) || state.settings.fps;
        const debrief = buildSessionDebriefReport({
          recordingId: item.id,
          title: item.title,
          gameName: item.gameName,
          durationSec: duration,
          sizeBytes: item.sizeBytes,
          resolution: item.resolution,
          targetFps: state.settings.fps,
          averageFps: finalAvgFps,
          droppedFrames: finalDrops,
          encodedFrames: finalFrames,
          writeRateMBps: 0,
          captureEngineLabel: item.codecLabel,
          savedPathHint: stopRes.filePath,
          chapters,
          lowOverheadPreview: state.settings.lowOverheadPreviewWhileRecording !== false,
          captureMode: 'native-gpu-ffmpeg',
        });
        setLastSessionReport(debrief);
        flashStatus(
          stopRes.remuxed
            ? `Saved & finalized MP4 (${finalAvgFps} FPS · 0 loss): ${finalFilename}`
            : `Saved Native GPU recording (${finalAvgFps} FPS): ${stopRes.filePath}`
        );
      } else {
        flashStatus('Native GPU recording stopped');
      }
      return;
    }

    if (!engine) return;
    const preStopMetrics = engine.getRecordingMetrics();
    const result = await engine.stopRecording();
    setIsRecording(false);
    setIsPaused(false);
    setRecordDurationSec(0);
    setRecordedBytes(0);
    setDiskTelemetry(null);
    setDiskTargetInfo(engine.getDiskTargetInfo());
    activeChaptersRef.current = [];
    autoStartedByGameRef.current = false;
    autoPausedForDiskRef.current = false;

    if (result && (result.totalBytes > 0 || (result.blob && result.blob.size > 0))) {
      const sizeBytes = result.totalBytes > 0 ? result.totalBytes : result.blob?.size || 0;
      const url = result.playbackUrl || (result.blob ? URL.createObjectURL(result.blob) : '');
      const micTrackUrl =
        result.micTrackBlob && result.micTrackBlob.size > 0
          ? URL.createObjectURL(result.micTrackBlob)
          : undefined;
      const gameTrackUrl =
        result.gameTrackBlob && result.gameTrackBlob.size > 0
          ? URL.createObjectURL(result.gameTrackBlob)
          : undefined;
      const fmt = getFormatSpec(state.settings.format);
      const gameName = state.settings.activeGameName.trim() || 'Gameplay';
      const named = buildRecordingFilename(gameName, startDate, fmt.extension);
      const finalFilename = result.filename || named.filename;
      const recordedCues = [...activeCaptionCuesRef.current];
      activeCaptionCuesRef.current = [];
      setRecordedCuesCount(0);
      let srtUrl: string | undefined;
      let srtFilename: string | undefined;
      if (state.captions.autoExportSrt && recordedCues.length > 0) {
        const srtDoc = buildSrtDocument(recordedCues);
        if (srtDoc) {
          srtUrl = URL.createObjectURL(new Blob([srtDoc], { type: 'text/plain;charset=utf-8' }));
          srtFilename = `${finalFilename.replace(/\.[^.]+$/, '')}.srt`;
        }
      }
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
        codecLabel: result.encoderLabel || fmt.codecLabel,
        mimeType: result.mimeType,
        kind: 'recording',
        url,
        chapters,
        storageMode: result.storageMode,
        segmentCount: result.segmentCount,
        savedPathHint: result.savedPathHint,
        nativeFilePath: result.nativeFilePath,
        micTrackUrl,
        micTrackFilename: micTrackUrl ? result.micTrackFilename : undefined,
        gameTrackUrl,
        gameTrackFilename: gameTrackUrl ? result.gameTrackFilename : undefined,
        srtUrl,
        srtFilename,
      };
      const newItems: RecordingItem[] = [item];
      let savedVertical = false;
      if (result.verticalBlob && result.verticalBlob.size > 0) {
        const verticalUrl = URL.createObjectURL(result.verticalBlob);
        const verticalFilename =
          result.verticalFilename ||
          finalFilename.replace(/\.[^.]+$/, '') + '_9x16_Dual.webm';
        const verticalItem: RecordingItem = {
          id: `rec-v-${Date.now().toString(36)}`,
          title: `${named.displayTitle} (9:16 Dual Short)`,
          filename: verticalFilename,
          gameName,
          createdAt: item.createdAt,
          durationSec: duration,
          sizeBytes: result.verticalBlob.size,
          resolution: '720x1280',
          fps: Math.min(state.settings.fps, 60),
          codecLabel: 'VP9/VP8 9:16',
          mimeType: result.verticalMimeType || 'video/webm',
          kind: 'replay',
          url: verticalUrl,
          chapters,
          isClip: true,
          clipAspect: '9:16',
        };
        newItems.unshift(verticalItem);
        savedVertical = true;
      }
      setRecordings((prev) => [...newItems, ...prev]);
      const debrief = buildSessionDebriefReport({
        recordingId: item.id,
        title: item.title,
        gameName: item.gameName,
        durationSec: duration,
        sizeBytes,
        resolution: item.resolution,
        targetFps: state.settings.fps,
        averageFps:
          preStopMetrics.encodedFps > 0
            ? preStopMetrics.encodedFps
            : studioLiveFps || state.settings.fps,
        droppedFrames: preStopMetrics.droppedFrames,
        encodedFrames: preStopMetrics.encodedFrames,
        writeRateMBps: preStopMetrics.writeRateMBps,
        captureEngineLabel: preStopMetrics.isDirectPassthrough
          ? 'Zero-Copy GPU'
          : result.encoderLabel || fmt.codecLabel,
        savedPathHint: result.savedPathHint || 'Browser Storage',
        chapters,
        lowOverheadPreview: state.settings.lowOverheadPreviewWhileRecording !== false,
        captureMode: state.settings.recordingCaptureMode || 'direct-game',
      });
      setLastSessionReport(debrief);
      flashStatus(
        savedVertical
          ? `Saved 16:9 master + 9:16 Dual Vertical Short!`
          : result.savedPathHint
            ? `Saved to disk: ${result.savedPathHint}`
            : micTrackUrl
              ? `Saved ${finalFilename} + isolated Mic Stem`
              : `Saved ${finalFilename}`
      );
    } else {
      flashStatus('Recording stopped');
    }
  }, [
    flashStatus,
    isRecording,
    state.captions.autoExportSrt,
    state.settings.activeGameName,
    state.settings.format,
    state.settings.fps,
    state.settings.lowOverheadPreviewWhileRecording,
    state.settings.recordingCaptureMode,
    state.settings.resolution,
    studioLiveFps,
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

  const startNativeGpuLiveStreamRef = useRef<(() => Promise<boolean>) | null>(null);

  const startNativeGpuLiveStream = useCallback(async (): Promise<boolean> => {
    const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    const engine = mediaEngineRef.current;
    if (!desktopApi?.isNativeDesktop || !desktopApi.startGpuStream || !desktopApi.checkRtmpEngine) {
      return false;
    }
    const caps = await desktopApi.checkRtmpEngine();
    if (!caps?.available) {
      flashStatus('Install the Native FFmpeg GPU Engine in Settings -> Desktop App to stream directly from your GPU.');
      return false;
    }

    const preset = getStreamPlatformPreset(streamConfig.platformId);
    let ingestFullUrl = '';
    let protocol: 'rtmps' | 'srt' = 'rtmps';
    if (preset.protocol === 'srt') {
      const srtRes = validateAndBuildSrtUrl({
        rawUrl: streamConfig.ingestUrl,
        latencyMs: streamConfig.srtLatencyMs ?? 200,
        passphrase: streamConfig.srtPassphrase,
        streamId: streamConfig.streamKey,
      });
      if (!srtRes.valid || !srtRes.fullUrl) {
        flashStatus(srtRes.error || 'Enter a valid SRT ingest URL.');
        return false;
      }
      ingestFullUrl = srtRes.fullUrl;
      protocol = 'srt';
    } else {
      const base = streamConfig.ingestUrl.trim().replace(/\/+$/, '');
      const key = streamConfig.streamKey.trim();
      if (!base || !key) {
        flashStatus('Enter both the stream server URL and your Stream Key to go live.');
        return false;
      }
      ingestFullUrl = `${base}/${key}`;
      protocol = 'rtmps';
    }

    let monitors = nativeMonitors;
    if (monitors.length === 0 && desktopApi.listMonitors) {
      const mRes = await desktopApi.listMonitors().catch(() => null);
      if (mRes?.ok && Array.isArray(mRes.monitors)) {
        monitors = mRes.monitors;
        setNativeMonitors(monitors);
      }
    }
    const monitorIdx = Math.max(0, state.settings.selectedMonitorIndex ?? 0);
    const activeMonitor = monitors.find((m) => m.index === monitorIdx) || monitors[0];
    const outRes = getResolutionSpec(streamConfig.resolution);

    // Pipe zero-setup native WASAPI game audio + mic into FFmpeg live stream
    let gameAudioPort: number | null = null;
    let micAudioPort: number | null = null;
    const wantsGameAudio = state.settings.recordSystemAudio !== false;
    const wantsMicAudio = Boolean(state.settings.recordMicAudio);
    if (!wasapiAudioPipeRef.current) {
      wasapiAudioPipeRef.current = new NativeWasapiAudioPipe();
    }
    let primaryScreenId: string | undefined;
    if (desktopApi.getCaptureSources) {
      const srcs = await desktopApi.getCaptureSources().catch(() => []);
      primaryScreenId = srcs.find((s) => s.isScreen)?.id;
    }
    const pipeRes = await wasapiAudioPipeRef.current.start({
      captureGameAudio: wantsGameAudio && !state.settings.selectedNativeAudioDevice?.trim(),
      captureMicAudio: wantsMicAudio && !state.settings.selectedNativeMicDevice?.trim(),
      existingGameStream: engine?.getDisplayStream() || null,
      existingMicStream: engine?.getMicStream() || null,
      micDeviceId: state.settings.selectedMicDeviceId || undefined,
      primaryScreenSourceId: primaryScreenId,
    });
    if (pipeRes.ok) {
      gameAudioPort = pipeRes.gamePort;
      micAudioPort = pipeRes.micPort;
    }

    const chosenNativeDir =
      engine?.getNativeDiskDirectoryPath() || state.settings.recordingFolderPath || undefined;
    const wantsLocalMaster = Boolean(streamConfig.dualEncodeEnabled || streamConfig.autoRecordWhileLive);
    const masterNamed = wantsLocalMaster
      ? buildRecordingFilename(state.settings.activeGameName.trim() || 'LiveMaster', new Date(), 'mkv')
      : null;

    const effectiveCodec = getEffectiveStreamCodec(streamConfig, state.settings);
    const plan = buildNativeGpuStreamPlan({
      platform: desktopApi.platform,
      availableEncoders: caps.encoders || [],
      supportsDdagrab: Boolean(caps.supportsDdagrab),
      supportsDdagrabDupFrames: Boolean(caps.supportsDdagrabDupFrames),
      supportsScaleD3d11: Boolean(caps.supportsScaleD3d11),
      supportsScaleCuda: Boolean(caps.supportsScaleCuda),
      monitorIndex: monitorIdx,
      sourceWidth: activeMonitor?.width,
      sourceHeight: activeMonitor?.height,
      width: outRes.width,
      height: outRes.height,
      fps: streamConfig.fps,
      bitrateKbps: streamConfig.bitrateKbps,
      videoCodec: effectiveCodec,
      protocol,
      ingestFullUrl,
      audioBitrateKbps: preset.audioBitrateKbps,
      gameAudioPort,
      micAudioPort,
      dshowGameDevice: state.settings.selectedNativeAudioDevice || undefined,
      dshowMicDevice: state.settings.selectedNativeMicDevice || undefined,
      hdrMode: state.settings.hdrToneMapping || 'off',
      nvencProfile: state.settings.nvencProfile || 'safe-gaming',
      localMasterMkvPath: masterNamed?.filename,
      localMasterCq: streamConfig.dualEncodeRecordCq ?? 18,
    });

    const startRes = await desktopApi.startGpuStream({
      ffmpegArgs: plan.ffmpegArgs,
      localMasterFilename: masterNamed?.filename,
      directoryPath: chosenNativeDir,
    });
    if (!startRes?.ok) {
      await wasapiAudioPipeRef.current?.stop();
      flashStatus(startRes?.error || 'Could not start Direct Native GPU Stream.');
      return false;
    }

    nativeGpuStreamActiveRef.current = true;
    nativeGpuStreamIntentionalStopRef.current = false;
    streamReconnectAttemptRef.current = 0;
    setStreamReconnectStatus(null);
    setLiveDurationSec(0);
    setIsLive(true);
    flashStatus(
      `Direct Native GPU Live (${plan.summaryLabel}${plan.includesLocalMaster ? ' + Local MKV Master' : ''})`
    );
    return true;
  }, [flashStatus, nativeMonitors, state.settings, streamConfig]);

  startNativeGpuLiveStreamRef.current = startNativeGpuLiveStream;

  // OBS-style Automatic Stream Reconnect with exponential backoff on unexpected socket drop
  useEffect(() => {
    const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!desktopApi?.isNativeDesktop || !desktopApi.onGpuStreamStatus) return;
    const unsub = desktopApi.onGpuStreamStatus((payload) => {
      if (!nativeGpuStreamActiveRef.current && !streamReconnectStatus) return;
      if (payload.intentional || nativeGpuStreamIntentionalStopRef.current || payload.state === 'ended') {
        nativeGpuStreamActiveRef.current = false;
        setIsLive(false);
        setStreamReconnectStatus(null);
        return;
      }
      nativeGpuStreamActiveRef.current = false;
      const decision = computeReconnectDecision({
        enabled: Boolean(streamConfig.autoReconnect),
        currentAttempt: streamReconnectAttemptRef.current,
        maxAttempts: 6,
        baseDelaySec: 3,
        intentionalStop: nativeGpuStreamIntentionalStopRef.current,
      });
      if (!decision.shouldReconnect) {
        setIsLive(false);
        setStreamReconnectStatus(null);
        flashStatus(
          decision.exhausted
            ? 'Stream disconnected after 6 reconnect attempts. Check internet connection.'
            : payload.message || 'Native GPU stream disconnected.'
        );
        return;
      }
      streamReconnectAttemptRef.current = decision.nextAttempt;
      const sec = Math.round(decision.delayMs / 1000);
      const msg = `Connection dropped — reconnecting (attempt ${decision.nextAttempt}/6) in ${sec}s...`;
      setStreamReconnectStatus(msg);
      flashStatus(msg);
      if (streamReconnectTimerRef.current) {
        window.clearTimeout(streamReconnectTimerRef.current);
      }
      streamReconnectTimerRef.current = window.setTimeout(() => {
        if (nativeGpuStreamIntentionalStopRef.current) return;
        setStreamReconnectStatus(`Reconnecting native GPU stream (attempt ${decision.nextAttempt}/6)...`);
        void startNativeGpuLiveStreamRef.current?.();
      }, decision.delayMs);
    });
    return () => {
      unsub?.();
    };
  }, [flashStatus, streamConfig.autoReconnect, streamReconnectStatus]);

  // Rescue crash-safe MKV/Hybrid-MP4/fMP4 footage & auto-resume if FFmpeg exits mid-session (e.g. game fullscreen/HDR DXGI reset)
  useEffect(() => {
    const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!desktopApi?.isNativeDesktop || !desktopApi.onGpuCaptureStatus) return;
    const unsub = desktopApi.onGpuCaptureStatus((payload) => {
      if (!nativeGpuCaptureRef.current.active || payload.intentional) return;
      const prevMeta = { ...nativeGpuCaptureRef.current };
      const prevDuration = Math.max(1, recordDurationRef.current);
      const prevChapters = [...activeChaptersRef.current];
      const prevStartDate = recordingStartDateRef.current;

      nativeGpuCaptureRef.current = { active: false, filename: '', encoderLabel: '' };
      if (!nativeGpuStreamActiveRef.current) {
        void wasapiAudioPipeRef.current?.stop();
      }
      setIsRecording(false);
      setIsPaused(false);

      // Immediately rescue any crash-safe MKV / Hybrid MP4 / fMP4 bytes already flushed to SSD into Library!
      if (payload.filePath && (payload.totalBytes ?? 0) > 4096) {
        const gameName = state.settings.activeGameName.trim() || 'Gameplay';
        const isMp4 = payload.filePath.toLowerCase().endsWith('.mp4');
        const finalFilename =
          payload.filePath.split(/[\\/]/).pop() || prevMeta.filename || 'Gameplay_Rescued.mkv';
        const rescuedItem: RecordingItem = {
          id: `rec-rescue-${Date.now().toString(36)}`,
          title: `${gameName} (Auto-Saved Part)`,
          filename: finalFilename,
          gameName,
          createdAt: prevStartDate.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          durationSec: prevDuration,
          sizeBytes: payload.totalBytes || 0,
          resolution: state.settings.resolution,
          fps: state.settings.fps,
          codecLabel: prevMeta.encoderLabel || 'Native GPU',
          mimeType: isMp4 ? 'video/mp4' : 'video/x-matroska',
          kind: 'recording',
          url: buildNativeRecordingPlaybackUrl(
            typeof window !== 'undefined' ? window.location.origin : '',
            payload.filePath
          ),
          chapters: prevChapters,
          storageMode: 'direct-disk',
          savedPathHint: payload.filePath,
          nativeFilePath: payload.filePath,
        };
        setRecordings((prev) => [rescuedItem, ...prev]);
      }

      if (payload.state === 'error') {
        const decision = evaluateMidSessionCrashRecovery({
          exitCode: payload.code,
          stderrMessage: payload.message,
          attemptCount: captureAutoResumeAttemptsRef.current,
          maxAutoResumes: 2,
          recordedDurationSec: prevDuration,
          freeDiskBytes: payload.freeDiskBytes,
          alreadySafeMode: Boolean(prevMeta.usedFallback || payload.usedFallback),
        });
        captureAutoResumeAttemptsRef.current = decision.nextAttemptCount;
        flashStatus(decision.userMessage);
        if (decision.shouldAutoResume) {
          captureForceSafeNextRef.current = decision.forceSafeMode;
          if (captureAutoResumeTimerRef.current) {
            window.clearTimeout(captureAutoResumeTimerRef.current);
          }
          captureAutoResumeTimerRef.current = window.setTimeout(() => {
            captureAutoResumeTimerRef.current = null;
            void startRecordingNowRef.current();
          }, decision.delayMs);
        }
      } else {
        flashStatus('Native GPU capture ended — footage saved to Library.');
      }
    });
    return () => {
      unsub?.();
    };
  }, [flashStatus, state.settings.activeGameName, state.settings.fps, state.settings.resolution]);

  const handleStartBroadcast = useCallback(
    async (testMode: boolean) => {
      const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
      const nativeOnly = Boolean(state.settings.nativeOnlyMode);

      if (streamConfig.privacyShieldOnStart && !privacyShieldActive) {
        setPrivacyShieldActive(true);
      }

      // Prefer Direct Native GPU Live Streaming on Desktop (zero browser encoding overhead!)
      if (
        !testMode &&
        streamConfig.useNativeGpuStream !== false &&
        streamConfig.platformId !== 'whip-direct'
      ) {
        if (desktopApi?.isNativeDesktop && desktopApi.startGpuStream) {
          await startNativeGpuLiveStream();
          return;
        }
        if (nativeOnly) {
          flashStatus(
            'Native-Only Mode is active. Launch the Kexo Desktop PC app for Direct GPU 2K60 streaming.'
          );
          setInstallerOpen(true);
          return;
        }
      }

      if (nativeOnly && !testMode && !desktopApi?.isNativeDesktop) {
        flashStatus(
          'Native-Only Mode is active. Launch the Kexo Desktop PC app for Direct GPU streaming.'
        );
        setInstallerOpen(true);
        return;
      }

      const canvas = programCanvasRef.current;
      const broadcaster = broadcasterRef.current;
      const engine = mediaEngineRef.current;
      if (!canvas || !broadcaster) {
        flashStatus('Open Studio once to initialize the video canvas.');
        return;
      }

      const excludeMusicForVod = Boolean(
        streamConfig.vodDmcaProtection && state.settings.vodAudioTrackExclusion
      );
      const audioStream = engine?.getBroadcastAudioStream(excludeMusicForVod) || null;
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
        res.mode === 'test-loopback'
          ? `Safe Test Broadcast live (${preset.shortName} profile)`
          : res.mode === 'rtmp-native'
            ? streamConfig.multistreamEnabled && streamConfig.secondaryPlatformIds.length > 0
              ? `Live Multi-Stream active (${preset.shortName} + ${streamConfig.secondaryPlatformIds.length} more)`
              : `Live on ${preset.name} via Native RTMPS`
            : `Live on ${preset.name} via encrypted WebRTC WHIP`
      );
    },
    [
      flashStatus,
      isRecording,
      privacyShieldActive,
      startNativeGpuLiveStream,
      startRecordingNow,
      state.settings.nativeOnlyMode,
      state.settings.vodAudioTrackExclusion,
      streamConfig,
    ]
  );

  const handleStopBroadcast = useCallback(() => {
    nativeGpuStreamIntentionalStopRef.current = true;
    if (streamReconnectTimerRef.current) {
      window.clearTimeout(streamReconnectTimerRef.current);
      streamReconnectTimerRef.current = null;
    }
    setStreamReconnectStatus(null);
    setStreamCongestion(null);
    if (nativeGpuStreamActiveRef.current) {
      nativeGpuStreamActiveRef.current = false;
      void window.kexoDesktop?.stopGpuStream?.().then((res) => {
        if (res?.localMasterPath) {
          flashStatus(`Broadcast ended & local master remuxed: ${res.localMasterPath}`);
        }
      });
      if (!nativeGpuCaptureRef.current.active) {
        void wasapiAudioPipeRef.current?.stop();
      }
    }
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
    const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;

    if (replayBufferActive) {
      if (nativeReplayActiveRef.current && desktopApi?.stopNativeReplayBuffer) {
        nativeReplayActiveRef.current = false;
        void desktopApi.stopNativeReplayBuffer().catch(() => {});
      }
      engine.stopReplayBuffer();
      setReplayBufferActive(false);
      flashStatus('Replay Buffer stopped');
      return;
    }

    // Prefer Native Low-RAM Rolling Replay Ring Buffer on Desktop when FFmpeg GPU engine is available
    if (
      desktopApi?.isNativeDesktop &&
      desktopApi.startNativeReplayBuffer &&
      desktopApi.checkRtmpEngine &&
      (state.settings.recordingCaptureMode === 'native-gpu-ffmpeg' ||
        state.settings.nativeGpuDirectCapture)
    ) {
      void (async () => {
        try {
          const caps = await desktopApi.checkRtmpEngine!();
          if (caps?.available) {
            const outRes = resolveOutputResolution(state.settings);
            const basePlan = buildNativeGpuCapturePlan({
              platform: desktopApi.platform,
              availableEncoders: caps.encoders || [],
              preferredCodec: resolveEffectiveNativeCaptureCodec(state.settings),
              supportsDdagrab: Boolean(caps.supportsDdagrab),
              fps: state.settings.fps,
              width: outRes.width,
              height: outRes.height,
              bitrateKbps: state.settings.videoBitrateKbps,
              rateControl: state.settings.rateControl,
              cqLevel: state.settings.cqLevel,
              outputPath: 'ring.mp4',
              crashSafeFragmented: false,
              audioInputDevice:
                state.settings.recordSystemAudio !== false
                  ? state.settings.selectedNativeAudioDevice || undefined
                  : undefined,
              hdrMode: state.settings.hdrToneMapping || 'off',
            });
            const ringPlan = buildNativeReplayBufferArgs({
              baseCaptureArgs: basePlan.ffmpegArgs,
              segmentPatternPath: 'seg_%03d.ts',
              targetSeconds: state.settings.replayBufferSeconds,
              segmentSeconds: 5,
            });
            if (ringPlan.ok) {
              const startedNative = await desktopApi.startNativeReplayBuffer!({
                ffmpegArgs: ringPlan.args,
                segmentSeconds: ringPlan.segmentSeconds,
              });
              if (startedNative?.ok) {
                nativeReplayActiveRef.current = true;
                setReplayBufferActive(true);
                flashStatus(
                  `Low-RAM Native Replay Buffer active (rolling ${state.settings.replayBufferSeconds}s on GPU)`
                );
                return;
              }
            }
          }
        } catch {
          // fall through to browser replay buffer
        }
        if (canvas) {
          const started = engine.startReplayBuffer(canvas, state.settings);
          if (started) {
            setReplayBufferActive(true);
            flashStatus(`Replay Buffer active (rolling ${state.settings.replayBufferSeconds}s)`);
          }
        }
      })();
      return;
    }

    if (canvas) {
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
    const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    const now = new Date();
    const gameName = state.settings.activeGameName.trim() || 'Gameplay';

    // Native low-RAM rolling replay fast-save (instant lossless segment concat -> SSD)
    if (nativeReplayActiveRef.current && desktopApi?.saveNativeReplayBuffer) {
      const named = buildRecordingFilename(`${gameName}_Replay`, now, 'mp4');
      const targetDir =
        engine.getNativeDiskDirectoryPath() || state.settings.recordingFolderPath || undefined;
      void desktopApi
        .saveNativeReplayBuffer({
          filename: named.filename,
          directoryPath: targetDir,
          targetSeconds: state.settings.replayBufferSeconds,
        })
        .then((res) => {
          if (res?.ok && res.filePath && res.filename) {
            const playbackUrl = `http://127.0.0.1:${window.location.port || 3000}/__kexo_local_file?path=${encodeURIComponent(res.filePath)}`;
            const item: RecordingItem = {
              id: `rep-${Date.now().toString(36)}`,
              title: named.displayTitle,
              filename: res.filename,
              gameName,
              createdAt: now.toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }),
              durationSec: res.durationSec || state.settings.replayBufferSeconds,
              sizeBytes: res.sizeBytes || 0,
              resolution: state.settings.resolution,
              fps: state.settings.fps,
              codecLabel: 'Native GPU Replay',
              mimeType: 'video/mp4',
              kind: 'replay',
              url: playbackUrl,
              nativeFilePath: res.filePath,
              storageMode: 'direct-disk',
              savedPathHint: res.filePath,
              chapters: [],
            };
            setRecordings((prev) => [item, ...prev]);
            flashStatus(`Saved ${item.durationSec}s Native GPU Replay straight to SSD`);
          } else {
            flashStatus(res?.error || 'Replay buffer is still warming up... try again in a few seconds.');
          }
        })
        .catch(() => {
          flashStatus('Unable to save native replay clip.');
        });
      return;
    }

    const clip = engine.saveReplayClip();
    if (!clip || clip.blob.size === 0) {
      flashStatus('Buffering replay frames... try again in a second.');
      return;
    }
    const fmt = getFormatSpec(state.settings.format);
    const ext = clip.mimeType.includes('mp4') ? 'mp4' : 'webm';
    const named = buildRecordingFilename(`${gameName}_Replay`, now, ext);

    void (async () => {
      const diskSaved = await engine.saveReplayClipToNativeDisk(named.filename);
      const url = diskSaved?.playbackUrl || URL.createObjectURL(clip.blob);
      const item: RecordingItem = {
        id: `rep-${Date.now().toString(36)}`,
        title: named.displayTitle,
        filename: named.filename,
        gameName,
        createdAt: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        durationSec: clip.durationSec,
        sizeBytes: clip.blob.size,
        resolution: state.settings.resolution,
        fps: Math.min(60, state.settings.fps),
        codecLabel: `${fmt.codecLabel} Replay`,
        mimeType: clip.mimeType,
        kind: 'replay',
        url,
        nativeFilePath: diskSaved?.nativeFilePath,
        storageMode: diskSaved?.nativeFilePath ? 'direct-disk' : 'memory',
        savedPathHint: diskSaved?.nativeFilePath,
        chapters: [],
      };
      setRecordings((prev) => [item, ...prev]);
      flashStatus(
        diskSaved?.nativeFilePath
          ? `Saved ${clip.durationSec}s Instant Replay straight to SSD`
          : `Saved ${clip.durationSec}s replay ${named.filename}`
      );
    })();
  }, [
    flashStatus,
    replayBufferActive,
    state.settings.activeGameName,
    state.settings.format,
    state.settings.fps,
    state.settings.recordingFolderPath,
    state.settings.replayBufferSeconds,
    state.settings.resolution,
  ]);

  const loadDesktopCaptureSources = useCallback(async () => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api?.getCaptureSources) return;
    setCaptureSourcesLoading(true);
    setCaptureSourcesError(null);
    try {
      const sources = await api.getCaptureSources();
      setCaptureSources(Array.isArray(sources) ? sources : []);
    } catch (err) {
      setCaptureSourcesError(
        err instanceof Error ? err.message : 'Unable to enumerate open game windows and displays.'
      );
    } finally {
      setCaptureSourcesLoading(false);
    }
  }, []);

  const handleSelectCaptureSource = useCallback(
    async (source: CaptureSourceItem) => {
      const engine = mediaEngineRef.current;
      if (!engine) return;
      setCapturingSourceId(source.id);
      setCaptureSourcesError(null);
      const desktopCh = state.audioChannels.find((c) => c.id === 'ch-desktop');
      const outRes = resolveOutputResolution(state.settings);
      const preferredLabel = source.detectedGameTitle || source.name;
      const res = await engine.startDisplayCapture(
        desktopCh,
        () => {
          setDisplayLive(false);
          setActiveCaptureLabel(null);
          flashStatus('Capture window closed');
        },
        {
          width: outRes.width,
          height: outRes.height,
          fps: state.settings.fps,
          sourceId: source.id,
          sourceLabel: preferredLabel,
        }
      );
      setCapturingSourceId(null);
      if (res.ok) {
        setCapturePickerOpen(false);
        setDisplayLive(true);
        setActiveCaptureLabel(res.label || preferredLabel);
        const audioTag = res.hasAudio ? ' · Game Audio ON' : ' · Video Only';
        const detected =
          source.detectedGameTitle ||
          (state.settings.autoDetectGame && res.label
            ? detectGameTitleFromTrackLabel(res.label)
            : null);
        if (detected && state.settings.autoDetectGame) {
          setState((prev) => ({
            ...prev,
            settings: { ...prev.settings, activeGameName: detected },
          }));
          flashStatus(`Capturing game: ${detected}${audioTag}`);
          return;
        }
        flashStatus(`Capturing: ${res.label || preferredLabel}${audioTag}`);
      } else {
        setCaptureSourcesError(
          res.error ||
            'Could not capture that window. Try switching the game to Borderless Fullscreen or choose a Display.'
        );
      }
    },
    [flashStatus, state.audioChannels, state.settings]
  );

  const autoCaptureRetryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (autoCaptureRetryTimerRef.current) {
        window.clearTimeout(autoCaptureRetryTimerRef.current);
      }
    };
  }, []);

  const autoAttachDesktopGameCapture = useCallback(
    async (preferredGameTitle?: string | null, allowScreenFallback = true): Promise<boolean> => {
      const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
      const engine = mediaEngineRef.current;
      if (!api?.isNativeDesktop || typeof api.getCaptureSources !== 'function' || !engine) {
        return false;
      }
      if (nativeGpuCaptureRef.current.active) {
        return true;
      }
      try {
        const sources = await api.getCaptureSources();
        const list = Array.isArray(sources) ? sources : [];
        setCaptureSources(list);
        const picked = selectAutoGameCaptureSource(list, preferredGameTitle, allowScreenFallback);
        if (!picked.source) return false;
        await handleSelectCaptureSource(picked.source);
        // If the game process just started and its DX12/Vulkan window had not enumerated yet,
        // upgrade from primary monitor to the game window once it opens ~1.8s later.
        if (preferredGameTitle && picked.matchKind === 'primary-screen') {
          if (autoCaptureRetryTimerRef.current) {
            window.clearTimeout(autoCaptureRetryTimerRef.current);
          }
          autoCaptureRetryTimerRef.current = window.setTimeout(() => {
            autoCaptureRetryTimerRef.current = null;
            if (!nativeGpuCaptureRef.current.active) {
              void autoAttachDesktopGameCapture(preferredGameTitle, false);
            }
          }, 1800);
        }
        return true;
      } catch {
        return false;
      }
    },
    [handleSelectCaptureSource]
  );

  const handleOpenManualCapturePicker = useCallback(() => {
    const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (desktopApi?.isNativeDesktop && typeof desktopApi.getCaptureSources === 'function') {
      setCapturePickerOpen(true);
      void loadDesktopCaptureSources();
      return;
    }
    setRecordingSetupOpen(true);
  }, [loadDesktopCaptureSources]);

  const handleToggleDisplayCapture = useCallback(async () => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    if (displayLive) {
      engine.stopDisplayCapture();
      setDisplayLive(false);
      setActiveCaptureLabel(null);
      flashStatus('Game / screen capture stopped');
      return;
    }

    // On Native Desktop, auto-attach directly to the detected running game (or primary gaming monitor)
    // in 1 click without forcing the manual picker modal open every time.
    const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (desktopApi?.isNativeDesktop && typeof desktopApi.getCaptureSources === 'function') {
      const attached = await autoAttachDesktopGameCapture(
        lastDesktopDetectedGameRef.current || state.settings.activeGameName || null,
        true
      );
      if (attached) return;
      setCapturePickerOpen(true);
      void loadDesktopCaptureSources();
      return;
    }

    const desktopCh = state.audioChannels.find((c) => c.id === 'ch-desktop');
    const outRes = resolveOutputResolution(state.settings);
    const res = await engine.startDisplayCapture(
      desktopCh,
      () => {
        setDisplayLive(false);
        setActiveCaptureLabel(null);
        flashStatus('Capture window closed');
      },
      {
        width: outRes.width,
        height: outRes.height,
        fps: state.settings.fps,
      }
    );
    if (res.ok) {
      setDisplayLive(true);
      setActiveCaptureLabel(res.label || 'Live Display');
      const audioTag = res.hasAudio ? ' · Audio ON' : '';
      if (state.settings.autoDetectGame && res.label) {
        const detected = detectGameTitleFromTrackLabel(res.label);
        if (detected) {
          setState((prev) => ({
            ...prev,
            settings: { ...prev.settings, activeGameName: detected },
          }));
          flashStatus(`Detected game: ${detected}${audioTag}`);
          return;
        }
      }
      flashStatus(`Capturing: ${res.label}${audioTag}`);
    } else {
      flashStatus(res.error || 'Screen capture cancelled');
    }
  }, [
    autoAttachDesktopGameCapture,
    displayLive,
    flashStatus,
    loadDesktopCaptureSources,
    state.audioChannels,
    state.settings,
  ]);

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
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, recordMicAudio: false },
      }));
      flashStatus('Microphone disconnected');
      return;
    }
    const micCh = state.audioChannels.find((c) => c.id === 'ch-mic');
    const res = await engine.startMicCapture(micCh, state.settings.selectedMicDeviceId || undefined);
    if (res.ok) {
      setMicLive(true);
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, recordMicAudio: true },
      }));
      flashStatus(`Microphone live: ${res.label}`);
    } else {
      flashStatus(res.error || 'Microphone access unavailable');
    }
  }, [flashStatus, micLive, state.audioChannels, state.settings.selectedMicDeviceId]);

  const [taggedEventsCount, setTaggedEventsCount] = useState(0);

  const handleAddChapterMarker = useCallback(() => {
    const plugin = state.plugins.find((p) => p.id === 'obs-source-record');
    const prefix = String(plugin?.config.defaultMarkerPrefix || 'Highlight');
    const count = activeChaptersRef.current.length + 1;
    activeChaptersRef.current.push({
      timeSec: recordDurationRef.current,
      label: `${prefix} ${count}`,
    });
    setTaggedEventsCount((c) => c + 1);
    flashStatus(`Marked chapter "${prefix} ${count}"`);
  }, [flashStatus, state.plugins]);

  const handleDropMatchEvent = useCallback(
    (kind: MatchEventKind) => {
      const marker = createMatchEventMarker(kind, recordDurationRef.current);
      activeChaptersRef.current.push(marker);
      setTaggedEventsCount((c) => c + 1);
      const spec = MATCH_EVENT_SPECS[kind];
      flashStatus(`Auto-Clipper tagged ${spec.label} at ${Math.floor(marker.timeSec / 60)}:${String(marker.timeSec % 60).padStart(2, '0')}`);
    },
    [flashStatus]
  );

  // --- v2.4.0 Broadcast FX Handlers ---
  const handleAudioSpikeDetected = useCallback(
    (micPeak: number) => {
      const timeSec = recordDurationRef.current;
      activeChaptersRef.current.push({
        timeSec,
        label: 'Hype Highlight',
      });
      const mins = Math.floor(timeSec / 60);
      const secs = String(timeSec % 60).padStart(2, '0');
      flashStatus(`Auto-marked Hype Highlight at ${mins}:${secs} (mic peak ${Math.round(micPeak * 100)}%)`);
    },
    [flashStatus]
  );

  const handleStopInstantReplay = useCallback(() => {
    if (instantReplayVideoRef.current) {
      instantReplayVideoRef.current.pause();
      instantReplayVideoRef.current.src = '';
      instantReplayVideoRef.current = null;
    }
    if (instantReplayUrlRef.current) {
      URL.revokeObjectURL(instantReplayUrlRef.current);
      instantReplayUrlRef.current = null;
    }
    setInstantReplayFeed(null);
  }, []);

  const handleTriggerInstantReplay = useCallback(() => {
    const engine = mediaEngineRef.current;
    if (!engine || !replayBufferActive) {
      flashStatus('Enable Replay Buffer first to trigger On-Stream Instant Replay.');
      return;
    }
    const clip = engine.saveReplayClip();
    if (!clip || clip.blob.size === 0) {
      flashStatus('Buffering replay frames... try again in a moment.');
      return;
    }

    handleStopInstantReplay();
    const url = URL.createObjectURL(clip.blob);
    instantReplayUrlRef.current = url;

    const video = document.createElement('video');
    video.src = url;
    video.muted = true;
    video.playsInline = true;
    const rate = instantReplaySlowMo ? 0.5 : 1.0;
    video.playbackRate = rate;
    instantReplayVideoRef.current = video;

    video.onended = () => {
      handleStopInstantReplay();
    };
    video.onerror = () => {
      handleStopInstantReplay();
    };

    void video.play().catch(() => {
      // Autoplay blocked or blank stream — still allow manual dismiss
    });

    setInstantReplayFeed({
      video,
      slowMo: instantReplaySlowMo,
      durationSec: clip.durationSec,
    });
    flashStatus(`On-Stream Instant Replay live (${rate === 0.5 ? '0.5x Slow-Mo' : '1.0x Speed'})`);
  }, [flashStatus, handleStopInstantReplay, instantReplaySlowMo, replayBufferActive]);

  const handleToggleInstantReplaySlowMo = useCallback(() => {
    setInstantReplaySlowMo((prev) => {
      const next = !prev;
      const rate = next ? 0.5 : 1.0;
      if (instantReplayVideoRef.current) {
        instantReplayVideoRef.current.playbackRate = rate;
      }
      setInstantReplayFeed((feed) => (feed ? { ...feed, slowMo: next } : feed));
      return next;
    });
  }, []);

  const handleTriggerSoundPad = useCallback(
    (pad: SoundboardPad) => {
      void mediaEngineRef.current?.playSoundboardPad(pad);
      flashStatus(`Played SFX: ${pad.label}`);
    },
    [flashStatus]
  );

  const handleUpdateSoundPadVolume = useCallback((padId: string, volume: number) => {
    setState((prev) => ({
      ...prev,
      soundboardPads: prev.soundboardPads.map((p) =>
        p.id === padId ? { ...p, volume } : p
      ),
    }));
  }, []);

  const handleAddCustomSoundPad = useCallback(
    (label: string, audioDataUrl: string) => {
      setState((prev) => ({
        ...prev,
        soundboardPads: [
          ...prev.soundboardPads,
          createCustomSoundboardPad(label, audioDataUrl, prev.soundboardPads.length),
        ],
      }));
      flashStatus(`Added custom Soundboard pad "${label}"`);
    },
    [flashStatus]
  );

  const handleDeleteCustomSoundPad = useCallback((padId: string) => {
    setState((prev) => ({
      ...prev,
      soundboardPads: prev.soundboardPads.filter((p) => p.id !== padId),
    }));
  }, []);

  const handleTriggerStreamAlert = useCallback(
    (payload: {
      kind: StreamAlertKind;
      headline: string;
      subtext: string;
      accent: string;
      playSound: boolean;
    }) => {
      const ev = createStreamAlertEvent(
        payload.kind,
        payload.headline,
        payload.subtext,
        payload.accent
      );
      setActiveAlert(ev);
      if (alertTimerRef.current) window.clearTimeout(alertTimerRef.current);
      alertTimerRef.current = window.setTimeout(() => {
        setActiveAlert((curr) => (curr?.id === ev.id ? null : curr));
      }, ev.durationMs + 160);

      if (payload.playSound) {
        const tpl = STREAM_ALERT_TEMPLATES.find((t) => t.kind === payload.kind);
        void mediaEngineRef.current?.playSoundboardPad({
          id: `alert-sfx-${ev.id}`,
          label: ev.headline,
          hotkey: '',
          accent: ev.accent,
          volume: 0.72,
          synthPreset: tpl?.defaultSynth || 'victory-chime',
        });
      }
      flashStatus(`Stream Alert live on canvas: ${ev.headline}`);
    },
    [flashStatus]
  );

  const handleShareClipToSquad = useCallback(
    async (item: RecordingItem, posterDataUrl: string) => {
      if (!authUser) {
        setActiveTab('friends');
        flashStatus('Sign in under Kexo Friends to publish clips to the Cloud Squad Clip Vault.');
        return;
      }
      setSharingClipId(item.id);
      try {
        let authorName = (authUser.displayName || authUser.email?.split('@')[0] || 'Creator').slice(
          0,
          40
        );
        let authorTag = generateKexoTag(authorName, authUser.uid);
        try {
          const profSnap = await getDoc(doc(db, 'profiles', authUser.uid));
          if (profSnap.exists()) {
            const prof = profSnap.data() as { displayName?: string; kexoTag?: string };
            if (prof.displayName) authorName = prof.displayName;
            if (prof.kexoTag) authorTag = prof.kexoTag;
          }
        } catch {
          // Use auth fallback if profile not yet provisioned
        }

        const sanitized = sanitizeSquadClipInput({
          authorUid: authUser.uid,
          authorName,
          authorTag,
          title: item.title,
          gameName: item.gameName || state.settings.activeGameName || 'Gameplay',
          durationSec: Math.max(1, item.durationSec || 5),
          aspect: item.clipAspect === '9:16' ? '9:16' : '16:9',
          resolution: item.resolution,
          posterDataUrl,
        });
        if (!sanitized.ok) {
          flashStatus(sanitized.error);
          return;
        }
        const clipId = `clip_${Date.now().toString(36)}_${authUser.uid.slice(0, 8)}`;
        await setDoc(doc(db, 'squadClips', clipId), {
          ...sanitized.payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        flashStatus(`Shared "${sanitized.payload.title}" to Cloud Squad Clip Vault!`);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'squadClips');
      } finally {
        setSharingClipId(null);
      }
    },
    [authUser, flashStatus, state.settings.activeGameName]
  );

  // --- v2.5.0 Live Captions (.SRT), Stream Widgets, Remote Deck & Cloud Sync ---
  const pushLiveCaptionLine = useCallback((rawText: string, isFinal: boolean) => {
    const clean = rawText.trim();
    if (!clean) return;
    setLiveCaptionText(clean);
    if (captionClearTimerRef.current) window.clearTimeout(captionClearTimerRef.current);
    captionClearTimerRef.current = window.setTimeout(() => {
      setLiveCaptionText('');
    }, 6500);

    if (isFinal && isRecordingLiveRef.current && autoExportSrtRef.current) {
      const nowSec = recordDurationRef.current;
      activeCaptionCuesRef.current.push({
        index: activeCaptionCuesRef.current.length + 1,
        startSec: Math.max(0, nowSec - 2.4),
        endSec: Math.max(0.8, nowSec + 0.6),
        text: clean,
      });
      setRecordedCuesCount(activeCaptionCuesRef.current.length);
    }
  }, []);

  const handleUpdateCaptions = useCallback((patch: Partial<LiveCaptionsConfig>) => {
    setState((prev) => ({
      ...prev,
      captions: { ...prev.captions, ...patch },
    }));
  }, []);

  const handleSendManualCaption = useCallback(
    (text: string) => {
      setState((prev) =>
        prev.captions.enabled
          ? prev
          : { ...prev, captions: { ...prev.captions, enabled: true } }
      );
      pushLiveCaptionLine(text, true);
    },
    [pushLiveCaptionLine]
  );

  const handleClearCaption = useCallback(() => {
    if (captionClearTimerRef.current) window.clearTimeout(captionClearTimerRef.current);
    setLiveCaptionText('');
  }, []);

  const handleUpdateWidgets = useCallback((next: StreamWidgetsConfig) => {
    setState((prev) => ({ ...prev, widgets: next }));
  }, []);

  const incrementCounterStat = useCallback(
    (field: 'wins' | 'kills' | 'deaths') => {
      setState((prev) => ({
        ...prev,
        widgets: {
          ...prev.widgets,
          counter: {
            ...prev.widgets.counter,
            enabled: true,
            [field]: prev.widgets.counter[field] + 1,
          },
        },
      }));
      flashStatus(`Updated stream counter: +1 ${field.slice(0, -1)}`);
    },
    [flashStatus]
  );

  // Continuous Web Speech API recognition when Live Captions are enabled
  useEffect(() => {
    if (!state.captions.enabled || remoteRoute.isRemote || !speechSupported) {
      setSpeechListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onstart: (() => void) | null;
        onend: (() => void) | null;
        onerror: (() => void) | null;
        onresult: ((ev: {
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        }) => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onstart: (() => void) | null;
        onend: (() => void) | null;
        onerror: (() => void) | null;
        onresult: ((ev: {
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        }) => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) return;

    let active = true;
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = state.captions.language || 'en-US';

    rec.onstart = () => {
      if (active) setSpeechListening(true);
    };
    rec.onerror = () => {
      if (active) setSpeechListening(false);
    };
    rec.onend = () => {
      if (!active) return;
      setSpeechListening(false);
    };
    rec.onresult = (ev) => {
      if (!active || !ev.results.length) return;
      const last = ev.results[ev.results.length - 1];
      const transcript = last?.[0]?.transcript || '';
      if (transcript.trim()) {
        pushLiveCaptionLine(transcript, Boolean(last.isFinal));
      }
    };

    try {
      rec.start();
    } catch {
      setSpeechListening(false);
    }

    return () => {
      active = false;
      setSpeechListening(false);
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  }, [
    pushLiveCaptionLine,
    remoteRoute.isRemote,
    speechSupported,
    state.captions.enabled,
    state.captions.language,
  ]);

  // Ensure /users/{uid} Master Gate parent document exists before Cloud Backup or Remote Deck sync
  const ensureUserAccountDoc = useCallback(async (user: User): Promise<boolean> => {
    try {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) return true;
      const email = user.email || '';
      if (!email) return false;
      const baseName = user.displayName || email.split('@')[0] || 'KexoCreator';
      const kexoTag = generateKexoTag(baseName, user.uid);
      await setDoc(userRef, {
        uid: user.uid,
        email,
        kexoTag,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleToggleAutoCloudSync = useCallback((enabled: boolean) => {
    setAutoCloudSync(enabled);
    try {
      window.localStorage.setItem('kexo_auto_cloud_sync_v1', enabled ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
    flashStatus(
      enabled
        ? 'Automatic Cloud Settings Sync enabled'
        : 'Automatic Cloud Settings Sync paused (manual Save still available)'
    );
  }, [flashStatus]);

  const handleSignInGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      flashStatus('Unable to sign in right now — allow popups and try again.');
    }
  }, [flashStatus]);

  const handleSignOutGoogle = useCallback(async () => {
    autoRestoredUidRef.current = null;
    cloudHydratedRef.current = false;
    lastSyncedSignatureRef.current = '';
    setLastCloudSyncLabel(null);
    try {
      await signOut(auth);
      flashStatus('Signed out of Kexo Cloud');
    } catch {
      flashStatus('Could not sign out right now.');
    }
  }, [flashStatus]);

  const handleSaveCloudBackup = useCallback(async () => {
    if (!authUser) {
      flashStatus('Sign in with Google to save your settings to Cloud.');
      return;
    }
    setCloudSyncBusy(true);
    try {
      const ready = await ensureUserAccountDoc(authUser);
      if (!ready) {
        flashStatus('Please use a verified Google account to sync settings to Cloud.');
        return;
      }
      const backupRef = doc(db, 'users', authUser.uid, 'studioBackups', 'default');
      const existing = await getDoc(backupRef);
      const payload = buildCloudBackupPayload(
        state,
        authUser.uid,
        'Main Studio',
        KEXO_APP_VERSION
      );
      if (existing.exists()) {
        await setDoc(
          backupRef,
          {
            ...payload,
            createdAt: existing.data().createdAt,
            updatedAt: serverTimestamp(),
          }
        );
      } else {
        await setDoc(backupRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      lastSyncedSignatureRef.current = computeCloudBackupSignature(payload);
      cloudHydratedRef.current = true;
      const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastCloudSyncLabel(`Saved to Cloud at ${stamp}`);
      flashStatus('Settings saved to your Cloud account — ready to auto-restore on any install.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${authUser.uid}/studioBackups`);
    } finally {
      setCloudSyncBusy(false);
    }
  }, [authUser, ensureUserAccountDoc, flashStatus, state]);

  const handleRestoreCloudBackup = useCallback(async () => {
    if (!authUser) {
      flashStatus('Sign in with Google to restore your saved Cloud settings.');
      return;
    }
    setCloudSyncBusy(true);
    try {
      const backupRef = doc(db, 'users', authUser.uid, 'studioBackups', 'default');
      const snap = await getDoc(backupRef);
      if (!snap.exists()) {
        flashStatus('No saved Cloud settings found yet — click Save Settings to Cloud first.');
        return;
      }
      const data = snap.data() as StudioCloudBackupPayload;
      setState((prev) => {
        const next = applyCloudBackupToState(prev, data);
        lastSyncedSignatureRef.current = computeCloudBackupSignature(
          buildCloudBackupPayload(next, authUser.uid, 'Main Studio', KEXO_APP_VERSION)
        );
        return next;
      });
      cloudHydratedRef.current = true;
      const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastCloudSyncLabel(`Restored from Cloud at ${stamp}`);
      flashStatus('Restored your saved encoder, resolution, hotkeys, HUD & audio settings!');
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${authUser.uid}/studioBackups`);
    } finally {
      setCloudSyncBusy(false);
    }
  }, [authUser, flashStatus]);

  // Auto-restore saved Cloud Settings automatically upon sign-in (reinstall-proof)
  useEffect(() => {
    if (!authReady || !authUser || remoteRoute.isRemote || guestRoute.isGuest) {
      if (!authUser) {
        autoRestoredUidRef.current = null;
        cloudHydratedRef.current = false;
      }
      return;
    }
    if (autoRestoredUidRef.current === authUser.uid) return;
    autoRestoredUidRef.current = authUser.uid;
    cloudHydratedRef.current = false;

    let cancelled = false;
    void (async () => {
      try {
        const ready = await ensureUserAccountDoc(authUser);
        if (!ready || cancelled) {
          cloudHydratedRef.current = true;
          return;
        }
        const backupRef = doc(db, 'users', authUser.uid, 'studioBackups', 'default');
        const snap = await getDoc(backupRef);
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() as StudioCloudBackupPayload;
          if (autoCloudSync) {
            setState((prev) => {
              const next = applyCloudBackupToState(prev, data);
              lastSyncedSignatureRef.current = computeCloudBackupSignature(
                buildCloudBackupPayload(next, authUser.uid, 'Main Studio', KEXO_APP_VERSION)
              );
              return next;
            });
            const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            setLastCloudSyncLabel(`Synced automatically at ${stamp}`);
            flashStatus('Signed in — synced your saved settings from Cloud automatically.');
          } else {
            lastSyncedSignatureRef.current = computeCloudBackupSignature(data);
            setLastCloudSyncLabel('Cloud settings found — click Restore Saved Settings');
          }
        } else {
          setLastCloudSyncLabel('Signed in — save settings anytime to sync across installs');
        }
      } catch {
        // Silent fallback to local state
      } finally {
        if (!cancelled) {
          cloudHydratedRef.current = true;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    authUser,
    autoCloudSync,
    ensureUserAccountDoc,
    flashStatus,
    guestRoute.isGuest,
    remoteRoute.isRemote,
  ]);

  // Debounced auto-save when signed in & Auto-Sync is enabled (skips no-op writes and active recording)
  useEffect(() => {
    if (
      !authReady ||
      !authUser ||
      !autoCloudSync ||
      !cloudHydratedRef.current ||
      isRecording ||
      remoteRoute.isRemote ||
      guestRoute.isGuest
    ) {
      return;
    }
    const payload = buildCloudBackupPayload(state, authUser.uid, 'Main Studio', KEXO_APP_VERSION);
    const sig = computeCloudBackupSignature(payload);
    if (sig === lastSyncedSignatureRef.current) return;

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const ready = await ensureUserAccountDoc(authUser);
          if (!ready) return;
          const backupRef = doc(db, 'users', authUser.uid, 'studioBackups', 'default');
          const existing = await getDoc(backupRef);
          if (existing.exists()) {
            await setDoc(backupRef, {
              ...payload,
              createdAt: existing.data().createdAt,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(backupRef, {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          lastSyncedSignatureRef.current = sig;
          const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          setLastCloudSyncLabel(`Auto-saved to Cloud at ${stamp}`);
        } catch {
          // Silent retry on next change or manual save
        }
      })();
    }, 3000);

    return () => window.clearTimeout(timer);
  }, [
    authReady,
    authUser,
    autoCloudSync,
    ensureUserAccountDoc,
    guestRoute.isGuest,
    isRecording,
    remoteRoute.isRemote,
    state,
  ]);

  const handleExportLocalBackup = useCallback(() => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kexo-studio-backup-v${KEXO_APP_VERSION}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashStatus(`Exported kexo-studio-backup-v${KEXO_APP_VERSION}.json`);
  }, [flashStatus, state]);

  const handleImportLocalBackup = useCallback(
    (jsonText: string) => {
      const res = validateLocalBackupJson(jsonText);
      if (!res.ok) {
        flashStatus(res.error);
        return;
      }
      setState((prev) => ({
        ...prev,
        ...res.state,
        settings: {
          ...prev.settings,
          ...(res.state.settings || {}),
          hotkeys: {
            ...prev.settings.hotkeys,
            ...(res.state.settings?.hotkeys || {}),
          },
          privateHud: {
            ...prev.settings.privateHud,
            ...(res.state.settings?.privateHud || {}),
          },
        },
        captions: {
          ...prev.captions,
          ...(res.state.captions || {}),
        },
        widgets: {
          ...prev.widgets,
          ...(res.state.widgets || {}),
        },
      }));
      flashStatus('Imported Kexo Studio backup (.json) successfully.');
    },
    [flashStatus]
  );

  // Dispatch incoming command from Phone / Tablet Stream Deck (Local BroadcastChannel or Cloud Firestore)
  const dispatchRemoteCommand = useCallback(
    (command: RemoteCommandType, arg: string, nonce: number) => {
      if (nonce <= lastRemoteNonceRef.current || command === 'idle') return;
      lastRemoteNonceRef.current = nonce;

      switch (command) {
        case 'toggle_record':
          handleToggleRecord();
          break;
        case 'toggle_pause':
          if (isRecording) handleTogglePause();
          break;
        case 'save_replay':
          if (replayBufferActive) handleSaveReplay();
          break;
        case 'instant_replay':
          handleTriggerInstantReplay();
          break;
        case 'toggle_mic_mute':
          setState((prev) => ({
            ...prev,
            audioChannels: prev.audioChannels.map((c) =>
              c.id === 'ch-mic' ? { ...c, muted: !c.muted } : c
            ),
          }));
          break;
        case 'toggle_privacy':
          handleTogglePrivacyShield();
          break;
        case 'screenshot':
          void handleTakeScreenshot();
          break;
        case 'switch_scene':
          if (arg) handleSelectScene(arg);
          break;
        case 'play_sfx': {
          const pad = state.soundboardPads.find((p) => p.id === arg);
          if (pad) handleTriggerSoundPad(pad);
          break;
        }
        case 'trigger_alert':
          handleTriggerStreamAlert({
            kind: 'follower',
            headline: 'NEW FOLLOWER!',
            subtext: 'Triggered from Phone Stream Deck',
            accent: '#E11D48',
            playSound: true,
          });
          break;
        case 'inc_win':
          incrementCounterStat('wins');
          break;
        case 'inc_kill':
          incrementCounterStat('kills');
          break;
        case 'inc_death':
          incrementCounterStat('deaths');
          break;
        case 'toggle_timer':
          setState((prev) => ({
            ...prev,
            widgets: {
              ...prev.widgets,
              timer: {
                ...prev.widgets.timer,
                enabled: true,
                running:
                  prev.widgets.timer.remainingSec <= 0
                    ? true
                    : !prev.widgets.timer.running,
                remainingSec:
                  prev.widgets.timer.remainingSec <= 0
                    ? prev.widgets.timer.durationSec
                    : prev.widgets.timer.remainingSec,
              },
            },
          }));
          break;
        case 'reset_timer':
          setState((prev) => ({
            ...prev,
            widgets: {
              ...prev.widgets,
              timer: {
                ...prev.widgets.timer,
                running: false,
                remainingSec: prev.widgets.timer.durationSec,
              },
            },
          }));
          break;
      }
    },
    [
      handleSaveReplay,
      handleSelectScene,
      handleTakeScreenshot,
      handleTogglePause,
      handleTogglePrivacyShield,
      handleToggleRecord,
      handleTriggerInstantReplay,
      handleTriggerSoundPad,
      handleTriggerStreamAlert,
      incrementCounterStat,
      isRecording,
      replayBufferActive,
      state.soundboardPads,
    ]
  );

  const buildRemoteSnapshot = useCallback((): RemoteDeckStateSnapshot => {
    const activeScene = state.scenes.find((s) => s.id === state.activeSceneId) || state.scenes[0];
    const micCh = state.audioChannels.find((c) => c.id === 'ch-mic');
    return {
      isRecording,
      isPaused,
      micMuted: Boolean(micCh?.muted),
      privacyShield: privacyShieldActive,
      replayBufferActive,
      activeSceneId: state.activeSceneId,
      activeSceneName: activeScene?.name || 'Studio',
      recordDurationSec,
      scenes: state.scenes.map((s) => ({ id: s.id, name: s.name })),
      soundPads: state.soundboardPads.map((p) => ({ id: p.id, label: p.label, accent: p.accent })),
      wins: state.widgets.counter.wins,
      kills: state.widgets.counter.kills,
      deaths: state.widgets.counter.deaths,
      timerRunning: state.widgets.timer.running,
      timerRemainingSec: state.widgets.timer.remainingSec,
    };
  }, [
    isPaused,
    isRecording,
    privacyShieldActive,
    recordDurationSec,
    replayBufferActive,
    state.activeSceneId,
    state.audioChannels,
    state.scenes,
    state.soundboardPads,
    state.widgets.counter.deaths,
    state.widgets.counter.kills,
    state.widgets.counter.wins,
    state.widgets.timer.remainingSec,
    state.widgets.timer.running,
  ]);

  // Host BroadcastChannel listener & state publisher
  useEffect(() => {
    if (remoteRoute.isRemote || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('kexo-remote-deck-v1');
    remoteChannelRef.current = ch;
    ch.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as
        | RemoteDeckCommandMessage
        | { type: 'hello'; sessionId: string }
        | undefined;
      if (!msg || msg.sessionId !== remoteSessionId) return;
      if (msg.type === 'hello') {
        ch.postMessage({
          type: 'state',
          sessionId: remoteSessionId,
          snapshot: buildRemoteSnapshot(),
        });
      } else if (msg.type === 'command') {
        dispatchRemoteCommand(msg.command, msg.arg, msg.nonce);
      }
    };
    return () => {
      ch.close();
      remoteChannelRef.current = null;
    };
  }, [buildRemoteSnapshot, dispatchRemoteCommand, remoteRoute.isRemote, remoteSessionId]);

  useEffect(() => {
    if (remoteRoute.isRemote) return;
    remoteChannelRef.current?.postMessage({
      type: 'state',
      sessionId: remoteSessionId,
      snapshot: buildRemoteSnapshot(),
    });
  }, [buildRemoteSnapshot, remoteRoute.isRemote, remoteSessionId]);

  // Host Zero-Login Cross-Device HTTP/SSE Relay (works on any phone over Wi-Fi or HTTPS)
  useEffect(() => {
    if (remoteRoute.isRemote || guestRoute.isGuest || showPromo) return;
    const snapshot = buildRemoteSnapshot();
    const controller = new AbortController();
    void fetch(`/api/remote/${encodeURIComponent(remoteSessionId)}/state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot }),
      signal: controller.signal,
    }).catch(() => {});
    return () => {
      controller.abort();
    };
  }, [buildRemoteSnapshot, guestRoute.isGuest, remoteRoute.isRemote, remoteSessionId, showPromo]);

  useEffect(() => {
    if (remoteRoute.isRemote || guestRoute.isGuest || showPromo) return;
    remoteRelayLastSeqRef.current = 0;

    let es: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`/api/remote/${encodeURIComponent(remoteSessionId)}/events?role=host`);
      es.addEventListener('command', (ev) => {
        try {
          const item = JSON.parse((ev as MessageEvent).data) as {
            seq?: number;
            command?: RemoteCommandType;
            arg?: string;
            nonce?: number;
          };
          if (typeof item.seq === 'number') {
            remoteRelayLastSeqRef.current = Math.max(remoteRelayLastSeqRef.current, item.seq);
          }
          if (item.command && typeof item.nonce === 'number') {
            dispatchRemoteCommand(item.command, item.arg || '', item.nonce);
          }
        } catch {
          // ignore malformed SSE event
        }
      });
      es.addEventListener('clients', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { remoteCount?: number };
          if (typeof data.remoteCount === 'number') {
            setConnectedRemotePhones(data.remoteCount);
          }
        } catch {
          // ignore
        }
      });
    }

    // Lightweight command polling fallback so proxies that buffer SSE never drop phone taps
    const pollCommands = async () => {
      try {
        const res = await fetch(
          `/api/remote/${encodeURIComponent(remoteSessionId)}/commands?since=${remoteRelayLastSeqRef.current}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          commands?: Array<{
            seq: number;
            command: RemoteCommandType;
            arg: string;
            nonce: number;
          }>;
          remoteCount?: number;
        };
        if (typeof data.remoteCount === 'number') {
          setConnectedRemotePhones(data.remoteCount);
        }
        for (const item of data.commands || []) {
          remoteRelayLastSeqRef.current = Math.max(remoteRelayLastSeqRef.current, item.seq);
          dispatchRemoteCommand(item.command, item.arg || '', item.nonce);
        }
      } catch {
        // silent retry
      }
    };

    const pollTimer = window.setInterval(() => {
      void pollCommands();
    }, 2000);

    return () => {
      es?.close();
      window.clearInterval(pollTimer);
    };
  }, [dispatchRemoteCommand, guestRoute.isGuest, remoteRoute.isRemote, remoteSessionId, showPromo]);

  // Host Firestore remote session sync (only when signed in & Remote Deck was opened)
  useEffect(() => {
    if (remoteRoute.isRemote || !authUser || !remoteDeckOpen) return;
    let active = true;
    let unsub: (() => void) | null = null;
    void (async () => {
      const ok = await ensureUserAccountDoc(authUser);
      if (!ok || !active) return;
      const deckRef = doc(db, 'users', authUser.uid, 'remoteDecks', remoteSessionId);
      const snap = buildRemoteSnapshot();
      try {
        const existing = await getDoc(deckRef);
        if (!existing.exists()) {
          await setDoc(deckRef, {
            ownerUid: authUser.uid,
            sessionId: remoteSessionId,
            lastCommand: 'idle',
            lastCommandArg: '',
            commandNonce: 0,
            isRecording: snap.isRecording,
            isPaused: snap.isPaused,
            micMuted: snap.micMuted,
            privacyShield: snap.privacyShield,
            activeSceneName: snap.activeSceneName.slice(0, 64),
            wins: snap.wins,
            kills: snap.kills,
            deaths: snap.deaths,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        return;
      }
      if (!active) return;
      unsub = onSnapshot(
        deckRef,
        (docSnap) => {
          if (!docSnap.exists()) return;
          const d = docSnap.data() as {
            lastCommand?: RemoteCommandType;
            lastCommandArg?: string;
            commandNonce?: number;
          };
          if (d.lastCommand && typeof d.commandNonce === 'number') {
            dispatchRemoteCommand(d.lastCommand, d.lastCommandArg || '', d.commandNonce);
          }
        },
        () => {
          // Local BroadcastChannel fallback remains active
        }
      );
    })();
    return () => {
      active = false;
      unsub?.();
    };
  }, [
    authUser,
    buildRemoteSnapshot,
    dispatchRemoteCommand,
    ensureUserAccountDoc,
    remoteDeckOpen,
    remoteRoute.isRemote,
    remoteSessionId,
  ]);

  const activeSceneHasGuestSource = useMemo(() => {
    const activeSc = state.scenes.find((s) => s.id === state.activeSceneId);
    return Boolean(activeSc?.sources.some((src) => src.kind === 'guest'));
  }, [state.activeSceneId, state.scenes]);

  const handleToggleSecondaryCamera = useCallback(async () => {
    const engine = mediaEngineRef.current;
    if (!engine) return;
    if (secondaryCameraLive) {
      engine.stopSecondaryCameraCapture();
      setSecondaryCameraLive(false);
      flashStatus('Stopped 2nd / Hand Cam capture.');
      return;
    }
    const res = await engine.startSecondaryCameraCapture();
    if (!res.ok) {
      flashStatus(res.error || 'Could not start 2nd camera.');
      return;
    }
    setSecondaryCameraLive(true);
    flashStatus('2nd / Hand Cam live — assign any camera layer to 2nd Cam in Source Inspector.');
  }, [flashStatus, secondaryCameraLive]);

  const handleAddGuestLayer = useCallback(() => {
    setState((prev) => {
      const targetSceneId = prev.studioMode ? prev.previewSceneId : prev.activeSceneId;
      const targetScene = prev.scenes.find((s) => s.id === targetSceneId);
      if (!targetScene) return prev;
      const existing = targetScene.sources.find((s) => s.kind === 'guest');
      if (existing) {
        return { ...prev, selectedSourceId: existing.id };
      }
      const src = createSource('guest', guestLabel || 'Co-Stream Guest', targetScene.sources.length);
      return {
        ...prev,
        scenes: updateSceneById(prev.scenes, targetSceneId, (sc) => ({
          ...sc,
          sources: [...sc.sources, src],
        })),
        selectedSourceId: src.id,
      };
    });
    flashStatus('Co-Stream Guest Cam layer added to canvas.');
  }, [flashStatus, guestLabel]);

  const handleDisconnectGuest = useCallback(async () => {
    if (guestPcRef.current) {
      try {
        guestPcRef.current.close();
      } catch {
        // ignore
      }
      guestPcRef.current = null;
    }
    mediaEngineRef.current?.stopGuestStream();
    setGuestConnected(false);
    try {
      await fetch('/api/guest/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: guestRoomId,
          from: 'host',
          type: 'leave',
          payload: null,
        }),
      });
    } catch {
      // best-effort disconnect signal
    }
  }, [guestRoomId]);

  // v2.6.0: Countdown / Break Timer 1-second tick
  useEffect(() => {
    if (!state.widgets.timer.running) return;
    const id = window.setInterval(() => {
      setState((prev) => {
        const cur = prev.widgets.timer;
        if (!cur.running) return prev;
        if (cur.remainingSec <= 1) {
          return {
            ...prev,
            widgets: {
              ...prev.widgets,
              timer: { ...cur, remainingSec: 0, running: false },
            },
          };
        }
        return {
          ...prev,
          widgets: {
            ...prev.widgets,
            timer: { ...cur, remainingSec: cur.remainingSec - 1 },
          },
        };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.widgets.timer.running]);

  // v2.6.0: Host WebRTC Co-Stream Guest Cam signaling loop
  useEffect(() => {
    if (
      guestRoute.isGuest ||
      remoteRoute.isRemote ||
      (!guestRoomOpen && !guestConnected && !activeSceneHasGuestSource)
    ) {
      return;
    }

    let cancelled = false;
    const postHostSignal = async (type: 'answer' | 'ice' | 'leave', payload: unknown) => {
      await fetch('/api/guest/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: guestRoomId,
          from: 'host',
          type,
          payload,
        }),
      });
    };

    const poll = async () => {
      if (cancelled) return;
      try {
        const resp = await fetch(
          `/api/guest/signal?roomId=${encodeURIComponent(guestRoomId)}&for=host&since=${guestPollSeqRef.current}`
        );
        if (!resp.ok || cancelled) return;
        const data = (await resp.json()) as {
          messages?: Array<{
            seq: number;
            from: 'host' | 'guest';
            type: 'offer' | 'answer' | 'ice' | 'leave';
            payload: unknown;
          }>;
        };
        const msgs = data.messages || [];
        for (const msg of msgs) {
          guestPollSeqRef.current = Math.max(guestPollSeqRef.current, msg.seq);
          if (msg.type === 'offer' && msg.payload) {
            const offerObj = msg.payload as {
              sdp?: RTCSessionDescriptionInit;
              guestName?: string;
            };
            const sdp = offerObj.sdp || (msg.payload as RTCSessionDescriptionInit);
            if (!sdp || !sdp.type) continue;
            if (offerObj.guestName) {
              setGuestLabel(offerObj.guestName.slice(0, 40));
            }
            if (guestPcRef.current) {
              try {
                guestPcRef.current.close();
              } catch {
                // ignore
              }
            }
            const pc = new RTCPeerConnection({
              iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
            });
            guestPcRef.current = pc;

            pc.ontrack = (ev) => {
              const stream = ev.streams[0] || new MediaStream([ev.track]);
              mediaEngineRef.current?.setGuestStream(stream);
              setGuestConnected(true);
              flashStatus(`Co-Stream Guest "${offerObj.guestName || 'Duo Teammate'}" joined live!`);
            };
            pc.onicecandidate = (ev) => {
              if (ev.candidate) {
                void postHostSignal('ice', ev.candidate.toJSON()).catch(() => {});
              }
            };
            pc.onconnectionstatechange = () => {
              if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
                mediaEngineRef.current?.stopGuestStream();
                setGuestConnected(false);
              }
            };

            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await postHostSignal('answer', answer);
          } else if (msg.type === 'ice' && msg.payload && guestPcRef.current) {
            await guestPcRef.current
              .addIceCandidate(new RTCIceCandidate(msg.payload as RTCIceCandidateInit))
              .catch(() => {});
          } else if (msg.type === 'leave') {
            if (guestPcRef.current) {
              try {
                guestPcRef.current.close();
              } catch {
                // ignore
              }
              guestPcRef.current = null;
            }
            mediaEngineRef.current?.stopGuestStream();
            setGuestConnected(false);
            flashStatus('Co-Stream Guest disconnected.');
          }
        }
      } catch {
        // quiet retry on next poll interval
      }
    };

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 900);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    activeSceneHasGuestSource,
    flashStatus,
    guestConnected,
    guestRoomId,
    guestRoomOpen,
    guestRoute.isGuest,
    remoteRoute.isRemote,
  ]);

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
      } else if (action === 'screenshot') {
        void handleTakeScreenshot();
      } else if (action === 'toggle_mute_mic') {
        setState((prev) => ({
          ...prev,
          audioChannels: prev.audioChannels.map((c) =>
            c.id === 'ch-mic' ? { ...c, muted: !c.muted } : c
          ),
        }));
      } else if (action === 'transition') {
        if (state.studioMode) handleTransitionToProgram();
      }
    },
    [
      handleSaveReplay,
      handleStartRecording,
      handleStopRecording,
      handleTakeScreenshot,
      handleTogglePause,
      handleTogglePrivacyShield,
      handleToggleRecord,
      handleTransitionToProgram,
      isRecording,
      replayBufferActive,
      state.studioMode,
    ]
  );

  // Auto-Freeze on Alt+Tab (Zero Private Screen Leaks) during live stream or recording
  useEffect(() => {
    const mode: AltTabPrivacyMode = state.settings.altTabPrivacyMode || 'off';
    if (mode === 'off' || (!isRecording && !isLive)) {
      if (altTabFrozen) setAltTabFrozen(false);
      if (altTabBannerLabel) setAltTabBannerLabel(null);
      if (altTabSavedSceneRef.current) {
        const restoreId = altTabSavedSceneRef.current;
        altTabSavedSceneRef.current = null;
        setState((prev) =>
          prev.scenes.some((s) => s.id === restoreId) ? { ...prev, activeSceneId: restoreId } : prev
        );
      }
      return;
    }

    const handleVisibilityOrBlur = (gameFocused: boolean) => {
      const brbScene =
        state.scenes.find((s) => /brb|right back|pause/i.test(s.name))?.id || null;
      const decision = evaluateAltTabPrivacyTransition({
        mode,
        previousGameActive: !altTabFrozen,
        currentGameActive: gameFocused,
        isRecording,
        isLive,
        activeSceneId: state.activeSceneId,
        brbSceneId: brbScene,
        savedSceneBeforeAltTab: altTabSavedSceneRef.current,
      });
      setAltTabFrozen(decision.shouldFreezeCanvas);
      setAltTabBannerLabel(decision.bannerLabel);
      altTabSavedSceneRef.current = decision.nextSavedSceneId;
      if (decision.targetSceneId && decision.targetSceneId !== state.activeSceneId) {
        setState((prev) =>
          prev.scenes.some((s) => s.id === decision.targetSceneId)
            ? { ...prev, activeSceneId: decision.targetSceneId! }
            : prev
        );
      }
    };

    const onVisibility = () => handleVisibilityOrBlur(!document.hidden);
    const onBlur = () => handleVisibilityOrBlur(false);
    const onFocus = () => handleVisibilityOrBlur(true);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [
    altTabBannerLabel,
    altTabFrozen,
    isLive,
    isRecording,
    state.activeSceneId,
    state.scenes,
    state.settings.altTabPrivacyMode,
  ]);

  const handleCompanionGameDetected = useCallback(
    (gameName: string) => {
      const resolvedProfile =
        autoApplyGameProfiles && !isRecording
          ? resolveGameProfileForTitle(gameName, gameProfiles).profile
          : null;
      const profilePatch = resolvedProfile ? profileToSettingsPatch(resolvedProfile) : null;

      setState((prev) => {
        const linkedScene =
          resolvedProfile?.linkedSceneId &&
          prev.scenes.some((s) => s.id === resolvedProfile.linkedSceneId)
            ? prev.scenes.find((s) => s.id === resolvedProfile.linkedSceneId) || null
            : null;
        const gameplayScene =
          linkedScene ||
          (prev.settings.autoSwitchGameplayScene
            ? prev.scenes.find((s) => /game|play/i.test(s.name))
            : null);
        const targetSceneId = gameplayScene ? gameplayScene.id : prev.activeSceneId;
        const shouldEnsureDisplay = prev.settings.autoCaptureOnGameLaunch !== false;
        const nextScenes = shouldEnsureDisplay
          ? prev.scenes.map((sc) => {
              if (sc.id !== targetSceneId) return sc;
              const hasDisplay = sc.sources.some((s) => s.kind === 'display');
              if (hasDisplay) {
                return {
                  ...sc,
                  sources: sc.sources.map((s) =>
                    s.kind === 'display' ? { ...s, visible: true } : s
                  ),
                };
              }
              return {
                ...sc,
                sources: [
                  {
                    id: `src-game-auto-${Date.now()}`,
                    name: `Game Capture (${gameName})`,
                    kind: 'display' as const,
                    visible: true,
                    locked: false,
                    transform: {
                      x: 0,
                      y: 0,
                      width: 1920,
                      height: 1080,
                      opacity: 1,
                      cornerRadius: 0,
                      rotation: 0,
                    },
                    filters: { ...DEFAULT_FILTERS },
                    settings: {},
                  },
                  ...sc.sources,
                ],
              };
            })
          : prev.scenes;

        const nextAutoRecord =
          profilePatch?.autoRecordOnGameLaunch ?? prev.settings.autoRecordOnGameLaunch;
        return {
          ...prev,
          scenes: nextScenes,
          activeSceneId: targetSceneId,
          settings: {
            ...prev.settings,
            ...(profilePatch || {}),
            activeGameName: gameName,
            privateHud: nextAutoRecord
              ? { ...prev.settings.privateHud, enabled: true }
              : prev.settings.privateHud,
          },
        };
      });

      const macroPluginActive = state.plugins.some(
        (p) => p.id === 'obs-advanced-scene-switcher' && p.installed && p.enabled
      );
      if (macroPluginActive) {
        const triggered = evaluateMacros(state.macros, 'on-game-detected');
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

      if (state.settings.autoRecordReplayBuffer && !replayBufferActive) {
        handleToggleReplayBuffer();
      }

      const shouldAutoCapture = state.settings.autoCaptureOnGameLaunch !== false;
      const shouldAutoRecord =
        profilePatch?.autoRecordOnGameLaunch ?? state.settings.autoRecordOnGameLaunch;

      if (shouldAutoCapture && typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop) {
        void (async () => {
          if (!isRecording && !nativeGpuCaptureRef.current.active) {
            await autoAttachDesktopGameCapture(gameName, true);
          }
          if (shouldAutoRecord && !isRecording) {
            autoStartedByGameRef.current = true;
            await startRecordingNow();
            flashStatus(
              resolvedProfile
                ? `Auto-Captured & Recording ${gameName} (${resolvedProfile.resolution} · ${resolvedProfile.fps} FPS)`
                : `Auto-Captured & Recording ${gameName}`
            );
          }
        })();
        if (shouldAutoRecord && !isRecording) {
          return;
        }
      } else if (shouldAutoRecord && !isRecording) {
        autoStartedByGameRef.current = true;
        void startRecordingNow();
        flashStatus(
          resolvedProfile
            ? `Auto-Recording ${gameName} (${resolvedProfile.resolution} · ${resolvedProfile.fps} FPS)`
            : `Auto-Recording started for ${gameName}`
        );
        return;
      }

      flashStatus(
        resolvedProfile
          ? `Auto-Capturing ${gameName} — applied ${resolvedProfile.resolution} · ${resolvedProfile.fps} FPS`
          : shouldAutoCapture
            ? `Game detected: ${gameName} — Game Capture ready`
            : `Game detected: ${gameName}`
      );
    },
    [
      autoApplyGameProfiles,
      autoAttachDesktopGameCapture,
      flashStatus,
      gameProfiles,
      handleToggleReplayBuffer,
      isRecording,
      replayBufferActive,
      startRecordingNow,
      state.macros,
      state.plugins,
      state.settings.autoCaptureOnGameLaunch,
      state.settings.autoRecordOnGameLaunch,
      state.settings.autoRecordReplayBuffer,
    ]
  );

  const handleCompanionGameExited = useCallback(
    (previousGameName: string) => {
      if (autoStartedByGameRef.current && state.settings.autoRecordStopOnGameExit && isRecording) {
        autoStartedByGameRef.current = false;
        void handleStopRecording();
        flashStatus(`${previousGameName} closed — Auto-saved recording cleanly`);
      }
    },
    [flashStatus, handleStopRecording, isRecording, state.settings.autoRecordStopOnGameExit]
  );

  const handleRecoverOpfsSession = useCallback(
    async (session: RecoverableOpfsRecording) => {
      const engine = mediaEngineRef.current;
      if (!engine) return;
      setRecoveringOpfs(session.opfsFilename);
      try {
        const recovered = await engine.recoverOpfsSession(session.opfsFilename);
        if (recovered && recovered.size > 0) {
          const url = URL.createObjectURL(recovered);
          const cleanName = session.displayName || formatRecoveredOpfsName(session.opfsFilename);
          const item: RecordingItem = {
            id: `rec-recovered-${Date.now().toString(36)}`,
            title: cleanName,
            filename: recovered.name || session.opfsFilename,
            gameName: state.settings.activeGameName || 'Recovered Session',
            createdAt: new Date(session.lastModified).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
            durationSec: Math.max(1, Math.round(recovered.size / 180_000)),
            sizeBytes: recovered.size,
            resolution: state.settings.resolution,
            fps: state.settings.fps,
            codecLabel: 'Recovered OPFS',
            mimeType: recovered.type || 'video/webm',
            kind: 'recording',
            url,
            chapters: [],
            storageMode: 'opfs',
          };
          setRecordings((prev) => [item, ...prev]);
          setRecoverableSessions((prev) =>
            prev.filter((s) => s.opfsFilename !== session.opfsFilename)
          );
          setActiveTab('recordings');
          flashStatus(`Recovered interrupted recording "${item.title}"`);
        } else {
          flashStatus('Recovery file was empty — discarded.');
          setRecoverableSessions((prev) =>
            prev.filter((s) => s.opfsFilename !== session.opfsFilename)
          );
        }
      } finally {
        setRecoveringOpfs(null);
      }
    },
    [flashStatus, state.settings.fps, state.settings.resolution]
  );

  const handleDiscardOpfsSession = useCallback(
    async (session: RecoverableOpfsRecording) => {
      await mediaEngineRef.current?.discardOpfsSession(session.opfsFilename);
      setRecoverableSessions((prev) =>
        prev.filter((s) => s.opfsFilename !== session.opfsFilename)
      );
      flashStatus('Discarded interrupted OPFS draft');
    },
    [flashStatus]
  );

  const effectiveIncomingCaptureFps =
    (liveEncoderStats.sourceFps && liveEncoderStats.sourceFps > 0
      ? liveEncoderStats.sourceFps
      : 0) ||
    liveCaptureFps ||
    mediaEngineRef.current?.getLiveCaptureFps() ||
    0;

  const hudFpsTelemetry = resolveHudFpsTelemetry({
    isRecording,
    isPaused,
    isLive,
    targetFps: state.settings.fps,
    webCodecsEncodedFps: nativeGpuCaptureRef.current.active ? 0 : liveEncoderStats.fps,
    webCodecsSourceFps: nativeGpuCaptureRef.current.active ? 0 : liveEncoderStats.sourceFps || 0,
    nativeFfmpegFps: nativeGpuCaptureRef.current.active ? liveEncoderStats.fps : 0,
    liveStreamFps: liveStats?.fps || streamConfig.fps,
    liveCaptureStreamFps: effectiveIncomingCaptureFps,
    previewCanvasFps: studioLiveFps,
    isDirectOrNativeCapture: Boolean(
      nativeGpuCaptureRef.current.active || mediaEngineRef.current?.isUsingDirectPassthrough()
    ),
    hasLiveVideoSource: displayLive || cameraLive,
    recordDurationSec,
  });

  const authoritativeHudFps = resolveAuthoritativeHudFps({
    isRecording,
    isLive,
    targetFps: state.settings.fps,
    webCodecsEncodedFps: nativeGpuCaptureRef.current.active ? 0 : liveEncoderStats.fps,
    nativeFfmpegFps: nativeGpuCaptureRef.current.active ? liveEncoderStats.fps : 0,
    liveStreamFps: liveStats?.fps || streamConfig.fps,
    liveCaptureStreamFps: effectiveIncomingCaptureFps,
    previewCanvasFps: studioLiveFps,
    isDirectOrNativeCapture: Boolean(
      nativeGpuCaptureRef.current.active || mediaEngineRef.current?.isUsingDirectPassthrough()
    ),
    hasLiveVideoSource: displayLive || cameraLive,
    recordDurationSec,
  });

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
      liveFps: authoritativeHudFps,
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
    onGameExited: handleCompanionGameExited,
    onHotkeyAction: handleCompanionHotkey,
    onNotice: flashStatus,
  });

  const resolvedOutputRes = resolveOutputResolution(state.settings);
  const resolvedFormatSpec = getFormatSpec(state.settings.format);
  const {
    liveInputRef,
    telemetryRef: hardwareTelemetryRef,
    telemetrySnap: hardwareTelemetrySnap,
    hardwareTelemetryLine,
    gamepadLabel,
  } = useLiveInputAndTelemetry({
    inputOverlay: state.settings.inputOverlay || DEFAULT_INPUT_OVERLAY_CONFIG,
    hardwareTelemetry: state.settings.hardwareTelemetry || DEFAULT_HARDWARE_TELEMETRY_CONFIG,
  });

  const diskCleanupPlan = useMemo(
    () => planDiskAutoCleanup(recordings, state.settings.diskQuota || DEFAULT_DISK_QUOTA_CONFIG),
    [recordings, state.settings.diskQuota]
  );

  const handleToggleStarRecording = useCallback((id: string) => {
    setRecordings((prev) => prev.map((r) => (r.id === id ? { ...r, starred: !r.starred } : r)));
  }, []);

  const handleRunDiskAutoCleanup = useCallback(async () => {
    const quota = state.settings.diskQuota || DEFAULT_DISK_QUOTA_CONFIG;
    const plan = planDiskAutoCleanup(recordings, quota);
    if (plan.toDeleteIds.length === 0) {
      flashStatus('Smart SSD Quota is healthy — no old unstarred recordings exceed your budget.');
      return;
    }
    const deleteSet = new Set(plan.toDeleteIds);
    const victims = recordings.filter((r) => deleteSet.has(r.id));
    const desk = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    for (const v of victims) {
      if (v.nativeFilePath && desk?.deleteRecordingFile) {
        try {
          await desk.deleteRecordingFile(v.nativeFilePath);
        } catch {
          // ignore disk unlink error
        }
      }
      if (v.url.startsWith('blob:')) URL.revokeObjectURL(v.url);
      if (v.micTrackUrl?.startsWith('blob:')) URL.revokeObjectURL(v.micTrackUrl);
      if (v.srtUrl?.startsWith('blob:')) URL.revokeObjectURL(v.srtUrl);
    }
    setRecordings((prev) => prev.filter((r) => !deleteSet.has(r.id)));
    flashStatus(
      `Smart SSD Auto-Cleanup freed ${formatBytes(plan.reclaimableBytes)} (${victims.length} old unstarred recording${victims.length === 1 ? '' : 's'}).`
    );
  }, [flashStatus, recordings, state.settings.diskQuota]);

  const handleRunMultiMacro = useCallback(
    (macro: MultiActionMacro) => {
      for (const step of macro.steps) {
        switch (step.action) {
          case 'switch-scene': {
            const target = (step.targetValue || '').trim().toLowerCase();
            const match = state.scenes.find(
              (s) => s.id === step.targetValue || s.name.toLowerCase().includes(target)
            );
            if (match) handleSelectScene(match.id);
            break;
          }
          case 'mute-mic':
            setState((prev) => ({
              ...prev,
              audioChannels: prev.audioChannels.map((c) =>
                c.id === 'ch-mic' ? { ...c, muted: true } : c
              ),
            }));
            break;
          case 'unmute-mic':
            setState((prev) => ({
              ...prev,
              audioChannels: prev.audioChannels.map((c) =>
                c.id === 'ch-mic' ? { ...c, muted: false } : c
              ),
            }));
            break;
          case 'toggle-mic':
            setState((prev) => ({
              ...prev,
              audioChannels: prev.audioChannels.map((c) =>
                c.id === 'ch-mic' ? { ...c, muted: !c.muted } : c
              ),
            }));
            break;
          case 'start-timer': {
            const mins = Math.max(1, Math.min(60, Number(step.targetValue) || 5));
            setState((prev) => ({
              ...prev,
              widgets: {
                ...prev.widgets,
                timer: {
                  ...prev.widgets.timer,
                  enabled: true,
                  durationSec: mins * 60,
                  remainingSec: mins * 60,
                  running: true,
                },
              },
            }));
            break;
          }
          case 'save-replay':
            if (replayBufferActive) handleSaveReplay();
            break;
          case 'drop-event':
            handleDropMatchEvent((step.targetValue as MatchEventKind) || 'hype');
            break;
          case 'play-sfx': {
            const pad =
              state.soundboardPads.find((p) => p.id === step.targetValue) || state.soundboardPads[0];
            if (pad) handleTriggerSoundPad(pad);
            break;
          }
          case 'trigger-alert':
            handleTriggerStreamAlert({
              kind: 'raid',
              headline: step.targetValue || macro.name.toUpperCase(),
              subtext: 'Triggered by Kexo Macro Sequencer',
              accent: macro.accent || '#E11D48',
              playSound: false,
            });
            break;
          case 'toggle-hud':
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
            break;
          case 'privacy-shield':
            handleTogglePrivacyShield();
            break;
        }
      }
      flashStatus(`Executed macro "${macro.name}" (${macro.steps.length} actions)`);
    },
    [
      flashStatus,
      handleDropMatchEvent,
      handleSaveReplay,
      handleSelectScene,
      handleTogglePrivacyShield,
      handleTriggerSoundPad,
      handleTriggerStreamAlert,
      replayBufferActive,
      state.scenes,
      state.soundboardPads,
    ]
  );

  // Global keyboard listener for Multi-Action Macros (e.g. Ctrl+Alt+1..4)
  useEffect(() => {
    const activeMacros = state.multiMacros || [];
    if (!state.settings.hotkeysEnabled || activeMacros.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      for (const macro of activeMacros) {
        if (macro.hotkey && matchesHotkey(e, macro.hotkey)) {
          e.preventDefault();
          handleRunMultiMacro(macro);
          return;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRunMultiMacro, state.multiMacros, state.settings.hotkeysEnabled]);

  const micChannelMuted = Boolean(
    state.audioChannels.find((c) => c.id === 'ch-mic')?.muted
  );

  const handleDesktopGameDetected = useCallback(
    (payload: DetectedGamePayload) => {
      const prevGame = lastDesktopDetectedGameRef.current;
      const nextGame = payload.detectedGame || null;
      lastDesktopDetectedGameRef.current = nextGame;

      if (nextGame && nextGame !== prevGame) {
        if (state.settings.autoDetectGame) {
          handleCompanionGameDetected(nextGame);
        } else if (state.settings.autoCaptureOnGameLaunch !== false && !isRecording) {
          void autoAttachDesktopGameCapture(nextGame, true);
        }
        if (capturePickerOpen) {
          void loadDesktopCaptureSources();
        }
      } else if (!nextGame && prevGame) {
        handleCompanionGameExited(prevGame);
        if (capturePickerOpen) {
          void loadDesktopCaptureSources();
        }
      }
    },
    [
      autoAttachDesktopGameCapture,
      capturePickerOpen,
      handleCompanionGameDetected,
      handleCompanionGameExited,
      isRecording,
      loadDesktopCaptureSources,
      state.settings.autoCaptureOnGameLaunch,
      state.settings.autoDetectGame,
    ]
  );

  const remainingDiskTimeForHud = useMemo(() => {
    const mbPerMin = Math.max(1, (state.settings.videoBitrateKbps * 60) / 8000);
    return computeRemainingRecordingTimeLabel(availableStorageBytes, mbPerMin);
  }, [availableStorageBytes, state.settings.videoBitrateKbps]);

  const { detectedDesktopGame } = useNativeDesktopBridge({
    syncState: {
      isRecording,
      isPaused,
      isLive,
      recordDurationSec,
      liveFps: hudFpsTelemetry.displayFps,
      gameFps: hudFpsTelemetry.gameFps,
      recFps: hudFpsTelemetry.recFps,
      frameTimeMs: hudFpsTelemetry.frameTimeMs,
      fpsIsLiveMeasured: hudFpsTelemetry.isLiveMeasured,
      fpsBadgeLabel: hudFpsTelemetry.badgeLabel,
      droppedFrames: liveEncoderStats.droppedFrames,
      remainingDiskTimeLabel: remainingDiskTimeForHud || '',
      targetFps: state.settings.fps,
      gameName: lastDesktopDetectedGameRef.current || state.settings.activeGameName,
      hudEnabled: state.settings.privateHud.enabled,
      hudCorner: state.settings.privateHud.corner,
      hudOpacity: state.settings.privateHud.opacity,
      hudShowFps: state.settings.privateHud.showFps,
      hudShowTimer: state.settings.privateHud.showTimer,
      hudShowGameName: state.settings.privateHud.showGameName,
      resolutionLabel: `${resolvedOutputRes.width}×${resolvedOutputRes.height}`,
      bitrateKbps: state.settings.videoBitrateKbps,
      codecLabel: resolvedFormatSpec.codecLabel,
      micMuted: micChannelMuted,
      privacyShieldActive,
      hotkeyStart: state.settings.hotkeys.startRecord,
      hotkeyPause: state.settings.hotkeys.pauseResume,
      hotkeyStop: state.settings.hotkeys.stopRecord,
      hudShowInGameChat: state.settings.privateHud.showInGameChat !== false,
      inGameChatLines,
      healthWarning: healthWarning || '',
      hardwareTelemetryLine:
        state.settings.hardwareTelemetry?.enabled && state.settings.hardwareTelemetry.showInPrivateHud
          ? hardwareTelemetryLine
          : '',
    },
    hotkeysEnabled: state.settings.hotkeysEnabled,
    hotkeys: state.settings.hotkeys,
    onHotkeyAction: handleCompanionHotkey,
    onGameDetected: handleDesktopGameDetected,
    onCrashRecovery: (info) => {
      const savedCount = info.savedFiles.length;
      if (savedCount > 0) {
        const totalMb = (
          info.savedFiles.reduce((acc, f) => acc + (f.totalBytes || 0), 0) /
          (1024 * 1024)
        ).toFixed(1);
        flashStatus(
          `Recovered from ${info.reason} — safely flushed ${savedCount} recording file${savedCount === 1 ? '' : 's'} (${totalMb} MB) to disk.`
        );
      } else {
        flashStatus(`Kexo recovered cleanly from a graphics reset (${info.reason}).`);
      }
    },
  });

  const { isFloatingHudOpen, toggleFloatingHud } = useFloatingHud({
    isRecording,
    isPaused,
    isLive,
    recordDurationSec,
    recordedBytes,
    liveFps: authoritativeHudFps,
    gameName: detectedDesktopGame?.detectedGame || state.settings.activeGameName,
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
    githubReleaseRepo: state.settings.githubReleaseRepo,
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

      // Soundboard Shift+1..Shift+9 hotkeys
      if (!isTextField && target?.tagName !== 'SELECT') {
        const matchedPad = matchSoundboardHotkey(e, state.soundboardPads);
        if (matchedPad) {
          e.preventDefault();
          handleTriggerSoundPad(matchedPad);
          return;
        }
        // Alt+W / Alt+K / Alt+D quick stream counter hotkeys
        if (e.altKey && !e.ctrlKey && !e.metaKey) {
          const lower = e.key.toLowerCase();
          if (lower === 'w') {
            e.preventDefault();
            incrementCounterStat('wins');
            return;
          }
          if (lower === 'k') {
            e.preventDefault();
            incrementCounterStat('kills');
            return;
          }
          if (lower === 'd') {
            e.preventDefault();
            incrementCounterStat('deaths');
            return;
          }
        }
      }

      // Number keys 1-9 switch scenes instantly (only without modifiers & outside inputs)
      if (
        !isTextField &&
        target?.tagName !== 'SELECT' &&
        !e.shiftKey &&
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
    handleTriggerSoundPad,
    incrementCounterStat,
    isRecording,
    replayBufferActive,
    state.scenes,
    state.settings.hotkeys,
    state.settings.hotkeysEnabled,
    state.soundboardPads,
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

  // Dedicated Mobile Phone / Tablet Stream Deck mode when opened with ?remote=1
  if (remoteRoute.isRemote) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#070709]" />}>
        <MobileRemoteDeckView
          sessionId={remoteRoute.sessionId}
          targetUid={remoteRoute.uid}
          authUser={authUser}
          onExitRemote={() => {
            if (typeof window !== 'undefined') {
              window.history.replaceState({}, '', '/');
            }
            setRemoteRoute({ isRemote: false, sessionId: remoteSessionId, uid: null });
          }}
        />
      </Suspense>
    );
  }

  if (guestRoute.isGuest) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#070709]" />}>
        <GuestJoinView
          roomId={guestRoute.roomId}
          onExitGuest={() => {
            if (typeof window !== 'undefined') {
              window.history.replaceState({}, '', '/');
            }
            setGuestRoute({ isGuest: false, roomId: guestRoomId });
          }}
        />
      </Suspense>
    );
  }

  if (showPromo) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#070709]" />}>
        <PromoLandingPage
          onLaunchStudio={() => {
            if (typeof window !== 'undefined') {
              window.history.replaceState({}, '', '/?studio=1');
            }
            setShowPromo(false);
          }}
          onOpenInstallerModal={() => setInstallerOpen(true)}
        />
        {installerOpen && (
          <DesktopInstallerModal
            open={installerOpen}
            onClose={() => setInstallerOpen(false)}
            initialGithubRepo={state.settings.githubReleaseRepo}
            defaultVerticalMonitor={
              typeof window !== 'undefined'
                ? window.innerHeight > window.innerWidth || state.settings.studioLayout === 'vertical'
                : true
            }
            onNotice={flashStatus}
          />
        )}
      </Suspense>
    );
  }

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
        onOpenPresetsSubTab={(subTab, focusCustom) => {
          setPresetsSubTab(subTab);
          if (focusCustom) {
            setFocusCustomBuilderToken((t) => t + 1);
          }
          setActiveTab('presets');
        }}
        onOpenSettingsCategory={(category) => {
          setSettingsCategory(category);
          setActiveTab('settings');
        }}
        onOpenRemoteDeck={() => setRemoteDeckOpen(true)}
        onOpenGuestRoom={() => setGuestRoomOpen(true)}
        onOpenAutoConfig={() => setAutoConfigOpen(true)}
        onOpenRecordingSetup={() => setRecordingSetupOpen(true)}
        onOpenGameProfiles={() => setGameProfilesOpen(true)}
        isRecording={isRecording}
        isStartingRecord={isStartingRecord}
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
        authUserEmail={authUser?.email || null}
        authUserName={authUser?.displayName || null}
        cloudSyncBusy={cloudSyncBusy}
        lastCloudSyncLabel={lastCloudSyncLabel}
        onSignInGoogle={() => {
          void handleSignInGoogle();
        }}
        onSaveCloudBackup={() => {
          void handleSaveCloudBackup();
        }}
        onToggleRecord={handleToggleRecord}
        onOpenInstaller={() => setInstallerOpen(true)}
        onOpenUpdater={() => setUpdaterOpen(true)}
        onGoHome={() => {
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, '', '/');
          }
          setShowPromo(true);
        }}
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
              onClick={() => {
                if (updater.hasNativeUpdate) {
                  setUpdaterOpen(true);
                } else if (updater.hasWebUpdate) {
                  void updater.applyWebUpdate();
                } else {
                  setUpdaterOpen(true);
                }
              }}
              className="px-2.5 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#09090B] font-semibold transition-colors"
            >
              {updater.hasNativeUpdate
                ? 'Download & Install'
                : updater.hasWebUpdate
                  ? 'Update Now'
                  : 'View Update'}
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

      {recoverableSessions.length > 0 && (
        <div
          data-testid="crash-recovery-banner"
          className="px-4 py-2 bg-[#1A1410] border-b border-amber-500/35 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="text-[#FEF3C7] font-medium truncate">
              Interrupted recording found ({recoverableSessions[0].displayName} ·{' '}
              {(recoverableSessions[0].sizeBytes / (1024 * 1024)).toFixed(1)} MB) — recover safely?
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={recoveringOpfs === recoverableSessions[0].opfsFilename}
              onClick={() => {
                void handleRecoverOpfsSession(recoverableSessions[0]);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-[#09090B] font-semibold transition-colors disabled:opacity-60"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>
                {recoveringOpfs === recoverableSessions[0].opfsFilename
                  ? 'Recovering…'
                  : 'Recover & Save'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                void handleDiscardOpfsSession(recoverableSessions[0]);
              }}
              className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[#D4D4D8] transition-colors"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          data-testid="global-status-toast"
          className="fixed bottom-4 right-4 z-50 max-w-md px-3.5 py-2 rounded-xl bg-[#111116]/95 border border-white/15 text-xs font-medium text-[#FAFAFA] shadow-2xl backdrop-blur-md pointer-events-none flex items-center gap-2"
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isRecording ? 'bg-[#E11D48] animate-pulse' : 'bg-emerald-400'
            }`}
            aria-hidden="true"
          />
          <span className="truncate">{statusMessage}</span>
        </div>
      )}

      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center bg-[#070709] text-xs text-[#71717A]">
            Loading workspace…
          </div>
        }
      >
      <div className={activeTab === 'studio' ? 'flex-1 flex min-h-0' : 'hidden'}>
        <StudioView
          state={state}
          mediaEngine={mediaEngineRef.current}
          programCanvasRef={programCanvasRef}
          isVisible={activeTab === 'studio'}
          isRecording={isRecording}
          isNativeGpuRecording={isRecording && nativeGpuCaptureRef.current.active}
          authoritativeHudFps={hudFpsTelemetry.displayFps}
          hudFpsTelemetry={hudFpsTelemetry}
          onLock16x9Resolution={() => {
            const info = analyze16x9Compliance(resolvedOutputRes.width, resolvedOutputRes.height);
            const target = info.nearest16x9;
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                resolution: target.resolutionId,
                customWidth: target.width,
                customHeight: target.height,
              },
            }));
            flashStatus(`Locked output to ${target.label} (16:9 Widescreen)`);
          }}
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
          onToggleDisablePreview={() => {
            setState((prev) => {
              const next = !prev.settings.disablePreviewMode;
              flashStatus(
                next
                  ? 'Preview Disabled — 0% GPU compositor overhead (OBS Performance Mode)'
                  : 'Live Preview re-enabled'
              );
              return {
                ...prev,
                settings: { ...prev.settings, disablePreviewMode: next },
              };
            });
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
              if (extra?.cameraSlot && kind === 'camera') src.settings.cameraSlot = extra.cameraSlot;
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
          inGameChatLines={inGameChatLines}
          healthWarning={healthWarning}
          onToggleInGameChatHud={() => {
            setState((prev) => {
              const next = prev.settings.privateHud.showInGameChat === false;
              flashStatus(
                next
                  ? 'In-Game Chat HUD ON — live chat mirrored to transparent overlay'
                  : 'In-Game Chat HUD OFF'
              );
              return {
                ...prev,
                settings: {
                  ...prev.settings,
                  privateHud: {
                    ...prev.settings.privateHud,
                    showInGameChat: next,
                  },
                },
              };
            });
          }}
          onUnifiedChatChange={setUnifiedChatMessages}
          privacyShieldActive={privacyShieldActive}
          altTabFrozen={altTabFrozen}
          altTabBannerLabel={altTabBannerLabel}
          onTogglePrivacyShield={handleTogglePrivacyShield}
          preRollRemainingSec={preRollRemainingSec}
          isLive={isLive}
          onStartBroadcast={handleStartBroadcast}
          onStopBroadcast={handleStopBroadcast}
          onOpenManageBroadcast={() => setActiveTab('live')}
          onOpenSettings={() => setActiveTab('settings')}
          companionConnected={companionConnected}
          isFloatingHudOpen={isFloatingHudOpen}
          modalOpen={
            installerOpen ||
            updaterOpen ||
            remoteDeckOpen ||
            guestRoomOpen ||
            capturePickerOpen ||
            recordingSetupOpen ||
            gameProfilesOpen ||
            autoConfigOpen ||
            soundCheckOpen ||
            sessionSummaryOpen ||
            commandPaletteOpen
          }
          onOpenRecordingSetup={() => setRecordingSetupOpen(true)}
          onOpenGameProfiles={() => setGameProfilesOpen(true)}
          onOpenAutoConfig={() => setAutoConfigOpen(true)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onChangeExperienceMode={(mode) => {
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, studioExperienceMode: mode },
            }));
            flashStatus(
              mode === 'simple'
                ? 'Simple Mode active — effortless 16:9 canvas, visual scenes & auto-tuned controls'
                : 'Pro Studio active — full multi-track mixer, scenes/sources dock & telemetry unlocked'
            );
          }}
          onOpenSoundCheck={() => setSoundCheckOpen(true)}
          onReTuneAutoPilot={() => {
            void handleRunSilentAutoPilot(true);
          }}
          onToggleAutoProtectFps={() => {
            const next = state.settings.autoProtectFps === false;
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, autoProtectFps: next },
            }));
            flashStatus(
              next
                ? 'Auto-Protect Game FPS ON — automatically keeps gameplay smooth if GPU load spikes'
                : 'Auto-Protect Game FPS OFF'
            );
          }}
          onChangeVocalPreset={(preset) => {
            const resolved = resolveVocalChainConfig(preset);
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                vocalChain: resolved,
              },
            }));
            flashStatus(`Vocal Chain DSP set to ${preset.toUpperCase()}`);
          }}
          hasLastSessionReport={Boolean(lastSessionReport)}
          onOpenLastSessionReport={() => setSessionSummaryOpen(true)}
          diskTargetInfo={diskTargetInfo}
          diskTelemetry={diskTelemetry}
          diskSpaceHealth={diskSpaceHealth}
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
          onOpenCaptureSourcePicker={
            typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop
              ? handleOpenManualCapturePicker
              : undefined
          }
          onToggleAutoCaptureOnGame={() => {
            setState((prev) => {
              const next = prev.settings.autoCaptureOnGameLaunch === false;
              flashStatus(
                next
                  ? 'Auto Game Capture ON — Kexo attaches automatically when a game launches'
                  : 'Auto Game Capture OFF — click Capture Game manually'
              );
              return {
                ...prev,
                settings: { ...prev.settings, autoCaptureOnGameLaunch: next },
              };
            });
          }}
          onToggleAutoRecordOnGame={() => {
            setState((prev) => {
              const next = !prev.settings.autoRecordOnGameLaunch;
              flashStatus(
                next
                  ? 'Auto-Record on Game Launch ON'
                  : 'Auto-Record on Game Launch OFF'
              );
              return {
                ...prev,
                settings: { ...prev.settings, autoRecordOnGameLaunch: next },
              };
            });
          }}
          onToggleDualCanvasVertical={() => {
            setState((prev) => {
              const next = !prev.settings.dualCanvasVerticalEnabled;
              flashStatus(
                next
                  ? 'Dual-Canvas (16:9 + 9:16) ON — next recording saves both widescreen & vertical Short'
                  : 'Dual-Canvas (16:9 + 9:16) OFF'
              );
              return {
                ...prev,
                settings: { ...prev.settings, dualCanvasVerticalEnabled: next },
              };
            });
          }}
          onToggleAudioSpikeAutoHighlight={() => {
            setState((prev) => {
              const next = !prev.settings.autoHighlightOnAudioSpike;
              flashStatus(
                next
                  ? 'Audio-Spike Auto-Highlights ON — loud mic moments auto-mark chapters'
                  : 'Audio-Spike Auto-Highlights OFF'
              );
              return {
                ...prev,
                settings: { ...prev.settings, autoHighlightOnAudioSpike: next },
              };
            });
          }}
          activeAlert={activeAlert}
          instantReplayFeed={instantReplayFeed}
          instantReplaySlowMo={instantReplaySlowMo}
          onToggleInstantReplaySlowMo={handleToggleInstantReplaySlowMo}
          onTriggerInstantReplay={handleTriggerInstantReplay}
          onStopInstantReplay={handleStopInstantReplay}
          onTriggerSoundPad={handleTriggerSoundPad}
          onUpdateSoundPadVolume={handleUpdateSoundPadVolume}
          onAddCustomSoundPad={handleAddCustomSoundPad}
          onDeleteCustomSoundPad={handleDeleteCustomSoundPad}
          onTriggerStreamAlert={handleTriggerStreamAlert}
          onAudioSpikeDetected={handleAudioSpikeDetected}
          onLiveFpsChange={setStudioLiveFps}
          liveCaptionText={liveCaptionText}
          speechListening={speechListening}
          speechSupported={speechSupported}
          recordedCuesCount={recordedCuesCount}
          onUpdateCaptions={handleUpdateCaptions}
          onSendManualCaption={handleSendManualCaption}
          onClearCaption={handleClearCaption}
          onUpdateWidgets={handleUpdateWidgets}
          onOpenRemoteDeck={() => setRemoteDeckOpen(true)}
          secondaryCameraLive={secondaryCameraLive}
          onToggleSecondaryCamera={handleToggleSecondaryCamera}
          guestConnected={guestConnected}
          onOpenGuestRoom={() => setGuestRoomOpen(true)}
          multiMacros={state.multiMacros || DEFAULT_MULTI_MACROS}
          taggedEventsCount={taggedEventsCount}
          liveInputRef={liveInputRef}
          hardwareTelemetryRef={hardwareTelemetryRef}
          hardwareTelemetrySnap={hardwareTelemetrySnap}
          gamepadLabel={gamepadLabel}
          onRunMultiMacro={handleRunMultiMacro}
          onAddMultiMacro={(macro: MultiActionMacro) => {
            setState((prev) => ({
              ...prev,
              multiMacros: [...(prev.multiMacros || DEFAULT_MULTI_MACROS), macro],
            }));
            flashStatus(`Created multi-action macro "${macro.name}" (${macro.hotkey})`);
          }}
          onDeleteMultiMacro={(id: string) => {
            setState((prev) => ({
              ...prev,
              multiMacros: (prev.multiMacros || DEFAULT_MULTI_MACROS).filter((m) => m.id !== id),
            }));
            flashStatus('Removed custom macro');
          }}
          onDropMatchEvent={handleDropMatchEvent}
          onUpdateInputOverlay={(patch: Partial<InputOverlayConfig>) => {
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                inputOverlay: {
                  ...(prev.settings.inputOverlay || DEFAULT_INPUT_OVERLAY_CONFIG),
                  ...patch,
                },
              },
            }));
          }}
          onUpdateHardwareTelemetry={(patch: Partial<HardwareTelemetryConfig>) => {
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                hardwareTelemetry: {
                  ...(prev.settings.hardwareTelemetry || DEFAULT_HARDWARE_TELEMETRY_CONFIG),
                  ...patch,
                },
              },
            }));
          }}
        />
      </div>

      {activeTab === 'live' && (
        <LiveStreamView
          config={streamConfig}
          settings={state.settings}
          isLive={isLive}
          liveDurationSec={liveDurationSec}
          liveStats={liveStats}
          reconnectStatus={streamReconnectStatus}
          congestionReport={streamCongestion}
          privacyShieldActive={privacyShieldActive}
          onUpdateConfig={(patch) => setStreamConfig((prev) => ({ ...prev, ...patch }))}
          onUpdateStreamMeta={(patch) => {
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, ...patch },
            }));
          }}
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
            setState((prev) => {
              const synced = syncCodecSettingsPatch(prev.settings, patch);
              return {
                ...prev,
                settings: { ...prev.settings, ...synced },
              };
            });
          }}
          onSaveCustomPreset={(presetOrName: string | RecordingPreset, tagline?: string) => {
            const created =
              typeof presetOrName === 'string'
                ? createCustomPreset(presetOrName, tagline || 'Custom recording profile', state.settings)
                : presetOrName;
            setState((prev) => ({
              ...prev,
              customPresets: [created, ...prev.customPresets.filter((p) => p.id !== created.id)],
              settings: applyRecordingPreset(prev.settings, created),
            }));
            flashStatus(`Saved & applied custom preset "${created.name}"`);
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
          initialSubTab={presetsSubTab}
          focusCustomBuilderToken={focusCustomBuilderToken}
          onGoToStudio={() => setActiveTab('studio')}
          onOpenAutoConfig={() => setAutoConfigOpen(true)}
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
          streamMeta={{
            streamTitle: state.settings.streamTitle,
            streamCategory: state.settings.streamCategory,
            streamTags: state.settings.streamTags,
            tickerItems: state.widgets.ticker.items,
          }}
          diskQuota={state.settings.diskQuota || DEFAULT_DISK_QUOTA_CONFIG}
          onRename={(id, title) =>
            setRecordings((prev) => prev.map((r) => (r.id === id ? { ...r, title } : r)))
          }
          onToggleStar={handleToggleStarRecording}
          onRunDiskCleanup={() => {
            void handleRunDiskAutoCleanup();
          }}
          onDelete={(id) => {
            setRecordings((prev) => {
              const found = prev.find((r) => r.id === id);
              if (found && found.url.startsWith('blob:')) {
                URL.revokeObjectURL(found.url);
              }
              if (found?.micTrackUrl && found.micTrackUrl.startsWith('blob:')) {
                URL.revokeObjectURL(found.micTrackUrl);
              }
              if (found?.srtUrl && found.srtUrl.startsWith('blob:')) {
                URL.revokeObjectURL(found.srtUrl);
              }
              return prev.filter((r) => r.id !== id);
            });
          }}
          onAddExportedClip={(clip) => {
            setRecordings((prev) => [clip, ...prev]);
          }}
          onShareToSquad={handleShareClipToSquad}
          sharingClipId={sharingClipId}
          onBackToStudio={() => setActiveTab('studio')}
          onNotice={flashStatus}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsView
          settings={state.settings}
          formatStatuses={formatStatuses}
          availableStorageBytes={availableStorageBytes}
          diskTargetInfo={diskTargetInfo}
          initialCategory={settingsCategory}
          authUserEmail={authUser?.email || null}
          authUserName={authUser?.displayName || null}
          autoCloudSync={autoCloudSync}
          cloudSyncBusy={cloudSyncBusy}
          lastCloudSyncLabel={lastCloudSyncLabel}
          sessionHealth={sessionHealth}
          diskCleanupPlan={diskCleanupPlan}
          onRunDiskCleanup={() => {
            void handleRunDiskAutoCleanup();
          }}
          onNotice={flashStatus}
          onApplyAutoTune={(patch: Partial<StudioSettings>) => {
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, ...patch },
            }));
            flashStatus('Applied Encoding Health Auto-Tune for next match');
          }}
          onToggleAutoCloudSync={handleToggleAutoCloudSync}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onSaveCloudBackup={handleSaveCloudBackup}
          onRestoreCloudBackup={handleRestoreCloudBackup}
          onExportLocalBackup={handleExportLocalBackup}
          onImportLocalBackup={handleImportLocalBackup}
          onPickDiskDirectory={() => {
            void handlePickDiskDirectory();
          }}
          onPickDiskFile={() => {
            void handlePickDiskFile();
          }}
          onClearDiskTarget={handleClearDiskTarget}
          onUpdateSettings={(patch: Partial<StudioSettings>) =>
            setState((prev) => {
              const synced = syncCodecSettingsPatch(prev.settings, patch);
              return {
                ...prev,
                settings: { ...prev.settings, ...synced },
              };
            })
          }
          onApply2k60HevcProfile={() => {
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                resolution: '2560x1440',
                fps: 60,
                format: 'hevc-mp4',
                nativeGpuCaptureCodec: 'hevc-8bit',
                recordingContainerMode: 'hybrid-mp4',
                recordingCaptureMode: 'native-gpu-ffmpeg',
                nativeGpuDirectCapture: true,
                rateControl: 'CQP',
                cqLevel: 20,
                videoBitrateKbps: 28000,
                activePresetId: 'custom',
              },
            }));
            setStreamConfig((prev) => ({
              ...prev,
              resolution: '2560x1440',
              fps: 60,
              streamVideoCodec: 'hevc',
              bitrateKbps: Math.max(14000, Math.min(24000, prev.bitrateKbps >= 14000 ? prev.bitrateKbps : 18000)),
              useNativeGpuStream: true,
            }));
            flashStatus('Locked Recording & Live Stream to 2K 60 FPS · H.265 / HEVC (.mp4)');
          }}
          onOpenAutoConfig={() => setAutoConfigOpen(true)}
          onResetStudio={() => {
            setState(INITIAL_STUDIO_STATE);
            window.localStorage.removeItem(STORAGE_KEY);
            flashStatus('Kexo reset to defaults');
          }}
        />
      )}

      {remoteDeckOpen && (
      <RemoteDeckModal
        open={remoteDeckOpen}
        sessionId={remoteSessionId}
        userUid={authUser?.uid || null}
        cloudSynced={Boolean(authUser)}
        connectedPhones={connectedRemotePhones}
        onRegenerateSession={() => {
          const nextId = generateRemoteSessionId();
          setRemoteSessionId(nextId);
          setConnectedRemotePhones(0);
          flashStatus(`Generated new Remote Deck session ${nextId}`);
        }}
        onOpenInlinePreview={() => {
          setRemoteDeckOpen(false);
          if (typeof window !== 'undefined') {
            const url = `/?remote=1&session=${encodeURIComponent(remoteSessionId)}${
              authUser?.uid ? `&uid=${encodeURIComponent(authUser.uid)}` : ''
            }`;
            window.history.replaceState({}, '', url);
          }
          setRemoteRoute({
            isRemote: true,
            sessionId: remoteSessionId,
            uid: authUser?.uid || null,
          });
        }}
        onClose={() => setRemoteDeckOpen(false)}
      />
      )}

      {guestRoomOpen && (
      <GuestRoomModal
        open={guestRoomOpen}
        roomId={guestRoomId}
        guestConnected={guestConnected}
        guestLabel={guestLabel}
        hasGuestLayerInScene={activeSceneHasGuestSource}
        onClose={() => setGuestRoomOpen(false)}
        onRegenerateRoom={() => {
          void handleDisconnectGuest();
          const nextRoom = generateGuestRoomId();
          guestPollSeqRef.current = 0;
          setGuestRoomId(nextRoom);
          flashStatus(`Created fresh Co-Stream Guest Room ${nextRoom}`);
        }}
        onAddGuestLayer={handleAddGuestLayer}
        onDisconnectGuest={() => {
          void handleDisconnectGuest();
        }}
        onOpenGuestPreview={(url) => {
          setGuestRoomOpen(false);
          if (typeof window !== 'undefined') {
            try {
              const parsed = new URL(url);
              window.history.replaceState({}, '', `${parsed.pathname}${parsed.search}`);
            } catch {
              window.history.replaceState({}, '', `/?guest=1&room=${encodeURIComponent(guestRoomId)}`);
            }
          }
          setGuestRoute({ isGuest: true, roomId: guestRoomId });
        }}
      />
      )}

      {recordingSetupOpen && (
      <RecordingSetupModal
        isOpen={recordingSetupOpen}
        onClose={() => setRecordingSetupOpen(false)}
        settings={state.settings}
        mediaEngine={mediaEngineRef.current!}
        diskTargetInfo={diskTargetInfo}
        displayLive={displayLive}
        micLive={micLive}
        isRecording={isRecording}
        activeCaptureLabel={activeCaptureLabel}
        onUpdateSettings={(patch) => {
          setState((prev) => {
            const synced = syncCodecSettingsPatch(prev.settings, patch);
            return {
              ...prev,
              settings: { ...prev.settings, ...synced },
            };
          });
        }}
        onOpenCaptureSourcePicker={() => {
          const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
          if (desktopApi?.isNativeDesktop && typeof desktopApi.getCaptureSources === 'function') {
            setCapturePickerOpen(true);
            void loadDesktopCaptureSources();
          } else {
            void handleToggleDisplayCapture();
          }
        }}
        onPickDiskDirectory={() => {
          void handlePickDiskDirectory();
        }}
        onOpenDiskFolder={() => {
          const dir =
            mediaEngineRef.current?.getNativeDiskDirectoryPath() ||
            state.settings.recordingFolderPath;
          void window.kexoDesktop?.openRecordingsFolder?.(dir).catch(() => {});
        }}
        onToggleSystemAudio={(enabled) => {
          setState((prev) => ({
            ...prev,
            settings: { ...prev.settings, recordSystemAudio: enabled },
            audioChannels: prev.audioChannels.map((ch) =>
              ch.id === 'ch-desktop' ? { ...ch, muted: !enabled } : ch
            ),
          }));
          flashStatus(enabled ? 'Game & Desktop audio recording ON' : 'Game & Desktop audio muted');
        }}
        onToggleMicAudio={(enabled, deviceId) => {
          const engine = mediaEngineRef.current;
          if (!engine) return;
          if (!enabled) {
            engine.stopMicCapture();
            setMicLive(false);
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, recordMicAudio: false },
            }));
            flashStatus('Microphone recording OFF');
            return;
          }
          const micCh = state.audioChannels.find((c) => c.id === 'ch-mic');
          void engine.startMicCapture(micCh, deviceId || state.settings.selectedMicDeviceId).then((r) => {
            if (r.ok) {
              setMicLive(true);
              setState((prev) => ({
                ...prev,
                settings: { ...prev.settings, recordMicAudio: true },
                audioChannels: prev.audioChannels.map((ch) =>
                  ch.id === 'ch-mic' ? { ...ch, muted: false } : ch
                ),
              }));
              flashStatus(`Microphone recording ON: ${r.label}`);
            } else {
              flashStatus(r.error || 'Unable to connect microphone');
            }
          });
        }}
        onSelectMicDevice={(deviceId) => {
          setState((prev) => ({
            ...prev,
            settings: { ...prev.settings, selectedMicDeviceId: deviceId },
          }));
          if (micLive && mediaEngineRef.current) {
            const micCh = state.audioChannels.find((c) => c.id === 'ch-mic');
            void mediaEngineRef.current.startMicCapture(micCh, deviceId || undefined).then((r) => {
              if (r.ok) flashStatus(`Switched microphone to: ${r.label}`);
            });
          }
        }}
        onOpenAutoConfig={() => setAutoConfigOpen(true)}
      />
      )}

      {autoConfigOpen && (
      <AutoConfigWizardModal
        isOpen={autoConfigOpen}
        onClose={() => setAutoConfigOpen(false)}
        diskFolderPath={
          mediaEngineRef.current?.getNativeDiskDirectoryPath() ||
          state.settings.recordingFolderPath ||
          null
        }
        onApplyRecommendation={(settingsPatch, streamPatch, summaryLabel) => {
          setState((prev) => {
            const synced = syncCodecSettingsPatch(prev.settings, settingsPatch);
            return {
              ...prev,
              settings: { ...prev.settings, ...synced },
            };
          });
          setStreamConfig((prev) => ({
            ...prev,
            ...streamPatch,
          }));
          flashStatus(`Auto-Config applied: ${summaryLabel}`);
        }}
      />
      )}

      {soundCheckOpen && (
      <SoundCheckModal
        open={soundCheckOpen}
        onClose={() => setSoundCheckOpen(false)}
        mediaEngine={mediaEngineRef.current!}
        channels={state.audioChannels}
        micLive={micLive}
        onEnsureMicConnected={async () => {
          const engine = mediaEngineRef.current;
          if (!engine) return false;
          const micCh = state.audioChannels.find((c) => c.id === 'ch-mic');
          const res = await engine.startMicCapture(micCh, state.settings.selectedMicDeviceId || undefined);
          if (res.ok) {
            setMicLive(true);
            setState((prev) => ({
              ...prev,
              settings: { ...prev.settings, recordMicAudio: true },
            }));
            return true;
          }
          return false;
        }}
        onApplyCalibration={(cal) => {
          setState((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              audioDuckingEnabled: true,
              audioDuckingAmountDb: cal.duckingAmountDb,
              micNoiseGateEnabled: true,
              micNoiseGateThresholdDb: cal.recommendedGateThresholdDb,
              vocalChain: resolveVocalChainConfig('broadcast'),
              recordSystemAudio: true,
            },
            audioChannels: prev.audioChannels.map((ch) => {
              if (ch.id === 'ch-mic') {
                return {
                  ...ch,
                  volumeDb: cal.recommendedMicDb,
                  muted: false,
                  filters: {
                    ...ch.filters,
                    noiseSuppression: true,
                    compressor: true,
                  },
                };
              }
              if (ch.id === 'ch-desktop') {
                return {
                  ...ch,
                  volumeDb: cal.recommendedGameDb,
                  muted: false,
                };
              }
              return ch;
            }),
          }));
          flashStatus(cal.plainResultSummary);
        }}
      />
      )}

      {sessionSummaryOpen && lastSessionReport && (
      <SessionSummaryModal
        report={lastSessionReport}
        onClose={() => setSessionSummaryOpen(false)}
        onOpenRecordings={() => setActiveTab('recordings')}
        onApplySuggestion={(actionId: SessionDebriefAction['id']) => {
          if (actionId === 'switch-direct-game') {
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                recordingCaptureMode: 'direct-game',
                nativeGpuDirectCapture: false,
              },
            }));
            flashStatus('Switched to Direct Game Capture for locked FPS');
          } else if (actionId === 'enable-low-overhead') {
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                lowOverheadPreviewWhileRecording: true,
              },
            }));
            flashStatus('Enabled Auto-Pause Studio Preview during recording');
          } else if (actionId === 'enable-safe-nvenc') {
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                nvencProfile: 'safe-gaming',
                lowOverheadPreviewWhileRecording: true,
                autoPausePreviewWhileGaming: true,
              },
            }));
            flashStatus('Switched to Zero-Overload Safe Gaming encoder profile (full CQP clarity)');
          }
        }}
      />
      )}

      {gameProfilesOpen && (
      <GameProfilesModal
        isOpen={gameProfilesOpen}
        onClose={() => setGameProfilesOpen(false)}
        profiles={gameProfiles}
        activeGameName={state.settings.activeGameName}
        autoApplyProfiles={autoApplyGameProfiles}
        scenes={state.scenes}
        isRecording={isRecording}
        onToggleAutoApply={(enabled) => {
          setAutoApplyGameProfiles(enabled);
          try {
            window.localStorage.setItem('kexo_auto_apply_game_profiles_v2', String(enabled));
          } catch {
            // ignore
          }
          flashStatus(
            enabled
              ? 'Auto-Apply Per-Game Profiles enabled'
              : 'Auto-Apply Per-Game Profiles paused'
          );
        }}
        onSaveProfile={(profile) => {
          setGameProfiles((prev) => {
            const next = upsertGameProfile(prev, profile);
            saveGameProfiles(next);
            return next;
          });
        }}
        onDeleteProfile={(id) => {
          setGameProfiles((prev) => {
            const next = deleteGameProfile(prev, id);
            saveGameProfiles(next);
            return next;
          });
        }}
        onApplyProfile={(profile) => {
          const patch = profileToSettingsPatch(profile);
          setState((prev) => ({
            ...prev,
            activeSceneId:
              profile.linkedSceneId && prev.scenes.some((s) => s.id === profile.linkedSceneId)
                ? profile.linkedSceneId
                : prev.activeSceneId,
            settings: {
              ...prev.settings,
              ...patch,
            },
            audioChannels: prev.audioChannels.map((ch) =>
              ch.id === 'ch-desktop' ? { ...ch, muted: !profile.recordSystemAudio } : ch
            ),
          }));
          flashStatus(
            `Applied ${profile.gameName} profile (${profile.resolution} · ${profile.fps} FPS · ${Math.round(profile.videoBitrateKbps / 1000)} Mbps)`
          );
        }}
      />
      )}

      {capturePickerOpen && (
      <CaptureSourcePickerModal
        isOpen={capturePickerOpen}
        sources={captureSources}
        isLoading={captureSourcesLoading}
        error={captureSourcesError}
        detectedGameTitle={detectedDesktopGame?.detectedGame || null}
        capturingSourceId={capturingSourceId}
        onSelectSource={(src) => {
          void handleSelectCaptureSource(src);
        }}
        onRefresh={() => {
          void loadDesktopCaptureSources();
        }}
        onClose={() => {
          if (!capturingSourceId) {
            setCapturePickerOpen(false);
          }
        }}
      />
      )}

      {installerOpen && (
      <DesktopInstallerModal
        open={installerOpen}
        onClose={() => setInstallerOpen(false)}
        initialGithubRepo={state.settings.githubReleaseRepo}
        defaultVerticalMonitor={
          typeof window !== 'undefined'
            ? window.innerHeight > window.innerWidth || state.settings.studioLayout === 'vertical'
            : true
        }
        onNotice={flashStatus}
      />
      )}

      {updaterOpen && (
      <AutoUpdaterModal
        open={updaterOpen}
        onClose={() => setUpdaterOpen(false)}
        currentVersion={updater.currentVersion}
        prefs={updater.prefs}
        status={updater.status}
        manifest={updater.manifest}
        summary={updater.summary}
        errorMsg={updater.errorMsg}
        isNativeUpdater={updater.isNativeUpdater}
        hasNativeUpdate={updater.hasNativeUpdate}
        nativeUpdaterInfo={updater.nativeUpdaterInfo}
        nativeUpdateResult={updater.nativeUpdateResult}
        nativeDownloadProgress={updater.nativeDownloadProgress}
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
        onDownloadAndInstallNative={() => {
          void updater.downloadAndInstallNativeUpdate();
        }}
        onUpdatePrefs={updater.updatePreferences}
        onOpenInstaller={() => {
          setUpdaterOpen(false);
          setInstallerOpen(true);
        }}
      />
      )}

      {commandPaletteOpen && (
      <CommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        actions={
          [
            {
              id: 'smart-presets',
              label: 'Smart Hardware Presets',
              description: 'Pick from 4 GPU & CPU tuned 1-click recording profiles',
              group: 'Record & Quality',
              keywords: ['preset', 'nvenc', 'av1', 'fps', 'optimal', 'quality'],
              onSelect: () => {
                setPresetsSubTab('presets');
                setActiveTab('presets');
              },
            },
            {
              id: 'custom-encoder',
              label: 'Custom Encoder Builder',
              description: 'Set exact resolution, FPS, bitrate, codec, and CQP',
              group: 'Record & Quality',
              keywords: ['custom', 'bitrate', 'codec', '4k', '1440p', '120fps'],
              onSelect: () => {
                setPresetsSubTab('presets');
                setFocusCustomBuilderToken((t) => t + 1);
                setActiveTab('presets');
              },
            },
            {
              id: 'auto-config',
              label: 'Auto-Config PC Wizard',
              description: 'Benchmark your GPU, CPU & SSD speed to lock in optimal FPS',
              group: 'Record & Quality',
              keywords: ['wizard', 'benchmark', 'optimize', 'scan'],
              onSelect: () => setAutoConfigOpen(true),
            },
            {
              id: 'recording-setup',
              label: 'Recording Setup & Pre-Flight',
              description: 'Choose capture source, game audio & direct SSD folder',
              group: 'Record & Quality',
              keywords: ['source', 'ssd', 'audio', 'preflight', 'folder'],
              onSelect: () => setRecordingSetupOpen(true),
            },
            {
              id: 'game-profiles',
              label: 'Per-Game Auto-Profiles',
              description: 'Automatically switch FPS, resolution & scene when a game launches',
              group: 'Record & Quality',
              keywords: ['game', 'profile', 'valorant', 'warzone', 'auto'],
              onSelect: () => setGameProfilesOpen(true),
            },
            {
              id: 'recordings-library',
              label: 'Recordings Library',
              description: 'Review clips, trim highlights, create thumbnails & Discord exports',
              group: 'Record & Quality',
              keywords: ['clips', 'videos', 'trim', 'export', 'discord'],
              onSelect: () => setActiveTab('recordings'),
            },
            {
              id: 'studio-stage',
              label: 'Return to Live Studio',
              description: 'Open scenes, live compositor canvas, and audio mixer',
              group: 'Studio Workspace',
              keywords: ['canvas', 'scenes', 'mixer', 'home'],
              onSelect: () => setActiveTab('studio'),
            },
            {
              id: 'toggle-record',
              label: isRecording ? 'Stop Recording' : 'Start Recording',
              description: 'Toggle active gameplay capture',
              group: 'Studio Workspace',
              shortcut: state.settings.hotkeys.startRecord,
              keywords: ['rec', 'capture', 'start', 'stop'],
              onSelect: handleToggleRecord,
            },
            {
              id: 'capture-game',
              label: displayLive ? 'Stop Game Capture' : 'Capture Game Window',
              description: 'Pick a running game or monitor to capture',
              group: 'Studio Workspace',
              keywords: ['screen', 'window', 'display', 'monitor'],
              onSelect: handleToggleDisplayCapture,
            },
            {
              id: 'go-live',
              label: 'Go Live & Stream Destinations',
              description: 'Configure YouTube, Twitch, Kick, and multi-RTMP streaming',
              group: 'Broadcast & Social',
              keywords: ['stream', 'twitch', 'youtube', 'rtmp', 'live'],
              onSelect: () => setActiveTab('live'),
            },
            {
              id: 'phone-remote',
              label: 'Phone QR Remote Deck',
              description: 'Pair your phone over Wi-Fi as a wireless stream deck',
              group: 'Broadcast & Social',
              keywords: ['mobile', 'qr', 'streamdeck', 'remote'],
              onSelect: () => setRemoteDeckOpen(true),
            },
            {
              id: 'guest-cam',
              label: 'Co-Stream Guest Cam',
              description: 'Invite a teammate via 1-click WebRTC link',
              group: 'Broadcast & Social',
              keywords: ['duo', 'webrtc', 'collab', 'guest'],
              onSelect: () => setGuestRoomOpen(true),
            },
            {
              id: 'squad-friends',
              label: 'Squad & Friends',
              description: 'Online presence, squad invites, and shared clips',
              group: 'Broadcast & Social',
              keywords: ['friends', 'squad', 'social'],
              onSelect: () => setActiveTab('friends'),
            },
            {
              id: 'plugins-obs',
              label: 'Plugins & OBS Bridge',
              description: 'Import OBS scene collections or connect OBS WebSocket',
              group: 'Broadcast & Social',
              keywords: ['obs', 'plugins', 'import'],
              onSelect: () => setActiveTab('plugins'),
            },
            {
              id: 'settings-video',
              label: 'Recording & Quality Settings',
              description: 'Simple & Advanced video, capture mode, and encoder settings',
              group: 'Settings & App',
              keywords: ['settings', 'video', 'encoder', 'simple', 'advanced'],
              onSelect: () => {
                setSettingsCategory('video');
                setActiveTab('settings');
              },
            },
            {
              id: 'settings-audio',
              label: 'Audio & Voice Settings',
              description: 'Game audio, microphone DSP vocal chain & ducking',
              group: 'Settings & App',
              keywords: ['audio', 'mic', 'sound', 'dsp', 'voice'],
              onSelect: () => {
                setSettingsCategory('audio');
                setActiveTab('settings');
              },
            },
            {
              id: 'settings-storage',
              label: 'Storage & SSD Folder Settings',
              description: 'Direct-to-SSD recording drive and smart disk quota cleanup',
              group: 'Settings & App',
              keywords: ['disk', 'ssd', 'folder', 'storage', 'quota'],
              onSelect: () => {
                setSettingsCategory('storage');
                setActiveTab('settings');
              },
            },
            {
              id: 'settings-hotkeys',
              label: 'In-Game HUD & Hotkeys',
              description: 'Customize transparent game overlay and global shortcuts',
              group: 'Settings & App',
              keywords: ['hud', 'overlay', 'hotkeys', 'shortcuts'],
              onSelect: () => {
                setSettingsCategory('hud-hotkeys');
                setActiveTab('settings');
              },
            },
            {
              id: 'desktop-installer',
              label: 'Download Desktop App',
              description: 'Native Windows, macOS & Linux installers',
              group: 'Settings & App',
              keywords: ['download', 'installer', 'windows', 'macos', 'linux'],
              onSelect: () => setInstallerOpen(true),
            },
          ] satisfies ExecutableCommandAction[]
        }
      />
      )}
      </Suspense>

      <OfflineIndicator />
    </div>
  );
}
