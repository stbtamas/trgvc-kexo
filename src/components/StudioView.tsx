import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Bookmark,
  Camera,
  CameraOff,
  Columns2,
  Eye,
  EyeOff,
  Gamepad2,
  Globe,
  History,
  Image as ImageIcon,
  Lock,
  Monitor,
  MonitorOff,
  Palette,
  Pause,
  Play,
  Plus,
  Scan,
  Shield,
  ShieldAlert,
  Square,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import { BASE_HEIGHT, BASE_WIDTH } from '../data/defaultStudio';
import {
  DragHandle,
  hitTestCanvas,
  renderSceneToCanvas,
  renderTransitionToCanvas,
  TransitionState,
} from '../engine/canvasCompositor';
import { StudioMediaEngine } from '../engine/mediaEngine';
import {
  AudioChannel,
  Scene,
  SceneSource,
  SourceKind,
  StudioState,
  TransitionKind,
} from '../types/studio';
import {
  estimateStorageMetrics,
  getFormatSpec,
  getResolutionSpec,
  KNOWN_GAMES,
} from '../utils/gameDetection';
import { snapTransform } from '../utils/studioLogic';
import { AddSourceModal } from './AddSourceModal';
import { AudioMixerPanel } from './AudioMixerPanel';
import { PrivateGameHud } from './PrivateGameHud';
import { SourceInspector } from './SourceInspector';

interface StudioViewProps {
  state: StudioState;
  mediaEngine: StudioMediaEngine;
  programCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  isVisible: boolean;
  isRecording: boolean;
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
  onSelectScene: (sceneId: string) => void;
  onAddScene: (name: string) => void;
  onDeleteScene: (sceneId: string) => void;
  onSelectSource: (sourceId: string | null) => void;
  onAddSource: (kind: SourceKind, name: string, extra?: { text?: string; url?: string; color?: string }) => void;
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
  onStopRecording: () => void;
  onTogglePause: () => void;
  onToggleReplayBuffer: () => void;
  onSaveReplay: () => void;
  onTakeScreenshot: () => void;
  onAddChapterMarker: () => void;
  onChangeGameName: (name: string) => void;
  onTogglePrivateHud: () => void;
  privacyShieldActive: boolean;
  onTogglePrivacyShield: () => void;
  preRollRemainingSec: number;
  isLive: boolean;
}

function SourceKindIcon({ kind }: { kind: SourceKind }) {
  const cls = 'w-3.5 h-3.5 text-[#71717A] shrink-0';
  switch (kind) {
    case 'display':
      return <Monitor className={cls} />;
    case 'camera':
      return <Camera className={cls} />;
    case 'browser':
      return <Globe className={cls} />;
    case 'text':
      return <Type className={cls} />;
    case 'image':
      return <ImageIcon className={cls} />;
    case 'color':
      return <Palette className={cls} />;
  }
}

export function StudioView({
  state,
  mediaEngine,
  programCanvasRef,
  isVisible,
  isRecording,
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
  onSelectScene,
  onAddScene,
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
  onStopRecording,
  onTogglePause,
  onToggleReplayBuffer,
  onSaveReplay,
  onTakeScreenshot,
  onAddChapterMarker,
  onChangeGameName,
  onTogglePrivateHud,
  privacyShieldActive,
  onTogglePrivacyShield,
  preRollRemainingSec,
  isLive,
}: StudioViewProps) {
  const [addSourceOpen, setAddSourceOpen] = useState(false);
  const [addingScene, setAddingScene] = useState(false);
  const [newSceneName, setNewSceneName] = useState('');
  const [editingGame, setEditingGame] = useState(false);
  const [liveFps, setLiveFps] = useState<number>(state.settings.fps);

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
  const privacyShieldRef = useRef(privacyShieldActive);
  privacyShieldRef.current = privacyShieldActive;

  const resSpec = getResolutionSpec(state.settings.resolution);
  const formatSpec = getFormatSpec(state.settings.format);
  const isVertical = resSpec.orientation === 'vertical';
  const progBackingW = isVertical ? 720 : 1280;
  const progBackingH = isVertical ? 1280 : 720;
  const prevBackingW = isVertical ? 360 : 640;
  const prevBackingH = isVertical ? 640 : 360;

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

  // Lightweight compositor loop + 1Hz real measured FPS telemetry for Private HUD
  const shouldRunLoop = isVisible || isRecording || replayBufferActive || isLive;

  useEffect(() => {
    if (!shouldRunLoop) return;
    let rafId = 0;
    let lastDraw = 0;
    let fpsFrames = 0;
    let fpsWindowStart = performance.now();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      fpsFrames += 1;
      if (now - fpsWindowStart >= 1000) {
        const measured = Math.round((fpsFrames * 1000) / (now - fpsWindowStart));
        setLiveFps(Math.min(stateRef.current.settings.fps, Math.max(1, measured)));
        fpsFrames = 0;
        fpsWindowStart = now;
      }

      const isActiveMotion =
        isRecordingRef.current || Boolean(activeTransitionRef.current) || Boolean(dragRef.current);
      const targetInterval = isActiveMotion ? 33 : 120;
      if (now - lastDraw < targetInterval) return;
      lastDraw = now;

      const cur = stateRef.current;
      const programScene = cur.scenes.find((s) => s.id === cur.activeSceneId) || cur.scenes[0];
      const previewScene = cur.scenes.find((s) => s.id === cur.previewSceneId) || programScene;
      const micPeak = mediaEngine.getLivePeakLevel('ch-mic') ?? 0.3;

      const progCanvas = programCanvasRef.current;
      if (progCanvas && programScene) {
        const ctx = progCanvas.getContext('2d');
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
          } else {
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
            });
          }
        }
      }

      if (isVisible && cur.studioMode && previewCanvasRef.current && previewScene) {
        const pCtx = previewCanvasRef.current.getContext('2d');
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
          });
        }
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isVisible, mediaEngine, programCanvasRef, shouldRunLoop]);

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

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden bg-[#09090B] lg:p-2.5 lg:gap-2.5">
      {/* Left Floating Dock: Scenes & Sources */}
      <aside className="w-full lg:w-[264px] shrink-0 lg:rounded-2xl kexo-panel border-b lg:border flex flex-col min-h-0 overflow-hidden">
        {/* Scenes Panel */}
        <section aria-label="Scenes" className="border-b border-white/[0.06] flex flex-col max-h-[42%]">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
            <h2 className="font-display text-xs font-semibold tracking-wide text-[#FAFAFA]">
              Scenes
            </h2>
            <button
              type="button"
              onClick={() => setAddingScene((v) => !v)}
              aria-label="Add new scene"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          {addingScene && (
            <form onSubmit={handleCreateSceneSubmit} className="p-2.5 border-b border-white/[0.06] flex gap-1.5">
              <input
                type="text"
                value={newSceneName}
                onChange={(e) => setNewSceneName(e.target.value)}
                placeholder="Scene name"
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
          )}

          <ul className="p-2 space-y-0.5 overflow-y-auto" data-testid="scenes-list">
            {state.scenes.map((scene) => {
              const isProgram = scene.id === state.activeSceneId;
              const isPreview = state.studioMode && scene.id === state.previewSceneId;
              const isSelected = state.studioMode ? isPreview : isProgram;
              return (
                <li key={scene.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSelectScene(scene.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs font-medium transition-colors ${
                      isSelected
                        ? 'bg-white/[0.1] text-[#FAFAFA]'
                        : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#FAFAFA]'
                    }`}
                  >
                    <span className="truncate">{scene.name}</span>
                    <span className="font-mono text-[11px] text-[#71717A] shrink-0">
                      {isProgram && state.studioMode
                        ? 'PGM'
                        : isPreview
                          ? 'PRV'
                          : `${scene.sources.length}`}
                    </span>
                  </button>
                  {state.scenes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteScene(scene.id)}
                      aria-label={`Delete scene ${scene.name}`}
                      className="p-1.5 rounded-lg text-[#52525B] hover:text-[#FB7185] hover:bg-white/[0.05] opacity-70 group-hover:opacity-100 transition-opacity shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Sources Stack Panel */}
        <section aria-label="Sources" className="flex-1 flex flex-col min-h-0">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
            <h2 className="font-display text-xs font-semibold tracking-wide text-[#FAFAFA]">
              Sources
            </h2>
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

          <ul className="flex-1 p-2 space-y-0.5 overflow-y-auto" data-testid="sources-list">
            {editableScene && editableScene.sources.length === 0 ? (
              <li className="px-3 py-6 text-center text-xs text-[#71717A]">
                No sources in this scene. Click Add Source to begin compositing.
              </li>
            ) : (
              [...(editableScene?.sources || [])].reverse().map((src, visualIdx, arr) => {
                const selected = src.id === state.selectedSourceId;
                return (
                  <li
                    key={src.id}
                    className={`group flex items-center gap-1 rounded-xl px-2.5 py-1.5 transition-colors ${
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
      </aside>

      {/* Center Stage: Minimal Info Strip + Live Compositor + Floating Glass Control Bar */}
      <main className="flex-1 min-w-0 flex flex-col bg-[#09090B] relative">
        {/* Stage Header: Detected Game + Profile Info + Private HUD & Studio Mode toggles */}
        <div className="px-3 md:px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#A1A1AA]">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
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
                className="font-semibold text-[#FAFAFA] hover:text-white/80 transition-colors truncate max-w-[200px]"
              >
                {state.settings.activeGameName || 'Select Game'}
              </button>
            )}
            <span aria-hidden="true" className="text-[#52525B]">·</span>
            <span className="font-mono text-[#D4D4D8]">{resSpec.shortLabel}</span>
            <span aria-hidden="true" className="text-[#52525B]">·</span>
            <span className="font-mono">{state.settings.fps} fps</span>
            <span aria-hidden="true" className="text-[#52525B]">·</span>
            <span className="font-mono">{formatSpec.codecLabel}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {statusMessage && (
              <span className="text-xs text-[#E4E4E7] truncate max-w-[240px]" role="status">
                {statusMessage}
              </span>
            )}

            <button
              type="button"
              onClick={onTogglePrivacyShield}
              aria-pressed={privacyShieldActive}
              data-testid="privacy-shield-btn"
              title={`Instant Privacy Shield — blanks output & mutes mic (${state.settings.hotkeys.privacyShield})`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                privacyShieldActive
                  ? 'bg-[#E11D48]/20 text-[#FDA4AF] border border-[#E11D48]/45'
                  : 'bg-[#111114] text-[#A1A1AA] border border-white/[0.07] hover:text-[#FAFAFA]'
              }`}
            >
              {privacyShieldActive ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : (
                <Shield className="w-3.5 h-3.5" />
              )}
              <span>{privacyShieldActive ? 'Shield On' : 'Privacy Shield'}</span>
            </button>

            <button
              type="button"
              onClick={onTogglePrivateHud}
              aria-pressed={state.settings.privateHud.enabled}
              title={`Toggle private non-recorded HUD (${state.settings.hotkeys.toggleHud})`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                state.settings.privateHud.enabled
                  ? 'bg-white/[0.1] text-[#FAFAFA] border border-white/[0.14]'
                  : 'bg-[#111114] text-[#A1A1AA] border border-white/[0.07] hover:text-[#FAFAFA]'
              }`}
            >
              {state.settings.privateHud.enabled ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              <span>Private HUD</span>
            </button>

            <button
              type="button"
              onClick={onToggleStudioMode}
              aria-pressed={state.studioMode}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                state.studioMode
                  ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                  : 'bg-[#111114] text-[#D4D4D8] hover:text-[#FAFAFA] hover:bg-[#18181D] border border-white/[0.07]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Studio Mode</span>
            </button>
          </div>
        </div>

        {/* Viewport Container (Supports 16:9 Landscape up to 8K & 9:16 Vertical up to 8K) */}
        <div className="flex-1 min-h-[280px] px-3 py-2 md:px-4 md:py-3 flex items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.025)_0%,transparent_70%)]">
          {state.studioMode ? (
            <div className="w-full max-w-[1160px] h-full grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 items-center">
              {/* Preview Viewport */}
              <div className="space-y-1.5 flex flex-col items-center">
                <div className="w-full flex items-center justify-between text-xs text-[#A1A1AA]">
                  <span className="font-medium text-[#FAFAFA]">Preview</span>
                  <span className="truncate">{editableScene?.name}</span>
                </div>
                <div
                  className={`relative rounded-xl overflow-hidden border border-white/[0.2] bg-black shadow-2xl ${
                    isVertical ? 'aspect-[9/16] h-[420px] max-h-[60vh]' : 'aspect-video w-full'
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0"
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
                  className="px-2.5 py-1.5 rounded-lg bg-[#16161B] border border-white/[0.1] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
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
              <div className="space-y-1.5 flex flex-col items-center">
                <div className="w-full flex items-center justify-between text-xs text-[#A1A1AA]">
                  <span className="font-medium text-[#FAFAFA]">Program Output</span>
                  <span className="truncate">{programScene?.name}</span>
                </div>
                <div
                  className={`relative rounded-xl overflow-hidden border border-white/[0.1] bg-black shadow-2xl ${
                    isVertical ? 'aspect-[9/16] h-[420px] max-h-[60vh]' : 'aspect-video w-full'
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
                    liveFps={liveFps}
                    isRecording={isRecording}
                    isPaused={isPaused}
                    recordDurationSec={recordDurationSec}
                    recordedBytes={recordedBytes}
                    availableStorageBytes={availableStorageBytes}
                    mbPerMinute={storageEstimate.mbPerMinute}
                    resolutionShort={resSpec.shortLabel}
                    codecLabel={formatSpec.codecLabel}
                    isLive={isLive}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div
              data-orientation={resSpec.orientation}
              className={`relative rounded-xl overflow-hidden border border-white/[0.1] bg-black shadow-[0_24px_64px_-16px_rgba(0,0,0,0.85)] ${
                isVertical
                  ? 'aspect-[9/16] h-full max-h-[65vh] w-auto'
                  : 'w-full max-w-[960px] aspect-video'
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
              {/* Private DOM-only HUD: visible ONLY to user, NEVER recorded to canvas stream */}
              <PrivateGameHud
                config={state.settings.privateHud}
                gameName={state.settings.activeGameName}
                liveFps={liveFps}
                isRecording={isRecording}
                isPaused={isPaused}
                recordDurationSec={recordDurationSec}
                recordedBytes={recordedBytes}
                availableStorageBytes={availableStorageBytes}
                mbPerMinute={storageEstimate.mbPerMinute}
                resolutionShort={resSpec.shortLabel}
                codecLabel={formatSpec.codecLabel}
                isLive={isLive}
              />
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

        {/* Floating Frosted-Glass Studio Control Dock */}
        <div className="px-3 pb-2.5 pt-1 flex justify-center">
          <div className="w-full max-w-[960px] rounded-2xl bg-[#111114]/92 backdrop-blur-xl border border-white/[0.08] shadow-[0_12px_32px_rgba(0,0,0,0.55)] px-3 py-2 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            {/* Left: Live Capture Feeds */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleDisplayCapture}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  displayLive
                    ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30 hover:bg-[#10B981]/25'
                    : 'bg-[#18181D] text-[#FAFAFA] border border-white/[0.07] hover:bg-[#222229]'
                }`}
              >
                {displayLive ? <MonitorOff className="w-3.5 h-3.5" /> : <Monitor className="w-3.5 h-3.5" />}
                <span>{displayLive ? 'Stop Capture' : 'Capture Game'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleCameraCapture}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  cameraLive
                    ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30 hover:bg-[#10B981]/25'
                    : 'bg-[#18181D] text-[#E4E4E7] border border-white/[0.07] hover:bg-[#222229]'
                }`}
              >
                {cameraLive ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                <span>{cameraLive ? 'Stop Cam' : 'Camera'}</span>
              </button>
            </div>

            {/* Right: Recording Controls (Pause, Stop, Chapter, Replay Buffer, Screenshot) */}
            <div className="flex flex-wrap items-center gap-1.5">
              {isRecording && (
                <>
                  <button
                    type="button"
                    onClick={onTogglePause}
                    title={`Shortcut: ${state.settings.hotkeys.pauseResume}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#18181D] border border-white/[0.1] text-[#FAFAFA] hover:bg-[#222229] transition-colors whitespace-nowrap shrink-0"
                  >
                    {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    <span>{isPaused ? 'Resume' : 'Pause'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onStopRecording}
                    title={`Shortcut: ${state.settings.hotkeys.stopRecord}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#E11D48]/20 border border-[#E11D48]/40 text-[#FDA4AF] hover:bg-[#E11D48]/30 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </button>
                </>
              )}

              {isRecording && chapterPluginActive && (
                <button
                  type="button"
                  onClick={onAddChapterMarker}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#18181D] border border-white/[0.08] text-[#E4E4E7] hover:bg-[#222229] transition-colors whitespace-nowrap shrink-0"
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
                    : 'bg-[#18181D] text-[#D4D4D8] border border-white/[0.07] hover:bg-[#222229]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>
                  {replayBufferActive
                    ? `Replay (${state.settings.replayBufferSeconds}s)`
                    : 'Replay Buffer'}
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#18181D] border border-white/[0.07] text-[#E4E4E7] hover:bg-[#222229] transition-colors whitespace-nowrap shrink-0"
              >
                <Scan className="w-3.5 h-3.5" />
                <span>Screenshot</span>
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Right Floating Dock: Source Inspector + Audio Mixer */}
      <aside className="w-full lg:w-[288px] shrink-0 lg:rounded-2xl kexo-panel border-t lg:border flex flex-col min-h-0 overflow-y-auto">
        <SourceInspector
          source={selectedSource}
          onUpdateSource={(patch) => {
            if (editableScene && selectedSource) {
              onUpdateSource(editableScene.id, selectedSource.id, patch);
            }
          }}
        />
        <AudioMixerPanel
          channels={state.audioChannels}
          mediaEngine={mediaEngine}
          isVisible={isVisible}
          micLive={micLive}
          onToggleMicLive={onToggleMicCapture}
          onUpdateChannel={onUpdateAudioChannel}
        />
      </aside>

      <AddSourceModal
        open={addSourceOpen}
        onClose={() => setAddSourceOpen(false)}
        onAdd={onAddSource}
      />
    </div>
  );
}
