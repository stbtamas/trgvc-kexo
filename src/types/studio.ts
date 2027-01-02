export type AppTab = 'studio' | 'live' | 'presets' | 'friends' | 'plugins' | 'recordings' | 'settings';

export type RateControlMode = 'CQP' | 'CBR' | 'VBR';
export type DownscaleFilter = 'lanczos' | 'bicubic' | 'bilinear';
export type HardwareEncoderTarget =
  | 'auto'
  | 'nvenc'
  | 'amf'
  | 'videotoolbox'
  | 'vaapi'
  | 'quicksync';

export type PresetQualityTier = 'performance' | 'balanced' | 'best-quality' | 'custom';

export interface RecordingPreset {
  id: string;
  name: string;
  tagline: string;
  category: '2k' | 'gameplay' | 'vertical' | 'streaming' | 'archive' | 'custom';
  qualityTier?: PresetQualityTier;
  resolutionId?: ResolutionId;
  isCustom?: boolean;
  settings: Partial<StudioSettings>;
}

export interface AutomationMacro {
  id: string;
  name: string;
  enabled: boolean;
  trigger: 'on-record-start' | 'on-record-stop' | 'on-game-detected' | 'on-mic-mute';
  action: 'switch-scene' | 'enable-replay' | 'show-hud' | 'mark-chapter';
  targetSceneId?: string;
}

export type SourceKind =
  | 'display'
  | 'camera'
  | 'guest'
  | 'browser'
  | 'text'
  | 'image'
  | 'color'
  | 'motion';

export type FacecamShape = 'rect' | 'circle' | 'squircle' | 'hex';
export type FacecamBorderStyle = 'none' | 'solid' | 'neon-ring';
export type CameraSlot = 'primary' | 'secondary';

export type TrgvcMotionVariant =
  | 'starting-soon'
  | 'brb'
  | 'stream-ending'
  | 'just-chatting';

export type TransitionKind = 'cut' | 'fade' | 'slide' | 'move';

export type ResolutionId =
  | '1280x720'
  | '1920x1080'
  | '2560x1440'
  | '3840x2160'
  | '7680x4320'
  | '720x1280'
  | '1080x1920'
  | '1440x2560'
  | '2160x3840'
  | '4320x7680'
  | 'custom';

export type RecordingFormatId =
  | 'av1-webm'
  | 'hevc-mp4'
  | 'vp9-mkv'
  | 'h264-mp4'
  | 'vp8-webm';

export type StoragePresetId = 'ultra-efficiency' | 'balanced' | 'archive-quality';

export type HudCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface PrivateHudConfig {
  enabled: boolean;
  corner: HudCorner;
  opacity: number; // 40-100
  compact: boolean;
  showFps: boolean;
  showStorage: boolean;
  showTimer: boolean;
  showGameName: boolean;
  showInGameChat?: boolean;
}

export type NativeGpuCaptureCodec =
  | 'av1-10bit'
  | 'av1-8bit'
  | 'hevc-10bit'
  | 'hevc-8bit'
  | 'h264-8bit';

export type VocalChainPresetId = 'off' | 'crisp' | 'broadcast' | 'esports';

export interface VocalChainConfig {
  preset: VocalChainPresetId;
  highPassHz: number; // 20..200
  eqLowGainDb: number; // -12..+12 (120Hz)
  eqMidGainDb: number; // -12..+12 (2.5kHz)
  eqHighGainDb: number; // -12..+12 (8kHz)
  deEsserGainDb: number; // -12..0 (6.5kHz)
  limiterThresholdDb: number; // -12..-0.2
  aiVoiceIsolation: boolean;
}

export interface AppAudioRoute {
  id: string;
  label: string;
  processName: string;
  category: 'game' | 'comms' | 'music' | 'browser' | 'custom';
  volumeDb: number; // -40..+6
  muted: boolean;
  sendToStream: boolean;
  sendToRecording: boolean;
  isolateStem: boolean;
}

export interface SourceTransform {
  /** Normalized coordinates relative to 1920x1080 base canvas */
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  cornerRadius: number;
  rotation: number;
}

export type VirtualBgMode = 'off' | 'blur' | 'spotlight' | 'cutout';

export interface SourceFilters {
  chromaKeyEnabled: boolean;
  chromaKeyColor: string;
  chromaKeySimilarity: number; // 0-100
  chromaKeySmoothness?: number; // 0-50
  brightness: number; // 50-150 (%)
  contrast: number; // 50-150 (%)
  saturation: number; // 0-200 (%)
  blur: number; // 0-20 (px)
  borderWidth: number; // 0-12
  borderColor: string;
  virtualBgMode?: VirtualBgMode;
  virtualBgBlurPx?: number; // 4-24
  virtualBgFeather?: number; // 10-60 (%)
  virtualBgColor?: string;
  autoFaceCenter?: boolean;
}

export type SoundboardSynthPreset =
  | 'airhorn'
  | 'clutch-fanfare'
  | 'victory-chime'
  | 'bass-drop'
  | 'glitch-stinger'
  | 'crowd-cheer'
  | 'custom';

export interface SoundboardPad {
  id: string;
  label: string;
  hotkey: string;
  accent: string;
  volume: number; // 0..1
  synthPreset: SoundboardSynthPreset;
  customAudioUrl?: string;
}

export type StreamAlertKind = 'follower' | 'subscriber' | 'donation' | 'raid' | 'clutch';

export interface StreamAlertEvent {
  id: string;
  kind: StreamAlertKind;
  badgeText: string;
  headline: string;
  subtext: string;
  accent: string;
  createdAtMs: number;
  durationMs: number;
}

export interface InstantReplayOverlayState {
  active: boolean;
  url: string;
  slowMo: boolean;
  durationSec: number;
  startedAtMs: number;
}

export interface SquadClipDoc {
  id: string;
  authorUid: string;
  authorName: string;
  authorTag: string;
  title: string;
  gameName: string;
  durationSec: number;
  aspect: '16:9' | '9:16';
  resolution: string;
  posterDataUrl: string;
  shareUrl: string;
  likesCount: number;
  visibility: 'squad';
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export type CaptionStyleId = 'cinematic' | 'shorts-pop' | 'minimal-pill';

export interface CaptionCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface LiveCaptionsConfig {
  enabled: boolean;
  style: CaptionStyleId;
  language: string;
  fontSize: number;
  autoExportSrt: boolean;
}

export interface StreamPollOption {
  id: string;
  label: string;
  votes: number;
}

export type StreamTickerNetwork = 'youtube' | 'twitch' | 'discord' | 'x' | 'sponsor';

export interface StreamTickerItem {
  id: string;
  network: StreamTickerNetwork;
  handle: string;
}

export interface StreamTickerConfig {
  enabled: boolean;
  accent: string;
  speedPxPerSec: number;
  position: 'bottom' | 'top';
  items: StreamTickerItem[];
}

export interface StreamTimerConfig {
  enabled: boolean;
  label: string;
  durationSec: number;
  remainingSec: number;
  running: boolean;
  accent: string;
  endMessage: string;
}

export interface StreamWidgetsConfig {
  goal: {
    enabled: boolean;
    label: string;
    current: number;
    target: number;
    accent: string;
  };
  poll: {
    enabled: boolean;
    question: string;
    accent: string;
    options: StreamPollOption[];
  };
  counter: {
    enabled: boolean;
    label: string;
    wins: number;
    kills: number;
    deaths: number;
    accent: string;
  };
  ticker: StreamTickerConfig;
  timer: StreamTimerConfig;
}

export interface ImportedObsFilterRecord {
  name: string;
  obsId: string;
  enabled: boolean;
  mappedTo?: string;
}

export interface SceneSource {
  id: string;
  name: string;
  kind: SourceKind;
  visible: boolean;
  locked: boolean;
  transform: SourceTransform;
  filters: SourceFilters;
  obsSourceId?: string;
  obsFilters?: ImportedObsFilterRecord[];
  /** Kind-specific settings */
  settings: {
    // Display / Camera / Guest Cam
    demoMode?: 'code-editor' | 'presentation' | 'webcam-photo' | 'backdrop';
    aspectFitMode?: 'contain' | 'cover' | 'stretch';
    cameraSlot?: CameraSlot;
    cameraShape?: FacecamShape;
    cameraBorderStyle?: FacecamBorderStyle;
    cameraBorderColor?: string;
    guestLabel?: string;
    // Text
    text?: string;
    subtitle?: string;
    fontSize?: number;
    textColor?: string;
    bgColor?: string;
    align?: 'left' | 'center' | 'right';
    // Browser Source
    url?: string;
    browserWidget?: 'clock' | 'alerts' | 'waveform' | 'custom';
    // Image
    imageUrl?: string;
    // Color Matte
    color?: string;
    gradientTo?: string;
    // TRGVC Animated Motion Graphic
    motionVariant?: TrgvcMotionVariant;
    motionAccent?: string;
    motionSpeed?: number; // 0.5 - 2.0
    motionSocial?: string;
    countdownMinutes?: number; // 1 - 30
    countdownResetAt?: number; // performance/Date epoch ms
    showAudioBars?: boolean;
    showGrid?: boolean;
  };
}

export interface Scene {
  id: string;
  name: string;
  sources: SceneSource[];
}

export interface AudioFilters {
  noiseSuppression: boolean;
  compressor: boolean;
  highPassFilter: boolean;
}

export interface AudioTrackRouting {
  stream: boolean;
  vod: boolean;
  record: boolean;
}

export interface AudioChannel {
  id: string;
  name: string;
  kind: 'microphone' | 'desktop' | 'media';
  volumeDb: number; // -60 to +6
  muted: boolean;
  monitoring: boolean;
  syncOffsetMs?: number; // 0 to 500 ms real DelayNode offset
  trackRouting?: AudioTrackRouting;
  filters: AudioFilters;
}

export type PluginCategory = 'transitions' | 'filters' | 'overlays' | 'automation' | 'custom';

export interface PluginParamSchema {
  key: string;
  label: string;
  type: 'range' | 'select' | 'boolean' | 'text' | 'color';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: { value: string; label: string }[];
}

export interface StudioPlugin {
  id: string;
  name: string;
  author: string;
  version: string;
  obsCompatId: string;
  category: PluginCategory;
  description: string;
  installed: boolean;
  enabled: boolean;
  isCustom?: boolean;
  config: Record<string, string | number | boolean>;
  schema: PluginParamSchema[];
  customHook?: {
    effect: 'vignette' | 'tint' | 'watermark' | 'frame' | 'scanlines';
    label?: string;
    color?: string;
    intensity?: number;
  };
}

export interface RecordingChapter {
  timeSec: number;
  label: string;
  eventKind?: 'kill' | 'clutch' | 'victory' | 'death' | 'hype';
}

export interface RecordingItem {
  id: string;
  title: string;
  filename: string;
  gameName: string;
  createdAt: string;
  durationSec: number;
  sizeBytes: number;
  resolution: string;
  fps: number;
  codecLabel: string;
  mimeType: string;
  kind: 'recording' | 'replay' | 'screenshot';
  url: string;
  thumbnailUrl?: string;
  chapters: RecordingChapter[];
  storageMode?: 'direct-disk' | 'opfs' | 'memory';
  segmentCount?: number;
  savedPathHint?: string;
  nativeFilePath?: string;
  micTrackUrl?: string;
  micTrackFilename?: string;
  gameTrackUrl?: string;
  gameTrackFilename?: string;
  srtUrl?: string;
  srtFilename?: string;
  isClip?: boolean;
  clipAspect?: '16:9' | '9:16';
  starred?: boolean;
}

export type StudioExperienceMode = 'simple' | 'pro';

export interface StudioSettings {
  studioExperienceMode?: StudioExperienceMode;
  autoProtectFps?: boolean;
  autoPilotInitialized?: boolean;
  activePresetId: string;
  resolution: ResolutionId;
  customWidth?: number;
  customHeight?: number;
  fps: number;
  videoBitrateKbps: number;
  format: RecordingFormatId;
  storagePreset: StoragePresetId;
  rateControl: RateControlMode;
  cqLevel: number;
  downscaleFilter: DownscaleFilter;
  hardwareEncoder: HardwareEncoderTarget;
  vodAudioTrackExclusion: boolean;
  preRollCountdownSec: 0 | 3 | 5;
  autoSplitMinutes: 0 | 15 | 30 | 60;
  diskSegmentStrategy: 'unlimited-single' | 'safe-10gb' | 'safe-25gb' | 'safe-50gb' | 'fat32-4gb';
  gameModePriority: boolean;
  audioDuckingEnabled: boolean;
  audioDuckingAmountDb: number;
  splitAudioTracksEnabled: boolean;
  autoHighlightOnAudioSpike: boolean;
  audioSpikeThreshold: number; // 0.45..0.95
  dualCanvasVerticalEnabled: boolean;
  dualCanvasFraming: 'split-cam' | 'center' | 'gameplay-focus';
  lowDiskWarningGb: number;
  autoPauseOnLowDisk: boolean;
  autoCaptureOnGameLaunch?: boolean;
  autoRecordOnGameLaunch: boolean;
  autoRecordStopOnGameExit: boolean;
  autoSwitchGameplayScene: boolean;
  autoRecordReplayBuffer: boolean;
  githubReleaseRepo: string;
  recordingFolderPath?: string;
  zeroCopyCapture: boolean;
  recordingCaptureMode?: 'direct-game' | 'scene-compositor' | 'native-gpu-ffmpeg';
  /** Native-Only PC Engine mode: disables weak browser recording fallback in favor of full native hardware */
  nativeOnlyMode?: boolean;
  /** Target monitor index for multi-monitor DXGI ddagrab (`output_idx`) */
  selectedMonitorIndex?: number;
  /** Crash-proof MKV/auto-remux, OBS 30.2+ Hybrid MP4, or Fragmented MP4 recording container */
  recordingContainerMode?: 'mkv-auto-remux' | 'hybrid-mp4' | 'fmp4';
  /** Auto-remove intermediate .mkv file once lossless .mp4 remux succeeds */
  autoDeleteMkvAfterRemux?: boolean;
  /** True OBS-style Disable Preview toggle (0% GPU compositing overhead while gaming) */
  disablePreviewMode?: boolean;
  /** Optional specific game process to isolate (e.g. cs2.exe) or empty for full native WASAPI game audio */
  isolatedGameAudioProcess?: string;
  recordSystemAudio?: boolean;
  recordMicAudio?: boolean;
  selectedMicDeviceId?: string;
  selectedNativeAudioDevice?: string;
  selectedNativeCommsAudioDevice?: string;
  selectedNativeMicDevice?: string;
  threeTrackAudioEnabled?: boolean;
  altTabPrivacyMode?: 'off' | 'freeze-frame' | 'switch-brb';
  lowOverheadPreviewWhileRecording?: boolean;
  autoPausePreviewWhileGaming?: boolean;
  nativeGpuDirectCapture: boolean;
  nativeGpuCaptureCodec: NativeGpuCaptureCodec;
  /** OBS Studio-inspired NVENC tuning profile */
  nvencProfile?: import('../utils/obsArchitecture').ObsNvencProfileId;
  crashSafeFragmentedMp4: boolean;
  hdrToneMapping: 'off' | 'auto-sdr' | 'filmic' | 'hdr10-passthrough';
  micNoiseGateEnabled: boolean;
  micNoiseGateThresholdDb: number;
  vocalChain: VocalChainConfig;
  perAppAudioEnabled: boolean;
  appAudioRoutes: AppAudioRoute[];
  inputOverlay?: import('../utils/nextGenSuite').InputOverlayConfig;
  hardwareTelemetry?: import('../utils/nextGenSuite').HardwareTelemetryConfig;
  diskQuota?: import('../utils/nextGenSuite').DiskQuotaConfig;
  replayBufferSeconds: 15 | 30 | 60 | 120 | 300;
  audioSampleRate: 48000 | 44100;
  audioChannels: 'stereo' | 'mono';
  showSafeMargins: boolean;
  snapToGuides: boolean;
  studioLayout: 'auto' | 'vertical' | 'widescreen';
  autoDetectGame: boolean;
  activeGameName: string;
  streamTitle?: string;
  streamCategory?: string;
  streamTags?: string;
  privateHud: PrivateHudConfig;
  hotkeysEnabled: boolean;
  hotkeys: {
    startRecord: string;
    pauseResume: string;
    stopRecord: string;
    toggleHud: string;
    privacyShield: string;
    screenshot: string;
    saveReplay: string;
    toggleMuteMic: string;
    transition: string;
  };
}

export interface StudioState {
  scenes: Scene[];
  activeSceneId: string;
  previewSceneId: string;
  selectedSourceId: string | null;
  studioMode: boolean;
  transitionKind: TransitionKind;
  transitionDurationMs: number;
  audioChannels: AudioChannel[];
  plugins: StudioPlugin[];
  customPresets: RecordingPreset[];
  macros: AutomationMacro[];
  multiMacros?: import('../utils/nextGenSuite').MultiActionMacro[];
  soundboardPads: SoundboardPad[];
  captions: LiveCaptionsConfig;
  widgets: StreamWidgetsConfig;
  settings: StudioSettings;
}

export interface ObsLogEntry {
  id: string;
  timestamp: string;
  direction: 'request' | 'response' | 'event';
  requestType: string;
  payload: string;
  ok: boolean;
}
