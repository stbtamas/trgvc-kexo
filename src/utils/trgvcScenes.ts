import { Scene, SceneSource, SourceFilters, TrgvcMotionVariant } from '../types/studio';

export interface TrgvcAccentSwatch {
  id: string;
  label: string;
  hex: string;
}

export const TRGVC_ACCENT_SWATCHES: TrgvcAccentSwatch[] = [
  { id: 'crimson', label: 'TRGVC Crimson', hex: '#E11D48' },
  { id: 'amber', label: 'Signal Amber', hex: '#F59E0B' },
  { id: 'cobalt', label: 'Ice Cobalt', hex: '#3B82F6' },
  { id: 'emerald', label: 'Apex Emerald', hex: '#10B981' },
  { id: 'titanium', label: 'Titanium White', hex: '#E4E4E7' },
];

export interface TrgvcSceneTemplateMeta {
  variant: TrgvcMotionVariant;
  sceneId: string;
  name: string;
  shortDesc: string;
  defaultHeadline: string;
  defaultSubtitle: string;
  defaultSocial: string;
  defaultAccent: string;
  defaultCountdownMinutes: number;
}

export const TRGVC_SCENE_TEMPLATES: TrgvcSceneTemplateMeta[] = [
  {
    variant: 'starting-soon',
    sceneId: 'scene-trgvc-starting',
    name: 'Starting Soon',
    shortDesc: 'Animated 3D grid, radar dial & live countdown',
    defaultHeadline: 'STARTING SOON',
    defaultSubtitle: '2K 60fps Master Feed · Preparing gameplay & audio',
    defaultSocial: 'TRGVC.CLUB  ·  @TRGVC  ·  KEXO LIVE',
    defaultAccent: '#E11D48',
    defaultCountdownMinutes: 5,
  },
  {
    variant: 'brb',
    sceneId: 'scene-trgvc-brb',
    name: 'Be Right Back',
    shortDesc: 'Kinetic wave ribbons, orbiting crest & studio clock',
    defaultHeadline: 'BE RIGHT BACK',
    defaultSubtitle: 'Quick intermission · Back in action momentarily',
    defaultSocial: 'TRGVC.CLUB  ·  STAY TUNED  ·  LIVE STANDBY',
    defaultAccent: '#F59E0B',
    defaultCountdownMinutes: 3,
  },
  {
    variant: 'stream-ending',
    sceneId: 'scene-trgvc-ending',
    name: 'Stream Ending',
    shortDesc: 'Ascending aurora beams, ripple rings & outro credits',
    defaultHeadline: 'THANKS FOR WATCHING',
    defaultSubtitle: 'Stream Ending · Follow for next 2K60 live session',
    defaultSocial: 'TRGVC.CLUB  ·  @TRGVC  ·  SEE YOU NEXT STREAM',
    defaultAccent: '#3B82F6',
    defaultCountdownMinutes: 0,
  },
  {
    variant: 'just-chatting',
    sceneId: 'scene-trgvc-chatting',
    name: 'TRGVC Lobby',
    shortDesc: 'Animated obsidian motion backdrop + camera showcase',
    defaultHeadline: 'LIVE LOUNGE',
    defaultSubtitle: 'Just Chatting · Q&A & Post-Match Breakdown',
    defaultSocial: 'TRGVC.CLUB  ·  @TRGVC',
    defaultAccent: '#10B981',
    defaultCountdownMinutes: 0,
  },
];

const CLEAN_FILTERS: SourceFilters = {
  chromaKeyEnabled: false,
  chromaKeyColor: '#00b140',
  chromaKeySimilarity: 35,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blur: 0,
  borderWidth: 0,
  borderColor: '#3B82F6',
};

export function getTrgvcTemplateMeta(variant: TrgvcMotionVariant): TrgvcSceneTemplateMeta {
  return (
    TRGVC_SCENE_TEMPLATES.find((t) => t.variant === variant) ?? TRGVC_SCENE_TEMPLATES[0]
  );
}

export function createTrgvcMotionSource(
  variant: TrgvcMotionVariant,
  customId?: string
): SceneSource {
  const meta = getTrgvcTemplateMeta(variant);
  return {
    id: customId || `src-trgvc-${variant}-${Date.now().toString(36)}`,
    name: `TRGVC ${meta.name} Motion`,
    kind: 'motion',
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
    filters: { ...CLEAN_FILTERS },
    settings: {
      motionVariant: variant,
      text: meta.defaultHeadline,
      subtitle: meta.defaultSubtitle,
      motionSocial: meta.defaultSocial,
      motionAccent: meta.defaultAccent,
      motionSpeed: 1,
      countdownMinutes: meta.defaultCountdownMinutes,
      showAudioBars: true,
      showGrid: true,
    },
  };
}

export function createTrgvcScene(
  variant: TrgvcMotionVariant,
  options?: { useCanonicalId?: boolean; customName?: string }
): Scene {
  const meta = getTrgvcTemplateMeta(variant);
  const id = options?.useCanonicalId
    ? meta.sceneId
    : `scene-trgvc-${variant}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

  const motionSource = createTrgvcMotionSource(
    variant,
    options?.useCanonicalId ? `src-motion-${variant}` : undefined
  );

  const sources: SceneSource[] = [motionSource];

  // For TRGVC Lobby / Just Chatting, frame a widescreen camera & live audio spectrum over the animated backdrop
  if (variant === 'just-chatting') {
    sources.push(
      {
        id: options?.useCanonicalId ? 'src-lobby-cam' : `src-lobby-cam-${Date.now().toString(36)}`,
        name: 'Host Camera Frame',
        kind: 'camera',
        visible: true,
        locked: false,
        transform: {
          x: 112,
          y: 128,
          width: 1180,
          height: 740,
          opacity: 1,
          cornerRadius: 22,
          rotation: 0,
        },
        filters: {
          ...CLEAN_FILTERS,
          borderWidth: 2,
          borderColor: '#27272A',
        },
        settings: {
          demoMode: 'webcam-photo',
        },
      },
      {
        id: options?.useCanonicalId ? 'src-lobby-wave' : `src-lobby-wave-${Date.now().toString(36)}`,
        name: 'Live Voice Spectrum',
        kind: 'browser',
        visible: true,
        locked: false,
        transform: {
          x: 1336,
          y: 650,
          width: 472,
          height: 218,
          opacity: 0.94,
          cornerRadius: 18,
          rotation: 0,
        },
        filters: { ...CLEAN_FILTERS },
        settings: {
          url: 'https://obs.local/widgets/waveform',
          browserWidget: 'waveform',
        },
      }
    );
  }

  return {
    id,
    name: options?.customName?.trim() || meta.name,
    sources,
  };
}

export function getCanonicalTrgvcScenes(): Scene[] {
  return [
    createTrgvcScene('starting-soon', { useCanonicalId: true }),
    createTrgvcScene('brb', { useCanonicalId: true }),
    createTrgvcScene('stream-ending', { useCanonicalId: true }),
    createTrgvcScene('just-chatting', { useCanonicalId: true }),
  ];
}

/**
 * Upgrades legacy static `scene-starting-soon` and ensures the animated TRGVC broadcast
 * scenes (Starting Soon, Be Right Back, Stream Ending, TRGVC Lobby) are available even
 * for returning users with older saved localStorage state, without deleting custom scenes.
 */
export function mergeTrgvcScenesWithSaved(savedScenes: Scene[]): Scene[] {
  const hasAnyTrgvcMotion = savedScenes.some((sc) =>
    sc.sources.some((src) => src.kind === 'motion')
  );
  if (hasAnyTrgvcMotion) {
    return savedScenes;
  }

  const upgraded: Scene[] = [];
  let replacedStartingSoon = false;

  for (const sc of savedScenes) {
    if (sc.id === 'scene-starting-soon' && !replacedStartingSoon) {
      upgraded.push(createTrgvcScene('starting-soon', { useCanonicalId: true }));
      replacedStartingSoon = true;
    } else {
      upgraded.push(sc);
    }
  }

  const canonical = getCanonicalTrgvcScenes();
  const existingIds = new Set(upgraded.map((s) => s.id));
  for (const scene of canonical) {
    if (!existingIds.has(scene.id)) {
      upgraded.push(scene);
      existingIds.add(scene.id);
    }
  }

  return upgraded;
}

export function sceneHasMotionLayer(scene: Scene | undefined | null): boolean {
  if (!scene) return false;
  return scene.sources.some((s) => s.visible && s.kind === 'motion');
}

export function formatCountdownDisplay(
  totalMinutes: number,
  elapsedMs: number
): { formatted: string; remainingSec: number; progress: number } {
  const totalSec = Math.max(0, Math.round(totalMinutes * 60));
  if (totalSec === 0) {
    return { formatted: '00:00', remainingSec: 0, progress: 1 };
  }
  const elapsedSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const remainingSec = Math.max(0, totalSec - elapsedSec);
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const progress = Math.min(1, Math.max(0, (totalSec - remainingSec) / totalSec));
  return { formatted, remainingSec, progress };
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
  }
  return `rgba(225, 29, 72, ${safeAlpha})`;
}
