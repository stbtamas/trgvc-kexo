import { useState } from 'react';
import {
  Activity,
  Cpu,
  Gamepad2,
  Keyboard,
  Play,
  Plus,
  Sparkles,
  Target,
  Trash2,
  Zap,
} from 'lucide-react';
import { Scene } from '../types/studio';
import {
  describeMacroStep,
  formatHardwareTelemetryLine,
  HardwareTelemetryConfig,
  HardwareTelemetrySnapshot,
  InputOverlayConfig,
  InputOverlayMode,
  MATCH_EVENT_SPECS,
  MatchEventKind,
  MultiActionMacro,
  MultiMacroStepAction,
  OverlayCorner,
} from '../utils/nextGenSuite';
import { ToggleSwitch } from './ToggleSwitch';

interface MacrosAndOverlaysDockProps {
  scenes: Scene[];
  multiMacros: MultiActionMacro[];
  isRecording: boolean;
  taggedEventsCount: number;
  inputOverlay: InputOverlayConfig;
  hardwareTelemetry: HardwareTelemetryConfig;
  hardwareTelemetrySnap: HardwareTelemetrySnapshot;
  gamepadLabel: string;
  onRunMultiMacro: (macro: MultiActionMacro) => void;
  onAddMultiMacro: (macro: MultiActionMacro) => void;
  onDeleteMultiMacro: (id: string) => void;
  onDropMatchEvent: (kind: MatchEventKind) => void;
  onUpdateInputOverlay: (patch: Partial<InputOverlayConfig>) => void;
  onUpdateHardwareTelemetry: (patch: Partial<HardwareTelemetryConfig>) => void;
}

const MATCH_EVENT_ORDER: MatchEventKind[] = ['kill', 'clutch', 'victory', 'death', 'hype'];

const CORNERS: { id: OverlayCorner; label: string }[] = [
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
];

const ACTION_OPTIONS: { value: MultiMacroStepAction; label: string }[] = [
  { value: 'switch-scene', label: 'Switch Scene' },
  { value: 'mute-mic', label: 'Mute Mic' },
  { value: 'unmute-mic', label: 'Unmute Mic' },
  { value: 'save-replay', label: 'Save Replay Clip' },
  { value: 'drop-event', label: 'Tag Match Event' },
  { value: 'play-sfx', label: 'Play Soundboard SFX' },
  { value: 'trigger-alert', label: 'Fire Stream Alert' },
  { value: 'start-timer', label: 'Start 5m Countdown' },
  { value: 'privacy-shield', label: 'Toggle Privacy Shield' },
];

export function MacrosAndOverlaysDock({
  scenes,
  multiMacros,
  isRecording,
  taggedEventsCount,
  inputOverlay,
  hardwareTelemetry,
  hardwareTelemetrySnap,
  gamepadLabel,
  onRunMultiMacro,
  onAddMultiMacro,
  onDeleteMultiMacro,
  onDropMatchEvent,
  onUpdateInputOverlay,
  onUpdateHardwareTelemetry,
}: MacrosAndOverlaysDockProps) {
  const [creatingMacro, setCreatingMacro] = useState(false);
  const [macroName, setMacroName] = useState('');
  const [macroHotkey, setMacroHotkey] = useState('Ctrl+Alt+5');
  const [step1Action, setStep1Action] = useState<MultiMacroStepAction>('switch-scene');
  const [step1Target, setStep1Target] = useState<string>(scenes[0]?.name || 'Be Right Back');
  const [step2Action, setStep2Action] = useState<MultiMacroStepAction>('mute-mic');

  const handleCreateMacro = () => {
    const cleanName = macroName.trim();
    if (!cleanName) return;
    const newMacro: MultiActionMacro = {
      id: `macro-${Date.now().toString(36)}`,
      name: cleanName.slice(0, 28),
      hotkey: macroHotkey.trim() || 'Ctrl+Alt+5',
      accent: '#E11D48',
      steps: [
        {
          id: `st-${Date.now()}-1`,
          action: step1Action,
          targetValue:
            step1Action === 'switch-scene'
              ? step1Target || scenes[0]?.name
              : step1Action === 'drop-event'
                ? 'hype'
                : step1Action === 'trigger-alert'
                  ? cleanName.toUpperCase()
                  : undefined,
        },
        {
          id: `st-${Date.now()}-2`,
          action: step2Action,
          targetValue: step2Action === 'start-timer' ? '5' : undefined,
        },
      ],
    };
    onAddMultiMacro(newMacro);
    setMacroName('');
    setCreatingMacro(false);
  };

  return (
    <div className="h-full overflow-y-auto p-3 space-y-3.5">
      {/* 1. Multi-Action Macro Sequencer */}
      <section
        data-testid="multi-macro-sequencer"
        className="rounded-xl bg-[#0D0D12] border border-white/[0.08] p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#FAFAFA]">
              Multi-Action Macros
            </h3>
          </div>
          <button
            type="button"
            data-testid="add-macro-btn"
            onClick={() => setCreatingMacro((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[10px] font-medium text-[#E4E4E7]"
          >
            <Plus className="w-3 h-3" />
            <span>{creatingMacro ? 'Cancel' : 'New'}</span>
          </button>
        </div>

        {creatingMacro && (
          <div className="rounded-lg bg-[#14141B] border border-white/[0.1] p-2.5 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={macroName}
                onChange={(e) => setMacroName(e.target.value)}
                placeholder="Macro name (e.g. Squad Wipe)"
                data-testid="new-macro-name-input"
                className="px-2 py-1 rounded-md bg-[#09090B] border border-white/[0.1] text-[11px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
              />
              <input
                type="text"
                value={macroHotkey}
                onChange={(e) => setMacroHotkey(e.target.value)}
                placeholder="Ctrl+Alt+5"
                className="px-2 py-1 rounded-md bg-[#09090B] border border-white/[0.1] text-[11px] font-mono text-[#FAFAFA] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={step1Action}
                onChange={(e) => setStep1Action(e.target.value as MultiMacroStepAction)}
                className="px-2 py-1 rounded-md bg-[#09090B] border border-white/[0.1] text-[11px] text-[#E4E4E7]"
              >
                {ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    1. {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={step2Action}
                onChange={(e) => setStep2Action(e.target.value as MultiMacroStepAction)}
                className="px-2 py-1 rounded-md bg-[#09090B] border border-white/[0.1] text-[11px] text-[#E4E4E7]"
              >
                {ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    2. {opt.label}
                  </option>
                ))}
              </select>
            </div>
            {step1Action === 'switch-scene' && scenes.length > 0 && (
              <select
                value={step1Target}
                onChange={(e) => setStep1Target(e.target.value)}
                className="w-full px-2 py-1 rounded-md bg-[#09090B] border border-white/[0.1] text-[11px] text-[#E4E4E7]"
              >
                {scenes.map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    Target Scene: {sc.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              data-testid="save-new-macro-btn"
              onClick={handleCreateMacro}
              className="w-full py-1.5 rounded-md bg-[#E11D48] hover:bg-[#BE123C] text-[11px] font-semibold text-white transition-colors"
            >
              Save Chained Macro
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          {multiMacros.map((macro) => (
            <div
              key={macro.id}
              className="group relative rounded-lg bg-[#14141B] border border-white/[0.08] hover:border-white/[0.22] transition-colors overflow-hidden"
            >
              <button
                type="button"
                data-testid={`run-macro-${macro.id}`}
                onClick={() => onRunMultiMacro(macro)}
                className="w-full text-left p-2.5 space-y-1"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Play className="w-2.5 h-2.5 shrink-0" style={{ color: macro.accent }} />
                  <span className="text-[11px] font-semibold text-[#FAFAFA] truncate">
                    {macro.name}
                  </span>
                </div>
                <div className="font-mono text-[9px] text-[#71717A] truncate">
                  {macro.hotkey}
                </div>
                <p className="text-[10px] text-[#A1A1AA] truncate">
                  {macro.steps.map(describeMacroStep).join(' → ')}
                </p>
              </button>
              {!['macro-clutch', 'macro-brb', 'macro-back', 'macro-victory'].includes(macro.id) && (
                <button
                  type="button"
                  onClick={() => onDeleteMultiMacro(macro.id)}
                  aria-label={`Delete ${macro.name}`}
                  className="absolute top-1 right-1 p-0.5 rounded bg-black/70 text-[#A1A1AA] hover:text-[#FB7185] opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 2. Auto-Clipper Match Event Tagger */}
      <section
        data-testid="match-event-tagger"
        className="rounded-xl bg-[#0D0D12] border border-white/[0.08] p-3 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-[#FB7185]" />
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#FAFAFA]">
              Auto-Clipper Events
            </h3>
          </div>
          <span className="font-mono text-[10px] text-[#A1A1AA]">
            {taggedEventsCount > 0
              ? `${taggedEventsCount} queued`
              : isRecording
                ? 'Live'
                : 'Ready'}
          </span>
        </div>
        <p className="text-[10px] text-[#A1A1AA] leading-relaxed">
          Tap during a match to stamp Kill, Clutch, or Victory markers — Auto-Clipper merges rapid combos into 1-click clips in Recordings.
        </p>
        <div className="grid grid-cols-5 gap-1">
          {MATCH_EVENT_ORDER.map((kind) => {
            const spec = MATCH_EVENT_SPECS[kind];
            return (
              <button
                key={kind}
                type="button"
                data-testid={`event-tag-${kind}`}
                onClick={() => onDropMatchEvent(kind)}
                className="py-1.5 px-1 rounded-lg bg-[#14141B] hover:bg-[#1E1E28] border border-white/[0.08] text-center transition-colors"
              >
                <span
                  className="block w-2 h-2 rounded-full mx-auto mb-1"
                  style={{ backgroundColor: spec.color }}
                />
                <span className="block text-[10px] font-semibold text-[#FAFAFA] capitalize">
                  {kind}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Live Controller & Mouse/Keyboard Input Overlay */}
      <section
        data-testid="input-overlay-panel"
        className="rounded-xl bg-[#0D0D12] border border-white/[0.08] p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Gamepad2 className="w-3.5 h-3.5 text-[#38BDF8]" />
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#FAFAFA]">
              Live Input Overlay
            </h3>
          </div>
          <ToggleSwitch
            checked={inputOverlay.enabled}
            onChange={(v) => onUpdateInputOverlay({ enabled: v })}
            ariaLabel="Toggle live controller and keyboard input overlay"
            testId="toggle-input-overlay"
          />
        </div>

        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: 'both', label: 'KBM + Pad' },
              { id: 'kbm', label: 'WASD + Mouse' },
              { id: 'gamepad', label: 'Controller' },
            ] as { id: InputOverlayMode; label: string }[]
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onUpdateInputOverlay({ mode: mode.id })}
              className={`px-2 py-1 rounded-md border text-[10px] font-medium transition-colors ${
                inputOverlay.mode === mode.id
                  ? 'bg-white/[0.12] text-[#FAFAFA] border-white/25'
                  : 'bg-[#14141B] text-[#A1A1AA] border-white/[0.06] hover:text-[#FAFAFA]'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="inline-flex items-center gap-1 text-[#A1A1AA] truncate">
            <Keyboard className="w-3 h-3 shrink-0" />
            <span className="truncate">
              {gamepadLabel ? `Pad: ${gamepadLabel}` : 'Auto-detects Xbox / PS5 pad'}
            </span>
          </span>
          <select
            value={inputOverlay.corner}
            onChange={(e) => onUpdateInputOverlay({ corner: e.target.value as OverlayCorner })}
            aria-label="Input overlay corner"
            className="px-2 py-1 rounded-md bg-[#14141B] border border-white/[0.08] text-[10px] text-[#E4E4E7]"
          >
            {CORNERS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* 4. Live Hardware Telemetry & Frame-Time Graph */}
      <section
        data-testid="hw-telemetry-panel"
        className="rounded-xl bg-[#0D0D12] border border-white/[0.08] p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-[#34D399]" />
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#FAFAFA]">
              Hardware &amp; Frame-Time
            </h3>
          </div>
          <ToggleSwitch
            checked={hardwareTelemetry.enabled}
            onChange={(v) => onUpdateHardwareTelemetry({ enabled: v })}
            ariaLabel="Toggle live hardware telemetry and frame-time graph"
            testId="toggle-hw-telemetry"
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
          <button
            type="button"
            onClick={() =>
              onUpdateHardwareTelemetry({ showInPrivateHud: !hardwareTelemetry.showInPrivateHud })
            }
            className={`px-2 py-1.5 rounded-md border text-left transition-colors ${
              hardwareTelemetry.showInPrivateHud
                ? 'bg-[#10B981]/15 border-[#10B981]/35 text-[#6EE7B7]'
                : 'bg-[#14141B] border-white/[0.06] text-[#A1A1AA]'
            }`}
          >
            Private In-Game HUD
          </button>
          <button
            type="button"
            data-testid="toggle-hw-on-canvas"
            onClick={() =>
              onUpdateHardwareTelemetry({ showOnStreamCanvas: !hardwareTelemetry.showOnStreamCanvas })
            }
            className={`px-2 py-1.5 rounded-md border text-left transition-colors ${
              hardwareTelemetry.showOnStreamCanvas
                ? 'bg-sky-500/15 border-sky-500/35 text-sky-200'
                : 'bg-[#14141B] border-white/[0.06] text-[#A1A1AA]'
            }`}
          >
            Benchmark on Canvas
          </button>
        </div>

        {hardwareTelemetry.enabled && (
          <div
            data-testid="hw-telemetry-live-readout"
            className="rounded-lg bg-[#09090B] border border-white/[0.06] px-2.5 py-2 space-y-1"
          >
            <div className="flex items-center justify-between text-[10px] font-mono text-[#7DD3FC]">
              <span className="inline-flex items-center gap-1 truncate">
                <Activity className="w-3 h-3 text-[#34D399] shrink-0" />
                <span className="truncate">{formatHardwareTelemetryLine(hardwareTelemetrySnap)}</span>
              </span>
              <span className="text-[#A1A1AA] shrink-0">P99 {hardwareTelemetrySnap.p99FrameMs}ms</span>
            </div>
            <div className="flex items-center gap-1 text-[9px] text-[#71717A]">
              <Sparkles className="w-2.5 h-2.5 text-[#34D399]" />
              <span>
                {hardwareTelemetrySnap.source === 'desktop'
                  ? 'Native OS CPU/RAM + NVIDIA GPU sensor feed'
                  : 'Real-time frame-time & compositor load feed'}
              </span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
