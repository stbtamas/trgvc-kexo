import { useEffect, useMemo, useRef } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Clapperboard,
  Headphones,
  History,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Pause,
  Play,
  Radio,
  Scan,
  ShieldCheck,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { StudioMediaEngine } from '../engine/mediaEngine';
import { AudioChannel, Scene, StudioSettings } from '../types/studio';
import {
  describeSceneVisualLayout,
  translatePresetToPlainEnglish,
  VisualSceneCardDescriptor,
} from '../utils/creatorAutopilot';
import { computeRemainingRecordingTimeLabel } from '../utils/smartPresets';
import { formatDb } from '../utils/studioLogic';

interface SimpleStudioDeckProps {
  scenes: Scene[];
  activeSceneId: string;
  settings: StudioSettings;
  audioChannels: AudioChannel[];
  mediaEngine: StudioMediaEngine;
  resolutionShort: string;
  aspectRatioLabel: string;
  mbPerMinute: number;
  availableStorageBytes: number | null;
  displayLive: boolean;
  cameraLive: boolean;
  micLive: boolean;
  isRecording: boolean;
  isPaused: boolean;
  isLive: boolean;
  replayBufferActive: boolean;
  animateMeters?: boolean;
  onSelectScene: (sceneId: string) => void;
  onToggleDisplayCapture: () => void;
  onToggleCameraCapture: () => void;
  onToggleMicCapture: () => void;
  onUpdateAudioChannel: (channelId: string, patch: Partial<AudioChannel>) => void;
  onTogglePause: () => void;
  onToggleReplayBuffer: () => void;
  onSaveReplay: () => void;
  onTakeScreenshot: () => void;
  onOpenManageBroadcast: () => void;
  onOpenSoundCheck: () => void;
  onReTuneAutoPilot: () => void;
  onSwitchToProStudio: () => void;
}

function SceneSchematicThumb({
  descriptor,
  isActive,
}: {
  descriptor: VisualSceneCardDescriptor;
  isActive: boolean;
}) {
  const camPosClass =
    descriptor.cameraCorner === 'top-left'
      ? 'top-1.5 left-1.5'
      : descriptor.cameraCorner === 'top-right'
        ? 'top-1.5 right-1.5'
        : descriptor.cameraCorner === 'bottom-left'
          ? 'bottom-1.5 left-1.5'
          : 'bottom-1.5 right-1.5';

  return (
    <div
      aria-hidden="true"
      className={`relative aspect-video w-full rounded-lg overflow-hidden border transition-colors ${
        isActive
          ? 'border-emerald-400/60 bg-[#0D131A]'
          : 'border-white/[0.08] bg-[#0B0C10] group-hover:border-white/[0.18]'
      }`}
    >
      {/* Base 16:9 Stage Layer */}
      {descriptor.layoutKind === 'motion-slate' ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#12131C] via-[#0B0C11] to-[#17131D]">
          <Clapperboard
            className="w-4 h-4 opacity-85"
            style={{ color: descriptor.accentColor }}
          />
          <div className="h-1 w-10 rounded-full bg-white/25" />
        </div>
      ) : descriptor.layoutKind === 'presentation' ? (
        <div className="absolute inset-1.5 grid grid-cols-[1.8fr_1fr] gap-1">
          <div className="rounded bg-sky-500/12 border border-sky-400/25 flex items-center justify-center">
            <div className="w-7 h-3.5 rounded-sm bg-sky-300/20" />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex-1 rounded bg-emerald-500/15 border border-emerald-400/30" />
            <div className="h-2.5 rounded bg-white/[0.07]" />
          </div>
        </div>
      ) : descriptor.layoutKind === 'duo-cam' ? (
        <div className="absolute inset-1.5 grid grid-cols-2 gap-1">
          <div className="rounded bg-emerald-500/14 border border-emerald-400/30" />
          <div className="rounded bg-rose-500/14 border border-rose-400/30" />
        </div>
      ) : descriptor.layoutKind === 'chatting-cam' ? (
        <div className="absolute inset-1.5 rounded bg-gradient-to-tr from-emerald-500/15 via-white/[0.05] to-sky-500/15 border border-white/[0.12] flex items-center justify-center">
          <Camera className="w-4 h-4 text-emerald-300/80" />
        </div>
      ) : (
        <>
          {/* Full 16:9 Gameplay Canvas */}
          <div className="absolute inset-0 bg-gradient-to-br from-[#131824] via-[#0C0F16] to-[#090A0E]">
            <div className="absolute inset-2 rounded border border-white/[0.05] flex items-center justify-center">
              <span className="font-mono text-[9px] text-white/25 tracking-tight">16:9</span>
            </div>
          </div>
          {/* Corner PiP Facecam */}
          {descriptor.hasCamera && (
            <div
              className={`absolute ${camPosClass} w-[31%] aspect-video rounded bg-emerald-400/20 border border-emerald-300/55 shadow-sm`}
            />
          )}
        </>
      )}
    </div>
  );
}

export function SimpleStudioDeck({
  scenes,
  activeSceneId,
  settings,
  audioChannels,
  mediaEngine,
  resolutionShort,
  aspectRatioLabel,
  mbPerMinute,
  availableStorageBytes,
  displayLive,
  cameraLive,
  micLive,
  isRecording,
  isPaused,
  isLive,
  replayBufferActive,
  animateMeters = true,
  onSelectScene,
  onToggleDisplayCapture,
  onToggleCameraCapture,
  onToggleMicCapture,
  onUpdateAudioChannel,
  onTogglePause,
  onToggleReplayBuffer,
  onSaveReplay,
  onTakeScreenshot,
  onOpenManageBroadcast,
  onOpenSoundCheck,
  onReTuneAutoPilot,
  onSwitchToProStudio,
}: SimpleStudioDeckProps) {
  const micBarRef = useRef<HTMLDivElement | null>(null);
  const gameBarRef = useRef<HTMLDivElement | null>(null);

  const micChannel = audioChannels.find((c) => c.id === 'ch-mic') || audioChannels[0];
  const gameChannel = audioChannels.find((c) => c.id === 'ch-desktop') || audioChannels[1];

  const remainingLabel = useMemo(
    () => computeRemainingRecordingTimeLabel(availableStorageBytes, mbPerMinute),
    [availableStorageBytes, mbPerMinute]
  );

  const plainStatus = useMemo(
    () =>
      translatePresetToPlainEnglish({
        activePresetId: settings.activePresetId,
        resolutionShort,
        aspectRatioLabel,
        fps: settings.fps,
        remainingTimeLabel: remainingLabel,
        autoProtectEnabled: settings.autoProtectFps !== false,
      }),
    [
      aspectRatioLabel,
      remainingLabel,
      resolutionShort,
      settings.activePresetId,
      settings.autoProtectFps,
      settings.fps,
    ]
  );

  const sceneCards = useMemo(
    () => scenes.map((scene) => describeSceneVisualLayout(scene)),
    [scenes]
  );

  // Lightweight 8 Hz meter update directly on DOM nodes (zero React re-renders; paused when modal open)
  useEffect(() => {
    if (!animateMeters) return;
    const update = () => {
      if (micBarRef.current) {
        const raw =
          micChannel && !micChannel.muted ? mediaEngine.getLivePeakLevel('ch-mic') ?? 0 : 0;
        const pct = Math.round(Math.min(100, Math.max(0, raw * 100)));
        micBarRef.current.style.transform = `scaleX(${pct / 100})`;
      }
      if (gameBarRef.current) {
        const raw =
          gameChannel && !gameChannel.muted
            ? mediaEngine.getLivePeakLevel('ch-desktop') ?? (displayLive ? 0.22 : 0)
            : 0;
        const pct = Math.round(Math.min(100, Math.max(0, raw * 100)));
        gameBarRef.current.style.transform = `scaleX(${pct / 100})`;
      }
    };
    update();
    const id = window.setInterval(update, 125);
    return () => window.clearInterval(id);
  }, [animateMeters, displayLive, gameChannel, mediaEngine, micChannel]);

  const dbToPercent = (db: number) => Math.round(((Math.min(6, Math.max(-60, db)) + 60) / 66) * 100);

  return (
    <section
      aria-label="Simple Studio Controls"
      data-testid="simple-studio-deck"
      className="px-3 pb-2 pt-0.5 flex justify-center shrink-0"
    >
      <div className="w-full max-w-[1160px] rounded-2xl kexo-panel px-4 py-3 space-y-2.5">
        {/* Row 1: Calm Plain-English Auto-Pilot Readiness + Quick Capture & Audio Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#D4D4D8] min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span
              data-testid="simple-autopilot-readiness"
              className="font-medium text-[#FAFAFA] tabular-nums"
            >
              {plainStatus.readinessLine}
            </span>
            <button
              type="button"
              data-testid="simple-retune-pc-btn"
              onClick={onReTuneAutoPilot}
              className="text-xs font-medium text-sky-400 hover:text-sky-300 underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 ml-1"
            >
              Re-Tune PC
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="simple-capture-game-btn"
              onClick={onToggleDisplayCapture}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                displayLive
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25'
                  : 'bg-[#FAFAFA] text-[#09090B] hover:bg-white'
              }`}
            >
              {displayLive ? (
                <MonitorOff className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{displayLive ? 'Game Connected' : 'Capture Game'}</span>
            </button>

            <button
              type="button"
              data-testid="simple-toggle-cam-btn"
              onClick={onToggleCameraCapture}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                cameraLive
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
                  : 'bg-white/[0.04] text-[#E4E4E7] border-white/[0.08] hover:bg-white/[0.09]'
              }`}
            >
              {cameraLive ? (
                <CameraOff className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{cameraLive ? 'Camera On' : 'Add Camera'}</span>
            </button>

            {isRecording && (
              <button
                type="button"
                onClick={onTogglePause}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
              >
                {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{isPaused ? 'Resume' : 'Pause'}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="simple-instant-replay-btn"
              onClick={replayBufferActive ? onSaveReplay : onToggleReplayBuffer}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                replayBufferActive
                  ? 'bg-amber-500/15 text-amber-200 border-amber-400/35 hover:bg-amber-500/25'
                  : 'bg-white/[0.04] text-[#E4E4E7] border-white/[0.08] hover:bg-white/[0.09]'
              }`}
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {replayBufferActive
                  ? `Save Last ${settings.replayBufferSeconds}s`
                  : `Enable ${settings.replayBufferSeconds}s Replay`}
              </span>
            </button>

            <button
              type="button"
              onClick={onTakeScreenshot}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#E4E4E7] transition-colors whitespace-nowrap shrink-0"
            >
              <Scan className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Screenshot</span>
            </button>

            <button
              type="button"
              data-testid="simple-go-live-btn"
              onClick={onOpenManageBroadcast}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                isLive
                  ? 'bg-rose-500/20 text-rose-200 border-rose-500/45'
                  : 'bg-white/[0.04] text-[#E4E4E7] border-white/[0.08] hover:bg-white/[0.09]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
              <span>{isLive ? 'Live Now' : 'Go Live'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Effortless Two-Slider Audio Bar (My Voice + Game Sound + 5s Sound Check) */}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3 items-center">
          {/* My Voice Slider */}
          {micChannel && (
            <div className="flex items-center gap-2.5 rounded-xl bg-[#0B0C10] border border-white/[0.06] px-3 py-2">
              <button
                type="button"
                data-testid="simple-mute-mic-btn"
                onClick={() => {
                  if (!micLive && micChannel.muted) {
                    onToggleMicCapture();
                  }
                  onUpdateAudioChannel(micChannel.id, { muted: !micChannel.muted });
                }}
                aria-label={micChannel.muted ? 'Unmute My Voice' : 'Mute My Voice'}
                className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                  micChannel.muted
                    ? 'bg-rose-500/15 text-rose-300'
                    : 'bg-emerald-500/12 text-emerald-400 hover:bg-emerald-500/20'
                }`}
              >
                {micChannel.muted ? (
                  <MicOff className="w-3.5 h-3.5" />
                ) : (
                  <Mic className="w-3.5 h-3.5" />
                )}
              </button>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="simple-voice-slider" className="font-medium text-[#FAFAFA]">
                    My Voice
                  </label>
                  <span className="font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                    {micChannel.muted ? 'Muted' : `${dbToPercent(micChannel.volumeDb)}% · ${formatDb(micChannel.volumeDb, false)}`}
                  </span>
                </div>
                <input
                  id="simple-voice-slider"
                  type="range"
                  min={-60}
                  max={6}
                  step={0.5}
                  value={micChannel.volumeDb}
                  onChange={(e) =>
                    onUpdateAudioChannel(micChannel.id, {
                      volumeDb: Number(e.target.value),
                      muted: false,
                    })
                  }
                  className="studio-slider w-full"
                />
                <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    ref={micBarRef}
                    className="h-full w-full bg-emerald-400 origin-left transition-transform duration-100"
                    style={{ transform: 'scaleX(0)' }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Game Sound Slider */}
          {gameChannel && (
            <div className="flex items-center gap-2.5 rounded-xl bg-[#0B0C10] border border-white/[0.06] px-3 py-2">
              <button
                type="button"
                data-testid="simple-mute-game-btn"
                onClick={() =>
                  onUpdateAudioChannel(gameChannel.id, { muted: !gameChannel.muted })
                }
                aria-label={gameChannel.muted ? 'Unmute Game Sound' : 'Mute Game Sound'}
                className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                  gameChannel.muted
                    ? 'bg-rose-500/15 text-rose-300'
                    : 'bg-sky-500/12 text-sky-400 hover:bg-sky-500/20'
                }`}
              >
                {gameChannel.muted ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="simple-game-slider" className="font-medium text-[#FAFAFA]">
                    Game Sound
                  </label>
                  <span className="font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                    {gameChannel.muted
                      ? 'Muted'
                      : `${dbToPercent(gameChannel.volumeDb)}% · ${formatDb(gameChannel.volumeDb, false)}`}
                  </span>
                </div>
                <input
                  id="simple-game-slider"
                  type="range"
                  min={-60}
                  max={6}
                  step={0.5}
                  value={gameChannel.volumeDb}
                  onChange={(e) =>
                    onUpdateAudioChannel(gameChannel.id, {
                      volumeDb: Number(e.target.value),
                      muted: false,
                    })
                  }
                  className="studio-slider w-full"
                />
                <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    ref={gameBarRef}
                    className="h-full w-full bg-sky-400 origin-left transition-transform duration-100"
                    style={{ transform: 'scaleX(0)' }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* 5-Second Guided Sound Check Button */}
          <button
            type="button"
            data-testid="open-sound-check-btn"
            onClick={onOpenSoundCheck}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/14 hover:bg-emerald-500/22 border border-emerald-400/35 text-xs font-semibold text-emerald-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Headphones className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
            <span>5s Sound Check</span>
          </button>
        </div>

        {/* Row 3: Visual 16:9 Scene Layout Cards */}
        <div className="pt-1 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#A1A1AA]">
              <Sparkles className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span className="font-medium text-[#E4E4E7]">16:9 Visual Scene Layouts</span>
              <span aria-hidden="true" className="text-[#52525B]">·</span>
              <span className="hidden sm:inline">Click any card to switch your screen layout instantly</span>
            </div>
            <button
              type="button"
              onClick={onSwitchToProStudio}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              <Sliders className="w-3 h-3" aria-hidden="true" />
              <span>Edit layers in Pro Studio</span>
            </button>
          </div>

          <div
            data-testid="visual-scene-cards"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5"
          >
            {sceneCards.slice(0, 6).map((card) => {
              const isActive = card.sceneId === activeSceneId;
              return (
                <button
                  key={card.sceneId}
                  type="button"
                  data-testid={`visual-scene-card-${card.sceneId}`}
                  aria-pressed={isActive}
                  onClick={() => onSelectScene(card.sceneId)}
                  className={`group rounded-xl p-2 text-left border transition-colors flex flex-col gap-1.5 ${
                    isActive
                      ? 'bg-[#141A22] border-emerald-400/55'
                      : 'bg-[#0C0D12] border-white/[0.07] hover:border-white/[0.18] hover:bg-[#12141C]'
                  }`}
                >
                  <SceneSchematicThumb descriptor={card} isActive={isActive} />
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-[#FAFAFA] truncate">
                        {card.name}
                      </span>
                      {isActive && (
                        <Check
                          className="w-3 h-3 text-emerald-400 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <span className="block text-[11px] text-[#A1A1AA] truncate">
                      {card.shortRoleLabel}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
