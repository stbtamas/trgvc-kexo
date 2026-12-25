import { BASE_HEIGHT, BASE_WIDTH, DEFAULT_FILTERS } from '../data/defaultStudio';
import {
  AudioChannel,
  AudioFilters,
  ImportedObsFilterRecord,
  Scene,
  SceneSource,
  SourceFilters,
  SourceKind,
  StudioSettings,
  StudioState,
  TransitionKind,
} from '../types/studio';

const MAX_OBS_JSON_BYTES = 8 * 1024 * 1024; // 8 MB safety limit

interface ObsFilterRaw {
  name?: string;
  id?: string;
  versioned_id?: string;
  enabled?: boolean;
  settings?: Record<string, unknown>;
}

interface ObsSceneItemRaw {
  name?: string;
  source_uuid?: string;
  visible?: boolean;
  locked?: boolean;
  rot?: number;
  pos?: { x?: number; y?: number };
  bounds?: { x?: number; y?: number };
  bounds_type?: number;
  scale?: { x?: number; y?: number };
  crop_left?: number;
  crop_right?: number;
  crop_top?: number;
  crop_bottom?: number;
}

interface ObsSourceRaw {
  name?: string;
  uuid?: string;
  id?: string;
  versioned_id?: string;
  volume?: number;
  muted?: boolean;
  sync?: number; // OBS stores audio sync offset in nanoseconds
  filters?: ObsFilterRaw[];
  settings?: {
    items?: ObsSceneItemRaw[];
    text?: string;
    url?: string;
    file?: string;
    color?: number;
    bk_color?: number;
    bk_opacity?: number;
    opacity?: number;
    align?: string;
    width?: number;
    height?: number;
    extents_cx?: number;
    extents_cy?: number;
    font?: { face?: string; size?: number };
  };
}

interface ObsCollectionRaw {
  name?: string;
  current_scene?: string;
  current_program_scene?: string;
  current_transition?: string;
  transition_duration?: number;
  scene_order?: { name?: string }[];
  sources?: ObsSourceRaw[];
  DesktopAudioDevice1?: ObsSourceRaw;
  DesktopAudioDevice2?: ObsSourceRaw;
  AuxAudioDevice1?: ObsSourceRaw;
  AuxAudioDevice2?: ObsSourceRaw;
  AuxAudioDevice3?: ObsSourceRaw;
}

export interface ObsAudioImportPatch {
  channelKind: 'microphone' | 'desktop' | 'media';
  sourceName: string;
  volumeDb: number;
  muted: boolean;
  syncOffsetMs: number;
  filters: AudioFilters;
  obsFilters: ImportedObsFilterRecord[];
}

export interface ObsImportSummary {
  sceneCount: number;
  sourceCount: number;
  groupCount: number;
  videoFilterCount: number;
  audioFilterCount: number;
  mappedFilterCount: number;
  currentSceneName: string | null;
  transitionKind: TransitionKind | null;
  transitionDurationMs: number | null;
}

export interface ObsImportResult {
  collectionName: string;
  scenes: Scene[];
  audioPatches: ObsAudioImportPatch[];
  summary: ObsImportSummary;
  warnings: string[];
  error?: string;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function asFiniteNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function sanitizeBrowserUrl(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return 'https://obs.local/widgets/alerts';
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'https://obs.local/widgets/alerts';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject invalid or relative unsafe schemes
  }
  return 'https://obs.local/widgets/alerts';
}

function inferBrowserWidget(url: string): 'clock' | 'alerts' | 'waveform' | 'custom' {
  const lower = url.toLowerCase();
  if (lower.includes('clock') || lower.includes('time')) return 'clock';
  if (lower.includes('wave') || lower.includes('audio') || lower.includes('equalizer')) {
    return 'waveform';
  }
  if (lower.includes('alert') || lower.includes('streamelements') || lower.includes('streamlabs')) {
    return 'alerts';
  }
  return 'custom';
}

function isObsAudioCaptureId(obsId?: string): 'microphone' | 'desktop' | null {
  switch (obsId) {
    case 'wasapi_input_capture':
    case 'coreaudio_input_capture':
    case 'pulse_input_capture':
    case 'alsa_input_capture':
    case 'jack_output_capture':
      return 'microphone';
    case 'wasapi_output_capture':
    case 'wasapi_process_output_capture':
    case 'coreaudio_output_capture':
    case 'pulse_output_capture':
    case 'sck_audio_capture':
      return 'desktop';
    default:
      return null;
  }
}

function mapObsSourceIdToKind(obsId?: string): SourceKind {
  switch (obsId) {
    case 'monitor_capture':
    case 'window_capture':
    case 'game_capture':
    case 'display_capture':
    case 'screen_capture':
    case 'xcomposite_input':
    case 'xshm_input':
    case 'pipewire-desktop-capture-source':
    case 'pipewire-screen-capture-source':
    case 'sck_video_capture':
      return 'display';
    case 'dshow_input':
    case 'av_capture_input':
    case 'av_capture_input_v2':
    case 'macos-avcapture':
    case 'macos-avcapture-fast':
    case 'v4l2_input':
      return 'camera';
    case 'browser_source':
    case 'linuxbrowser-source':
      return 'browser';
    case 'text_gdiplus':
    case 'text_gdiplus_v2':
    case 'text_gdiplus_v3':
    case 'text_ft2_source':
    case 'text_ft2_source_v2':
      return 'text';
    case 'image_source':
    case 'slideshow':
    case 'slideshow_v2':
    case 'ffmpeg_source':
    case 'vlc_source':
      return 'image';
    case 'trgvc_motion_v2':
      return 'motion';
    case 'color_source':
    case 'color_source_v2':
    case 'color_source_v3':
    default:
      return 'color';
  }
}

function mapKindToObsSourceId(kind: SourceKind): string {
  switch (kind) {
    case 'display':
      return 'monitor_capture';
    case 'camera':
      return 'dshow_input';
    case 'guest':
      return 'browser_source';
    case 'browser':
      return 'browser_source';
    case 'text':
      return 'text_gdiplus_v2';
    case 'image':
      return 'image_source';
    case 'motion':
      return 'trgvc_motion_v2';
    case 'color':
      return 'color_source_v3';
  }
}

function mapObsTransitionName(raw?: string): TransitionKind | null {
  if (!raw || typeof raw !== 'string') return null;
  const lower = raw.toLowerCase();
  if (lower.includes('cut')) return 'cut';
  if (lower.includes('move')) return 'move';
  if (lower.includes('slide') || lower.includes('swipe')) return 'slide';
  if (lower.includes('fade') || lower.includes('stinger')) return 'fade';
  return null;
}

/**
 * Converts OBS packed ABGR 32-bit integer color to standard CSS hex #RRGGBB.
 */
export function obsIntToHex(colorInt?: number, fallback = '#161E2E'): string {
  if (typeof colorInt !== 'number' || !Number.isFinite(colorInt)) return fallback;
  const r = colorInt & 0xff;
  const g = (colorInt >> 8) & 0xff;
  const b = (colorInt >> 16) & 0xff;
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

export function hexToObsInt(hex?: string): number {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return 0xff161e2e;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return ((0xff << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

export function obsLinearVolumeToDb(volume?: number): number {
  if (typeof volume !== 'number' || !Number.isFinite(volume)) return 0;
  if (volume <= 0.001) return -60;
  return Math.round(clamp(20 * Math.log10(volume), -60, 6) * 10) / 10;
}

export function dbToObsLinearVolume(db: number): number {
  if (db <= -60) return 0;
  return Math.round(clamp(Math.pow(10, db / 20), 0, 2) * 1000) / 1000;
}

interface ParsedVideoFilterOutput {
  filters: SourceFilters;
  opacityOverride?: number;
  cornerRadiusOverride?: number;
  cropDeltaW: number;
  cropDeltaH: number;
  records: ImportedObsFilterRecord[];
  mappedCount: number;
}

/**
 * Reconstructs Kexo video filters and transform overrides from a standard OBS source `filters` array.
 */
export function parseObsVideoFilters(rawFilters?: ObsFilterRaw[]): ParsedVideoFilterOutput {
  const filters: SourceFilters = { ...DEFAULT_FILTERS };
  const records: ImportedObsFilterRecord[] = [];
  let opacityOverride: number | undefined;
  let cornerRadiusOverride: number | undefined;
  let cropDeltaW = 0;
  let cropDeltaH = 0;
  let mappedCount = 0;

  if (!Array.isArray(rawFilters) || rawFilters.length === 0) {
    return { filters, cropDeltaW, cropDeltaH, records, mappedCount };
  }

  for (const raw of rawFilters) {
    if (!raw || typeof raw !== 'object') continue;
    const obsId = (raw.versioned_id || raw.id || 'unknown_filter').toLowerCase();
    const filterName = (typeof raw.name === 'string' && raw.name.trim()) || obsId;
    const enabled = raw.enabled !== false;
    const s = (raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) as Record<
      string,
      unknown
    >;

    let mappedTo: string | undefined;

    if (
      obsId === 'chroma_key_filter' ||
      obsId === 'chroma_key_filter_v2' ||
      obsId === 'color_key_filter' ||
      obsId === 'color_key_filter_v2'
    ) {
      mappedTo = 'Chroma Key';
      mappedCount += 1;
      if (enabled) {
        filters.chromaKeyEnabled = true;
        const keyType = typeof s.key_color_type === 'string' ? s.key_color_type.toLowerCase() : 'green';
        if (keyType === 'blue') {
          filters.chromaKeyColor = '#0047AB';
        } else if (keyType === 'magenta') {
          filters.chromaKeyColor = '#FF00FF';
        } else if (keyType === 'custom' && typeof s.key_color === 'number') {
          filters.chromaKeyColor = obsIntToHex(s.key_color, '#00FF00');
        } else {
          filters.chromaKeyColor = '#00FF00';
        }
        const sim = asFiniteNumber(s.similarity);
        if (sim !== null) {
          // OBS chroma similarity is 1..1000 (default 400); values <= 100 are treated as percent if < 100 and > 0
          const normalized = sim > 100 ? Math.round(sim / 10) : Math.round(sim);
          filters.chromaKeySimilarity = clamp(normalized, 5, 95);
        }
      }
    } else if (obsId === 'color_filter' || obsId === 'color_filter_v2') {
      mappedTo = 'Color Correction';
      mappedCount += 1;
      if (enabled) {
        const brightness = asFiniteNumber(s.brightness);
        if (brightness !== null) {
          // OBS brightness range: -1.0 to +1.0 -> Kexo 50%..150%
          filters.brightness = Math.round(clamp(100 + brightness * 50, 50, 150));
        }
        const contrast = asFiniteNumber(s.contrast);
        if (contrast !== null) {
          // OBS contrast range: -4.0 to +4.0 -> Kexo 50%..150%
          filters.contrast = Math.round(clamp(100 + contrast * 25, 50, 150));
        }
        const saturation = asFiniteNumber(s.saturation);
        if (saturation !== null) {
          // OBS saturation range: -1.0 to +5.0 -> Kexo 0%..200%
          filters.saturation = Math.round(clamp(100 + saturation * 100, 0, 200));
        }
        const opacity = asFiniteNumber(s.opacity);
        if (opacity !== null) {
          // OBS v2 uses 0..1 float; OBS v1 uses 0..100 int
          const normOp = opacity > 1 ? opacity / 100 : opacity;
          opacityOverride = Math.round(clamp(normOp, 0.05, 1) * 100) / 100;
        }
      }
    } else if (
      obsId.includes('blur') ||
      obsId === 'streamfx-filter-blur' ||
      obsId === 'obs_composite_blur'
    ) {
      mappedTo = 'Gaussian Blur';
      mappedCount += 1;
      if (enabled) {
        const size =
          asFiniteNumber(s['Filter.Blur.Size']) ??
          asFiniteNumber(s.radius) ??
          asFiniteNumber(s.blur_size) ??
          asFiniteNumber(s.strength) ??
          4;
        filters.blur = Math.round(clamp(size, 0, 20));
      }
    } else if (
      obsId.includes('sdf-effects') ||
      obsId.includes('rounded') ||
      obsId.includes('corner_radius') ||
      obsId === 'mask_filter'
    ) {
      mappedTo = 'Corner Mask / Border';
      mappedCount += 1;
      if (enabled) {
        const radius =
          asFiniteNumber(s.corner_radius) ??
          asFiniteNumber(s.radius) ??
          asFiniteNumber(s['Filter.SDFEffects.CornerRadius']);
        if (radius !== null) {
          cornerRadiusOverride = Math.round(clamp(radius, 0, 160));
        }
        const borderW =
          asFiniteNumber(s['Filter.SDFEffects.Outline.Width']) ??
          asFiniteNumber(s.border_width) ??
          asFiniteNumber(s.outline_size);
        if (borderW !== null && borderW > 0) {
          filters.borderWidth = Math.round(clamp(borderW, 0, 12));
        }
        const outlineColor =
          asFiniteNumber(s['Filter.SDFEffects.Outline.Color']) ?? asFiniteNumber(s.border_color);
        if (outlineColor !== null) {
          filters.borderColor = obsIntToHex(outlineColor, '#FAFAFA');
        }
      }
    } else if (obsId === 'crop_filter') {
      mappedTo = 'Crop / Pad';
      mappedCount += 1;
      if (enabled) {
        const left = asFiniteNumber(s.left) ?? 0;
        const right = asFiniteNumber(s.right) ?? 0;
        const top = asFiniteNumber(s.top) ?? 0;
        const bottom = asFiniteNumber(s.bottom) ?? 0;
        cropDeltaW += left + right;
        cropDeltaH += top + bottom;
      }
    }

    records.push({
      name: filterName,
      obsId,
      enabled,
      mappedTo,
    });
  }

  return {
    filters,
    opacityOverride,
    cornerRadiusOverride,
    cropDeltaW,
    cropDeltaH,
    records,
    mappedCount,
  };
}

function parseObsAudioFilters(rawFilters?: ObsFilterRaw[]): {
  filters: AudioFilters;
  records: ImportedObsFilterRecord[];
  mappedCount: number;
} {
  const filters: AudioFilters = {
    noiseSuppression: false,
    compressor: false,
    highPassFilter: false,
  };
  const records: ImportedObsFilterRecord[] = [];
  let mappedCount = 0;

  if (!Array.isArray(rawFilters)) {
    return { filters, records, mappedCount };
  }

  for (const raw of rawFilters) {
    if (!raw || typeof raw !== 'object') continue;
    const obsId = (raw.versioned_id || raw.id || 'unknown_audio_filter').toLowerCase();
    const filterName = (typeof raw.name === 'string' && raw.name.trim()) || obsId;
    const enabled = raw.enabled !== false;
    let mappedTo: string | undefined;

    if (obsId.includes('noise_suppress') || obsId.includes('rnnoise')) {
      mappedTo = 'Noise Suppression';
      mappedCount += 1;
      if (enabled) filters.noiseSuppression = true;
    } else if (obsId.includes('compressor') || obsId.includes('limiter')) {
      mappedTo = 'Dynamics Compressor';
      mappedCount += 1;
      if (enabled) filters.compressor = true;
    } else if (
      obsId.includes('highpass') ||
      obsId.includes('eq') ||
      obsId.includes('noise_gate') ||
      obsId.includes('expander')
    ) {
      mappedTo = 'High-Pass / Gate';
      mappedCount += 1;
      if (enabled) filters.highPassFilter = true;
    }

    records.push({ name: filterName, obsId, enabled, mappedTo });
  }

  return { filters, records, mappedCount };
}

/**
 * Parses a standard OBS Studio Scene Collection (.json) and accurately reconstructs
 * scenes, groups, nested scenes, source transforms, video filters, audio filters, and transitions.
 */
export function importObsSceneCollection(rawJson: string): ObsImportResult {
  const emptySummary: ObsImportSummary = {
    sceneCount: 0,
    sourceCount: 0,
    groupCount: 0,
    videoFilterCount: 0,
    audioFilterCount: 0,
    mappedFilterCount: 0,
    currentSceneName: null,
    transitionKind: null,
    transitionDurationMs: null,
  };

  if (rawJson.length > MAX_OBS_JSON_BYTES) {
    return {
      collectionName: '',
      scenes: [],
      audioPatches: [],
      summary: emptySummary,
      warnings: [],
      error: 'OBS Scene Collection file exceeds the 8 MB safety limit.',
    };
  }

  let parsed: ObsCollectionRaw;
  try {
    parsed = JSON.parse(rawJson) as ObsCollectionRaw;
  } catch {
    return {
      collectionName: '',
      scenes: [],
      audioPatches: [],
      summary: emptySummary,
      warnings: [],
      error: 'Could not parse JSON. Ensure this is a valid OBS Studio Scene Collection (.json) file.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sources)) {
    return {
      collectionName: '',
      scenes: [],
      audioPatches: [],
      summary: emptySummary,
      warnings: [],
      error: 'Missing "sources" array. Expected standard OBS Studio Scene Collection format.',
    };
  }

  const warnings: string[] = [];
  const sourceByName = new Map<string, ObsSourceRaw>();
  const sourceByUuid = new Map<string, ObsSourceRaw>();
  const audioPatches: ObsAudioImportPatch[] = [];
  let audioFilterCount = 0;
  let mappedFilterCount = 0;

  const collectAudioSource = (src: ObsSourceRaw | undefined, fallbackKind?: 'microphone' | 'desktop') => {
    if (!src || typeof src !== 'object') return;
    const detected = isObsAudioCaptureId(src.versioned_id || src.id) ?? fallbackKind;
    if (!detected) return;
    const parsedAudio = parseObsAudioFilters(src.filters);
    audioFilterCount += parsedAudio.records.length;
    mappedFilterCount += parsedAudio.mappedCount;
    const rawSyncNs = asFiniteNumber(src.sync);
    const syncOffsetMs = rawSyncNs !== null ? Math.round(clamp(rawSyncNs / 1_000_000, -500, 1000)) : 0;
    audioPatches.push({
      channelKind: detected,
      sourceName: src.name || (detected === 'microphone' ? 'Mic / Aux' : 'Desktop Audio'),
      volumeDb: obsLinearVolumeToDb(src.volume),
      muted: Boolean(src.muted),
      syncOffsetMs,
      filters: parsedAudio.filters,
      obsFilters: parsedAudio.records,
    });
  };

  // Global OBS Desktop/Aux audio devices
  collectAudioSource(parsed.DesktopAudioDevice1, 'desktop');
  collectAudioSource(parsed.DesktopAudioDevice2, 'desktop');
  collectAudioSource(parsed.AuxAudioDevice1, 'microphone');
  collectAudioSource(parsed.AuxAudioDevice2, 'microphone');
  collectAudioSource(parsed.AuxAudioDevice3, 'microphone');

  for (const src of parsed.sources) {
    if (!src || typeof src !== 'object') continue;
    if (typeof src.name === 'string') {
      sourceByName.set(src.name, src);
    }
    if (typeof src.uuid === 'string') {
      sourceByUuid.set(src.uuid, src);
    }
    if (isObsAudioCaptureId(src.versioned_id || src.id)) {
      collectAudioSource(src);
    }
  }

  const sceneNames: string[] = [];
  if (Array.isArray(parsed.scene_order) && parsed.scene_order.length > 0) {
    for (const entry of parsed.scene_order) {
      if (entry && typeof entry.name === 'string' && !sceneNames.includes(entry.name)) {
        sceneNames.push(entry.name);
      }
    }
  }
  // Also pick up any scene source missing from scene_order
  for (const src of parsed.sources) {
    if (src && src.id === 'scene' && typeof src.name === 'string' && !sceneNames.includes(src.name)) {
      sceneNames.push(src.name);
    }
  }

  if (sceneNames.length === 0) {
    return {
      collectionName: parsed.name || 'Imported OBS Collection',
      scenes: [],
      audioPatches,
      summary: emptySummary,
      warnings,
      error: 'No scenes found inside the OBS Scene Collection JSON.',
    };
  }

  const importNonce = Date.now().toString(36);
  let totalSources = 0;
  let totalGroups = 0;
  let videoFilterCount = 0;

  const scenes: Scene[] = [];

  sceneNames.forEach((sceneName, sceneIdx) => {
    const rawScene = sourceByName.get(sceneName);
    const rawItems = Array.isArray(rawScene?.settings?.items) ? rawScene!.settings!.items! : [];
    const mappedSources: SceneSource[] = [];

    const resolveItems = (
      items: ObsSceneItemRaw[],
      offsetX: number,
      offsetY: number,
      parentVisible: boolean,
      parentLocked: boolean,
      parentFilters: ObsFilterRaw[],
      visitedContainers: Set<string>,
      groupPrefix?: string
    ) => {
      items.forEach((item, itemIdx) => {
        if (!item || typeof item !== 'object') return;
        const def =
          (item.source_uuid ? sourceByUuid.get(item.source_uuid) : undefined) ??
          (item.name ? sourceByName.get(item.name) : undefined);

        const rawName = item.name || def?.name || `OBS Source ${itemIdx + 1}`;
        const obsId = def?.versioned_id || def?.id;
        const effectiveVisible = parentVisible && (item.visible ?? true);
        const effectiveLocked = parentLocked || (item.locked ?? false);
        const itemPosX = offsetX + (asFiniteNumber(item.pos?.x) ?? 0);
        const itemPosY = offsetY + (asFiniteNumber(item.pos?.y) ?? 0);

        // Skip pure audio-only capture nodes from visual canvas layers (already reconstructed in audioPatches)
        if (isObsAudioCaptureId(obsId)) {
          return;
        }

        // Flatten OBS Folder Groups (`id: 'group'`) and nested Scenes (`id: 'scene'`) with cycle protection
        if ((obsId === 'group' || obsId === 'scene') && def) {
          if (visitedContainers.has(rawName)) {
            warnings.push(`Skipped cyclic ${obsId} reference "${rawName}" inside "${sceneName}".`);
            return;
          }
          if (obsId === 'group') {
            totalGroups += 1;
          }
          const nextVisited = new Set(visitedContainers);
          nextVisited.add(rawName);
          const childItems = Array.isArray(def.settings?.items) ? def.settings!.items! : [];
          const combinedFilters = [...parentFilters, ...(Array.isArray(def.filters) ? def.filters : [])];
          resolveItems(
            childItems,
            itemPosX,
            itemPosY,
            effectiveVisible,
            effectiveLocked,
            combinedFilters,
            nextVisited,
            obsId === 'group' ? rawName : groupPrefix
          );
          return;
        }

        const kind = mapObsSourceIdToKind(obsId);
        if (!def) {
          warnings.push(`Source "${rawName}" in "${sceneName}" had no definition; mapped as Color Matte.`);
        }

        const combinedRawFilters = [
          ...parentFilters,
          ...(Array.isArray(def?.filters) ? def!.filters! : []),
        ];
        const parsedFilters = parseObsVideoFilters(combinedRawFilters);
        videoFilterCount += parsedFilters.records.length;
        mappedFilterCount += parsedFilters.mappedCount;

        const settingsW = asFiniteNumber(def?.settings?.width) ?? asFiniteNumber(def?.settings?.extents_cx);
        const settingsH = asFiniteNumber(def?.settings?.height) ?? asFiniteNumber(def?.settings?.extents_cy);
        const defaultW = settingsW && settingsW > 0 ? settingsW : kind === 'display' || kind === 'color' ? BASE_WIDTH : 480;
        const defaultH = settingsH && settingsH > 0 ? settingsH : kind === 'display' || kind === 'color' ? BASE_HEIGHT : 270;

        const scaleX = Math.abs(asFiniteNumber(item.scale?.x) ?? 1) || 1;
        const scaleY = Math.abs(asFiniteNumber(item.scale?.y) ?? 1) || 1;
        const boundsW = asFiniteNumber(item.bounds?.x);
        const boundsH = asFiniteNumber(item.bounds?.y);

        const rawWidth = boundsW && boundsW > 0 ? boundsW : defaultW * scaleX;
        const rawHeight = boundsH && boundsH > 0 ? boundsH : defaultH * scaleY;

        const itemCropW = (asFiniteNumber(item.crop_left) ?? 0) + (asFiniteNumber(item.crop_right) ?? 0);
        const itemCropH = (asFiniteNumber(item.crop_top) ?? 0) + (asFiniteNumber(item.crop_bottom) ?? 0);

        const width = Math.max(64, Math.round(rawWidth - itemCropW - parsedFilters.cropDeltaW));
        const height = Math.max(40, Math.round(rawHeight - itemCropH - parsedFilters.cropDeltaH));

        const settings: SceneSource['settings'] = {};
        if (kind === 'display') {
          settings.demoMode = 'code-editor';
        } else if (kind === 'camera') {
          settings.demoMode = 'webcam-photo';
        } else if (kind === 'text') {
          settings.text = def?.settings?.text || rawName;
          settings.subtitle = groupPrefix
            ? `OBS Group: ${groupPrefix}`
            : 'Imported from OBS Scene Collection';
          settings.fontSize = clamp(Math.round(asFiniteNumber(def?.settings?.font?.size) ?? 36), 16, 120);
          settings.textColor = obsIntToHex(def?.settings?.color, '#F8FAFC');
          settings.bgColor = obsIntToHex(def?.settings?.bk_color, '#0F172A');
          const rawAlign = def?.settings?.align?.toLowerCase();
          settings.align =
            rawAlign === 'center' || rawAlign === 'right' || rawAlign === 'left'
              ? rawAlign
              : 'left';
        } else if (kind === 'browser') {
          const safeUrl = sanitizeBrowserUrl(def?.settings?.url);
          settings.url = safeUrl;
          settings.browserWidget = inferBrowserWidget(safeUrl);
        } else if (kind === 'image') {
          settings.imageUrl = '';
          if (def?.settings?.file) {
            warnings.push(
              `Local file "${def.settings.file}" on "${rawName}" cannot be read automatically by browsers — re-upload in Source Inspector.`
            );
          }
        } else {
          settings.color = obsIntToHex(def?.settings?.color, '#121826');
          settings.gradientTo = '#1E293B';
        }

        const displayName = groupPrefix ? `${groupPrefix} / ${rawName}` : rawName;
        const opacity = parsedFilters.opacityOverride ?? 1;
        const cornerRadius =
          parsedFilters.cornerRadiusOverride ?? (kind === 'camera' || kind === 'text' ? 14 : 0);

        mappedSources.push({
          id: `obs-src-${sceneIdx}-${mappedSources.length}-${importNonce}`,
          name: displayName,
          kind,
          visible: effectiveVisible,
          locked: effectiveLocked,
          obsSourceId: obsId,
          obsFilters: parsedFilters.records.length > 0 ? parsedFilters.records : undefined,
          transform: {
            x: Math.round(itemPosX),
            y: Math.round(itemPosY),
            width,
            height,
            opacity,
            cornerRadius,
            rotation: Math.round(asFiniteNumber(item.rot) ?? 0),
          },
          filters: parsedFilters.filters,
          settings,
        });
        totalSources += 1;
      });
    };

    resolveItems(rawItems, 0, 0, true, false, [], new Set([sceneName]));

    scenes.push({
      id: `obs-scene-${sceneIdx}-${importNonce}`,
      name: sceneName,
      sources: mappedSources,
    });
  });

  const currentSceneName =
    (typeof parsed.current_program_scene === 'string' && parsed.current_program_scene) ||
    (typeof parsed.current_scene === 'string' && parsed.current_scene) ||
    scenes[0]?.name ||
    null;

  const transitionKind = mapObsTransitionName(parsed.current_transition);
  const rawDur = asFiniteNumber(parsed.transition_duration);
  const transitionDurationMs = rawDur !== null ? Math.round(clamp(rawDur, 50, 2000)) : null;

  return {
    collectionName: parsed.name || 'Imported OBS Collection',
    scenes,
    audioPatches,
    summary: {
      sceneCount: scenes.length,
      sourceCount: totalSources,
      groupCount: totalGroups,
      videoFilterCount,
      audioFilterCount,
      mappedFilterCount,
      currentSceneName,
      transitionKind,
      transitionDurationMs,
    },
    warnings,
  };
}

function buildObsFiltersForExport(src: SceneSource): ObsFilterRaw[] {
  const out: ObsFilterRaw[] = [];
  const f = src.filters;

  if (f.chromaKeyEnabled) {
    out.push({
      name: 'Chroma Key',
      id: 'chroma_key_filter',
      versioned_id: 'chroma_key_filter_v2',
      enabled: true,
      settings: {
        key_color_type: 'custom',
        key_color: hexToObsInt(f.chromaKeyColor || '#00FF00'),
        similarity: Math.round(clamp(f.chromaKeySimilarity, 5, 95) * 10),
      },
    });
  }

  if (
    f.brightness !== 100 ||
    f.contrast !== 100 ||
    f.saturation !== 100 ||
    src.transform.opacity < 0.99
  ) {
    out.push({
      name: 'Color Correction',
      id: 'color_filter',
      versioned_id: 'color_filter_v2',
      enabled: true,
      settings: {
        brightness: Math.round(((f.brightness - 100) / 50) * 100) / 100,
        contrast: Math.round(((f.contrast - 100) / 25) * 100) / 100,
        saturation: Math.round(((f.saturation - 100) / 100) * 100) / 100,
        opacity: Math.round(src.transform.opacity * 100) / 100,
      },
    });
  }

  if (f.blur > 0) {
    out.push({
      name: 'Gaussian Blur',
      id: 'streamfx-filter-blur',
      versioned_id: 'streamfx-filter-blur',
      enabled: true,
      settings: {
        'Filter.Blur.Size': f.blur,
      },
    });
  }

  if (f.borderWidth > 0 || src.transform.cornerRadius > 0) {
    out.push({
      name: 'Rounded Mask & Border',
      id: 'streamfx-filter-sdf-effects',
      versioned_id: 'streamfx-filter-sdf-effects',
      enabled: true,
      settings: {
        corner_radius: src.transform.cornerRadius,
        border_width: f.borderWidth,
        border_color: hexToObsInt(f.borderColor || '#FAFAFA'),
      },
    });
  }

  return out;
}

/**
 * Exports Kexo scenes, sources, video filters, and audio mixer channels to a
 * genuine OBS Studio Scene Collection (.json) string.
 */
export function exportObsSceneCollection(
  scenes: Scene[],
  settings: StudioSettings,
  collectionName = 'Kexo Studio Export',
  audioChannels?: AudioChannel[]
): string {
  const obsSources: ObsSourceRaw[] = [];
  const emittedSourceNames = new Set<string>();

  for (const scene of scenes) {
    obsSources.push({
      name: scene.name,
      id: 'scene',
      settings: {
        items: scene.sources.map((src) => ({
          name: src.name,
          visible: src.visible,
          locked: src.locked,
          rot: src.transform.rotation || 0,
          pos: { x: src.transform.x, y: src.transform.y },
          bounds: { x: src.transform.width, y: src.transform.height },
          scale: { x: 1, y: 1 },
        })),
      },
    });

    for (const src of scene.sources) {
      if (emittedSourceNames.has(src.name)) continue;
      emittedSourceNames.add(src.name);

      const obsSettings: ObsSourceRaw['settings'] = {};
      if (src.kind === 'text') {
        obsSettings.text = src.settings.text || src.name;
        obsSettings.color = hexToObsInt(src.settings.textColor);
        if (src.settings.bgColor) obsSettings.bk_color = hexToObsInt(src.settings.bgColor);
        if (src.settings.fontSize) obsSettings.font = { face: 'Outfit', size: src.settings.fontSize };
        if (src.settings.align) obsSettings.align = src.settings.align;
      } else if (src.kind === 'browser') {
        obsSettings.url = src.settings.url || 'https://obs.local/overlay';
        obsSettings.width = src.transform.width;
        obsSettings.height = src.transform.height;
      } else if (src.kind === 'color') {
        obsSettings.color = hexToObsInt(src.settings.color);
        obsSettings.width = src.transform.width;
        obsSettings.height = src.transform.height;
      }

      const exportedFilters = buildObsFiltersForExport(src);

      obsSources.push({
        name: src.name,
        id: mapKindToObsSourceId(src.kind),
        settings: obsSettings,
        ...(exportedFilters.length > 0 ? { filters: exportedFilters } : {}),
      });
    }
  }

  if (Array.isArray(audioChannels)) {
    for (const ch of audioChannels) {
      if (ch.kind !== 'microphone' && ch.kind !== 'desktop') continue;
      const aFilters: ObsFilterRaw[] = [];
      if (ch.filters.noiseSuppression) {
        aFilters.push({
          name: 'Noise Suppression',
          id: 'noise_suppress_filter',
          versioned_id: 'noise_suppress_filter_v2',
          enabled: true,
          settings: { method: 'rnnoise' },
        });
      }
      if (ch.filters.compressor) {
        aFilters.push({
          name: 'Compressor',
          id: 'compressor_filter',
          versioned_id: 'compressor_filter',
          enabled: true,
          settings: { ratio: 4, threshold: -18 },
        });
      }
      if (ch.filters.highPassFilter) {
        aFilters.push({
          name: 'High-Pass Filter',
          id: 'highpass_filter',
          versioned_id: 'highpass_filter',
          enabled: true,
          settings: { frequency: 80 },
        });
      }
      obsSources.push({
        name: ch.name,
        id: ch.kind === 'microphone' ? 'wasapi_input_capture' : 'wasapi_output_capture',
        volume: dbToObsLinearVolume(ch.volumeDb),
        muted: ch.muted,
        ...(typeof ch.syncOffsetMs === 'number' && Math.abs(ch.syncOffsetMs) >= 1
          ? { sync: Math.round(ch.syncOffsetMs * 1_000_000) }
          : {}),
        settings: {},
        ...(aFilters.length > 0 ? { filters: aFilters } : {}),
      });
    }
  }

  const payload = {
    name: collectionName,
    current_scene: scenes[0]?.name || '',
    current_program_scene: scenes[0]?.name || '',
    current_transition: 'Fade',
    transition_duration: 300,
    video_profile: {
      resolution: settings.resolution,
      fps: settings.fps,
    },
    scene_order: scenes.map((s) => ({ name: s.name })),
    sources: obsSources,
  };

  return JSON.stringify(payload, null, 2);
}

export interface ObsDispatchActions {
  setActiveScene: (sceneId: string) => void;
  setPreviewScene: (sceneId: string) => void;
  triggerTransition: () => void;
  toggleChannelMute: (channelId: string) => void;
  setChannelMute: (channelId: string, muted: boolean) => void;
  setChannelVolumeDb: (channelId: string, volumeDb: number) => void;
  setSourceVisibility: (sceneId: string, sourceId: string, visible: boolean) => void;
  startRecording: () => void;
  stopRecording: () => void;
  pauseRecording: () => void;
  resumeRecording: () => void;
  startStream: () => void;
  stopStream: () => void;
  saveReplayBuffer: () => void;
  takeScreenshot: () => void;
}

export interface ObsDispatchRuntime {
  isRecording: boolean;
  isPaused?: boolean;
  recordDurationSec: number;
  isLive?: boolean;
  liveDurationSec?: number;
  replayBufferActive?: boolean;
  activeFps?: number;
  renderSkippedFrames?: number;
  renderTotalFrames?: number;
  outputSkippedFrames?: number;
  outputTotalFrames?: number;
  availableDiskSpaceMb?: number;
  memoryUsageMb?: number;
  cpuUsagePct?: number;
}

export interface ObsDispatchResult {
  ok: boolean;
  requestType: string;
  requestStatus: { result: boolean; code: number; comment?: string };
  responseData: Record<string, unknown>;
}

/**
 * Local OBS WebSocket v5.5 compatible command dispatcher that executes real
 * studio mutations and queries against Kexo's live state.
 */
export function dispatchObsWebSocketRequest(
  requestType: string,
  requestData: Record<string, unknown>,
  state: StudioState,
  runtime: ObsDispatchRuntime,
  actions?: Partial<ObsDispatchActions>
): ObsDispatchResult {
  const activeScene = state.scenes.find((s) => s.id === state.activeSceneId) || state.scenes[0];

  switch (requestType) {
    case 'GetVersion':
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {
          obsVersion: '31.0.0-kexo-compat',
          obsWebSocketVersion: '5.5.0',
          rpcVersion: 1,
          availableRequests: [
            'GetVersion',
            'GetStats',
            'GetSceneList',
            'GetCurrentProgramScene',
            'SetCurrentProgramScene',
            'SetCurrentPreviewScene',
            'TriggerStudioModeTransition',
            'GetSceneItemList',
            'SetSceneItemEnabled',
            'GetInputList',
            'ToggleInputMute',
            'SetInputMute',
            'SetInputVolume',
            'GetRecordStatus',
            'StartRecord',
            'StopRecord',
            'PauseRecord',
            'ResumeRecord',
            'ToggleRecord',
            'ToggleRecordPause',
            'GetStreamStatus',
            'StartStream',
            'StopStream',
            'GetReplayBufferStatus',
            'SaveReplayBuffer',
            'GetSourceScreenshot',
          ],
        },
      };

    case 'GetStats': {
      const targetFps = state.settings.fps || 60;
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {
          cpuUsage: runtime.cpuUsagePct ?? 0,
          memoryUsage: runtime.memoryUsageMb ?? 0,
          availableDiskSpace: runtime.availableDiskSpaceMb ?? 0,
          activeFps: runtime.activeFps ?? targetFps,
          averageFrameRenderTime:
            (runtime.activeFps ?? targetFps) > 0
              ? Number((1000 / Math.max(1, runtime.activeFps ?? targetFps)).toFixed(2))
              : 16.67,
          renderSkippedFrames: runtime.renderSkippedFrames ?? 0,
          renderTotalFrames: runtime.renderTotalFrames ?? 0,
          outputSkippedFrames: runtime.outputSkippedFrames ?? 0,
          outputTotalFrames: runtime.outputTotalFrames ?? 0,
        },
      };
    }

    case 'GetCurrentProgramScene':
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {
          currentProgramSceneName: activeScene?.name ?? '',
          sceneName: activeScene?.name ?? '',
        },
      };

    case 'GetSceneList':
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {
          currentProgramSceneName: activeScene?.name ?? '',
          currentPreviewSceneName: state.studioMode
            ? state.scenes.find((s) => s.id === state.previewSceneId)?.name ?? null
            : null,
          scenes: state.scenes.map((s, idx) => ({
            sceneName: s.name,
            sceneIndex: idx,
            sourceCount: s.sources.length,
          })),
        },
      };

    case 'SetCurrentProgramScene': {
      const targetName = typeof requestData.sceneName === 'string' ? requestData.sceneName : '';
      const found = state.scenes.find((s) => s.name.toLowerCase() === targetName.toLowerCase());
      if (!found) {
        return {
          ok: false,
          requestType,
          requestStatus: { result: false, code: 600, comment: `Scene "${targetName}" not found.` },
          responseData: {},
        };
      }
      actions?.setActiveScene?.(found.id);
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { currentProgramSceneName: found.name },
      };
    }

    case 'GetSceneItemList': {
      const targetName = typeof requestData.sceneName === 'string' ? requestData.sceneName : activeScene?.name;
      const found = state.scenes.find((s) => s.name.toLowerCase() === (targetName || '').toLowerCase());
      if (!found) {
        return {
          ok: false,
          requestType,
          requestStatus: { result: false, code: 600, comment: `Scene "${targetName}" not found.` },
          responseData: {},
        };
      }
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {
          sceneItems: found.sources.map((src, idx) => ({
            sceneItemId: idx + 1,
            sourceName: src.name,
            sourceKind: src.kind,
            sceneItemEnabled: src.visible,
            sceneItemLocked: src.locked,
          })),
        },
      };
    }

    case 'SetSceneItemEnabled': {
      const targetSceneName = typeof requestData.sceneName === 'string' ? requestData.sceneName : activeScene?.name;
      const sourceName = typeof requestData.sourceName === 'string' ? requestData.sourceName : '';
      const enabled = Boolean(requestData.sceneItemEnabled);
      const foundScene = state.scenes.find((s) => s.name.toLowerCase() === (targetSceneName || '').toLowerCase());
      const foundSrc = foundScene?.sources.find((s) => s.name.toLowerCase() === sourceName.toLowerCase());
      if (!foundScene || !foundSrc) {
        return {
          ok: false,
          requestType,
          requestStatus: { result: false, code: 600, comment: `Source "${sourceName}" not found.` },
          responseData: {},
        };
      }
      actions?.setSourceVisibility?.(foundScene.id, foundSrc.id, enabled);
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { sceneName: foundScene.name, sourceName: foundSrc.name, sceneItemEnabled: enabled },
      };
    }

    case 'GetInputList':
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {
          inputs: state.audioChannels.map((ch) => ({
            inputName: ch.name,
            inputKind: ch.kind,
            inputMuted: ch.muted,
            inputVolumeDb: ch.volumeDb,
          })),
        },
      };

    case 'ToggleInputMute': {
      const inputName = typeof requestData.inputName === 'string' ? requestData.inputName : state.audioChannels[0]?.name;
      const channel = state.audioChannels.find((c) => c.name.toLowerCase() === (inputName || '').toLowerCase());
      if (!channel) {
        return {
          ok: false,
          requestType,
          requestStatus: { result: false, code: 600, comment: `Input "${inputName}" not found.` },
          responseData: {},
        };
      }
      actions?.toggleChannelMute?.(channel.id);
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { inputName: channel.name, inputMuted: !channel.muted },
      };
    }

    case 'SetCurrentPreviewScene': {
      const targetName = typeof requestData.sceneName === 'string' ? requestData.sceneName : '';
      const found = state.scenes.find((s) => s.name.toLowerCase() === targetName.toLowerCase());
      if (!found) {
        return {
          ok: false,
          requestType,
          requestStatus: { result: false, code: 600, comment: `Scene "${targetName}" not found.` },
          responseData: {},
        };
      }
      actions?.setPreviewScene?.(found.id);
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { currentPreviewSceneName: found.name },
      };
    }

    case 'TriggerStudioModeTransition':
      actions?.triggerTransition?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {},
      };

    case 'SetInputMute': {
      const inputName = typeof requestData.inputName === 'string' ? requestData.inputName : state.audioChannels[0]?.name;
      const channel = state.audioChannels.find((c) => c.name.toLowerCase() === (inputName || '').toLowerCase());
      if (!channel) {
        return {
          ok: false,
          requestType,
          requestStatus: { result: false, code: 600, comment: `Input "${inputName}" not found.` },
          responseData: {},
        };
      }
      const muted = Boolean(requestData.inputMuted);
      actions?.setChannelMute?.(channel.id, muted);
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { inputName: channel.name, inputMuted: muted },
      };
    }

    case 'SetInputVolume': {
      const inputName = typeof requestData.inputName === 'string' ? requestData.inputName : state.audioChannels[0]?.name;
      const channel = state.audioChannels.find((c) => c.name.toLowerCase() === (inputName || '').toLowerCase());
      if (!channel) {
        return {
          ok: false,
          requestType,
          requestStatus: { result: false, code: 600, comment: `Input "${inputName}" not found.` },
          responseData: {},
        };
      }
      const db = asFiniteNumber(requestData.inputVolumeDb);
      const mul = asFiniteNumber(requestData.inputVolumeMul);
      const volumeDb = db !== null ? clamp(db, -60, 6) : mul !== null ? obsLinearVolumeToDb(mul) : channel.volumeDb;
      actions?.setChannelVolumeDb?.(channel.id, Math.round(volumeDb * 10) / 10);
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {
          inputName: channel.name,
          inputVolumeDb: Math.round(volumeDb * 10) / 10,
          inputVolumeMul: dbToObsLinearVolume(volumeDb),
        },
      };
    }

    case 'GetRecordStatus':
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {
          outputActive: runtime.isRecording,
          outputPaused: Boolean(runtime.isPaused),
          outputDuration: runtime.recordDurationSec * 1000,
          outputResolution: state.settings.resolution,
          outputFps: state.settings.fps,
        },
      };

    case 'StartRecord':
      actions?.startRecording?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { outputActive: true },
      };

    case 'StopRecord':
      actions?.stopRecording?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { outputActive: false },
      };

    case 'PauseRecord':
      actions?.pauseRecording?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { outputPaused: true },
      };

    case 'ResumeRecord':
      actions?.resumeRecording?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { outputPaused: false },
      };

    case 'ToggleRecord':
      if (runtime.isRecording) actions?.stopRecording?.();
      else actions?.startRecording?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { outputActive: !runtime.isRecording },
      };

    case 'ToggleRecordPause':
      if (runtime.isPaused) actions?.resumeRecording?.();
      else actions?.pauseRecording?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { outputPaused: !runtime.isPaused },
      };

    case 'GetStreamStatus':
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {
          outputActive: Boolean(runtime.isLive),
          outputDuration: (runtime.liveDurationSec ?? 0) * 1000,
          outputSkippedFrames: runtime.outputSkippedFrames ?? 0,
          outputTotalFrames: runtime.outputTotalFrames ?? 0,
        },
      };

    case 'StartStream':
      actions?.startStream?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { outputActive: true },
      };

    case 'StopStream':
      actions?.stopStream?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { outputActive: false },
      };

    case 'GetReplayBufferStatus':
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { outputActive: Boolean(runtime.replayBufferActive) },
      };

    case 'SaveReplayBuffer':
      actions?.saveReplayBuffer?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { saved: true },
      };

    case 'GetSourceScreenshot':
      actions?.takeScreenshot?.();
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: { status: 'captured', sceneName: activeScene?.name ?? '' },
      };

    default:
      return {
        ok: false,
        requestType,
        requestStatus: { result: false, code: 204, comment: `Unknown OBS WebSocket v5 requestType "${requestType}".` },
        responseData: {},
      };
  }
}
