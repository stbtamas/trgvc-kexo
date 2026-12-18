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

export interface RecordingPreset {
  id: string;
  name: string;
  tagline: string;
  category: '2k' | 'gameplay' | 'vertical' | 'streaming' | 'archive' | 'custom';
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
  | 'browser'
  | 'text'
  | 'image'
  | 'color'
  | 'motion';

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
  | '4320x7680';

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

export interface SourceFilters {
  chromaKeyEnabled: boolean;
  chromaKeyColor: string;
  chromaKeySimilarity: number; // 0-100
  brightness: number; // 50-150 (%)
  contrast: number; // 50-150 (%)
  saturation: number; // 0-200 (%)
  blur: number; // 0-20 (px)
  borderWidth: number; // 0-12
  borderColor: string;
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
    // Display / Camera
    demoMode?: 'code-editor' | 'presentation' | 'webcam-photo' | 'backdrop';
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

export interface AudioChannel {
  id: string;
  name: string;
  kind: 'microphone' | 'desktop' | 'media';
  volumeDb: number; // -60 to +6
  muted: boolean;
  monitoring: boolean;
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
}

export interface StudioSettings {
  activePresetId: string;
  resolution: ResolutionId;
  fps: 30 | 60 | 120;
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
  zeroCopyCapture: boolean;
  replayBufferSeconds: 15 | 30 | 60;
  audioSampleRate: 48000 | 44100;
  audioChannels: 'stereo' | 'mono';
  showSafeMargins: boolean;
  snapToGuides: boolean;
  studioLayout: 'auto' | 'vertical' | 'widescreen';
  autoDetectGame: boolean;
  activeGameName: string;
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
