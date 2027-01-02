import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Bookmark,
  Camera,
  CameraOff,
  Check,
  ChevronDown,
  Clapperboard,
  Columns2,
  Eye,
  EyeOff,
  Film,
  Gamepad2,
  Globe,
  HardDrive,
  History,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Monitor,
  MonitorOff,
  Music2,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Radio,
  RectangleHorizontal,
  RectangleVertical,
  Scan,
  Search,
  Shield,
  ShieldAlert,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Upload,
  Users,
  Zap,
} from 'lucide-react';
import { BASE_HEIGHT, BASE_WIDTH } from '../data/defaultStudio';
import {
  DragHandle,
  hitTestCanvas,
  LiveInstantReplayFeed,
  renderSceneToCanvas,
  renderTransitionToCanvas,
  TransitionState,
} from '../engine/canvasCompositor';
import { DiskTargetInfo, StudioMediaEngine } from '../engine/mediaEngine';
import { LiveBroadcastStats } from '../engine/whipBroadcaster';
import {
  computeCompositorFrameIntervalMs,
  computeProgramBackingSize,
  detectSoftwareCanvasRenderer,
} from '../utils/companionBridge';
import { computePreviewThrottleIntervalMs } from '../utils/recordingPipeline';
import { DiskWriteTelemetry } from '../utils/diskRecording';
import { DiskSpaceHealth } from '../utils/marathonSafety';
import {
  AudioChannel,
  CameraSlot,
  LiveCaptionsConfig,
  Scene,
  SceneSource,
  SoundboardPad,
  SourceKind,
  StreamAlertEvent,
  StreamAlertKind,
  StreamWidgetsConfig,
  StudioExperienceMode,
  StudioState,
  TransitionKind,
  TrgvcMotionVariant,
  VocalChainPresetId,
} from '../types/studio';
import { shouldTriggerAudioSpikeHighlight } from '../utils/broadcastFx';
import {
  estimateStorageMetrics,
  getFormatSpec,
  getResolutionSpec,
  KNOWN_GAMES,
  resolveOutputResolution,
} from '../utils/gameDetection';
import {
  PinnedChatOverlay,
  resolveStudioLayoutMode,
  StudioLayoutPref,
} from '../utils/liveChat';
import { LiveViewerSnapshot, ViewerPlatform } from '../utils/liveViewers';
import { StreamDestinationConfig } from '../utils/livestreamEngine';
import { StudioStageMenuId, toggleMenuSelection } from '../utils/menuConfig';
import { snapTransform } from '../utils/studioLogic';
import {
  clampPaneWidth,
  DEFAULT_STUDIO_PANE_SIZES,
  PANE_LIMITS,
  resolveResponsiveStudioTier,
  sanitizeStudioPaneSizes,
  StudioPaneSizes,
} from '../utils/workspaceLayout';
import { resolvePreviewPowerState } from '../utils/performanceOpt';
import { sceneHasMotionLayer, TRGVC_SCENE_TEMPLATES } from '../utils/trgvcScenes';
import type { UnifiedChatMessage } from '../utils/ultimateSuite';
import { AddSourceModal } from './AddSourceModal';
import { AudioMixerPanel } from './AudioMixerPanel';
import { LiveChatDock } from './LiveChatDock';
import { ObsImportModal } from './ObsImportModal';
import { ObsImportCommitPayload } from './ObsImportPanel';
import { PrivateGameHud } from './PrivateGameHud';
import { SimpleStudioDeck } from './SimpleStudioDeck';
import { SoundAlertsDock } from './SoundAlertsDock';
import { SourceInspector } from './SourceInspector';
import { StudioStatsBar } from './StudioStatsBar';
import { VerticalLiveControlDeck } from './VerticalLiveControlDeck';
import { WidgetsCaptionsDock } from './WidgetsCaptionsDock';
import { MacrosAndOverlaysDock } from './MacrosAndOverlaysDock';
import {
  DEFAULT_HARDWARE_TELEMETRY_CONFIG,
  DEFAULT_INPUT_OVERLAY_CONFIG,
  HardwareTelemetryConfig,
  HardwareTelemetrySnapshot,
  InputOverlayConfig,
  LiveInputSnapshot,
  MatchEventKind,
  MultiActionMacro,
} from '../utils/nextGenSuite';
import type { HudFpsTelemetry } from '../utils/captureStability';
import { analyze16x9Compliance } from '../utils/widescreen16x9';

interface StudioViewProps {
  state: StudioState;
  mediaEngine: StudioMediaEngine;
  programCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  isVisible: boolean;
  isRecording: boolean;
  isNativeGpuRecording?: boolean;
  authoritativeHudFps?: number;
  hudFpsTelemetry?: HudFpsTelemetry | null;
  onLock16x9Resolution?: () => void;
  isPaused: boolean;
  recordDurationSec: number;
  recordedBytes: number;
  availableStorageBytes: number | null;
  replayBufferActive: boolean;
  displayLive: boolean;
  cameraLive: boolean;
  micLive: boolean;
  transitionTrigger: { id: number; fromScene: Scene; toScene: Scene } | null;
  statusMessage: string | null;
  authUser: User | null;
  authReady: boolean;
  streamConfig: StreamDestinationConfig;
  liveDurationSec: number;
  liveStats: LiveBroadcastStats | null;
  viewerPlatform: ViewerPlatform;
  viewerTarget: string;
  viewerSnapshot: LiveViewerSnapshot | null;
  viewerLoading: boolean;
  youtubeVideoId: string;
  pinnedChat: PinnedChatOverlay | null;
  onSetViewerTrack: (platform: ViewerPlatform, target: string) => void;
  onRefreshViewers: () => void;
  onChangeYouTubeVideoId: (videoId: string) => void;
  onPinChat: (overlay: PinnedChatOverlay | null) => void;
  onStatusNotice: (msg: string) => void;
  onChangeStudioLayout: (pref: StudioLayoutPref) => void;
  onToggleDisablePreview?: () => void;
  onSelectScene: (sceneId: string) => void;
  onAddScene: (name: string) => void;
  onAddTrgvcScene: (variant: TrgvcMotionVariant) => void;
  onImportObsCollection: (payload: ObsImportCommitPayload) => void;
  onDeleteScene: (sceneId: string) => void;
  onSelectSource: (sourceId: string | null) => void;
  onAddSource: (
    kind: SourceKind,
    name: string,
    extra?: {
      text?: string;
      url?: string;
      color?: string;
      motionVariant?: TrgvcMotionVariant;
      cameraSlot?: CameraSlot;
    }
  ) => void;
  onUpdateSource: (sceneId: string, sourceId: string, patch: Partial<SceneSource>) => void;
  onReorderSource: (sceneId: string, sourceId: string, dir: 'up' | 'down') => void;
  onDeleteSource: (sceneId: string, sourceId: string) => void;
  onToggleStudioMode: () => void;
  onTransitionToProgram: () => void;
  onChangeTransition: (kind: TransitionKind, durationMs: number) => void;
  onToggleDisplayCapture: () => void;
  onToggleCameraCapture: () => void;
  onToggleMicCapture: () => void;
  onUpdateAudioChannel: (channelId: string, patch: Partial<AudioChannel>) => void;
  onToggleRecord: () => void;
  onStopRecording: () => void;
  onTogglePause: () => void;
  onToggleReplayBuffer: () => void;
  onSaveReplay: () => void;
  onTakeScreenshot: () => void;
  onAddChapterMarker: () => void;
  onChangeGameName: (name: string) => void;
  onTogglePrivateHud: () => void;
  privacyShieldActive: boolean;
  altTabFrozen?: boolean;
  altTabBannerLabel?: string | null;
  onTogglePrivacyShield: () => void;
  preRollRemainingSec: number;
  isLive: boolean;
  onStartBroadcast: (testMode: boolean) => void;
  onStopBroadcast: () => void;
  onOpenManageBroadcast: () => void;
  onOpenSettings: () => void;
  companionConnected: boolean;
  isFloatingHudOpen: boolean;
  modalOpen: boolean;
  diskTargetInfo: DiskTargetInfo;
  diskTelemetry: DiskWriteTelemetry | null;
  diskSpaceHealth: DiskSpaceHealth | null;
  onToggleFloatingHud: () => void;
  onConnectCompanion: () => void;
  onOpenInstaller: () => void;
  onPickDiskDirectory: () => void;
  onToggleAutoCaptureOnGame?: () => void;
  onToggleAutoRecordOnGame: () => void;
  onOpenCaptureSourcePicker?: () => void;
  onToggleDualCanvasVertical: () => void;
  onToggleAudioSpikeAutoHighlight: () => void;
  activeAlert: StreamAlertEvent | null;
  instantReplayFeed: LiveInstantReplayFeed | null;
  instantReplaySlowMo: boolean;
  onToggleInstantReplaySlowMo: () => void;
  onTriggerInstantReplay: () => void;
  onStopInstantReplay: () => void;
  onTriggerSoundPad: (pad: SoundboardPad) => void;
  onUpdateSoundPadVolume: (padId: string, volume: number) => void;
  onAddCustomSoundPad: (label: string, audioDataUrl: string) => void;
  onDeleteCustomSoundPad: (padId: string) => void;
  onTriggerStreamAlert: (payload: {
    kind: StreamAlertKind;
    headline: string;
    subtext: string;
    accent: string;
    playSound: boolean;
  }) => void;
  onAudioSpikeDetected: (micPeak: number) => void;
  onLiveFpsChange?: (fps: number) => void;
  liveCaptionText: string;
  speechListening: boolean;
  speechSupported: boolean;
  recordedCuesCount: number;
  onUpdateCaptions: (patch: Partial<LiveCaptionsConfig>) => void;
  onSendManualCaption: (text: string) => void;
  onClearCaption: () => void;
  onUpdateWidgets: (next: StreamWidgetsConfig) => void;
  onOpenRemoteDeck: () => void;
  secondaryCameraLive?: boolean;
  onToggleSecondaryCamera?: () => void;
  guestConnected?: boolean;
  onOpenGuestRoom?: () => void;
  inGameChatLines?: Array<{
    id: string;
    tag: string;
    tagColor: string;
    author: string;
    text: string;
  }>;
  healthWarning?: string | null;
  onToggleInGameChatHud?: () => void;
  onUnifiedChatChange?: (messages: UnifiedChatMessage[]) => void;
  multiMacros: MultiActionMacro[];
  taggedEventsCount: number;
  liveInputRef: React.MutableRefObject<LiveInputSnapshot>;
  hardwareTelemetryRef: React.MutableRefObject<HardwareTelemetrySnapshot>;
  hardwareTelemetrySnap: HardwareTelemetrySnapshot;
  gamepadLabel: string;
  onRunMultiMacro: (macro: MultiActionMacro) => void;
  onAddMultiMacro: (macro: MultiActionMacro) => void;
  onDeleteMultiMacro: (id: string) => void;
  onDropMatchEvent: (kind: MatchEventKind) => void;
  onUpdateInputOverlay: (patch: Partial<InputOverlayConfig>) => void;
  onUpdateHardwareTelemetry: (patch: Partial<HardwareTelemetryConfig>) => void;
  onOpenRecordingSetup?: () => void;
  onOpenGameProfiles?: () => void;
  onOpenAutoConfig?: () => void;
  onOpenCommandPalette?: () => void;
  onChangeVocalPreset?: (preset: VocalChainPresetId) => void;
  hasLastSessionReport?: boolean;
  onOpenLastSessionReport?: () => void;
  onChangeExperienceMode?: (mode: StudioExperienceMode) => void;
  onOpenSoundCheck?: () => void;
  onReTuneAutoPilot?: () => void;
  onToggleAutoProtectFps?: () => void;
}

function SourceKindIcon({ kind }: { kind: SourceKind }) {
  const cls = 'w-3.5 h-3.5 text-[#71717A] shrink-0';
  switch (kind) {
    case 'display':
      return <Monitor className={cls} />;
    case 'camera':
      return <Camera className={cls} />;
    case 'guest':
      return <Users className="w-3.5 h-3.5 text-[#FB7185] shrink-0" />;
    case 'browser':
      return <Globe className={cls} />;
    case 'text':
      return <Type className={cls} />;
    case 'image':
      return <ImageIcon className={cls} />;
    case 'color':
      return <Palette className={cls} />;
    case 'motion':
      return <Clapperboard className="w-3.5 h-3.5 text-[#E11D48] shrink-0" />;
  }
}

export function StudioView({
  state,
  mediaEngine,
  programCanvasRef,
  isVisible,
  isRecording,
  isNativeGpuRecording = false,
  authoritativeHudFps,
  hudFpsTelemetry = null,
  onLock16x9Resolution,
  isPaused,
  recordDurationSec,
  recordedBytes,
  availableStorageBytes,
  replayBufferActive,
  displayLive,
  cameraLive,
  micLive,
  transitionTrigger,
  statusMessage,
  authUser,
  authReady,
  streamConfig,
  liveDurationSec,
  liveStats,
  viewerPlatform,
  viewerTarget,
  viewerSnapshot,
  viewerLoading,
  youtubeVideoId,
  pinnedChat,
  onSetViewerTrack,
  onRefreshViewers,
  onChangeYouTubeVideoId,
  onPinChat,
  onStatusNotice,
  onChangeStudioLayout,
  onToggleDisablePreview,
  onSelectScene,
  onAddScene,
  onAddTrgvcScene,
  onImportObsCollection,
  onDeleteScene,
  onSelectSource,
  onAddSource,
  onUpdateSource,
  onReorderSource,
  onDeleteSource,
  onToggleStudioMode,
  onTransitionToProgram,
  onChangeTransition,
  onToggleDisplayCapture,
  onToggleCameraCapture,
  onToggleMicCapture,
  onUpdateAudioChannel,
  onToggleRecord,
  onTogglePause,
  onToggleReplayBuffer,
  onSaveReplay,
  onTakeScreenshot,
  onAddChapterMarker,
  onChangeGameName,
  onTogglePrivateHud,
  privacyShieldActive,
  altTabFrozen = false,
  altTabBannerLabel = null,
  onTogglePrivacyShield,
  preRollRemainingSec,
  isLive,
  onStartBroadcast,
  onStopBroadcast,
  onOpenManageBroadcast,
  onOpenSettings,
  companionConnected,
  isFloatingHudOpen,
  modalOpen,
  diskTargetInfo,
  diskTelemetry,
  diskSpaceHealth,
  onToggleFloatingHud,
  onConnectCompanion,
  onOpenInstaller,
  onPickDiskDirectory,
  onToggleAutoCaptureOnGame,
  onToggleAutoRecordOnGame,
  onOpenCaptureSourcePicker,
  onToggleDualCanvasVertical,
  onToggleAudioSpikeAutoHighlight,
  activeAlert,
  instantReplayFeed,
  instantReplaySlowMo,
  onToggleInstantReplaySlowMo,
  onTriggerInstantReplay,
  onStopInstantReplay,
  onTriggerSoundPad,
  onUpdateSoundPadVolume,
  onAddCustomSoundPad,
  onDeleteCustomSoundPad,
  onTriggerStreamAlert,
  onAudioSpikeDetected,
  onLiveFpsChange,
  liveCaptionText,
  speechListening,
  speechSupported,
  recordedCuesCount,
  onUpdateCaptions,
  onSendManualCaption,
  onClearCaption,
  onUpdateWidgets,
  onOpenRemoteDeck,
  secondaryCameraLive = false,
  onToggleSecondaryCamera,
  guestConnected = false,
  onOpenGuestRoom,
  inGameChatLines = [],
  healthWarning = null,
  onToggleInGameChatHud,
  onUnifiedChatChange,
  multiMacros,
  taggedEventsCount,
  liveInputRef,
  hardwareTelemetryRef,
  hardwareTelemetrySnap,
  gamepadLabel,
  onRunMultiMacro,
  onAddMultiMacro,
  onDeleteMultiMacro,
  onDropMatchEvent,
  onUpdateInputOverlay,
  onUpdateHardwareTelemetry,
  onOpenRecordingSetup,
  onOpenGameProfiles,
  onOpenAutoConfig,
  onOpenCommandPalette,
  onChangeVocalPreset,
  hasLastSessionReport = false,
  onOpenLastSessionReport,
  onChangeExperienceMode,
  onOpenSoundCheck,
  onReTuneAutoPilot,
  onToggleAutoProtectFps,
}: StudioViewProps) {
  const experienceMode: StudioExperienceMode = state.settings.studioExperienceMode ?? 'simple';
  const isSimpleMode = experienceMode === 'simple';
  const [addSourceOpen, setAddSourceOpen] = useState(false);
  const [obsImportOpen, setObsImportOpen] = useState(false);
  const [openStageMenu, setOpenStageMenu] = useState<StudioStageMenuId | null>(null);
  const [addingScene, setAddingScene] = useState(false);
  const [newSceneName, setNewSceneName] = useState('');
  const [editingGame, setEditingGame] = useState(false);
  const [liveFps, setLiveFps] = useState<number>(state.settings.fps);
  const [lowOverheadPreview, setLowOverheadPreview] = useState(false);
  const [manualPreviewWake, setManualPreviewWake] = useState(false);
  const [show16x9Grid, setShow16x9Grid] = useState(false);
  const [documentHidden, setDocumentHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [widescreenRightTab, setWidescreenRightTab] = useState<'controls' | 'fx' | 'chat'>('controls');
  const [compactDockTab, setCompactDockTab] = useState<'scenes' | 'mixer' | 'fx' | 'chat'>('scenes');
  const [fxSubTab, setFxSubTab] = useState<'sfx' | 'widgets' | 'macros'>('sfx');
  const stageMenuBarRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [paneSizes, setPaneSizes] = useState<StudioPaneSizes>(() => {
    if (typeof window === 'undefined') return { ...DEFAULT_STUDIO_PANE_SIZES };
    try {
      const raw = window.localStorage.getItem('kexo_studio_panes_v1');
      return raw ? sanitizeStudioPaneSizes(JSON.parse(raw)) : { ...DEFAULT_STUDIO_PANE_SIZES };
    } catch {
      return { ...DEFAULT_STUDIO_PANE_SIZES };
    }
  });
  const [draggingPane, setDraggingPane] = useState<'left' | 'right' | null>(null);
  const paneResizeDragRef = useRef<{
    side: 'left' | 'right';
    startX: number;
    startWidth: number;
  } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('kexo_studio_panes_v1', JSON.stringify(paneSizes));
    } catch {
      // ignore storage quota errors
    }
  }, [paneSizes]);

  const responsiveTier = resolveResponsiveStudioTier(viewport.w);

  const handlePanePointerDown = (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingPane(side);
    paneResizeDragRef.current = {
      side,
      startX: e.clientX,
      startWidth: side === 'left' ? paneSizes.leftWidth : paneSizes.rightWidth,
    };
  };

  const handlePanePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = paneResizeDragRef.current;
    if (!drag) return;
    const delta = e.clientX - drag.startX;
    const rawNext = drag.side === 'left' ? drag.startWidth + delta : drag.startWidth - delta;
    setPaneSizes((prev) => {
      const otherVisible =
        drag.side === 'left'
          ? prev.rightCollapsed
            ? 0
            : prev.rightWidth
          : prev.leftCollapsed
            ? 0
            : prev.leftWidth;
      const clamped = clampPaneWidth(drag.side, rawNext, viewport.w, otherVisible);
      return drag.side === 'left'
        ? { ...prev, leftWidth: clamped, leftCollapsed: false }
        : { ...prev, rightWidth: clamped, rightCollapsed: false };
    });
  };

  const handlePanePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (paneResizeDragRef.current) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      paneResizeDragRef.current = null;
      setDraggingPane(null);
    }
  };

  const handlePaneKeyDown = (side: 'left' | 'right', e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.shiftKey ? 32 : 16;
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    const delta = side === 'left' ? dir * step : -dir * step;
    setPaneSizes((prev) => {
      const cur = side === 'left' ? prev.leftWidth : prev.rightWidth;
      const otherVisible =
        side === 'left'
          ? prev.rightCollapsed
            ? 0
            : prev.rightWidth
          : prev.leftCollapsed
            ? 0
            : prev.leftWidth;
      const clamped = clampPaneWidth(side, cur + delta, viewport.w, otherVisible);
      return side === 'left'
        ? { ...prev, leftWidth: clamped }
        : { ...prev, rightWidth: clamped };
    });
  };

  useEffect(() => {
    if (!openStageMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (stageMenuBarRef.current && !stageMenuBarRef.current.contains(e.target as Node)) {
        setOpenStageMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenStageMenu(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openStageMenu]);

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    const onVisibility = () => {
      setDocumentHidden(document.hidden);
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!isRecording) {
      setManualPreviewWake(false);
    }
  }, [isRecording]);

  const isNativeDesktopHost =
    typeof window !== 'undefined' && Boolean(window.kexoDesktop?.isNativeDesktop);
  const isNativeOrDirectActive =
    isRecording && (mediaEngine.isUsingDirectPassthrough() || isNativeGpuRecording);

  const previewPower = resolvePreviewPowerState({
    documentHidden,
    isVisibleTab: isVisible,
    isRecording,
    isLive,
    isNativeOrDirectPassthrough: isNativeOrDirectActive,
    autoPausePreviewWhileGaming:
      !manualPreviewWake && state.settings.autoPausePreviewWhileGaming !== false,
    lowOverheadPreview,
  });

  const resolvedLayout = resolveStudioLayoutMode(
    state.settings.studioLayout || 'auto',
    viewport.w,
    viewport.h
  );
  const isVerticalWorkspace = resolvedLayout === 'vertical' && responsiveTier !== 'mobile';

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const countdownStartRef = useRef<number>(performance.now());
  const snapGuidesRef = useRef<{ x?: number; y?: number }>({});
  const activeTransitionRef = useRef<{
    fromScene: Scene;
    toScene: Scene;
    kind: TransitionKind;
    startMs: number;
    durationMs: number;
  } | null>(null);

  const dragRef = useRef<{
    sourceId: string;
    sceneId: string;
    handle: DragHandle;
    startCanvasX: number;
    startCanvasY: number;
    origTransform: SceneSource['transform'];
  } | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const isNativeGpuRecordingRef = useRef(isNativeGpuRecording);
  isNativeGpuRecordingRef.current = isNativeGpuRecording;
  const isLiveRef = useRef(isLive);
  isLiveRef.current = isLive;
  const displayLiveRef = useRef(displayLive);
  displayLiveRef.current = displayLive;
  const cameraLiveRef = useRef(cameraLive);
  cameraLiveRef.current = cameraLive;
  const lowOverheadPreviewRef = useRef(lowOverheadPreview);
  lowOverheadPreviewRef.current = lowOverheadPreview;
  const modalOpenRef = useRef(modalOpen);
  modalOpenRef.current = modalOpen;
  const onLiveFpsChangeRef = useRef(onLiveFpsChange);
  onLiveFpsChangeRef.current = onLiveFpsChange;
  const privacyShieldRef = useRef(privacyShieldActive);
  privacyShieldRef.current = privacyShieldActive;
  const altTabFrozenRef = useRef(altTabFrozen);
  altTabFrozenRef.current = altTabFrozen;
  const pinnedChatRef = useRef(pinnedChat);
  pinnedChatRef.current = pinnedChat;
  const activeAlertRef = useRef(activeAlert);
  activeAlertRef.current = activeAlert;
  const instantReplayRef = useRef(instantReplayFeed);
  instantReplayRef.current = instantReplayFeed;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const lastAudioSpikeMsRef = useRef(0);
  const onAudioSpikeRef = useRef(onAudioSpikeDetected);
  onAudioSpikeRef.current = onAudioSpikeDetected;
  const liveCaptionTextRef = useRef(liveCaptionText);
  liveCaptionTextRef.current = liveCaptionText;

  const recordingResSpec = resolveOutputResolution(state.settings);
  const resSpec = isLive && !isRecording ? getResolutionSpec(streamConfig.resolution) : recordingResSpec;
  const widescreenInfo = analyze16x9Compliance(resSpec.width, resSpec.height);
  const formatSpec = getFormatSpec(state.settings.format);
  const isVerticalCanvas = resSpec.orientation === 'vertical';
  const progBacking = computeProgramBackingSize({
    targetWidth: resSpec.width,
    targetHeight: resSpec.height,
    isRecording,
    isLive,
    replayBufferActive,
    lowOverheadPreview,
    isSoftwareCanvasRenderer: detectSoftwareCanvasRenderer(),
  });
  const progBackingW = progBacking.width;
  const progBackingH = progBacking.height;
  const prevBackingW = isVerticalCanvas ? 360 : 640;
  const prevBackingH = isVerticalCanvas ? 640 : 360;

  const storageEstimate = estimateStorageMetrics(
    state.settings.videoBitrateKbps,
    state.settings.format,
    state.settings.storagePreset,
    availableStorageBytes
  );

  // Trigger scene transition animation when program scene transitions
  useEffect(() => {
    if (!transitionTrigger) return;
    const movePluginEnabled = state.plugins.some((p) => p.id === 'obs-move-transition' && p.enabled);
    const kind: TransitionKind =
      state.transitionKind === 'move' && !movePluginEnabled ? 'fade' : state.transitionKind;
    activeTransitionRef.current = {
      fromScene: transitionTrigger.fromScene,
      toScene: transitionTrigger.toScene,
      kind,
      startMs: performance.now(),
      durationMs: Math.max(80, state.transitionDurationMs),
    };
  }, [transitionTrigger, state.transitionKind, state.transitionDurationMs, state.plugins]);

  // High-precision zero-lag compositor loop: full 60/120fps with Web Worker anti-throttling while recording behind fullscreen DX12 games
  const shouldRunLoop = isVisible || isRecording || replayBufferActive || isLive;

  useEffect(() => {
    if (!shouldRunLoop) return;
    let rafId = 0;
    let lastDraw = 0;
    let drawnFrames = 0;
    let fpsWindowStart = performance.now();
    let disposed = false;

    const renderFrame = (now: number) => {
      if (disposed) return;

      const cur = stateRef.current;
      const programScene = cur.scenes.find((s) => s.id === cur.activeSceneId) || cur.scenes[0];
      const previewScene = cur.scenes.find((s) => s.id === cur.previewSceneId) || programScene;
      const hasAnimatedMotion =
        sceneHasMotionLayer(programScene) || (cur.studioMode && sceneHasMotionLayer(previewScene));
      const directPassthroughActive = isRecordingRef.current && mediaEngine.isUsingDirectPassthrough();
      const nativeGpuModeActive = isRecordingRef.current && isNativeGpuRecordingRef.current;
      const isWindowHidden = typeof document !== 'undefined' && document.hidden;
      const framePower = resolvePreviewPowerState({
        documentHidden: isWindowHidden,
        isVisibleTab: isVisible,
        isRecording: isRecordingRef.current,
        isLive: isLiveRef.current,
        isNativeOrDirectPassthrough: directPassthroughActive || nativeGpuModeActive,
        autoPausePreviewWhileGaming:
          !manualPreviewWake && cur.settings.autoPausePreviewWhileGaming !== false,
        lowOverheadPreview: lowOverheadPreviewRef.current,
      });
      const canSkipCanvasForPreviewOff =
        cur.settings.disablePreviewMode &&
        (!isRecordingRef.current || directPassthroughActive || nativeGpuModeActive);
      if (canSkipCanvasForPreviewOff || !framePower.shouldDrawCanvas) {
        if (now - fpsWindowStart >= 1000) {
          const bgMeasured =
            (isRecordingRef.current ? mediaEngine.getActiveEncodedFps() : 0) ||
            (displayLiveRef.current ? mediaEngine.getLiveCaptureFps() : 0) ||
            cur.settings.fps;
          setLiveFps(bgMeasured);
          onLiveFpsChangeRef.current?.(bgMeasured);
          drawnFrames = 0;
          fpsWindowStart = now;
        }
        return false;
      }
      const targetInterval =
        directPassthroughActive || nativeGpuModeActive
          ? computePreviewThrottleIntervalMs({
              isRecording: isRecordingRef.current,
              isDirectPassthrough: directPassthroughActive,
              isNativeGpuCapture: nativeGpuModeActive,
              isLive: isLiveRef.current,
              lowOverheadPreview: cur.settings.lowOverheadPreviewWhileRecording !== false,
              isWindowHidden,
              targetFps: cur.settings.fps,
            })
          : computeCompositorFrameIntervalMs({
              targetFps: cur.settings.fps,
              isRecording: isRecordingRef.current,
              isLive: isLiveRef.current,
              displayLive: displayLiveRef.current,
              cameraLive: cameraLiveRef.current,
              isDraggingOrTransitioning:
                Boolean(activeTransitionRef.current) ||
                Boolean(dragRef.current) ||
                Boolean(activeAlertRef.current) ||
                Boolean(instantReplayRef.current),
              hasAnimatedMotion,
              lowOverheadPreview: lowOverheadPreviewRef.current,
              modalOpen: modalOpenRef.current || addSourceOpen || obsImportOpen,
            });

      // Use 0.78 tolerance so 60Hz/120Hz VSync jitter (e.g. 15.8ms vs 16ms) NEVER double-skips frames down to 30fps
      if (now - lastDraw < targetInterval * 0.78) return true;
      lastDraw = now;
      drawnFrames += 1;

      if (now - fpsWindowStart >= 1000) {
        const isPowerSaveIdle =
          !isRecordingRef.current &&
          !isLiveRef.current &&
          !displayLiveRef.current &&
          !cameraLiveRef.current &&
          !hasAnimatedMotion &&
          !activeTransitionRef.current &&
          !dragRef.current;
        const hwEncodedFps = isRecordingRef.current ? mediaEngine.getActiveEncodedFps() : 0;
        const liveCaptureFps = displayLiveRef.current ? mediaEngine.getLiveCaptureFps() : 0;
        const hasMeasuredHardwareOrCapture = hwEncodedFps > 0 || liveCaptureFps > 0;
        const measured =
          hwEncodedFps > 0
            ? hwEncodedFps
            : liveCaptureFps > 0
              ? liveCaptureFps
              : directPassthroughActive || nativeGpuModeActive || isPowerSaveIdle
                ? cur.settings.fps
                : Math.round((drawnFrames * 1000) / (now - fpsWindowStart));
        const clamped = hasMeasuredHardwareOrCapture
          ? Math.min(360, Math.max(1, measured))
          : Math.min(cur.settings.fps, Math.max(1, measured));
        setLiveFps(clamped);
        onLiveFpsChangeRef.current?.(clamped);
        drawnFrames = 0;
        fpsWindowStart = now;
      }

      const liveMicPeak = mediaEngine.getLivePeakLevel('ch-mic');
      const micPeak = liveMicPeak ?? 0.3;

      if (
        liveMicPeak !== null &&
        shouldTriggerAudioSpikeHighlight({
          enabled: cur.settings.autoHighlightOnAudioSpike,
          isRecording: isRecordingRef.current,
          isPaused: isPausedRef.current,
          micPeak: liveMicPeak,
          threshold: cur.settings.audioSpikeThreshold ?? 0.74,
          nowMs: Date.now(),
          lastTriggeredMs: lastAudioSpikeMsRef.current,
        })
      ) {
        lastAudioSpikeMsRef.current = Date.now();
        onAudioSpikeRef.current(liveMicPeak);
      }

      const progCanvas = programCanvasRef.current;
      if (progCanvas && programScene) {
        const ctx = progCanvas.getContext('2d', { alpha: false, desynchronized: true });
        if (ctx) {
          const trans = activeTransitionRef.current;
          if (trans) {
            const elapsed = now - trans.startMs;
            const progress = Math.min(1, elapsed / trans.durationMs);
            const tState: TransitionState = {
              fromScene: trans.fromScene,
              toScene: trans.toScene,
              kind: trans.kind,
              progress,
            };
            renderTransitionToCanvas(
              ctx,
              tState,
              mediaEngine,
              cur.plugins,
              now,
              countdownStartRef.current,
              micPeak
            );
            if (progress >= 1) {
              activeTransitionRef.current = null;
            }
          } else if (!altTabFrozenRef.current) {
            renderSceneToCanvas({
              ctx,
              scene: programScene,
              mediaEngine,
              plugins: cur.plugins,
              timeMs: now,
              selectedSourceId: cur.studioMode ? null : cur.selectedSourceId,
              showSelection: !cur.studioMode && !isRecordingRef.current && !privacyShieldRef.current,
              snapGuides: cur.studioMode ? undefined : snapGuidesRef.current,
              showSafeMargins: cur.settings.showSafeMargins,
              countdownStartMs: countdownStartRef.current,
              audioPeak: micPeak,
              privacyShieldActive: privacyShieldRef.current,
              pinnedChat: pinnedChatRef.current,
              activeAlert: activeAlertRef.current,
              instantReplay: instantReplayRef.current,
              widgets: cur.widgets,
              captionsConfig: cur.captions,
              liveCaptionText: liveCaptionTextRef.current,
              hdrToneMapping: cur.settings.hdrToneMapping,
              inputOverlayConfig: cur.settings.inputOverlay,
              liveInputSnapshot: liveInputRef.current,
              hardwareTelemetryConfig: cur.settings.hardwareTelemetry,
              hardwareTelemetrySnapshot: hardwareTelemetryRef.current,
            });
          }
        }
      }

      if (isVisible && cur.studioMode && previewCanvasRef.current && previewScene) {
        const pCtx = previewCanvasRef.current.getContext('2d', { alpha: false });
        if (pCtx) {
          renderSceneToCanvas({
            ctx: pCtx,
            scene: previewScene,
            mediaEngine,
            plugins: cur.plugins,
            timeMs: now,
            selectedSourceId: cur.selectedSourceId,
            showSelection: true,
            snapGuides: snapGuidesRef.current,
            showSafeMargins: cur.settings.showSafeMargins,
            countdownStartMs: countdownStartRef.current,
            audioPeak: micPeak,
            pinnedChat: pinnedChatRef.current,
            widgets: cur.widgets,
            captionsConfig: cur.captions,
            liveCaptionText: liveCaptionTextRef.current,
            hdrToneMapping: cur.settings.hdrToneMapping,
            inputOverlayConfig: cur.settings.inputOverlay,
            liveInputSnapshot: liveInputRef.current,
            hardwareTelemetryConfig: cur.settings.hardwareTelemetry,
            hardwareTelemetrySnapshot: hardwareTelemetryRef.current,
          });
        }
      }
      return true;
    };

    let sleepTimerId = 0;
    const tick = (now: number) => {
      if (disposed) return;
      const shouldKeepRaf = renderFrame(now);
      if (shouldKeepRaf === false) {
        // True 0Hz compositor sleep: stop 144-240Hz rAF wakeups completely while Native GPU recording
        // or Preview Off is active, re-checking gently every 750ms in case user wakes preview!
        rafId = 0;
        sleepTimerId = window.setTimeout(() => {
          if (!disposed) {
            rafId = requestAnimationFrame(tick);
          }
        }, 750);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    // Inline Web Worker ticker: ONLY run when the 2D canvas itself feeds the encoder (Studio Scene mode or Live stream).
    // When Zero-Copy Direct Capture or Native FFmpeg GPU is active, skip the 60fps worker to spare 100% of CPU/GPU for the game!
    let bgWorker: Worker | null = null;
    let bgWorkerUrl: string | null = null;
    const canvasFeedsEncoder =
      isLive ||
      (isRecording &&
        !mediaEngine.isUsingDirectPassthrough() &&
        !isNativeGpuRecordingRef.current);
    if (canvasFeedsEncoder && typeof Worker !== 'undefined') {
      try {
        const targetFpsVal = Math.min(120, Math.max(30, stateRef.current.settings.fps || 60));
        const targetMs = 1000 / targetFpsVal;
        // Poll slightly faster (half-frame cadence, min 4ms) so 60/120fps frame deadlines never double-skip to ~30fps!
        const pollMs = Math.max(4, Math.floor(targetMs * 0.5));
        const workerSrc = `let t=setInterval(()=>postMessage(0),${pollMs});onmessage=e=>{if(e.data==='stop')clearInterval(t);};`;
        const blob = new Blob([workerSrc], { type: 'application/javascript' });
        bgWorkerUrl = URL.createObjectURL(blob);
        bgWorker = new Worker(bgWorkerUrl);
        let workerDrawing = false;
        bgWorker.onmessage = () => {
          // Drive canvas draws whenever Kexo is minimized OR occluded/unfocused behind a fullscreen/borderless game
          // (where document.hidden stays false on Windows even though DWM throttles requestAnimationFrame!).
          const isUnfocusedBehindGame =
            typeof document !== 'undefined' &&
            (document.hidden || (typeof document.hasFocus === 'function' && !document.hasFocus()));
          if (!isUnfocusedBehindGame || workerDrawing) return;
          if (mediaEngine.isUsingDirectPassthrough() || isNativeGpuRecordingRef.current) return;
          const nowMs = performance.now();
          if (nowMs - lastDraw < targetMs * 0.82) return;
          workerDrawing = true;
          try {
            renderFrame(nowMs);
          } finally {
            workerDrawing = false;
          }
        };
      } catch {
        bgWorker = null;
      }
    }

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (sleepTimerId) window.clearTimeout(sleepTimerId);
      if (bgWorker) {
        try {
          bgWorker.postMessage('stop');
          bgWorker.terminate();
        } catch {
          // ignore
        }
      }
      if (bgWorkerUrl) {
        URL.revokeObjectURL(bgWorkerUrl);
      }
    };
  }, [addSourceOpen, isLive, isNativeGpuRecording, isRecording, isVisible, mediaEngine, obsImportOpen, programCanvasRef, shouldRunLoop]);

  const editableSceneId = state.studioMode ? state.previewSceneId : state.activeSceneId;
  const editableScene = state.scenes.find((s) => s.id === editableSceneId) || state.scenes[0];
  const programScene = state.scenes.find((s) => s.id === state.activeSceneId) || state.scenes[0];
  const selectedSource =
    editableScene?.sources.find((s) => s.id === state.selectedSourceId) || null;

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = BASE_WIDTH / rect.width;
    const scaleY = BASE_HEIGHT / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editableScene) return;
    const pt = getCanvasPoint(e);
    const hit = hitTestCanvas(editableScene, pt.x, pt.y, state.selectedSourceId);
    if (!hit) {
      onSelectSource(null);
      return;
    }
    onSelectSource(hit.sourceId);
    const src = editableScene.sources.find((s) => s.id === hit.sourceId);
    if (!src || src.locked) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      sourceId: src.id,
      sceneId: editableScene.id,
      handle: hit.handle,
      startCanvasX: pt.x,
      startCanvasY: pt.y,
      origTransform: { ...src.transform },
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pt = getCanvasPoint(e);
    const dx = pt.x - drag.startCanvasX;
    const dy = pt.y - drag.startCanvasY;
    const o = drag.origTransform;

    let next = { ...o };
    if (drag.handle === 'move') {
      next.x = o.x + dx;
      next.y = o.y + dy;
    } else if (drag.handle === 'se') {
      next.width = Math.max(80, o.width + dx);
      next.height = Math.max(48, o.height + dy);
    } else if (drag.handle === 'sw') {
      const nw = Math.max(80, o.width - dx);
      next.x = o.x + (o.width - nw);
      next.width = nw;
      next.height = Math.max(48, o.height + dy);
    } else if (drag.handle === 'ne') {
      const nh = Math.max(48, o.height - dy);
      next.y = o.y + (o.height - nh);
      next.width = Math.max(80, o.width + dx);
      next.height = nh;
    } else if (drag.handle === 'nw') {
      const nw = Math.max(80, o.width - dx);
      const nh = Math.max(48, o.height - dy);
      next.x = o.x + (o.width - nw);
      next.y = o.y + (o.height - nh);
      next.width = nw;
      next.height = nh;
    }

    const snapped = snapTransform(next, state.settings.snapToGuides);
    snapGuidesRef.current = snapped.guides;
    onUpdateSource(drag.sceneId, drag.sourceId, { transform: snapped.transform });
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      dragRef.current = null;
      snapGuidesRef.current = {};
    }
  };

  const handleCreateSceneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSceneName.trim()) return;
    onAddScene(newSceneName.trim());
    setNewSceneName('');
    setAddingScene(false);
  };

  const chapterPluginActive = state.plugins.some((p) => p.id === 'obs-source-record' && p.enabled);

  // Reusable Scenes Panel
  const scenesPanel = (
    <section
      aria-label="Scenes"
      className={`border-b border-white/[0.06] flex flex-col ${
        isVerticalWorkspace ? 'max-h-[30%] min-h-[120px]' : 'max-h-[50%]'
      }`}
    >
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.06] shrink-0 gap-1">
        <h2 className="font-display text-xs font-semibold tracking-wide text-[#FAFAFA]">Scenes</h2>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setObsImportOpen(true)}
            data-testid="studio-open-obs-import-btn"
            title="Import OBS Studio Scene Collection (.json)"
            aria-label="Import OBS scene collection"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3 h-3" />
            <span>OBS</span>
          </button>
          <button
            type="button"
            onClick={() => setAddingScene((v) => !v)}
            aria-label="Add new scene"
            aria-expanded={addingScene}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>
      </div>

      {addingScene && (
        <div className="p-2.5 border-b border-white/[0.06] space-y-2.5 bg-[#0D0D10]/70 shrink-0">
          <form onSubmit={handleCreateSceneSubmit} className="flex gap-1.5">
            <input
              type="text"
              value={newSceneName}
              onChange={(e) => setNewSceneName(e.target.value)}
              placeholder="Custom scene name"
              aria-label="New scene name"
              autoFocus
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.1] text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] shrink-0"
            >
              Add
            </button>
          </form>
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-[#71717A] px-0.5">TRGVC Animated Templates</p>
            <div className="grid grid-cols-2 gap-1.5">
              {TRGVC_SCENE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.variant}
                  type="button"
                  onClick={() => {
                    onAddTrgvcScene(tpl.variant);
                    setAddingScene(false);
                  }}
                  className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#16161B] hover:bg-white/[0.09] border border-white/[0.06] text-left text-[11px] font-medium text-[#E4E4E7] transition-colors truncate"
                >
                  <span
                    className="w-2 h-2 rounded-sm shrink-0"
                    style={{ backgroundColor: tpl.defaultAccent }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{tpl.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <ul className="p-1.5 space-y-0.5 overflow-y-auto" data-testid="scenes-list">
        {state.scenes.map((scene, sceneIdx) => {
          const isProgram = scene.id === state.activeSceneId;
          const isPreview = state.studioMode && scene.id === state.previewSceneId;
          const isSelected = state.studioMode ? isPreview : isProgram;
          const motionSource = scene.sources.find((s) => s.visible && s.kind === 'motion');
          const accent = motionSource?.settings.motionAccent;
          return (
            <li key={scene.id} className="group flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelectScene(scene.id)}
                aria-current={isSelected ? 'true' : undefined}
                data-scene-id={scene.id}
                className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-left text-xs font-medium transition-colors ${
                  isSelected
                    ? 'bg-white/[0.1] text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#FAFAFA]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {motionSource && (
                    <Clapperboard
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: accent || '#E11D48' }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{scene.name}</span>
                </span>
                <span className="font-mono text-[11px] text-[#71717A] tabular-nums shrink-0">
                  {isProgram && state.studioMode
                    ? 'PGM'
                    : isPreview
                      ? 'PRV'
                      : sceneIdx < 9
                        ? `${sceneIdx + 1}`
                        : `${scene.sources.length}`}
                </span>
              </button>
              {state.scenes.length > 1 && (
                <button
                  type="button"
                  onClick={() => onDeleteScene(scene.id)}
                  aria-label={`Delete scene ${scene.name}`}
                  className="p-1 rounded-lg text-[#52525B] hover:text-[#FB7185] hover:bg-white/[0.05] opacity-70 group-hover:opacity-100 transition-opacity shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );

  // Reusable Sources Panel
  const sourcesPanel = (
    <section
      aria-label="Sources"
      className={`flex-1 flex flex-col min-h-0 ${
        isVerticalWorkspace ? 'min-h-[120px] border-b border-white/[0.06]' : ''
      }`}
    >
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.06] shrink-0">
        <h2 className="font-display text-xs font-semibold tracking-wide text-[#FAFAFA]">Sources</h2>
        <button
          type="button"
          onClick={() => setAddSourceOpen(true)}
          aria-label="Add source"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-[#E4E4E7] hover:text-[#FAFAFA] hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Source</span>
        </button>
      </div>

      <ul className="flex-1 p-1.5 space-y-0.5 overflow-y-auto" data-testid="sources-list">
        {editableScene && editableScene.sources.length === 0 ? (
          <li className="px-3 py-5 text-center text-xs text-[#71717A]">
            No sources in this scene. Click Add Source to begin compositing.
          </li>
        ) : (
          [...(editableScene?.sources || [])].reverse().map((src, visualIdx, arr) => {
            const selected = src.id === state.selectedSourceId;
            return (
              <li
                key={src.id}
                className={`group flex items-center gap-1 rounded-xl px-2 py-1.5 transition-colors ${
                  selected ? 'bg-white/[0.1]' : 'hover:bg-white/[0.04]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSource(src.id)}
                  className="flex-1 min-w-0 flex items-center gap-2 text-left py-0.5 focus-visible:outline-none"
                >
                  <SourceKindIcon kind={src.kind} />
                  <span
                    className={`text-xs truncate ${
                      src.visible ? 'text-[#E4E4E7]' : 'text-[#52525B] line-through'
                    }`}
                  >
                    {src.name}
                  </span>
                </button>

                <div className="flex items-center shrink-0">
                  <div
                    className={`flex items-center ${
                      selected ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={visualIdx === 0}
                      onClick={() => onReorderSource(editableScene.id, src.id, 'up')}
                      aria-label={`Move ${src.name} up`}
                      className="p-1 text-[#A1A1AA] hover:text-[#FAFAFA] disabled:opacity-25 transition-colors"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={visualIdx === arr.length - 1}
                      onClick={() => onReorderSource(editableScene.id, src.id, 'down')}
                      aria-label={`Move ${src.name} down`}
                      className="p-1 text-[#A1A1AA] hover:text-[#FAFAFA] disabled:opacity-25 transition-colors"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSource(editableScene.id, src.id, { locked: !src.locked })
                      }
                      aria-label={src.locked ? `Unlock ${src.name}` : `Lock ${src.name}`}
                      aria-pressed={src.locked}
                      className="p-1 text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors"
                    >
                      {src.locked ? (
                        <Lock className="w-3 h-3 text-[#F59E0B]" />
                      ) : (
                        <Unlock className="w-3 h-3 opacity-60" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSource(editableScene.id, src.id)}
                      aria-label={`Remove ${src.name}`}
                      className="p-1 text-[#71717A] hover:text-[#FB7185] transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSource(editableScene.id, src.id, { visible: !src.visible })
                    }
                    aria-label={src.visible ? `Hide ${src.name}` : `Show ${src.name}`}
                    aria-pressed={!src.visible}
                    className="p-1 text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors"
                  >
                    {src.visible ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-[#52525B]" />
                    )}
                  </button>
                </div>
              </li>
            );
          })
        )}
      </ul>
    </section>
  );

  // Reusable Stage Header with Dock Collapse Toggles, Quick Search, & Clean 2027 Popover Menus
  const stageHeader = (
    <div className="px-2 md:px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA] shrink-0">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        {!isSimpleMode && !isVerticalWorkspace && responsiveTier === 'desktop' && (
          <button
            type="button"
            data-testid="toggle-left-dock-btn"
            aria-label={paneSizes.leftCollapsed ? 'Show Scenes & Sources dock' : 'Hide Scenes & Sources dock'}
            aria-pressed={!paneSizes.leftCollapsed}
            title={paneSizes.leftCollapsed ? 'Show Scenes & Sources dock' : 'Hide Scenes & Sources dock'}
            onClick={() =>
              setPaneSizes((prev) => ({ ...prev, leftCollapsed: !prev.leftCollapsed }))
            }
            className="p-1.5 rounded-lg bg-[#111116] hover:bg-[#191920] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors shrink-0"
          >
            {paneSizes.leftCollapsed ? (
              <PanelLeftOpen className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        )}

        <Gamepad2 className="w-3.5 h-3.5 text-[#FAFAFA] shrink-0" aria-hidden="true" />
        {editingGame ? (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              list="known-games-datalist"
              value={state.settings.activeGameName}
              onChange={(e) => onChangeGameName(e.target.value)}
              onBlur={() => setEditingGame(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditingGame(false);
              }}
              aria-label="Active game title"
              autoFocus
              className="px-2.5 py-1 rounded-lg bg-[#16161B] border border-white/30 text-xs text-[#FAFAFA] w-44 focus:outline-none"
            />
            <datalist id="known-games-datalist">
              {KNOWN_GAMES.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditingGame(true)}
            title="Click to change or override detected game name"
            className="font-semibold text-[#FAFAFA] hover:text-white/80 transition-colors truncate max-w-[160px] sm:max-w-[200px]"
          >
            {state.settings.activeGameName || 'Select Game'}
          </button>
        )}
        <span aria-hidden="true" className="text-[#52525B]">·</span>
        <span className="font-mono text-[#D4D4D8] tabular-nums">{resSpec.shortLabel}</span>
        <span aria-hidden="true" className="text-[#52525B]">·</span>
        <span
          data-testid="stage-aspect-ratio-label"
          className={`font-mono tabular-nums ${
            widescreenInfo.isExact16x9 ? 'text-emerald-400' : 'text-amber-300'
          }`}
        >
          {widescreenInfo.ratioLabel}
        </span>
        {!widescreenInfo.isExact16x9 && onLock16x9Resolution && !isRecording && (
          <button
            type="button"
            data-testid="stage-lock-16x9-btn"
            onClick={onLock16x9Resolution}
            title={`Snap output back to ${widescreenInfo.nearest16x9.label}`}
            className="px-2 py-0.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[11px] font-medium text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
          >
            Lock 16:9
          </button>
        )}
        <span aria-hidden="true" className="text-[#52525B]">·</span>
        <span className="font-mono tabular-nums">{state.settings.fps} fps</span>
        <span aria-hidden="true" className="text-[#52525B] hidden sm:inline">·</span>
        <span className="font-mono hidden sm:inline">{formatSpec.codecLabel}</span>
      </div>

      <div
        ref={stageMenuBarRef}
        className="flex items-center justify-end gap-1.5 min-w-0 max-w-full"
      >
        {/* 1-Click Segmented Experience Switch: Simple | Pro Studio */}
        {onChangeExperienceMode && (
          <div
            role="group"
            aria-label="Studio workspace mode"
            className="inline-flex items-center p-0.5 rounded-xl bg-[#0D0E13] border border-white/[0.09] shrink-0"
          >
            <button
              type="button"
              data-testid="mode-toggle-simple"
              aria-pressed={isSimpleMode}
              onClick={() => onChangeExperienceMode('simple')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                isSimpleMode
                  ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              Simple
            </button>
            <button
              type="button"
              data-testid="mode-toggle-pro"
              aria-pressed={!isSimpleMode}
              onClick={() => onChangeExperienceMode('pro')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                !isSimpleMode
                  ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              Pro Studio
            </button>
          </div>
        )}

        {/* Live Self-Healing FPS Guardrail Toggle */}
        {onToggleAutoProtectFps && (
          <button
            type="button"
            data-testid="toggle-autoprotect-fps-btn"
            aria-pressed={state.settings.autoProtectFps !== false}
            onClick={onToggleAutoProtectFps}
            title="Automatically lightens background encoder load if your game ever needs extra GPU headroom"
            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              state.settings.autoProtectFps !== false
                ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                : 'bg-[#111116] text-[#A1A1AA] border-white/[0.08] hover:text-[#FAFAFA]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" aria-hidden="true" />
            <span>FPS Guard {state.settings.autoProtectFps !== false ? 'On' : 'Off'}</span>
          </button>
        )}

        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            data-testid="open-command-palette-btn"
            aria-label="Quick menu search"
            title="Quick jump to any menu or tool (Ctrl+K)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#111116] text-[#A1A1AA] border border-white/[0.08] hover:text-[#FAFAFA] hover:bg-[#191920] transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline">Menu</span>
            <kbd className="hidden sm:inline font-mono text-[10px] text-[#71717A] ml-0.5">⌘K</kbd>
          </button>
        )}

        {!isSimpleMode && (
        <>
        {/* Menu 1: Capture (Sources, 100GB+ Storage, Automation & Safety) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenStageMenu((cur) => toggleMenuSelection(cur, 'capture'))}
            aria-expanded={openStageMenu === 'capture'}
            aria-haspopup="menu"
            data-testid="studio-menu-capture"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap border ${
              privacyShieldActive
                ? 'bg-[#E11D48]/15 text-[#FDA4AF] border-[#E11D48]/40'
                : openStageMenu === 'capture'
                  ? 'bg-white/[0.12] text-[#FAFAFA] border-white/[0.18]'
                  : 'bg-[#111116] text-[#D4D4D8] border-white/[0.08] hover:text-[#FAFAFA] hover:bg-[#191920]'
            }`}
          >
            <span>{altTabBannerLabel ? 'Alt+Tab Guard' : 'Capture'}</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-150 ${
                openStageMenu === 'capture' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {openStageMenu === 'capture' && (
            <div
              role="menu"
              data-testid="studio-menu-capture-panel"
              className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-76 max-w-[calc(100vw-24px)] rounded-2xl kexo-menu-popover p-2 space-y-0.5 z-40"
            >
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Inputs &amp; Storage
              </div>

              {onOpenRecordingSetup && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenRecordingSetup();
                    setOpenStageMenu(null);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
                >
                  <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                    <Sliders className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                    <span>Recording Setup (Sources &amp; Audio)</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#34D399]">Configure</span>
                </button>
              )}

              {onOpenAutoConfig && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="studio-menu-autoconfig-btn"
                  onClick={() => {
                    onOpenAutoConfig();
                    setOpenStageMenu(null);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
                >
                  <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                    <Sparkles className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                    <span>Hardware Auto-Config Wizard</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#38BDF8]">Scan PC</span>
                </button>
              )}

              {hasLastSessionReport && onOpenLastSessionReport && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="studio-menu-session-report-btn"
                  onClick={() => {
                    onOpenLastSessionReport();
                    setOpenStageMenu(null);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
                >
                  <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                    <Film className="w-3.5 h-3.5 text-[#A78BFA]" aria-hidden="true" />
                    <span>Last Session Debrief</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#A78BFA]">View</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onPickDiskDirectory();
                  setOpenStageMenu(null);
                }}
                data-testid="pick-disk-folder-btn"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <HardDrive className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                  <span>100GB+ Disk Folder</span>
                </span>
                <span className="font-mono text-[10px] text-[#34D399] truncate max-w-[90px]">
                  {diskTargetInfo.mode === 'direct-disk' ? 'SSD Direct' : 'OPFS Auto'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={onToggleDualCanvasVertical}
                data-testid="toggle-dual-canvas-btn"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <RectangleVertical className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                  <span>Dual-Canvas (16:9 + 9:16)</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    state.settings.dualCanvasVerticalEnabled ? 'text-[#34D399]' : 'text-[#71717A]'
                  }`}
                >
                  {state.settings.dualCanvasVerticalEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              {onToggleSecondaryCamera && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onToggleSecondaryCamera();
                    setOpenStageMenu(null);
                  }}
                  data-testid="toggle-secondary-cam-menu-btn"
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
                >
                  <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                    <Camera className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                    <span>2nd / Hand Camera</span>
                  </span>
                  <span
                    className={`font-mono text-[10px] ${
                      secondaryCameraLive ? 'text-[#34D399]' : 'text-[#71717A]'
                    }`}
                  >
                    {secondaryCameraLive ? 'Live' : 'Off'}
                  </span>
                </button>
              )}

              <div className="my-1.5 border-t border-white/[0.07]" />
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Automation &amp; Safety
              </div>

              {onToggleAutoCaptureOnGame && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={onToggleAutoCaptureOnGame}
                  data-testid="toggle-autocapture-game-btn"
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
                >
                  <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                    <Monitor className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                    <span>Auto-Capture When Game Launches</span>
                  </span>
                  <span
                    className={`font-mono text-[10px] ${
                      state.settings.autoCaptureOnGameLaunch !== false
                        ? 'text-[#34D399]'
                        : 'text-[#71717A]'
                    }`}
                  >
                    {state.settings.autoCaptureOnGameLaunch !== false ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={onToggleAutoRecordOnGame}
                data-testid="toggle-autorecord-game-btn"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <Sparkles className="w-3.5 h-3.5 text-[#FB7185]" aria-hidden="true" />
                  <span>Auto-Record on Game Launch</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    state.settings.autoRecordOnGameLaunch ? 'text-[#34D399]' : 'text-[#71717A]'
                  }`}
                >
                  {state.settings.autoRecordOnGameLaunch ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={onToggleAudioSpikeAutoHighlight}
                data-testid="toggle-audio-spike-btn"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <Bookmark className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                  <span>Audio-Spike Auto-Highlights</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    state.settings.autoHighlightOnAudioSpike ? 'text-[#34D399]' : 'text-[#71717A]'
                  }`}
                >
                  {state.settings.autoHighlightOnAudioSpike ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={onTogglePrivacyShield}
                data-testid="privacy-shield-btn"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  {privacyShieldActive ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-[#FB7185]" aria-hidden="true" />
                  ) : (
                    <Shield className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                  )}
                  <span>Privacy Shield ({state.settings.hotkeys.privacyShield})</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    privacyShieldActive ? 'text-[#FB7185]' : 'text-[#71717A]'
                  }`}
                >
                  {privacyShieldActive ? 'ACTIVE' : 'Standby'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  if (companionConnected) {
                    onStatusNotice(
                      'Windows Companion active — Auto Game Detect, In-Game HUD & Global Hotkeys running.'
                    );
                  } else {
                    onConnectCompanion();
                  }
                }}
                onDoubleClick={onOpenInstaller}
                data-testid="companion-status-btn"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <Radio
                    className={`w-3.5 h-3.5 ${
                      companionConnected ? 'text-[#34D399]' : 'text-[#A1A1AA]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Windows Companion</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    companionConnected ? 'text-[#34D399]' : 'text-[#71717A]'
                  }`}
                >
                  {companionConnected ? 'Connected' : 'Connect'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Menu 2: Broadcast (Co-Stream Guest, Phone Remote, Instant Replay & Live Setup) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenStageMenu((cur) => toggleMenuSelection(cur, 'broadcast'))}
            aria-expanded={openStageMenu === 'broadcast'}
            aria-haspopup="menu"
            data-testid="studio-menu-broadcast"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap border ${
              openStageMenu === 'broadcast'
                ? 'bg-white/[0.12] text-[#FAFAFA] border-white/[0.18]'
                : 'bg-[#111114] text-[#D4D4D8] border-white/[0.08] hover:text-[#FAFAFA] hover:bg-[#18181D]'
            }`}
          >
            <span>Broadcast</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-150 ${
                openStageMenu === 'broadcast' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {openStageMenu === 'broadcast' && (
            <div
              role="menu"
              data-testid="studio-menu-broadcast-panel"
              className="absolute left-1/2 -translate-x-1/2 sm:left-auto sm:right-0 sm:translate-x-0 mt-1.5 w-76 max-w-[calc(100vw-24px)] rounded-2xl kexo-menu-popover p-2 space-y-0.5 z-40"
            >
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Co-Stream &amp; Remote
              </div>

              {onOpenGuestRoom && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenGuestRoom();
                    setOpenStageMenu(null);
                  }}
                  data-testid="open-guest-room-btn"
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
                >
                  <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                    <Users className="w-3.5 h-3.5 text-[#FB7185]" aria-hidden="true" />
                    <span>Co-Stream Guest Cam</span>
                  </span>
                  <span
                    className={`font-mono text-[10px] ${
                      guestConnected ? 'text-[#34D399]' : 'text-[#FB7185]'
                    }`}
                  >
                    {guestConnected ? 'LIVE' : 'Invite'}
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenRemoteDeck();
                  setOpenStageMenu(null);
                }}
                data-testid="open-remote-deck-btn"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <Smartphone className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                  <span>Phone Stream Deck</span>
                </span>
                <span className="font-mono text-[10px] text-[#38BDF8]">QR Pair</span>
              </button>

              <div className="my-1.5 border-t border-white/[0.07]" />
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Instant Replay &amp; Live
              </div>

              <button
                type="button"
                role="menuitem"
                data-testid="instant-replay-btn"
                onClick={() => {
                  if (instantReplayFeed) {
                    onStopInstantReplay();
                  } else {
                    onTriggerInstantReplay();
                  }
                  setOpenStageMenu(null);
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <Play className="w-3.5 h-3.5 text-[#FB7185]" aria-hidden="true" />
                  <span>{instantReplayFeed ? 'Stop On-Stream Replay' : 'Play On-Stream Replay'}</span>
                </span>
                <span className="font-mono text-[10px] text-[#A1A1AA]">
                  {replayBufferActive ? 'Ready' : 'Enable Buffer'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                data-testid="instant-replay-slowmo-btn"
                onClick={onToggleInstantReplaySlowMo}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <History className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                  <span>Instant Replay Slow-Mo (0.5x)</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    instantReplaySlowMo ? 'text-[#FBBF24]' : 'text-[#71717A]'
                  }`}
                >
                  {instantReplaySlowMo ? 'ON' : '1.0x'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenManageBroadcast();
                  setOpenStageMenu(null);
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <Radio className="w-3.5 h-3.5 text-[#E11D48]" aria-hidden="true" />
                  <span>Stream Destination Setup</span>
                </span>
                <span className="font-mono text-[10px] text-[#A1A1AA]">
                  {isLive ? 'LIVE' : 'Configure'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Menu 3: View (Monitor Layout, Studio Mode, Preview Eco & HUD) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenStageMenu((cur) => toggleMenuSelection(cur, 'view'))}
            aria-expanded={openStageMenu === 'view'}
            aria-haspopup="menu"
            data-testid="studio-menu-view"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap border ${
              openStageMenu === 'view'
                ? 'bg-white/[0.12] text-[#FAFAFA] border-white/[0.18]'
                : 'bg-[#111114] text-[#D4D4D8] border-white/[0.08] hover:text-[#FAFAFA] hover:bg-[#18181D]'
            }`}
          >
            <span>View</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-150 ${
                openStageMenu === 'view' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {openStageMenu === 'view' && (
            <div
              role="menu"
              data-testid="studio-menu-view-panel"
              className="absolute right-0 mt-1.5 w-76 max-w-[calc(100vw-24px)] rounded-2xl kexo-menu-popover p-2 space-y-0.5 z-40"
            >
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Workspace Layout
              </div>

              {(
                [
                  { id: 'auto', label: 'Auto-Detect Monitor', icon: Monitor },
                  { id: 'widescreen', label: 'Widescreen Studio', icon: RectangleHorizontal },
                  { id: 'vertical', label: 'Vertical Side Monitor', icon: RectangleVertical },
                ] as { id: StudioLayoutPref; label: string; icon: typeof Monitor }[]
              ).map(({ id, label, icon: Icon }) => {
                const selected = (state.settings.studioLayout || 'auto') === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    data-testid={`layout-opt-${id}`}
                    onClick={() => {
                      onChangeStudioLayout(id);
                      setOpenStageMenu(null);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition-colors ${
                      selected
                        ? 'bg-white/[0.09] text-[#FAFAFA] font-medium'
                        : 'text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                      <span>{label}</span>
                    </span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />}
                  </button>
                );
              })}

              <div className="my-1.5 border-t border-white/[0.07]" />
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Stage &amp; HUD
              </div>

              <button
                type="button"
                role="menuitem"
                data-testid="toggle-studio-mode-btn"
                onClick={() => {
                  onToggleStudioMode();
                  setOpenStageMenu(null);
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <Columns2 className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                  <span>Studio Mode (Preview + Program)</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    state.studioMode ? 'text-[#34D399]' : 'text-[#71717A]'
                  }`}
                >
                  {state.studioMode ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const next = !lowOverheadPreview;
                  setLowOverheadPreview(next);
                  onStatusNotice(
                    next
                      ? 'Eco Preview ON — lighter preview load during heavy games (full resolution still recorded)'
                      : '60fps Preview ON — smooth live preview'
                  );
                }}
                data-testid="eco-preview-btn"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <Zap className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                  <span>Preview Performance</span>
                </span>
                <span className="font-mono text-[10px] text-[#A1A1AA]">
                  {lowOverheadPreview ? 'Eco' : '60fps'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                data-testid="auto-pause-preview-btn"
                onClick={() => {
                  const nextWake = !manualPreviewWake;
                  setManualPreviewWake(nextWake);
                  onStatusNotice(
                    nextWake
                      ? 'Live preview kept awake during recording'
                      : 'Zero-GPU Auto-Pause enabled — preview sleeps during gameplay recording'
                  );
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <Shield className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                  <span>Auto-Pause Preview in Games</span>
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    !manualPreviewWake && state.settings.autoPausePreviewWhileGaming !== false
                      ? 'text-[#34D399]'
                      : 'text-[#71717A]'
                  }`}
                >
                  {!manualPreviewWake && state.settings.autoPausePreviewWhileGaming !== false
                    ? '0% GPU'
                    : 'Awake'}
                </span>
              </button>

              {!isVerticalCanvas && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="toggle-16x9-grid-btn"
                  onClick={() => {
                    const next = !show16x9Grid;
                    setShow16x9Grid(next);
                    setOpenStageMenu(null);
                    onStatusNotice(
                      next
                        ? '16:9 Framing & Safe-Zone Grid enabled (private non-recorded overlay)'
                        : '16:9 Framing Grid hidden'
                    );
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
                >
                  <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                    <RectangleHorizontal className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                    <span>16:9 Framing &amp; Safe-Zone Grid</span>
                  </span>
                  <span
                    className={`font-mono text-[10px] ${
                      show16x9Grid ? 'text-[#34D399]' : 'text-[#71717A]'
                    }`}
                  >
                    {show16x9Grid ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={onTogglePrivateHud}
                data-testid="toggle-private-hud-btn"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  {state.settings.privateHud.enabled ? (
                    <EyeOff className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                  )}
                  <span>Private Canvas HUD ({state.settings.hotkeys.toggleHud})</span>
                </span>
                <span className="font-mono text-[10px] text-[#A1A1AA]">
                  {state.settings.privateHud.enabled ? 'Visible' : 'Hidden'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onToggleFloatingHud();
                  setOpenStageMenu(null);
                }}
                data-testid="popout-hud-btn"
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                  <PictureInPicture2 className="w-3.5 h-3.5 text-[#FB7185]" aria-hidden="true" />
                  <span>Pop Out Floating HUD</span>
                </span>
                <span className="font-mono text-[10px] text-[#A1A1AA]">
                  {isFloatingHudOpen ? 'Open' : 'Launch'}
                </span>
              </button>

              {responsiveTier === 'desktop' && !isVerticalWorkspace && (
                <>
                  <div className="my-1 h-px bg-white/[0.06]" />
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="reset-dock-sizes-btn"
                    onClick={() => {
                      setPaneSizes({ ...DEFAULT_STUDIO_PANE_SIZES });
                      setOpenStageMenu(null);
                      onStatusNotice('Workspace dock sizes reset to default');
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-left transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 text-[#FAFAFA]">
                      <Columns2 className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                      <span>Reset Dock Widths</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#71717A]">Default</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* 1-Click OBS-Style Disable Preview (0% GPU Performance Mode) */}
        {onToggleDisablePreview && (
          <button
            type="button"
            data-testid="toggle-disable-preview-btn"
            aria-pressed={Boolean(state.settings.disablePreviewMode)}
            onClick={onToggleDisablePreview}
            title={
              state.settings.disablePreviewMode
                ? 'Re-enable live studio preview'
                : 'Disable live preview for 0% GPU compositor overhead while gaming'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
              state.settings.disablePreviewMode
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                : 'bg-[#111114] text-[#D4D4D8] border-white/[0.08] hover:text-[#FAFAFA] hover:bg-[#18181D]'
            }`}
          >
            {state.settings.disablePreviewMode ? (
              <EyeOff className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
            )}
            <span>{state.settings.disablePreviewMode ? 'Preview Off' : 'Preview On'}</span>
          </button>
        )}

        {/* Toggle Right Dock (Desktop Landscape only) */}
        {responsiveTier === 'desktop' && !isVerticalWorkspace && (
          <button
            type="button"
            data-testid="toggle-right-dock-btn"
            onClick={() =>
              setPaneSizes((prev) => ({ ...prev, rightCollapsed: !prev.rightCollapsed }))
            }
            aria-label={paneSizes.rightCollapsed ? 'Show right panel' : 'Hide right panel'}
            title={paneSizes.rightCollapsed ? 'Show Audio & FX panel' : 'Hide Audio & FX panel'}
            className={`inline-flex items-center justify-center w-7 h-7 rounded-lg border transition-colors shrink-0 ${
              paneSizes.rightCollapsed
                ? 'bg-[#6366F1]/15 border-[#6366F1]/40 text-[#C7D2FE]'
                : 'bg-white/[0.03] border-white/[0.08] text-[#A1A1AA] hover:text-white hover:bg-white/[0.07]'
            }`}
          >
            {paneSizes.rightCollapsed ? (
              <PanelRightOpen className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        )}
        </>
        )}
      </div>
    </div>
  );

  // Reusable Program / Studio Mode Canvas Viewport
  const canvasViewport = (
    <div
      className={`flex items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.025)_0%,transparent_70%)] ${
        isVerticalWorkspace
          ? 'w-full px-1 py-1 shrink-0'
          : responsiveTier !== 'desktop'
            ? 'w-full px-2.5 py-2 shrink-0'
            : isSimpleMode
              ? 'flex-1 min-h-[220px] px-3 py-1.5 md:px-4 md:py-2'
              : 'flex-1 min-h-[280px] px-3 py-2 md:px-4 md:py-3'
      }`}
    >
      {state.studioMode ? (
        <div
          className={`w-full grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center ${
            isVerticalWorkspace ? 'max-w-full' : 'max-w-[1160px] h-full'
          }`}
        >
          {/* Preview Viewport */}
          <div className="space-y-1 flex flex-col items-center">
            <div className="w-full flex items-center justify-between text-xs text-[#A1A1AA]">
              <span className="font-medium text-[#FAFAFA]">Preview</span>
              <span className="truncate">{editableScene?.name}</span>
            </div>
            <div
              className={`relative rounded-xl overflow-hidden border border-white/[0.2] bg-black shadow-2xl ${
                isVerticalCanvas
                  ? 'aspect-[9/16] h-[300px] max-h-[38vh]'
                  : 'aspect-video w-full'
              }`}
            >
              <canvas
                ref={previewCanvasRef}
                width={prevBackingW}
                height={prevBackingH}
                data-testid="preview-canvas"
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                className="w-full h-full block cursor-crosshair touch-none"
              />
            </div>
          </div>

          {/* Center Transition Controls */}
          <div className="flex md:flex-col items-center justify-center gap-2 px-1">
            <button
              type="button"
              onClick={onTransitionToProgram}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Transition</span>
            </button>
            <select
              aria-label="Scene transition type"
              value={state.transitionKind}
              onChange={(e) =>
                onChangeTransition(e.target.value as TransitionKind, state.transitionDurationMs)
              }
              className="px-2 py-1 rounded-lg bg-[#16161B] border border-white/[0.1] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
            >
              <option value="fade">Fade</option>
              <option value="move">Move (Plugin)</option>
              <option value="slide">Slide</option>
              <option value="cut">Cut</option>
            </select>
            <span className="font-mono text-[11px] text-[#71717A]">
              {state.transitionDurationMs} ms
            </span>
          </div>

          {/* Program Viewport with Private Non-Recorded HUD Overlay */}
          <div className="space-y-1 flex flex-col items-center">
            <div className="w-full flex items-center justify-between text-xs text-[#A1A1AA]">
              <span className="font-medium text-[#FAFAFA]">Program Output</span>
              <span className="truncate">{programScene?.name}</span>
            </div>
            <div
              className={`relative rounded-xl overflow-hidden border border-white/[0.1] bg-black shadow-2xl ${
                isVerticalCanvas
                  ? 'aspect-[9/16] h-[300px] max-h-[38vh]'
                  : 'aspect-video w-full'
              }`}
            >
              <canvas
                ref={programCanvasRef}
                width={progBackingW}
                height={progBackingH}
                data-testid="program-canvas"
                className="w-full h-full block"
              />
              <PrivateGameHud
                config={state.settings.privateHud}
                gameName={state.settings.activeGameName}
                liveFps={authoritativeHudFps && authoritativeHudFps > 0 ? authoritativeHudFps : liveFps}
                hudFpsTelemetry={hudFpsTelemetry}
                aspectRatioLabel={widescreenInfo.ratioLabel}
                isRecording={isRecording}
                isPaused={isPaused}
                recordDurationSec={recordDurationSec}
                recordedBytes={recordedBytes}
                availableStorageBytes={availableStorageBytes}
                mbPerMinute={storageEstimate.mbPerMinute}
                resolutionShort={resSpec.shortLabel}
                codecLabel={formatSpec.codecLabel}
                isLive={isLive}
                viewerSnapshot={viewerSnapshot}
                diskTelemetry={diskTelemetry}
                diskSpaceHealth={diskSpaceHealth}
                audioDuckingEnabled={state.settings.audioDuckingEnabled}
                hotkeyStart={state.settings.hotkeys.startRecord}
                hotkeyPause={state.settings.hotkeys.pauseResume}
                inGameChatLines={inGameChatLines}
                healthWarning={healthWarning}
                hardwareTelemetry={hardwareTelemetrySnap}
                showHardwareTelemetry={Boolean(
                  state.settings.hardwareTelemetry?.enabled &&
                    state.settings.hardwareTelemetry.showInPrivateHud
                )}
                showFrameTimeGraph={Boolean(state.settings.hardwareTelemetry?.showFrameTimeGraph)}
              />
            </div>
          </div>
        </div>
      ) : (
        <div
          data-orientation={resSpec.orientation}
          data-aspect-ratio={widescreenInfo.ratioLabel}
          className={`relative rounded-xl overflow-hidden border border-white/[0.1] bg-black shadow-[0_24px_64px_-16px_rgba(0,0,0,0.85)] ${
            isVerticalCanvas
              ? isVerticalWorkspace
                ? 'aspect-[9/16] h-[32vh] min-h-[240px] max-h-[420px] w-auto'
                : 'aspect-[9/16] h-full max-h-[65vh] w-auto'
              : isVerticalWorkspace
                ? 'aspect-video w-full max-w-[min(100%,calc(36vh*16/9))]'
                : responsiveTier !== 'desktop'
                  ? 'aspect-video w-full max-w-[min(100%,calc(40vh*16/9))]'
                  : isSimpleMode
                    ? 'w-full max-w-[min(100%,1120px,calc(max(220px,100vh-448px)*16/9))] aspect-video'
                    : 'w-full max-w-[min(100%,1200px,calc((100vh-196px)*16/9))] aspect-video'
          }`}
        >
          <canvas
            ref={programCanvasRef}
            width={progBackingW}
            height={progBackingH}
            data-testid="program-canvas"
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            className="w-full h-full block cursor-move touch-none"
          />
          {show16x9Grid && !isVerticalCanvas && (
            <div
              data-testid="widescreen-16x9-grid-overlay"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10 select-none"
            >
              {/* 90% Broadcast Action-Safe 16:9 Perimeter */}
              <div className="absolute inset-[5%] border border-dashed border-sky-400/35 rounded-sm" />
              {/* Rule-of-Thirds Vertical & Horizontal Guides */}
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/18" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/18" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/18" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/18" />
              {/* Center Crosshair */}
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-px bg-sky-400/60" />
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-5 w-px bg-sky-400/60" />
              <span className="absolute bottom-[5.5%] left-[5.5%] font-mono text-[10px] text-sky-300/75 tracking-wide">
                16:9 SAFE FRAME · {resSpec.width}×{resSpec.height}
              </span>
            </div>
          )}
          <PrivateGameHud
            config={state.settings.privateHud}
            gameName={state.settings.activeGameName}
            liveFps={authoritativeHudFps && authoritativeHudFps > 0 ? authoritativeHudFps : liveFps}
            hudFpsTelemetry={hudFpsTelemetry}
            aspectRatioLabel={widescreenInfo.ratioLabel}
            isRecording={isRecording}
            isPaused={isPaused}
            recordDurationSec={recordDurationSec}
            recordedBytes={recordedBytes}
            availableStorageBytes={availableStorageBytes}
            mbPerMinute={storageEstimate.mbPerMinute}
            resolutionShort={resSpec.shortLabel}
            codecLabel={formatSpec.codecLabel}
            isLive={isLive}
            viewerSnapshot={viewerSnapshot}
            diskTelemetry={diskTelemetry}
            diskSpaceHealth={diskSpaceHealth}
            audioDuckingEnabled={state.settings.audioDuckingEnabled}
            hotkeyStart={state.settings.hotkeys.startRecord}
            hotkeyPause={state.settings.hotkeys.pauseResume}
            inGameChatLines={inGameChatLines}
            healthWarning={healthWarning}
            hardwareTelemetry={hardwareTelemetrySnap}
            showHardwareTelemetry={Boolean(
              state.settings.hardwareTelemetry?.enabled &&
                state.settings.hardwareTelemetry.showInPrivateHud
            )}
            showFrameTimeGraph={Boolean(state.settings.hardwareTelemetry?.showFrameTimeGraph)}
          />
          {state.settings.disablePreviewMode ? (
            <div
              data-testid="preview-disabled-overlay"
              className="absolute inset-0 z-20 bg-[#070709] flex flex-col items-center justify-center gap-3 px-6 text-center"
            >
              <div className="w-10 h-10 rounded-xl border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-center text-emerald-400">
                <EyeOff className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1 max-w-sm">
                <div className="text-sm font-semibold text-[#FAFAFA]">
                  Preview Disabled · 0% GPU Overhead
                </div>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  Studio preview rendering is off so your game gets 100% of GPU performance. Native hardware recording and 2K60 streaming still run at full FPS.
                </p>
              </div>
              {onToggleDisablePreview && (
                <button
                  type="button"
                  data-testid="reenable-preview-btn"
                  onClick={onToggleDisablePreview}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] transition-colors whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Enable Preview</span>
                </button>
              )}
            </div>
          ) : previewPower.mode === 'paused-native-gpu' && (
            <div
              data-testid="preview-paused-overlay"
              className="absolute inset-0 z-20 bg-[#070709]/82 backdrop-blur-md flex flex-col items-center justify-center gap-2.5 px-4 text-center"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#34D399]">
                <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Preview Sleeping · Max Game FPS</span>
              </span>
              <p className="text-[11px] text-[#A1A1AA] max-w-xs">
                Recording continues at full {resSpec.shortLabel} {state.settings.fps} FPS directly on your GPU while Kexo uses near-0% preview resources.
              </p>
              <button
                type="button"
                onClick={() => setManualPreviewWake(true)}
                className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[11px] font-medium text-[#FAFAFA] transition-colors"
              >
                Wake Live Preview
              </button>
            </div>
          )}
          {preRollRemainingSec > 0 && (
            <div
              aria-live="assertive"
              className="absolute inset-0 z-30 bg-[#09090B]/70 backdrop-blur-sm flex flex-col items-center justify-center gap-2 pointer-events-none"
            >
              <span className="text-xs font-medium uppercase tracking-widest text-[#A1A1AA]">
                Starting Recording
              </span>
              <span className="font-display text-7xl font-bold text-[#FAFAFA] tabular-nums">
                {preRollRemainingSec}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );

  // VERTICAL MONITOR WORKSPACE (Portrait OBS-Style: Top Hero Canvas + 3-Column Command Deck + Bottom Stats Strip)
  if (isVerticalWorkspace) {
    return (
      <div
        data-studio-layout="vertical"
        className="flex-1 flex flex-col min-h-0 overflow-y-auto md:overflow-hidden bg-[#09090B] p-2.5 gap-2.5"
      >
        {/* Top Hero: Stage Header + Full-Width 16:9 Live Program Canvas */}
        <div className="rounded-2xl kexo-panel border border-white/[0.07] p-2 flex flex-col gap-1.5 shrink-0">
          {stageHeader}
          {canvasViewport}
        </div>

        {/* Middle 3-Column OBS-Style Command Deck */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(205px,28%)_minmax(225px,33%)_minmax(250px,39%)] gap-2.5 md:overflow-hidden">
          {/* Col 1: Scenes + Sources + Audio Mixer */}
          <aside className="rounded-2xl kexo-panel border border-white/[0.07] flex flex-col min-h-[420px] md:min-h-0 overflow-hidden">
            {scenesPanel}
            {sourcesPanel}
            <div className="max-h-[38%] overflow-y-auto shrink-0">
              <AudioMixerPanel
                channels={state.audioChannels}
                mediaEngine={mediaEngine}
                isVisible={isVisible}
                micLive={micLive}
                vocalPreset={state.settings.vocalChain?.preset || 'broadcast'}
                onToggleMicLive={onToggleMicCapture}
                onUpdateChannel={onUpdateAudioChannel}
                onChangeVocalPreset={onChangeVocalPreset}
                onOpenSoundCheck={onOpenSoundCheck}
              />
            </div>
          </aside>

          {/* Col 2: Live Control / Source Inspector + Broadcast Controls Stack */}
          <div className="rounded-2xl kexo-panel border border-white/[0.07] flex flex-col min-h-[420px] md:min-h-0 overflow-hidden">
            <VerticalLiveControlDeck
              streamConfig={streamConfig}
              settings={state.settings}
              isLive={isLive}
              liveDurationSec={liveDurationSec}
              liveStats={liveStats}
              viewerPlatform={viewerPlatform}
              viewerTarget={viewerTarget}
              viewerSnapshot={viewerSnapshot}
              viewerLoading={viewerLoading}
              isRecording={isRecording}
              isPaused={isPaused}
              recordDurationSec={recordDurationSec}
              studioMode={state.studioMode}
              replayBufferActive={replayBufferActive}
              privacyShieldActive={privacyShieldActive}
              displayLive={displayLive}
              cameraLive={cameraLive}
              selectedSource={selectedSource}
              onUpdateSelectedSource={(patch) => {
                if (editableScene && selectedSource) {
                  onUpdateSource(editableScene.id, selectedSource.id, patch);
                }
              }}
              onSetViewerTrack={onSetViewerTrack}
              onRefreshViewers={onRefreshViewers}
              onStartBroadcast={onStartBroadcast}
              onStopBroadcast={onStopBroadcast}
              onToggleRecord={onToggleRecord}
              onTogglePause={onTogglePause}
              onToggleStudioMode={onToggleStudioMode}
              onToggleReplayBuffer={onToggleReplayBuffer}
              onTogglePrivacyShield={onTogglePrivacyShield}
              onToggleDisplayCapture={onToggleDisplayCapture}
              onToggleCameraCapture={onToggleCameraCapture}
              onOpenManageBroadcast={onOpenManageBroadcast}
              onOpenSettings={onOpenSettings}
            />
          </div>

          {/* Col 3: Full-Height Real-Time Live Chat Dock */}
          <div className="rounded-2xl kexo-panel border border-white/[0.07] flex flex-col min-h-[420px] md:min-h-0 overflow-hidden">
            <LiveChatDock
              user={authUser}
              authReady={authReady}
              defaultTab={streamConfig.platformId === 'twitch' ? 'twitch' : 'youtube'}
              youtubeVideoId={youtubeVideoId}
              viewerSnapshot={viewerSnapshot}
              onChangeYouTubeVideoId={onChangeYouTubeVideoId}
              onTwitchChannelChange={(ch) => onSetViewerTrack('twitch', ch)}
              pinnedChat={pinnedChat}
              onPinChat={onPinChat}
              onStatusNotice={onStatusNotice}
              showInGameChat={state.settings.privateHud.showInGameChat !== false}
              onToggleInGameChat={onToggleInGameChatHud}
              onUnifiedMessagesChange={onUnifiedChatChange}
              compactHeader
            />
          </div>
        </div>

        {/* Bottom Broadcast Stats Strip */}
        {(() => {
          const recMetrics = mediaEngine.getRecordingMetrics();
          const captureModeLabel = isRecording
            ? isNativeGpuRecording
              ? 'Native FFmpeg GPU'
              : recMetrics.isDirectPassthrough
                ? 'Zero-Copy GPU'
                : 'Hardware WebCodecs'
            : isNativeDesktopHost &&
                (state.settings.recordingCaptureMode === 'native-gpu-ffmpeg' ||
                  state.settings.nativeGpuDirectCapture)
              ? 'Native FFmpeg GPU'
              : state.settings.recordingCaptureMode === 'scene-compositor'
                ? 'Studio Scene'
                : 'Hardware WebCodecs';
          const sysAudioOn = state.settings.recordSystemAudio !== false;
          const micAudioOn = Boolean(state.settings.recordMicAudio || micLive);
          const rawBypass = isRecording && mediaEngine.isUsingRawGameAudioBypass();
          const audioStatusLabel =
            sysAudioOn && micAudioOn
              ? 'Game + Mic'
              : sysAudioOn
                ? rawBypass
                  ? 'Native Game Audio'
                  : 'Game Audio'
                : micAudioOn
                  ? 'Mic Only'
                  : 'Audio Muted';
          return (
            <StudioStatsBar
              liveFps={
                authoritativeHudFps && authoritativeHudFps > 0
                  ? authoritativeHudFps
                  : isRecording && recMetrics.encodedFps > 0
                    ? recMetrics.encodedFps
                    : liveFps
              }
              targetFps={state.settings.fps}
              gameFps={hudFpsTelemetry?.gameFps ?? null}
              recFps={hudFpsTelemetry?.recFps ?? null}
              fpsIsLiveMeasured={hudFpsTelemetry?.isLiveMeasured ?? true}
              aspectRatioLabel={widescreenInfo.ratioLabel}
              resolutionShort={resSpec.shortLabel}
              codecLabel={isRecording ? recMetrics.encoderLabel : formatSpec.codecLabel}
              captureModeLabel={captureModeLabel}
              audioStatusLabel={audioStatusLabel}
              droppedFrames={recMetrics.droppedFrames}
              dropRatePct={recMetrics.dropRatePct}
              writeRateMBps={recMetrics.writeRateMBps}
              mbPerMinute={storageEstimate.mbPerMinute}
              availableStorageBytes={availableStorageBytes}
              isLive={isLive}
              liveDurationSec={liveDurationSec}
              liveStats={liveStats}
              targetStreamBitrateKbps={streamConfig.bitrateKbps}
              viewerSnapshot={viewerSnapshot}
              isRecording={isRecording}
              isPaused={isPaused}
              recordDurationSec={recordDurationSec}
              recordedBytes={recordedBytes}
            />
          );
        })()}

        <AddSourceModal
          open={addSourceOpen}
          onClose={() => setAddSourceOpen(false)}
          onAdd={onAddSource}
        />
        <ObsImportModal
          open={obsImportOpen}
          onClose={() => setObsImportOpen(false)}
          onCommitImport={onImportObsCollection}
        />
      </div>
    );
  }

  // Reusable Compact / Desktop Action Bar below the live canvas
  const studioActionBar = (
    <div className="px-2.5 sm:px-3 pb-2.5 pt-1 flex justify-center shrink-0">
      <div className="w-full max-w-[1200px] rounded-2xl bg-[#0E0E12]/94 backdrop-blur-xl border border-white/[0.08] shadow-[0_14px_36px_rgba(0,0,0,0.55)] px-2.5 sm:px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        {/* Left: Essential Capture Feeds */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleDisplayCapture}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              displayLive
                ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30 hover:bg-[#10B981]/25'
                : 'bg-[#181820] text-[#FAFAFA] border border-white/[0.08] hover:bg-[#22222C]'
            }`}
          >
            {displayLive ? (
              <MonitorOff className="w-3.5 h-3.5" />
            ) : (
              <Monitor className="w-3.5 h-3.5" />
            )}
            <span>{displayLive ? 'Stop Capture' : 'Capture Game'}</span>
          </button>

          {onOpenCaptureSourcePicker && (
            <button
              type="button"
              onClick={onOpenCaptureSourcePicker}
              data-testid="choose-capture-window-btn"
              title="Manually pick a specific game window or monitor"
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-[#181820] text-[#D4D4D8] border border-white/[0.08] hover:bg-[#22222C] transition-colors whitespace-nowrap shrink-0"
            >
              <span>Choose Window</span>
            </button>
          )}

          {onToggleAutoCaptureOnGame && (
            <button
              type="button"
              onClick={onToggleAutoCaptureOnGame}
              aria-pressed={state.settings.autoCaptureOnGameLaunch !== false}
              data-testid="toggle-auto-capture-game-bar-btn"
              title="Automatically start Game Capture whenever a game launches"
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                state.settings.autoCaptureOnGameLaunch !== false
                  ? 'bg-[#10B981]/12 text-[#34D399] border border-[#10B981]/28 hover:bg-[#10B981]/20'
                  : 'bg-[#181820] text-[#A1A1AA] border border-white/[0.08] hover:bg-[#22222C]'
              }`}
            >
              <span>
                Auto Capture: {state.settings.autoCaptureOnGameLaunch !== false ? 'ON' : 'OFF'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleCameraCapture}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              cameraLive
                ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30 hover:bg-[#10B981]/25'
                : 'bg-[#181820] text-[#E4E4E7] border border-white/[0.08] hover:bg-[#22222C]'
            }`}
          >
            {cameraLive ? (
              <CameraOff className="w-3.5 h-3.5" />
            ) : (
              <Camera className="w-3.5 h-3.5" />
            )}
            <span>{cameraLive ? 'Stop Cam' : 'Camera'}</span>
          </button>

          {onOpenRecordingSetup && (
            <button
              type="button"
              data-testid="open-recording-setup-btn"
              onClick={onOpenRecordingSetup}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#181820] text-[#E4E4E7] border border-white/[0.08] hover:bg-[#22222C] transition-colors whitespace-nowrap shrink-0"
            >
              <Sliders className="w-3.5 h-3.5 text-[#34D399]" />
              <span>Setup</span>
            </button>
          )}
        </div>

        {/* Right: Secondary Session Tools (Pause, Chapter, Replay Buffer, Screenshot — Start/Stop lives solely in Top Bar) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {isRecording && (
            <button
              type="button"
              onClick={onTogglePause}
              title={`Shortcut: ${state.settings.hotkeys.pauseResume}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#181820] border border-white/[0.1] text-[#FAFAFA] hover:bg-[#22222C] transition-colors whitespace-nowrap shrink-0"
            >
              {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{isPaused ? 'Resume' : 'Pause'}</span>
            </button>
          )}

          {isRecording && chapterPluginActive && (
            <button
              type="button"
              onClick={onAddChapterMarker}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#181820] border border-white/[0.08] text-[#E4E4E7] hover:bg-[#22222C] transition-colors whitespace-nowrap shrink-0"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Chapter</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleReplayBuffer}
            aria-pressed={replayBufferActive}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              replayBufferActive
                ? 'bg-white/[0.12] text-[#FAFAFA] border border-white/25 hover:bg-white/[0.18]'
                : 'bg-[#181820] text-[#D4D4D8] border border-white/[0.08] hover:bg-[#22222C]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {replayBufferActive
                ? `Replay (${state.settings.replayBufferSeconds}s)`
                : 'Replay'}
            </span>
          </button>

          {replayBufferActive && (
            <button
              type="button"
              onClick={onSaveReplay}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#FAFAFA] hover:bg-white text-[#09090B] transition-colors whitespace-nowrap shrink-0"
            >
              <span>Save Clip</span>
            </button>
          )}

          <button
            type="button"
            onClick={onTakeScreenshot}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#181820] border border-white/[0.08] text-[#E4E4E7] hover:bg-[#22222C] transition-colors whitespace-nowrap shrink-0"
          >
            <Scan className="w-3.5 h-3.5" />
            <span>Screenshot</span>
          </button>
        </div>
      </div>
    </div>
  );

  // Reusable Live Performance Strip
  const renderStatsBar = () => {
    const recMetrics = mediaEngine.getRecordingMetrics();
    const captureModeLabel = isRecording
      ? isNativeGpuRecording
        ? 'Native FFmpeg GPU'
        : recMetrics.isDirectPassthrough
          ? 'Zero-Copy GPU'
          : 'Hardware WebCodecs'
      : isNativeDesktopHost &&
          (state.settings.recordingCaptureMode === 'native-gpu-ffmpeg' ||
            state.settings.nativeGpuDirectCapture)
        ? 'Native FFmpeg GPU'
        : state.settings.recordingCaptureMode === 'scene-compositor'
          ? 'Studio Scene'
          : 'Hardware WebCodecs';
    const sysAudioOn = state.settings.recordSystemAudio !== false;
    const micAudioOn = Boolean(state.settings.recordMicAudio || micLive);
    const audioStatusLabel =
      sysAudioOn && micAudioOn
        ? 'Game + Mic'
        : sysAudioOn
          ? 'Game Audio'
          : micAudioOn
            ? 'Mic Only'
            : 'Audio Muted';
    return (
      <StudioStatsBar
        compact
        liveFps={
          authoritativeHudFps && authoritativeHudFps > 0
            ? authoritativeHudFps
            : isRecording && recMetrics.encodedFps > 0
              ? recMetrics.encodedFps
              : liveFps
        }
        targetFps={state.settings.fps}
        gameFps={hudFpsTelemetry?.gameFps ?? null}
        recFps={hudFpsTelemetry?.recFps ?? null}
        fpsIsLiveMeasured={hudFpsTelemetry?.isLiveMeasured ?? true}
        aspectRatioLabel={widescreenInfo.ratioLabel}
        resolutionShort={resSpec.shortLabel}
        codecLabel={isRecording ? recMetrics.encoderLabel : formatSpec.codecLabel}
        captureModeLabel={captureModeLabel}
        audioStatusLabel={audioStatusLabel}
        droppedFrames={recMetrics.droppedFrames}
        dropRatePct={recMetrics.dropRatePct}
        writeRateMBps={recMetrics.writeRateMBps}
        mbPerMinute={storageEstimate.mbPerMinute}
        availableStorageBytes={availableStorageBytes}
        isLive={isLive}
        liveDurationSec={liveDurationSec}
        liveStats={liveStats}
        targetStreamBitrateKbps={streamConfig.bitrateKbps}
        viewerSnapshot={viewerSnapshot}
        isRecording={isRecording}
        isPaused={isPaused}
        recordDurationSec={recordDurationSec}
        recordedBytes={recordedBytes}
      />
    );
  };

  // Reusable Right Dock Content (Inspector + Mixer | FX & Alerts | Chat)
  const renderRightDockContent = (activeRightTab: 'controls' | 'fx' | 'chat') =>
    activeRightTab === 'controls' ? (
      <div className="flex-1 overflow-y-auto">
        <SourceInspector
          source={selectedSource}
          secondaryCameraLive={secondaryCameraLive}
          onToggleSecondaryCamera={onToggleSecondaryCamera}
          guestConnected={guestConnected}
          onOpenGuestRoom={onOpenGuestRoom}
          onUpdateSource={(patch) => {
            if (editableScene && selectedSource) {
              onUpdateSource(editableScene.id, selectedSource.id, patch);
            }
          }}
        />
        <AudioMixerPanel
          channels={state.audioChannels}
          mediaEngine={mediaEngine}
          isVisible={isVisible && previewPower.shouldAnimateMeters}
          micLive={micLive}
          vocalPreset={state.settings.vocalChain?.preset || 'broadcast'}
          onToggleMicLive={onToggleMicCapture}
          onUpdateChannel={onUpdateAudioChannel}
          onChangeVocalPreset={onChangeVocalPreset}
          onOpenSoundCheck={onOpenSoundCheck}
        />
      </div>
    ) : activeRightTab === 'fx' ? (
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="px-3 pt-2 pb-1.5 border-b border-white/[0.06] shrink-0">
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#070709] border border-white/[0.06]">
            <button
              type="button"
              data-testid="fx-subtab-sfx"
              onClick={() => setFxSubTab('sfx')}
              className={`px-1.5 py-1 rounded-md text-[10px] font-medium transition-colors whitespace-nowrap ${
                fxSubTab === 'sfx'
                  ? 'bg-white/[0.12] text-[#FAFAFA]'
                  : 'text-[#71717A] hover:text-[#D4D4D8]'
              }`}
            >
              SFX &amp; Alerts
            </button>
            <button
              type="button"
              data-testid="fx-subtab-widgets"
              onClick={() => setFxSubTab('widgets')}
              className={`px-1.5 py-1 rounded-md text-[10px] font-medium transition-colors whitespace-nowrap ${
                fxSubTab === 'widgets'
                  ? 'bg-white/[0.12] text-[#FAFAFA]'
                  : 'text-[#71717A] hover:text-[#D4D4D8]'
              }`}
            >
              Widgets &amp; CC
            </button>
            <button
              type="button"
              data-testid="fx-subtab-macros"
              onClick={() => setFxSubTab('macros')}
              className={`px-1.5 py-1 rounded-md text-[10px] font-medium transition-colors whitespace-nowrap ${
                fxSubTab === 'macros'
                  ? 'bg-white/[0.12] text-[#FAFAFA]'
                  : 'text-[#71717A] hover:text-[#D4D4D8]'
              }`}
            >
              Macros &amp; HUD
            </button>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          {fxSubTab === 'sfx' ? (
            <SoundAlertsDock
              pads={state.soundboardPads}
              onTriggerPad={onTriggerSoundPad}
              onUpdatePadVolume={onUpdateSoundPadVolume}
              onAddCustomPad={onAddCustomSoundPad}
              onDeleteCustomPad={onDeleteCustomSoundPad}
              onTriggerAlert={onTriggerStreamAlert}
            />
          ) : fxSubTab === 'widgets' ? (
            <WidgetsCaptionsDock
              captions={state.captions}
              liveCaptionText={liveCaptionText}
              speechListening={speechListening}
              speechSupported={speechSupported}
              recordedCuesCount={recordedCuesCount}
              widgets={state.widgets}
              onUpdateCaptions={onUpdateCaptions}
              onSendManualCaption={onSendManualCaption}
              onClearCaption={onClearCaption}
              onUpdateWidgets={onUpdateWidgets}
            />
          ) : (
            <MacrosAndOverlaysDock
              scenes={state.scenes}
              multiMacros={multiMacros}
              isRecording={isRecording}
              taggedEventsCount={taggedEventsCount}
              inputOverlay={state.settings.inputOverlay || DEFAULT_INPUT_OVERLAY_CONFIG}
              hardwareTelemetry={
                state.settings.hardwareTelemetry || DEFAULT_HARDWARE_TELEMETRY_CONFIG
              }
              hardwareTelemetrySnap={hardwareTelemetrySnap}
              gamepadLabel={gamepadLabel}
              onRunMultiMacro={onRunMultiMacro}
              onAddMultiMacro={onAddMultiMacro}
              onDeleteMultiMacro={onDeleteMultiMacro}
              onDropMatchEvent={onDropMatchEvent}
              onUpdateInputOverlay={onUpdateInputOverlay}
              onUpdateHardwareTelemetry={onUpdateHardwareTelemetry}
            />
          )}
        </div>
      </div>
    ) : (
      <LiveChatDock
        user={authUser}
        authReady={authReady}
        defaultTab={streamConfig.platformId === 'twitch' ? 'twitch' : 'youtube'}
        youtubeVideoId={youtubeVideoId}
        viewerSnapshot={viewerSnapshot}
        onChangeYouTubeVideoId={onChangeYouTubeVideoId}
        onTwitchChannelChange={(ch) => onSetViewerTrack('twitch', ch)}
        pinnedChat={pinnedChat}
        onPinChat={onPinChat}
        onStatusNotice={onStatusNotice}
        showInGameChat={state.settings.privateHud.showInGameChat !== false}
        onToggleInGameChat={onToggleInGameChatHud}
        onUnifiedMessagesChange={onUnifiedChatChange}
      />
    );

  // EFFORTLESS 2027 SIMPLE MODE WORKSPACE (Zero Jargon · Spacious 16:9 Canvas + Visual Scene Cards + Two Audio Sliders)
  if (isSimpleMode && !isVerticalWorkspace) {
    return (
      <div
        data-studio-layout="simple"
        data-testid="studio-simple-workspace"
        className="flex-1 flex flex-col min-h-0 overflow-y-auto kexo-ambient-stage px-2.5 py-2 gap-1"
      >
        <div className="w-full max-w-[1160px] mx-auto flex-1 flex flex-col min-h-0">
          {stageHeader}
          {canvasViewport}
        </div>
        <SimpleStudioDeck
          scenes={state.scenes}
          activeSceneId={state.activeSceneId}
          settings={state.settings}
          audioChannels={state.audioChannels}
          mediaEngine={mediaEngine}
          resolutionShort={resSpec.shortLabel}
          aspectRatioLabel={widescreenInfo.ratioLabel}
          mbPerMinute={storageEstimate.mbPerMinute}
          availableStorageBytes={availableStorageBytes}
          displayLive={displayLive}
          cameraLive={cameraLive}
          micLive={micLive}
          isRecording={isRecording}
          isPaused={isPaused}
          isLive={isLive}
          replayBufferActive={replayBufferActive}
          animateMeters={isVisible && previewPower.shouldAnimateMeters}
          onSelectScene={onSelectScene}
          onToggleDisplayCapture={onToggleDisplayCapture}
          onToggleCameraCapture={onToggleCameraCapture}
          onToggleMicCapture={onToggleMicCapture}
          onUpdateAudioChannel={onUpdateAudioChannel}
          onTogglePause={onTogglePause}
          onToggleReplayBuffer={onToggleReplayBuffer}
          onSaveReplay={onSaveReplay}
          onTakeScreenshot={onTakeScreenshot}
          onOpenManageBroadcast={onOpenManageBroadcast}
          onOpenSoundCheck={() => onOpenSoundCheck?.()}
          onReTuneAutoPilot={() => onReTuneAutoPilot?.()}
          onSwitchToProStudio={() => onChangeExperienceMode?.('pro')}
        />

        <AddSourceModal
          open={addSourceOpen}
          onClose={() => setAddSourceOpen(false)}
          onAdd={onAddSource}
        />
        <ObsImportModal
          open={obsImportOpen}
          onClose={() => setObsImportOpen(false)}
          onCommitImport={onImportObsCollection}
        />
      </div>
    );
  }

  // COMPACT / HALF-SCREEN / MOBILE RESPONSIVE WORKSPACE (< 1080px)
  if (responsiveTier !== 'desktop') {
    return (
      <div
        data-studio-layout={responsiveTier}
        className="flex-1 flex flex-col min-h-0 overflow-y-auto kexo-ambient-stage p-2 gap-2"
      >
        {/* Top Stage: Header + Hero Canvas + Action Bar + Compact Telemetry */}
        <main className="rounded-2xl kexo-panel flex flex-col shrink-0">
          {stageHeader}
          {canvasViewport}
          {studioActionBar}
          {renderStatsBar()}
        </main>

        {/* Responsive Tabbed Workspace Dock so every tool fits cleanly with zero horizontal scroll */}
        <section
          aria-label="Compact studio workspace dock"
          data-testid="compact-studio-dock"
          className="flex-1 min-h-[280px] rounded-2xl kexo-panel flex flex-col overflow-hidden"
        >
          <div className="p-2 border-b border-white/[0.06] shrink-0">
            <div
              role="tablist"
              aria-label="Workspace panels"
              className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#070709] border border-white/[0.06]"
            >
              {(
                [
                  { id: 'scenes', label: 'Scenes' },
                  { id: 'mixer', label: 'Mixer' },
                  { id: 'fx', label: 'FX & HUD' },
                  { id: 'chat', label: 'Chat' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={compactDockTab === t.id}
                  data-testid={`compact-dock-tab-${t.id}`}
                  onClick={() => setCompactDockTab(t.id)}
                  className={`px-2 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    compactDockTab === t.id
                      ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                      : 'text-[#8E8E98] hover:text-[#FAFAFA]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {compactDockTab === 'scenes' ? (
              <div className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-2 md:divide-x md:divide-white/[0.06] overflow-y-auto">
                {scenesPanel}
                {sourcesPanel}
              </div>
            ) : compactDockTab === 'mixer' ? (
              renderRightDockContent('controls')
            ) : compactDockTab === 'fx' ? (
              renderRightDockContent('fx')
            ) : (
              renderRightDockContent('chat')
            )}
          </div>
        </section>

        <AddSourceModal
          open={addSourceOpen}
          onClose={() => setAddSourceOpen(false)}
          onAdd={onAddSource}
        />
        <ObsImportModal
          open={obsImportOpen}
          onClose={() => setObsImportOpen(false)}
          onCommitImport={onImportObsCollection}
        />
      </div>
    );
  }

  // WIDESCREEN 2027 DESKTOP WORKSPACE (Draggable Resizable Split Panes + 1-Click Collapsible Docks)
  return (
    <div
      data-studio-layout="widescreen"
      data-testid="studio-pro-workspace"
      className={`flex-1 flex flex-row min-h-0 overflow-hidden kexo-ambient-stage p-2.5 ${
        draggingPane ? 'select-none cursor-col-resize' : ''
      }`}
    >
      {/* Left Resizable Floating Dock: Scenes & Sources */}
      {!paneSizes.leftCollapsed && (
        <>
          <aside
            data-testid="studio-left-dock"
            style={{ width: paneSizes.leftWidth }}
            className="shrink-0 rounded-2xl kexo-panel flex flex-col min-h-0 overflow-hidden"
          >
            {scenesPanel}
            {sourcesPanel}
          </aside>
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize Scenes and Sources dock"
            aria-valuemin={PANE_LIMITS.leftMin}
            aria-valuemax={PANE_LIMITS.leftMax}
            aria-valuenow={paneSizes.leftWidth}
            data-testid="resize-left-dock"
            data-dragging={draggingPane === 'left' ? 'true' : 'false'}
            title="Drag to resize · Double-click to reset width"
            onPointerDown={(e) => handlePanePointerDown('left', e)}
            onPointerMove={handlePanePointerMove}
            onPointerUp={handlePanePointerUp}
            onKeyDown={(e) => handlePaneKeyDown('left', e)}
            onDoubleClick={() =>
              setPaneSizes((prev) => ({ ...prev, leftWidth: PANE_LIMITS.leftDefault }))
            }
            className="kexo-resize-handle focus-visible:outline-none"
          />
        </>
      )}

      {/* Center Stage: Minimal Info Strip + Live Compositor + Floating Glass Control Bar */}
      <main className="flex-1 min-w-0 flex flex-col bg-[#070709] relative">
        {stageHeader}
        {canvasViewport}
        {studioActionBar}
        {renderStatsBar()}
      </main>

      {/* Right Resizable Floating Dock: Tabbed Inspector & Mixer | FX & Alerts | Live Chat */}
      {!paneSizes.rightCollapsed && (
        <>
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize Mixer and Inspector dock"
            aria-valuemin={PANE_LIMITS.rightMin}
            aria-valuemax={PANE_LIMITS.rightMax}
            aria-valuenow={paneSizes.rightWidth}
            data-testid="resize-right-dock"
            data-dragging={draggingPane === 'right' ? 'true' : 'false'}
            title="Drag to resize · Double-click to reset width"
            onPointerDown={(e) => handlePanePointerDown('right', e)}
            onPointerMove={handlePanePointerMove}
            onPointerUp={handlePanePointerUp}
            onKeyDown={(e) => handlePaneKeyDown('right', e)}
            onDoubleClick={() =>
              setPaneSizes((prev) => ({ ...prev, rightWidth: PANE_LIMITS.rightDefault }))
            }
            className="kexo-resize-handle focus-visible:outline-none"
          />
          <aside
            data-testid="studio-right-dock"
            style={{ width: paneSizes.rightWidth }}
            className="shrink-0 rounded-2xl kexo-panel flex flex-col min-h-0 overflow-hidden"
          >
            <div className="p-2 border-b border-white/[0.06] shrink-0">
              <div
                role="tablist"
                aria-label="Right studio dock"
                className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[#070709] border border-white/[0.06]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={widescreenRightTab === 'controls'}
                  data-testid="right-dock-tab-controls"
                  onClick={() => setWidescreenRightTab('controls')}
                  className={`inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                    widescreenRightTab === 'controls'
                      ? 'bg-white/[0.12] text-[#FAFAFA]'
                      : 'text-[#8E8E98] hover:text-[#D4D4D8]'
                  }`}
                >
                  <Sliders className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Mixer</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={widescreenRightTab === 'fx'}
                  data-testid="right-dock-tab-fx"
                  onClick={() => setWidescreenRightTab('fx')}
                  className={`inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                    widescreenRightTab === 'fx'
                      ? 'bg-white/[0.12] text-[#FAFAFA]'
                      : 'text-[#8E8E98] hover:text-[#D4D4D8]'
                  }`}
                >
                  <Music2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>FX &amp; Alerts</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={widescreenRightTab === 'chat'}
                  data-testid="right-dock-tab-chat"
                  onClick={() => setWidescreenRightTab('chat')}
                  className={`inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                    widescreenRightTab === 'chat'
                      ? 'bg-white/[0.12] text-[#FAFAFA]'
                      : 'text-[#8E8E98] hover:text-[#D4D4D8]'
                  }`}
                >
                  <MessageSquare className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Chat</span>
                </button>
              </div>
            </div>

            {renderRightDockContent(widescreenRightTab)}
          </aside>
        </>
      )}

      <AddSourceModal
        open={addSourceOpen}
        onClose={() => setAddSourceOpen(false)}
        onAdd={onAddSource}
      />
      <ObsImportModal
        open={obsImportOpen}
        onClose={() => setObsImportOpen(false)}
        onCommitImport={onImportObsCollection}
      />
    </div>
  );
}
