import { Scene, StudioSettings } from '../types/studio';
import {
  buildHardwareSmartPresets,
  recommendPresetFromPcTest,
  resolveActiveSimplePresetId,
  SmartHardwareContext,
  SmartPresetId,
} from './smartPresets';

export interface SilentAutoPilotResult {
  presetId: SmartPresetId;
  presetName: 'Low PC' | 'Balanced' | 'Max Quality';
  resolutionLabel: string;
  fps: number;
  humanQualityLabel: string;
  plainSummary: string;
  settingsPatch: Partial<StudioSettings>;
}

export interface PlainEnglishPresetSummary {
  tierTitle: string;
  outcomeBadge: string;
  plainSubtitle: string;
  fpsImpactPlain: string;
  readinessLine: string;
}

export interface SoundCheckSamples {
  voicePeakDb: number;
  ambientNoiseDb: number;
  currentMicDb: number;
  currentGameDb: number;
}

export interface SoundCheckCalibrationResult {
  recommendedMicDb: number;
  recommendedGameDb: number;
  recommendedGateThresholdDb: number;
  enableNoiseCleanup: true;
  enableBroadcastPolish: true;
  enableAutoDucking: true;
  duckingAmountDb: number;
  voiceStatus: 'quiet-boosted' | 'hot-tamed' | 'balanced';
  diagnosisLabel: string;
  plainResultSummary: string;
}

export interface AutoProtectFpsInput {
  isRecording: boolean;
  autoProtectEnabled: boolean;
  recordDurationSec: number;
  targetFps: number;
  recFps: number;
  droppedFramesDelta: number;
  encoderSpeed?: number;
  encodeQueueSize?: number;
  currentNvencProfile?: StudioSettings['nvencProfile'];
  alreadyProtectedThisSession: boolean;
}

export interface AutoProtectFpsDecision {
  shouldTrigger: boolean;
  nextNvencProfile: 'safe-gaming';
  enableLowOverheadPreview: boolean;
  reasonCode: 'none' | 'dropped-burst' | 'encoder-lag' | 'fps-dip';
  plainEnglishNotice: string | null;
}

export type VisualSceneLayoutKind =
  | 'gameplay-cam'
  | 'gameplay-only'
  | 'duo-cam'
  | 'presentation'
  | 'motion-slate'
  | 'chatting-cam';

export interface VisualSceneCardDescriptor {
  sceneId: string;
  name: string;
  layoutKind: VisualSceneLayoutKind;
  shortRoleLabel: string;
  hasDisplay: boolean;
  hasCamera: boolean;
  hasGuest: boolean;
  hasMotion: boolean;
  cameraCorner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'full';
  accentColor: string;
}

export interface DestinationExportOption {
  id: 'youtube-16x9' | 'discord-10mb' | 'shorts-9x16';
  label: string;
  subtitle: string;
}

const DESTINATION_EXPORT_OPTIONS: DestinationExportOption[] = [
  {
    id: 'youtube-16x9',
    label: 'YouTube 16:9',
    subtitle: 'Full-quality widescreen MP4 master',
  },
  {
    id: 'discord-10mb',
    label: 'Discord <10 MB',
    subtitle: 'Auto-sized instant chat share',
  },
  {
    id: 'shorts-9x16',
    label: 'Shorts / TikTok 9:16',
    subtitle: 'Vertical mobile crop & captions',
  },
];

export function getDestinationExportOptions(): DestinationExportOption[] {
  return DESTINATION_EXPORT_OPTIONS;
}

/**
 * Silent First-Launch Auto-Pilot:
 * Evaluates host GPU, CPU threads, display width, and storage speed without asking a single
 * technical question, returning a ready-to-record 16:9 60 FPS settings patch and calm plain-English copy.
 */
export function runSilentAutoPilotTune(ctx: SmartHardwareContext): SilentAutoPilotResult {
  const presets = buildHardwareSmartPresets(ctx);
  const rec = recommendPresetFromPcTest(ctx);
  const chosen = presets.find((p) => p.id === rec.recommendedId) || presets[1] || presets[0];

  const humanQualityLabel =
    chosen.id === 'preset-max-quality'
      ? 'Cinema 16:9 Master · Max Detail'
      : chosen.id === 'preset-low-pc'
        ? 'Zero FPS Drop · Smooth 60 FPS'
        : 'Crisp 16:9 Gameplay · Zero Lag';

  const plainSummary = `Auto-Tuned for Your PC · ${chosen.resolutionLabel} 16:9 · ${chosen.fps} FPS`;

  return {
    presetId: chosen.id,
    presetName: rec.recommendedName,
    resolutionLabel: chosen.resolutionLabel,
    fps: chosen.fps,
    humanQualityLabel,
    plainSummary,
    settingsPatch: {
      ...chosen.recordingPreset.settings,
      autoPilotInitialized: true,
      autoProtectFps: true,
    },
  };
}

/**
 * Translates any preset ID and current output specs into friendly, zero-jargon creator language.
 */
export function translatePresetToPlainEnglish(opts: {
  activePresetId: string | undefined;
  resolutionShort: string;
  aspectRatioLabel?: string;
  fps: number;
  remainingTimeLabel?: string | null;
  autoProtectEnabled?: boolean;
}): PlainEnglishPresetSummary {
  const simpleId = resolveActiveSimplePresetId(opts.activePresetId);
  const ratio = opts.aspectRatioLabel || '16:9';
  const spacePart = opts.remainingTimeLabel
    ? ` · Space for ${opts.remainingTimeLabel.replace(/\s*left$/i, '')}`
    : '';
  const protectPart = opts.autoProtectEnabled !== false ? ' · Auto-Protect FPS On' : '';

  if (simpleId === 'preset-low-pc') {
    return {
      tierTitle: 'Smooth Gaming (Zero Lag)',
      outcomeBadge: 'Lowest PC Load',
      plainSubtitle: 'Keeps older PCs and laptops at full game speed with compact MP4 files.',
      fpsImpactPlain: 'Near-zero impact on game FPS',
      readinessLine: `Auto-Tuned · ${opts.resolutionShort} ${ratio} · ${opts.fps} FPS${protectPart}${spacePart}`,
    };
  }

  if (simpleId === 'preset-max-quality') {
    return {
      tierTitle: 'Cinema Master (YouTube 4K/2K)',
      outcomeBadge: 'Maximum Visual Detail',
      plainSubtitle: 'Highest sharpness for YouTube uploads, montages, and video editing.',
      fpsImpactPlain: 'Uses dedicated GPU media chip',
      readinessLine: `Cinema Master · ${opts.resolutionShort} ${ratio} · ${opts.fps} FPS${protectPart}${spacePart}`,
    };
  }

  if (simpleId === 'custom') {
    return {
      tierTitle: 'Custom Studio Profile',
      outcomeBadge: 'Personalized Quality',
      plainSubtitle: 'Tuned to your custom resolution, frame rate, and bitrate preferences.',
      fpsImpactPlain: 'Custom GPU hardware profile',
      readinessLine: `Custom Ready · ${opts.resolutionShort} ${ratio} · ${opts.fps} FPS${protectPart}${spacePart}`,
    };
  }

  return {
    tierTitle: 'Crisp 16:9 Gameplay',
    outcomeBadge: 'Auto-Tuned for Your PC',
    plainSubtitle: 'Sharp widescreen video, smooth 60 FPS motion, and instant playback everywhere.',
    fpsImpactPlain: 'Zero noticeable impact on game FPS',
    readinessLine: `Auto-Tuned for Your PC · ${opts.resolutionShort} ${ratio} · ${opts.fps} FPS${protectPart}${spacePart}`,
  };
}

function clampDb(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(Math.min(max, Math.max(min, val)) * 2) / 2;
}

/**
 * 5-Second Guided Sound Check Calibration:
 * Evaluates measured voice peak dB and room noise floor dB to balance microphone gain,
 * game audio headroom, noise gate threshold, broadcast voice polish, and voice auto-ducking.
 */
export function computeSoundCheckCalibration(
  samples: SoundCheckSamples
): SoundCheckCalibrationResult {
  const voicePeak = Number.isFinite(samples.voicePeakDb) ? samples.voicePeakDb : -14;
  const noiseFloor = Number.isFinite(samples.ambientNoiseDb) ? samples.ambientNoiseDb : -52;
  const currentMic = Number.isFinite(samples.currentMicDb) ? samples.currentMicDb : -3;
  const currentGame = Number.isFinite(samples.currentGameDb) ? samples.currentGameDb : 0;

  // Target broadcast vocal peaks around -6 dB so speech is clear and never clips above 0 dBFS.
  const targetVoicePeakDb = -6;
  const rawDelta = targetVoicePeakDb - voicePeak;

  let voiceStatus: SoundCheckCalibrationResult['voiceStatus'] = 'balanced';
  let recommendedMicDb = currentMic;

  if (voicePeak > -2.5) {
    voiceStatus = 'hot-tamed';
    recommendedMicDb = clampDb(currentMic + Math.min(-2, rawDelta), -18, 6);
  } else if (voicePeak < -16) {
    voiceStatus = 'quiet-boosted';
    recommendedMicDb = clampDb(currentMic + Math.min(8.5, Math.max(2, rawDelta * 0.65)), -18, 6);
  } else {
    voiceStatus = 'balanced';
    recommendedMicDb = clampDb(currentMic + rawDelta * 0.35, -12, 4.5);
  }

  // Keep game sound slightly tucked (-3.5 dB to -2 dB) + auto-ducking (-9 dB) so voice always cuts through gunfire.
  const recommendedGameDb = clampDb(Math.min(currentGame, -2.5), -18, 0);

  // Set noise gate safely ~6 dB above ambient room hum, clamped to [-52, -34] dB.
  const recommendedGateThresholdDb = Math.round(
    Math.min(-34, Math.max(-52, noiseFloor + 6))
  );

  const diagnosisLabel =
    voiceStatus === 'quiet-boosted'
      ? 'Quiet mic detected — gently boosted for clear commentary'
      : voiceStatus === 'hot-tamed'
        ? 'Loud peaks tamed — protected against clipping & distortion'
        : 'Voice level locked into the broadcast sweet spot';

  return {
    recommendedMicDb,
    recommendedGameDb,
    recommendedGateThresholdDb,
    enableNoiseCleanup: true,
    enableBroadcastPolish: true,
    enableAutoDucking: true,
    duckingAmountDb: -9,
    voiceStatus,
    diagnosisLabel,
    plainResultSummary:
      'Voice balanced · Background noise cleaned · Game sound lowers automatically when you speak',
  };
}

/**
 * Live Self-Healing FPS Guardrail ("Auto-Protect Game FPS"):
 * Monitors sustained encoder speed, queue backlog, or dropped-frame bursts during active gameplay recording.
 * Triggers once per session to step background encoder effort down to Safe Gaming (P1) + Eco Preview
 * without interrupting the recording or alarming the creator with technical jargon.
 */
export function evaluateAutoProtectFpsGuard(
  input: AutoProtectFpsInput
): AutoProtectFpsDecision {
  if (
    !input.isRecording ||
    !input.autoProtectEnabled ||
    input.alreadyProtectedThisSession ||
    input.recordDurationSec < 4
  ) {
    return {
      shouldTrigger: false,
      nextNvencProfile: 'safe-gaming',
      enableLowOverheadPreview: false,
      reasonCode: 'none',
      plainEnglishNotice: null,
    };
  }

  const hasDroppedBurst = input.droppedFramesDelta >= 12;
  const hasEncoderSpeedLag =
    typeof input.encoderSpeed === 'number' &&
    input.encoderSpeed > 0 &&
    input.encoderSpeed < 0.88;
  const hasQueueOverload =
    typeof input.encodeQueueSize === 'number' && input.encodeQueueSize >= 14;
  const hasSevereRecFpsDip =
    input.targetFps >= 60 &&
    input.recFps > 0 &&
    input.recFps < Math.round(input.targetFps * 0.76);

  if (!hasDroppedBurst && !hasEncoderSpeedLag && !hasQueueOverload && !hasSevereRecFpsDip) {
    return {
      shouldTrigger: false,
      nextNvencProfile: 'safe-gaming',
      enableLowOverheadPreview: false,
      reasonCode: 'none',
      plainEnglishNotice: null,
    };
  }

  const reasonCode: AutoProtectFpsDecision['reasonCode'] = hasDroppedBurst
    ? 'dropped-burst'
    : hasEncoderSpeedLag || hasQueueOverload
      ? 'encoder-lag'
      : 'fps-dip';

  return {
    shouldTrigger: true,
    nextNvencProfile: 'safe-gaming',
    enableLowOverheadPreview: true,
    reasonCode,
    plainEnglishNotice:
      'Auto-Protect kept your game at full FPS by switching background recording to Safe Gaming mode.',
  };
}

/**
 * Inspects a Studio Scene and derives a visual 16:9 miniature schematic descriptor
 * so non-technical users can pick layouts visually (Gameplay + Cam, Gameplay Only, Starting Soon, etc.).
 */
export function describeSceneVisualLayout(scene: Scene): VisualSceneCardDescriptor {
  const visibleSources = scene.sources.filter((s) => s.visible);
  const displaySrc = visibleSources.find((s) => s.kind === 'display');
  const camSrc = visibleSources.find((s) => s.kind === 'camera');
  const guestSrc = visibleSources.find((s) => s.kind === 'guest');
  const motionSrc = visibleSources.find((s) => s.kind === 'motion');

  const hasDisplay = Boolean(displaySrc);
  const hasCamera = Boolean(camSrc);
  const hasGuest = Boolean(guestSrc);
  const hasMotion = Boolean(motionSrc);

  let cameraCorner: VisualSceneCardDescriptor['cameraCorner'] = 'bottom-right';
  if (camSrc) {
    const cx = camSrc.transform.x + camSrc.transform.width / 2;
    const cy = camSrc.transform.y + camSrc.transform.height / 2;
    if (camSrc.transform.width >= 1400 && camSrc.transform.height >= 800) {
      cameraCorner = 'full';
    } else if (cy < 540) {
      cameraCorner = cx < 960 ? 'top-left' : 'top-right';
    } else {
      cameraCorner = cx < 960 ? 'bottom-left' : 'bottom-right';
    }
  }

  const lowerName = scene.name.toLowerCase();
  let layoutKind: VisualSceneLayoutKind = 'gameplay-only';
  let shortRoleLabel = '16:9 Gameplay';

  if (hasMotion && !hasDisplay) {
    if (hasCamera) {
      layoutKind = 'chatting-cam';
      shortRoleLabel = 'Full Cam & Chat';
    } else {
      layoutKind = 'motion-slate';
      shortRoleLabel = lowerName.includes('brb') || lowerName.includes('right back')
        ? 'Break Screen'
        : lowerName.includes('end')
          ? 'Outro Slate'
          : 'Animated Intro';
    }
  } else if (hasDisplay && (hasGuest || visibleSources.filter((s) => s.kind === 'camera').length >= 2)) {
    layoutKind = 'duo-cam';
    shortRoleLabel = 'Co-Stream Duo';
  } else if (
    hasDisplay &&
    hasCamera &&
    (displaySrc!.transform.width <= 1500 || lowerName.includes('presentation') || lowerName.includes('deck'))
  ) {
    layoutKind = 'presentation';
    shortRoleLabel = 'Side-by-Side 16:9';
  } else if (hasDisplay && hasCamera) {
    layoutKind = 'gameplay-cam';
    shortRoleLabel = 'Game + Facecam';
  } else if (hasCamera && !hasDisplay) {
    layoutKind = 'chatting-cam';
    shortRoleLabel = 'Full Camera';
  } else {
    layoutKind = 'gameplay-only';
    shortRoleLabel = 'Clean Gameplay';
  }

  const accentColor =
    motionSrc?.settings.motionAccent ||
    (layoutKind === 'gameplay-cam'
      ? '#10B981'
      : layoutKind === 'presentation'
        ? '#38BDF8'
        : layoutKind === 'duo-cam'
          ? '#F43F5E'
          : '#E4E4E7');

  return {
    sceneId: scene.id,
    name: scene.name,
    layoutKind,
    shortRoleLabel,
    hasDisplay,
    hasCamera,
    hasGuest,
    hasMotion,
    cameraCorner,
    accentColor,
  };
}
