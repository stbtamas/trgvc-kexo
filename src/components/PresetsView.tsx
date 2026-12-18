import React, { useMemo, useState } from 'react';
import {
  Check,
  Cpu,
  Gauge,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  AutomationMacro,
  RecordingPreset,
  Scene,
  StudioSettings,
} from '../types/studio';
import {
  estimateStorageMetrics,
  getFormatSpec,
  getResolutionSpec,
} from '../utils/gameDetection';
import {
  computeOptimizationProfile,
  computePerformanceBudget,
  HostHardwareSnapshot,
  OptimizationGoal,
  probeHostHardware,
} from '../utils/hardwareOptimizer';
import { COMMUNITY_PRESETS } from '../utils/presetsAndDesktop';
import { PWAInstallButton } from './PWAInstallButton';
import { ToggleSwitch } from './ToggleSwitch';

interface PresetsViewProps {
  settings: StudioSettings;
  customPresets: RecordingPreset[];
  macros: AutomationMacro[];
  scenes: Scene[];
  availableStorageBytes: number | null;
  onApplyPreset: (preset: RecordingPreset) => void;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onSaveCustomPreset: (name: string, tagline: string) => void;
  onDeleteCustomPreset: (presetId: string) => void;
  onToggleMacro: (macroId: string) => void;
  onAddMacro: (macro: Omit<AutomationMacro, 'id'>) => void;
  onDeleteMacro: (macroId: string) => void;
  onGoToStudio: () => void;
}

type SubView = 'optimizer' | 'presets' | 'macros';

const CATEGORIES: { id: 'all' | RecordingPreset['category']; label: string }[] = [
  { id: 'all', label: 'All Presets' },
  { id: '2k', label: '2K Quality' },
  { id: 'gameplay', label: 'Gameplay' },
  { id: 'vertical', label: 'Vertical 9:16' },
  { id: 'streaming', label: 'Streaming' },
  { id: 'archive', label: '8K & MKV' },
  { id: 'custom', label: 'Custom' },
];

const OPTIMIZATION_GOALS: OptimizationGoal[] = [
  'ultra-2k',
  'esports-max-fps',
  'balanced-60',
  'cinematic-4k',
  'vertical-creator',
  'battery-ultralight',
];

export function PresetsView({
  settings,
  customPresets,
  macros,
  scenes,
  availableStorageBytes,
  onApplyPreset,
  onUpdateSettings,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onToggleMacro,
  onAddMacro,
  onDeleteMacro,
  onGoToStudio,
}: PresetsViewProps) {
  const [subView, setSubView] = useState<SubView>('optimizer');
  const [hwSnapshot, setHwSnapshot] = useState<HostHardwareSnapshot>(() => probeHostHardware());
  const [appliedGoal, setAppliedGoal] = useState<OptimizationGoal | null>(null);

  const [category, setCategory] = useState<'all' | RecordingPreset['category']>('all');
  const [newName, setNewName] = useState('');
  const [newTagline, setNewTagline] = useState('');
  const [presetError, setPresetError] = useState('');

  const [macroTrigger, setMacroTrigger] = useState<AutomationMacro['trigger']>('on-record-start');
  const [macroAction, setMacroAction] = useState<AutomationMacro['action']>('enable-replay');
  const [macroSceneId, setMacroSceneId] = useState<string>(scenes[0]?.id ?? '');

  const perfBudget = useMemo(
    () => computePerformanceBudget(settings, hwSnapshot),
    [settings, hwSnapshot]
  );

  const recommendations = useMemo(
    () => OPTIMIZATION_GOALS.map((goal) => computeOptimizationProfile(hwSnapshot, goal)),
    [hwSnapshot]
  );

  const allPresets = [...COMMUNITY_PRESETS, ...customPresets];
  const visiblePresets = allPresets.filter(
    (p) => category === 'all' || p.category === category
  );

  const handleRescanHardware = () => {
    setHwSnapshot(probeHostHardware());
  };

  const handleApplyOptimization = (goal: OptimizationGoal) => {
    const rec = computeOptimizationProfile(hwSnapshot, goal);
    onUpdateSettings(rec.settingsPatch);
    setAppliedGoal(goal);
  };

  const handleSavePresetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setPresetError('Enter a name for your custom preset.');
      return;
    }
    setPresetError('');
    onSaveCustomPreset(newName.trim(), newTagline.trim());
    setNewName('');
    setNewTagline('');
  };

  const handleAddMacroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const triggerLabel =
      macroTrigger === 'on-record-start'
        ? 'recording starts'
        : macroTrigger === 'on-record-stop'
          ? 'recording stops'
          : macroTrigger === 'on-game-detected'
            ? 'a game is detected'
            : 'microphone is muted';
    const targetSceneName = scenes.find((s) => s.id === macroSceneId)?.name || 'Scene';
    const actionLabel =
      macroAction === 'switch-scene'
        ? `Switch to ${targetSceneName}`
        : macroAction === 'enable-replay'
          ? 'Activate Replay Buffer'
          : macroAction === 'show-hud'
            ? 'Show Private Game HUD'
            : 'Insert Chapter Marker';

    onAddMacro({
      name: `${actionLabel} when ${triggerLabel}`,
      enabled: true,
      trigger: macroTrigger,
      action: macroAction,
      targetSceneId: macroAction === 'switch-scene' ? macroSceneId : undefined,
    });
  };

  const tierLabel =
    hwSnapshot.tier === 'flagship'
      ? 'Flagship Rig'
      : hwSnapshot.tier === 'performance'
        ? 'Performance Rig'
        : hwSnapshot.tier === 'balanced'
          ? 'Balanced System'
          : 'Ultra-Light Device';

  const riskColor =
    perfBudget.riskLevel === 'optimal'
      ? 'text-[#34D399]'
      : perfBudget.riskLevel === 'moderate'
        ? 'text-[#FBBF24]'
        : 'text-[#FB7185]';

  return (
    <main className="flex-1 overflow-y-auto bg-[#09090B]">
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.06] pb-6">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#FAFAFA]">
              Hardware Optimizer &amp; Presets
            </h1>
            <p className="text-sm text-[#A1A1AA] mt-1">
              Auto-tune Kexo to your GPU media engine for zero frame drops, minimal disk usage, and automated gameplay workflows.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onGoToStudio}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#16161B] border border-white/[0.08] text-[#FAFAFA] hover:bg-[#1E1E24] transition-colors whitespace-nowrap shrink-0"
            >
              Open Studio
            </button>
          </div>
        </div>

        {/* Top Segmented Switcher */}
        <div
          role="tablist"
          aria-label="Optimizer and preset views"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-white/[0.07] overflow-x-auto no-scrollbar max-w-full"
        >
          {(
            [
              { id: 'optimizer', label: 'Hardware Optimizer' },
              { id: 'presets', label: 'Recording Presets' },
              { id: 'macros', label: 'Automation Macros' },
            ] as { id: SubView; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={subView === tab.id}
              onClick={() => setSubView(tab.id)}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subView === tab.id
                  ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* SUBVIEW 1: HARDWARE & GAMEPLAY OPTIMIZER */}
        {subView === 'optimizer' && (
          <div className="space-y-6" data-testid="hardware-optimizer-panel">
            {/* Live Hardware Probe + Performance Budget Summary */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Detected Hardware Telemetry Card */}
              <div className="lg:col-span-7 rounded-2xl kexo-panel p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-[#FAFAFA] shrink-0" aria-hidden="true" />
                      <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                        Detected System Hardware
                      </h2>
                    </div>
                    <p className="text-xs text-[#A1A1AA] mt-0.5 truncate" title={hwSnapshot.gpuRenderer}>
                      {hwSnapshot.gpuRenderer}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleRescanHardware}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] transition-colors whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Rescan</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                    <div className="text-[11px] text-[#71717A]">Readiness</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#FAFAFA]">
                      {hwSnapshot.readinessScore}
                      <span className="text-xs text-[#71717A]">/100</span>
                    </div>
                    <div className="text-[11px] text-[#34D399] mt-0.5">{tierLabel}</div>
                  </div>

                  <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                    <div className="text-[11px] text-[#71717A]">CPU / Memory</div>
                    <div className="mt-1 font-mono text-base font-semibold text-[#FAFAFA]">
                      {hwSnapshot.cpuThreads}T · {hwSnapshot.memoryGb} GB
                    </div>
                    <div className="text-[11px] text-[#A1A1AA] mt-0.5">
                      {hwSnapshot.screenWidth}×{hwSnapshot.screenHeight}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                    <div className="text-[11px] text-[#71717A]">Media Engine</div>
                    <div className="mt-1 font-mono text-xs font-semibold text-[#FAFAFA] leading-snug">
                      {hwSnapshot.encoderLabel}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                    <div className="text-[11px] text-[#71717A]">Codec Support</div>
                    <div className="mt-1 font-mono text-xs text-[#E4E4E7] space-y-0.5">
                      <div className={hwSnapshot.supportsAv1 ? 'text-[#34D399]' : 'text-[#71717A]'}>
                        AV1 {hwSnapshot.supportsAv1 ? 'Ready' : 'Fallback'}
                      </div>
                      <div className={hwSnapshot.supportsVp9 ? 'text-[#34D399]' : 'text-[#71717A]'}>
                        VP9 {hwSnapshot.supportsVp9 ? 'Ready' : 'Fallback'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Current Settings Performance Budget Card */}
              <div className="lg:col-span-5 rounded-2xl kexo-panel p-6 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Gauge className="w-4 h-4 text-[#FAFAFA]" aria-hidden="true" />
                      <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                        Live Capture Overhead
                      </h2>
                    </div>
                    <span className={`font-mono text-xs font-semibold uppercase ${riskColor}`}>
                      {perfBudget.riskLevel}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                      <div className="text-[11px] text-[#71717A]">Est. CPU</div>
                      <div className="mt-1 font-mono text-base font-semibold text-[#FAFAFA]">
                        {perfBudget.estimatedCpuPct}%
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                      <div className="text-[11px] text-[#71717A]">Est. GPU</div>
                      <div className="mt-1 font-mono text-base font-semibold text-[#FAFAFA]">
                        {perfBudget.estimatedGpuPct}%
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                      <div className="text-[11px] text-[#71717A]">Frame Time</div>
                      <div className="mt-1 font-mono text-base font-semibold text-[#FAFAFA]">
                        {perfBudget.frameBudgetMs} ms
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#A1A1AA] leading-relaxed border-t border-white/[0.06] pt-3">
                  {perfBudget.advice}
                </p>
              </div>
            </section>

            {/* 1-Click Auto-Optimize Goal Profiles */}
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  One-Click Hardware Auto-Optimize
                </h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Tailored dynamically to your detected {hwSnapshot.encoderLabel} and {hwSnapshot.cpuThreads}-thread CPU.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {recommendations.map((rec) => {
                  const isApplied = appliedGoal === rec.goal;
                  const targetRes = getResolutionSpec(
                    rec.settingsPatch.resolution ?? settings.resolution
                  );
                  const targetFmt = getFormatSpec(rec.settingsPatch.format ?? settings.format);
                  const targetFps = rec.settingsPatch.fps ?? settings.fps;

                  return (
                    <article
                      key={rec.goal}
                      data-testid={`opt-goal-${rec.goal}`}
                      className={`rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all ${
                        isApplied
                          ? 'bg-[#16161B] border border-white/30 shadow-[0_12px_32px_rgba(0,0,0,0.45)]'
                          : 'kexo-panel hover:border-white/[0.16]'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <h3 className="font-display text-sm font-semibold text-[#FAFAFA]">
                          {rec.title}
                        </h3>
                        <p className="text-xs text-[#A1A1AA] leading-relaxed">{rec.summary}</p>
                        <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-[#D4D4D8]">
                          <span>{targetRes.shortLabel}</span>
                          <span aria-hidden="true" className="text-[#52525B]">·</span>
                          <span>{targetFps} fps</span>
                          <span aria-hidden="true" className="text-[#52525B]">·</span>
                          <span>{targetFmt.codecLabel}</span>
                        </div>
                        <ul className="space-y-1 pt-1">
                          {rec.tips.slice(0, 2).map((tip, idx) => (
                            <li key={idx} className="text-[11px] text-[#71717A] leading-snug">
                              • {tip}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="pt-3.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-[#34D399]">
                          ~{rec.estimatedCpuOverheadPct}% CPU · {rec.estimatedGpuOverheadPct}% GPU
                        </span>
                        <button
                          type="button"
                          onClick={() => handleApplyOptimization(rec.goal)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            isApplied
                              ? 'bg-[#FAFAFA] text-[#09090B]'
                              : 'bg-[#1A1A20] hover:bg-[#24242C] border border-white/[0.08] text-[#FAFAFA]'
                          }`}
                        >
                          {isApplied ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Optimized</span>
                            </>
                          ) : (
                            <span>Auto-Tune</span>
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>

            {/* Gameplay Pro Optimizations Panel */}
            <section className="rounded-2xl kexo-panel p-6 space-y-5">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  Gameplay Recording Pro Controls
                </h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Eliminate Alt-Tab glitches, protect marathon sessions from corruption, and keep voice commentary crisp over explosions.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-[#FAFAFA]">Game Mode Priority</div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                      Throttles background UI animations while recording fullscreen games to protect 1% low FPS.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.gameModePriority}
                    onChange={(v) => onUpdateSettings({ gameModePriority: v })}
                    ariaLabel="Toggle Game Mode Priority"
                  />
                </div>

                <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-[#FAFAFA]">Zero-Copy GPU Capture</div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                      Keeps compositor frames inside GPU memory instead of copying back to system RAM.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.zeroCopyCapture}
                    onChange={(v) => onUpdateSettings({ zeroCopyCapture: v })}
                    ariaLabel="Toggle Zero-Copy GPU Capture"
                  />
                </div>

                <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-[#FAFAFA]">
                      Dynamic Game Audio Ducking
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                      Automatically dips desktop game audio slightly when you speak into your microphone.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.audioDuckingEnabled}
                    onChange={(v) => onUpdateSettings({ audioDuckingEnabled: v })}
                    ariaLabel="Toggle Dynamic Game Audio Ducking"
                  />
                </div>

                <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#FAFAFA]">
                      Pre-Roll Countdown &amp; Auto-Split
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                      Clean start delay &amp; crash-safe recording segments.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label="Pre-roll countdown duration"
                      value={settings.preRollCountdownSec}
                      onChange={(e) =>
                        onUpdateSettings({
                          preRollCountdownSec: Number(e.target.value) as 0 | 3 | 5,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#16161B] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      <option value={0}>Delay: Off</option>
                      <option value={3}>Delay: 3s</option>
                      <option value={5}>Delay: 5s</option>
                    </select>
                    <select
                      aria-label="Auto-split file duration"
                      value={settings.autoSplitMinutes}
                      onChange={(e) =>
                        onUpdateSettings({
                          autoSplitMinutes: Number(e.target.value) as 0 | 15 | 30 | 60,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#16161B] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      <option value={0}>Split: Off</option>
                      <option value={15}>Split: 15m</option>
                      <option value={30}>Split: 30m</option>
                      <option value={60}>Split: 60m</option>
                    </select>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* SUBVIEW 2: RECORDING PRESETS */}
        {subView === 'presets' && (
          <div className="space-y-6">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-white/[0.07] overflow-x-auto no-scrollbar max-w-full">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    category === cat.id
                      ? 'bg-white/[0.12] text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <section aria-label="Recording presets" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {visiblePresets.map((preset) => {
                const isActive = settings.activePresetId === preset.id;
                const res = getResolutionSpec(preset.settings.resolution ?? settings.resolution);
                const fmt = getFormatSpec(preset.settings.format ?? settings.format);
                const fps = preset.settings.fps ?? settings.fps;
                const bitrate = preset.settings.videoBitrateKbps ?? settings.videoBitrateKbps;
                const storagePreset = preset.settings.storagePreset ?? settings.storagePreset;
                const rateControl = preset.settings.rateControl ?? settings.rateControl;
                const cq = preset.settings.cqLevel ?? settings.cqLevel;
                const est = estimateStorageMetrics(
                  bitrate,
                  fmt.id,
                  storagePreset,
                  availableStorageBytes
                );

                return (
                  <article
                    key={preset.id}
                    data-testid={`preset-card-${preset.id}`}
                    className={`rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all ${
                      isActive
                        ? 'bg-[#16161B] border border-white/30 shadow-[0_12px_32px_rgba(0,0,0,0.45)]'
                        : 'kexo-panel hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="font-display text-sm font-semibold text-[#FAFAFA] leading-snug">
                          {preset.name}
                        </h2>
                        {preset.isCustom && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomPreset(preset.id)}
                            aria-label={`Delete preset ${preset.name}`}
                            className="p-1 rounded-lg text-[#71717A] hover:text-[#FB7185] hover:bg-white/[0.06] shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <p className="text-xs text-[#A1A1AA] leading-relaxed">{preset.tagline}</p>

                      <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-[#D4D4D8]">
                        <span>{res.shortLabel}</span>
                        <span aria-hidden="true" className="text-[#52525B]">·</span>
                        <span>{fps} fps</span>
                        <span aria-hidden="true" className="text-[#52525B]">·</span>
                        <span>{fmt.codecLabel}</span>
                        <span aria-hidden="true" className="text-[#52525B]">·</span>
                        <span>
                          {rateControl === 'CQP' ? `CQP ${cq}` : `${rateControl}`}
                        </span>
                      </div>
                    </div>

                    <div className="pt-3.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#34D399]">
                        ~{est.mbPerMinute} MB/min · {est.gbPerHour} GB/hr
                      </span>

                      <button
                        type="button"
                        onClick={() => onApplyPreset(preset)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-[#FAFAFA] text-[#09090B]'
                            : 'bg-[#1A1A20] hover:bg-[#24242C] border border-white/[0.08] text-[#FAFAFA]'
                        }`}
                      >
                        {isActive ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Active</span>
                          </>
                        ) : (
                          <span>Apply Preset</span>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>

            {/* Save Current Config as Custom Preset */}
            <section className="rounded-2xl kexo-panel p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#FAFAFA]" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  Save Current Settings as a Custom Preset
                </h2>
              </div>

              <form
                onSubmit={handleSavePresetSubmit}
                className="grid grid-cols-1 md:grid-cols-[1fr_1.4fr_auto] gap-3 items-end"
              >
                <div>
                  <label htmlFor="custom-preset-name" className="block text-xs text-[#A1A1AA] mb-1.5">
                    Preset Name
                  </label>
                  <input
                    id="custom-preset-name"
                    type="text"
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      if (presetError) setPresetError('');
                    }}
                    placeholder="e.g. Valorant 1440p120"
                    className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                  />
                </div>

                <div>
                  <label htmlFor="custom-preset-note" className="block text-xs text-[#A1A1AA] mb-1.5">
                    Notes (Optional)
                  </label>
                  <input
                    id="custom-preset-note"
                    type="text"
                    value={newTagline}
                    onChange={(e) => setNewTagline(e.target.value)}
                    placeholder="Short description for this profile..."
                    className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                  />
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0 h-[38px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Preset</span>
                </button>
              </form>

              {presetError && <p className="text-xs text-[#FB7185]">{presetError}</p>}
            </section>
          </div>
        )}

        {/* SUBVIEW 3: AUTOMATION MACROS */}
        {subView === 'macros' && (
          <section className="rounded-2xl kexo-panel p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-[#FAFAFA]" aria-hidden="true" />
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Advanced Scene Switcher Macros
                  </h2>
                </div>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Automated triggers inspired by the community Advanced Scene Switcher plugin — runs live during gameplay recording.
                </p>
              </div>
            </div>

            <ul className="divide-y divide-white/[0.06] border border-white/[0.07] rounded-xl bg-[#0D0D10] overflow-hidden">
              {macros.map((macro) => (
                <li
                  key={macro.id}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 text-xs min-w-0">
                    <ToggleSwitch
                      checked={macro.enabled}
                      onChange={() => onToggleMacro(macro.id)}
                      ariaLabel={`Toggle macro ${macro.name}`}
                    />
                    <span className={macro.enabled ? 'text-[#FAFAFA]' : 'text-[#52525B] line-through'}>
                      {macro.name}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteMacro(macro.id)}
                    aria-label={`Delete macro ${macro.name}`}
                    className="p-1.5 rounded-lg text-[#71717A] hover:text-[#FB7185] hover:bg-white/[0.06] shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>

            <form
              onSubmit={handleAddMacroSubmit}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] gap-3 items-end pt-1"
            >
              <div>
                <label htmlFor="macro-trigger" className="block text-xs text-[#A1A1AA] mb-1.5">
                  When Event Occurs
                </label>
                <select
                  id="macro-trigger"
                  value={macroTrigger}
                  onChange={(e) => setMacroTrigger(e.target.value as AutomationMacro['trigger'])}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                >
                  <option value="on-record-start">Recording Starts</option>
                  <option value="on-record-stop">Recording Stops</option>
                  <option value="on-game-detected">Game Window Detected</option>
                  <option value="on-mic-mute">Microphone Muted</option>
                </select>
              </div>

              <div>
                <label htmlFor="macro-action" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Run Action
                </label>
                <select
                  id="macro-action"
                  value={macroAction}
                  onChange={(e) => setMacroAction(e.target.value as AutomationMacro['action'])}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                >
                  <option value="enable-replay">Activate Replay Buffer</option>
                  <option value="switch-scene">Switch Scene</option>
                  <option value="show-hud">Show Private HUD</option>
                  <option value="mark-chapter">Insert Chapter Marker</option>
                </select>
              </div>

              <div>
                <label htmlFor="macro-scene" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Target Scene
                </label>
                <select
                  id="macro-scene"
                  disabled={macroAction !== 'switch-scene'}
                  value={macroSceneId}
                  onChange={(e) => setMacroSceneId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] disabled:opacity-40 focus:outline-none focus:border-white/30"
                >
                  {scenes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1A1A20] hover:bg-[#24242C] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 h-[34px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Macro</span>
              </button>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}
