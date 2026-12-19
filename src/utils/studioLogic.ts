import { BASE_HEIGHT, BASE_WIDTH, DEFAULT_FILTERS } from '../data/defaultStudio';
import {
  AudioChannel,
  Scene,
  SceneSource,
  SourceKind,
  SourceTransform,
  StudioPlugin,
  StudioState,
} from '../types/studio';
import { createTrgvcMotionSource } from './trgvcScenes';

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function dbToGain(db: number, muted: boolean): number {
  if (muted || db <= -60) return 0;
  return Math.pow(10, db / 20);
}

export function formatDb(db: number, muted: boolean): string {
  if (muted || db <= -60) return '-∞ dB';
  const sign = db > 0 ? '+' : '';
  return `${sign}${db.toFixed(1)} dB`;
}

export function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  if (safe < 1024 * 1024 * 1024) return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
  if (safe < 1024 * 1024 * 1024 * 1024) return `${(safe / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(safe / (1024 * 1024 * 1024 * 1024)).toFixed(2)} TB`;
}

export function parseResolution(res: StudioState['settings']['resolution']): { width: number; height: number } {
  const [w, h] = res.split('x').map(Number);
  return {
    width: Number.isFinite(w) && w > 0 ? w : 1920,
    height: Number.isFinite(h) && h > 0 ? h : 1080,
  };
}

export interface SnapResult {
  transform: SourceTransform;
  guides: { x?: number; y?: number };
}

/**
 * Snaps a source transform to canvas edges and centerlines when within threshold.
 */
export function snapTransform(
  transform: SourceTransform,
  enabled: boolean,
  threshold = 18
): SnapResult {
  const next: SourceTransform = {
    ...transform,
    width: clamp(Math.round(transform.width), 80, BASE_WIDTH * 1.5),
    height: clamp(Math.round(transform.height), 48, BASE_HEIGHT * 1.5),
    x: Math.round(transform.x),
    y: Math.round(transform.y),
  };

  if (!enabled) {
    return { transform: next, guides: {} };
  }

  const guides: { x?: number; y?: number } = {};

  // X snapping: left edge, center, right edge
  const centerX = next.x + next.width / 2;
  if (Math.abs(next.x) <= threshold) {
    next.x = 0;
    guides.x = 0;
  } else if (Math.abs(centerX - BASE_WIDTH / 2) <= threshold) {
    next.x = Math.round(BASE_WIDTH / 2 - next.width / 2);
    guides.x = BASE_WIDTH / 2;
  } else if (Math.abs(next.x + next.width - BASE_WIDTH) <= threshold) {
    next.x = BASE_WIDTH - next.width;
    guides.x = BASE_WIDTH;
  }

  // Y snapping: top edge, middle, bottom edge
  const centerY = next.y + next.height / 2;
  if (Math.abs(next.y) <= threshold) {
    next.y = 0;
    guides.y = 0;
  } else if (Math.abs(centerY - BASE_HEIGHT / 2) <= threshold) {
    next.y = Math.round(BASE_HEIGHT / 2 - next.height / 2);
    guides.y = BASE_HEIGHT / 2;
  } else if (Math.abs(next.y + next.height - BASE_HEIGHT) <= threshold) {
    next.y = BASE_HEIGHT - next.height;
    guides.y = BASE_HEIGHT;
  }

  return { transform: next, guides };
}

export function createSource(kind: SourceKind, name: string, existingCount: number): SceneSource {
  const id = `src-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const offset = (existingCount % 5) * 32;

  switch (kind) {
    case 'display':
      return {
        id,
        name: name.trim() || 'Display Capture',
        kind,
        visible: true,
        locked: false,
        transform: { x: 0, y: 0, width: BASE_WIDTH, height: BASE_HEIGHT, opacity: 1, cornerRadius: 0, rotation: 0 },
        filters: { ...DEFAULT_FILTERS },
        settings: { demoMode: 'code-editor' },
      };
    case 'camera':
      return {
        id,
        name: name.trim() || 'Camera Capture',
        kind,
        visible: true,
        locked: false,
        transform: { x: 1380 - offset, y: 680 - offset, width: 460, height: 320, opacity: 1, cornerRadius: 20, rotation: 0 },
        filters: { ...DEFAULT_FILTERS, borderWidth: 2, borderColor: '#334155' },
        settings: { demoMode: 'webcam-photo', cameraSlot: 'primary', cameraShape: 'rect', cameraBorderStyle: 'none', cameraBorderColor: '#E11D48' },
      };
    case 'guest':
      return {
        id,
        name: name.trim() || 'Co-Stream Guest Cam',
        kind,
        visible: true,
        locked: false,
        transform: { x: 64 + offset, y: 680 - offset, width: 460, height: 320, opacity: 1, cornerRadius: 20, rotation: 0 },
        filters: { ...DEFAULT_FILTERS, borderWidth: 2, borderColor: '#E11D48' },
        settings: {
          guestLabel: name.trim() || 'Co-Stream Guest',
          cameraShape: 'squircle',
          cameraBorderStyle: 'solid',
          cameraBorderColor: '#E11D48',
        },
      };
    case 'browser':
      return {
        id,
        name: name.trim() || 'Browser Overlay',
        kind,
        visible: true,
        locked: false,
        transform: { x: 1460 - offset, y: 64 + offset, width: 380, height: 140, opacity: 0.95, cornerRadius: 12, rotation: 0 },
        filters: { ...DEFAULT_FILTERS },
        settings: { url: 'https://obs.local/widgets/alerts', browserWidget: 'alerts' },
      };
    case 'text':
      return {
        id,
        name: name.trim() || 'Text Overlay',
        kind,
        visible: true,
        locked: false,
        transform: { x: 80 + offset, y: 880 - offset, width: 580, height: 104, opacity: 0.96, cornerRadius: 12, rotation: 0 },
        filters: { ...DEFAULT_FILTERS },
        settings: {
          text: name.trim() || 'Live Broadcast Title',
          subtitle: 'Subtitle or topic caption',
          fontSize: 32,
          textColor: '#F8FAFC',
          bgColor: '#0F172A',
          align: 'left',
        },
      };
    case 'image':
      return {
        id,
        name: name.trim() || 'Image Overlay',
        kind,
        visible: true,
        locked: false,
        transform: { x: 160 + offset, y: 120 + offset, width: 640, height: 360, opacity: 1, cornerRadius: 12, rotation: 0 },
        filters: { ...DEFAULT_FILTERS },
        settings: { imageUrl: '' },
      };
    case 'color':
      return {
        id,
        name: name.trim() || 'Color Matte',
        kind,
        visible: true,
        locked: false,
        transform: { x: 0, y: 0, width: BASE_WIDTH, height: BASE_HEIGHT, opacity: 1, cornerRadius: 0, rotation: 0 },
        filters: { ...DEFAULT_FILTERS },
        settings: { color: '#111827', gradientTo: '#1E293B' },
      };
    case 'motion': {
      const src = createTrgvcMotionSource('starting-soon', id);
      return {
        ...src,
        name: name.trim() || 'TRGVC Motion Scene',
      };
    }
  }
}

export function reorderSources(sources: SceneSource[], sourceId: string, direction: 'up' | 'down'): SceneSource[] {
  const index = sources.findIndex((s) => s.id === sourceId);
  if (index === -1) return sources;
  // Array order: index 0 is bottom-most layer, last index is top-most layer
  const targetIndex = direction === 'up' ? index + 1 : index - 1;
  if (targetIndex < 0 || targetIndex >= sources.length) return sources;
  const copy = [...sources];
  const [moved] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, moved);
  return copy;
}

export function updateSceneById(scenes: Scene[], sceneId: string, updater: (scene: Scene) => Scene): Scene[] {
  return scenes.map((scene) => (scene.id === sceneId ? updater(scene) : scene));
}

export function addScene(state: StudioState, name: string): StudioState {
  const trimmed = name.trim();
  if (!trimmed) return state;
  const newScene: Scene = {
    id: `scene-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: trimmed,
    sources: [
      {
        id: `src-bg-${Date.now().toString(36)}`,
        name: 'Studio Canvas Matte',
        kind: 'color',
        visible: true,
        locked: false,
        transform: { x: 0, y: 0, width: BASE_WIDTH, height: BASE_HEIGHT, opacity: 1, cornerRadius: 0, rotation: 0 },
        filters: { ...DEFAULT_FILTERS },
        settings: { color: '#0F141D', gradientTo: '#182030' },
      },
    ],
  };
  return {
    ...state,
    scenes: [...state.scenes, newScene],
    activeSceneId: state.studioMode ? state.activeSceneId : newScene.id,
    previewSceneId: state.studioMode ? newScene.id : state.previewSceneId,
    selectedSourceId: newScene.sources[0].id,
  };
}

export function addSceneObject(state: StudioState, newScene: Scene): StudioState {
  return {
    ...state,
    scenes: [...state.scenes, newScene],
    activeSceneId: state.studioMode ? state.activeSceneId : newScene.id,
    previewSceneId: state.studioMode ? newScene.id : state.previewSceneId,
    selectedSourceId: newScene.sources[0]?.id ?? null,
  };
}

export function deleteScene(state: StudioState, sceneId: string): StudioState {
  if (state.scenes.length <= 1) return state;
  const remaining = state.scenes.filter((s) => s.id !== sceneId);
  const nextActive = state.activeSceneId === sceneId ? remaining[0].id : state.activeSceneId;
  const nextPreview = state.previewSceneId === sceneId ? remaining[0].id : state.previewSceneId;
  return {
    ...state,
    scenes: remaining,
    activeSceneId: nextActive,
    previewSceneId: nextPreview,
    selectedSourceId: null,
  };
}

export function updateAudioChannel(
  channels: AudioChannel[],
  channelId: string,
  patch: Partial<AudioChannel>
): AudioChannel[] {
  return channels.map((ch) =>
    ch.id === channelId
      ? {
          ...ch,
          ...patch,
          volumeDb: patch.volumeDb !== undefined ? clamp(patch.volumeDb, -60, 6) : ch.volumeDb,
        }
      : ch
  );
}

export function validateCustomPluginManifest(rawJson: string): {
  plugin?: StudioPlugin;
  error?: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { error: 'Invalid JSON syntax. Please check commas, quotes, and brackets.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { error: 'Plugin manifest must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name || name.length < 2) {
    return { error: 'Manifest requires a "name" field with at least 2 characters.' };
  }

  const allowedEffects = ['vignette', 'tint', 'watermark', 'frame', 'scanlines'] as const;
  const effectRaw = typeof obj.effect === 'string' ? obj.effect : 'watermark';
  const effect = (allowedEffects as readonly string[]).includes(effectRaw)
    ? (effectRaw as (typeof allowedEffects)[number])
    : 'watermark';

  const id = `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
  const intensity = typeof obj.intensity === 'number' ? clamp(obj.intensity, 5, 100) : 35;
  const color = typeof obj.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.color) ? obj.color : '#3B82F6';
  const label = typeof obj.label === 'string' ? obj.label : name;

  const plugin: StudioPlugin = {
    id,
    name,
    author: typeof obj.author === 'string' && obj.author.trim() ? obj.author.trim() : 'Custom Script',
    version: typeof obj.version === 'string' && obj.version.trim() ? obj.version.trim() : '1.0.0',
    obsCompatId: typeof obj.obsCompatId === 'string' && obj.obsCompatId.trim() ? obj.obsCompatId.trim() : id,
    category: 'custom',
    description:
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : `Custom OBS-compatible canvas ${effect} plugin.`,
    installed: true,
    enabled: true,
    isCustom: true,
    config: {
      intensity,
      color,
      label,
    },
    schema: [
      { key: 'intensity', label: 'Effect Intensity', type: 'range', min: 5, max: 100, step: 5, unit: '%' },
      { key: 'label', label: 'Overlay Label', type: 'text' },
      { key: 'color', label: 'Accent / Tint Color', type: 'color' },
    ],
    customHook: {
      effect,
      label,
      color,
      intensity,
    },
  };

  return { plugin };
}
