import { BASE_HEIGHT, BASE_WIDTH, DEFAULT_FILTERS } from '../data/defaultStudio';
import { Scene, SceneSource, SourceKind, StudioSettings, StudioState } from '../types/studio';

interface ObsSceneItemRaw {
  name?: string;
  visible?: boolean;
  locked?: boolean;
  pos?: { x?: number; y?: number };
  bounds?: { x?: number; y?: number };
  scale?: { x?: number; y?: number };
}

interface ObsSourceRaw {
  name?: string;
  id?: string;
  settings?: {
    items?: ObsSceneItemRaw[];
    text?: string;
    url?: string;
    file?: string;
    color?: number;
  };
}

interface ObsCollectionRaw {
  name?: string;
  current_scene?: string;
  scene_order?: { name?: string }[];
  sources?: ObsSourceRaw[];
}

export interface ObsImportResult {
  collectionName: string;
  scenes: Scene[];
  warnings: string[];
  error?: string;
}

function mapObsSourceIdToKind(obsId?: string): SourceKind {
  switch (obsId) {
    case 'monitor_capture':
    case 'window_capture':
    case 'game_capture':
    case 'display_capture':
    case 'screen_capture':
    case 'pipewire-desktop-capture-source':
      return 'display';
    case 'dshow_input':
    case 'av_capture_input':
    case 'v4l2_input':
      return 'camera';
    case 'browser_source':
      return 'browser';
    case 'text_gdiplus':
    case 'text_gdiplus_v2':
    case 'text_ft2_source':
    case 'text_ft2_source_v2':
      return 'text';
    case 'image_source':
      return 'image';
    case 'color_source':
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
    case 'browser':
      return 'browser_source';
    case 'text':
      return 'text_gdiplus_v2';
    case 'image':
      return 'image_source';
    case 'color':
      return 'color_source_v3';
  }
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

/**
 * Parses an authentic OBS Studio Scene Collection (.json) into Kexo Scenes.
 */
export function importObsSceneCollection(rawJson: string): ObsImportResult {
  let parsed: ObsCollectionRaw;
  try {
    parsed = JSON.parse(rawJson) as ObsCollectionRaw;
  } catch {
    return {
      collectionName: '',
      scenes: [],
      warnings: [],
      error: 'Could not parse JSON. Ensure this is a valid OBS Studio Scene Collection (.json) file.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sources)) {
    return {
      collectionName: '',
      scenes: [],
      warnings: [],
      error: 'Missing "sources" array. Expected standard OBS Studio Scene Collection format.',
    };
  }

  const warnings: string[] = [];
  const sourceByName = new Map<string, ObsSourceRaw>();
  for (const src of parsed.sources) {
    if (src && typeof src.name === 'string') {
      sourceByName.set(src.name, src);
    }
  }

  const sceneNames: string[] = [];
  if (Array.isArray(parsed.scene_order) && parsed.scene_order.length > 0) {
    for (const entry of parsed.scene_order) {
      if (entry && typeof entry.name === 'string') {
        sceneNames.push(entry.name);
      }
    }
  } else {
    for (const src of parsed.sources) {
      if (src.id === 'scene' && src.name) {
        sceneNames.push(src.name);
      }
    }
  }

  if (sceneNames.length === 0) {
    return {
      collectionName: parsed.name || 'Imported OBS Collection',
      scenes: [],
      warnings,
      error: 'No scenes found inside the OBS Scene Collection JSON.',
    };
  }

  const scenes: Scene[] = [];

  sceneNames.forEach((sceneName, sceneIdx) => {
    const rawScene = sourceByName.get(sceneName);
    const rawItems = Array.isArray(rawScene?.settings?.items) ? rawScene!.settings!.items! : [];

    const mappedSources: SceneSource[] = rawItems.map((item, itemIdx) => {
      const itemName = item.name || `OBS Source ${itemIdx + 1}`;
      const def = sourceByName.get(itemName);
      const kind = mapObsSourceIdToKind(def?.id);

      if (!def) {
        warnings.push(`Source "${itemName}" in "${sceneName}" had no definition; mapped as Color Matte.`);
      }

      const defaultW = kind === 'display' || kind === 'color' ? BASE_WIDTH : 480;
      const defaultH = kind === 'display' || kind === 'color' ? BASE_HEIGHT : 270;
      const width = item.bounds?.x && item.bounds.x > 0 ? item.bounds.x : defaultW;
      const height = item.bounds?.y && item.bounds.y > 0 ? item.bounds.y : defaultH;

      const settings: SceneSource['settings'] = {};
      if (kind === 'display') {
        settings.demoMode = 'code-editor';
      } else if (kind === 'camera') {
        settings.demoMode = 'webcam-photo';
      } else if (kind === 'text') {
        settings.text = def?.settings?.text || itemName;
        settings.subtitle = 'Imported from OBS Scene Collection';
        settings.fontSize = 36;
        settings.textColor = obsIntToHex(def?.settings?.color, '#F8FAFC');
        settings.bgColor = '#0F172A';
        settings.align = 'left';
      } else if (kind === 'browser') {
        settings.url = def?.settings?.url || 'https://obs.local/widgets/alerts';
        settings.browserWidget = 'alerts';
      } else if (kind === 'image') {
        settings.imageUrl = '';
      } else {
        settings.color = obsIntToHex(def?.settings?.color, '#121826');
        settings.gradientTo = '#1E293B';
      }

      return {
        id: `obs-src-${sceneIdx}-${itemIdx}-${Date.now().toString(36)}`,
        name: itemName,
        kind,
        visible: item.visible ?? true,
        locked: item.locked ?? false,
        transform: {
          x: Math.round(item.pos?.x ?? 0),
          y: Math.round(item.pos?.y ?? 0),
          width: Math.round(width),
          height: Math.round(height),
          opacity: 1,
          cornerRadius: kind === 'camera' || kind === 'text' ? 14 : 0,
          rotation: 0,
        },
        filters: { ...DEFAULT_FILTERS },
        settings,
      };
    });

    scenes.push({
      id: `obs-scene-${sceneIdx}-${Date.now().toString(36)}`,
      name: sceneName,
      sources: mappedSources,
    });
  });

  return {
    collectionName: parsed.name || 'Imported OBS Collection',
    scenes,
    warnings,
  };
}

/**
 * Exports Kexo scenes to a genuine OBS Studio Scene Collection (.json) string.
 */
export function exportObsSceneCollection(
  scenes: Scene[],
  settings: StudioSettings,
  collectionName = 'Kexo Studio Export'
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
      } else if (src.kind === 'browser') {
        obsSettings.url = src.settings.url || 'https://obs.local/overlay';
      } else if (src.kind === 'color') {
        obsSettings.color = hexToObsInt(src.settings.color);
      }

      obsSources.push({
        name: src.name,
        id: mapKindToObsSourceId(src.kind),
        settings: obsSettings,
      });
    }
  }

  const payload = {
    name: collectionName,
    current_scene: scenes[0]?.name || '',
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
  toggleChannelMute: (channelId: string) => void;
  setSourceVisibility: (sceneId: string, sourceId: string, visible: boolean) => void;
  startRecording: () => void;
  stopRecording: () => void;
  takeScreenshot: () => void;
}

export interface ObsDispatchResult {
  ok: boolean;
  requestType: string;
  requestStatus: { result: boolean; code: number; comment?: string };
  responseData: Record<string, unknown>;
}

/**
 * Local OBS WebSocket v5 compatible command dispatcher that executes real
 * studio mutations and queries against Kexo's live state.
 */
export function dispatchObsWebSocketRequest(
  requestType: string,
  requestData: Record<string, unknown>,
  state: StudioState,
  runtime: { isRecording: boolean; recordDurationSec: number },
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
          obsVersion: '30.2.0-kexo-compat',
          obsWebSocketVersion: '5.5.0',
          rpcVersion: 1,
          availableRequests: [
            'GetVersion',
            'GetSceneList',
            'SetCurrentProgramScene',
            'GetSceneItemList',
            'SetSceneItemEnabled',
            'GetInputList',
            'ToggleInputMute',
            'GetRecordStatus',
            'StartRecord',
            'StopRecord',
            'GetSourceScreenshot',
          ],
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

    case 'GetRecordStatus':
      return {
        ok: true,
        requestType,
        requestStatus: { result: true, code: 100 },
        responseData: {
          outputActive: runtime.isRecording,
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
