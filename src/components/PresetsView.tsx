import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cpu,
  Gauge,
  Plus,
  RefreshCw,
  Sliders,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  AutomationMacro,
  DownscaleFilter,
  HardwareEncoderTarget,
  RateControlMode,
  RecordingFormatId,
  RecordingPreset,
  ResolutionId,
  Scene,
  StoragePresetId,
  StudioSettings,
} from '../types/studio';
import {
  estimateStorageMetrics,
  getFormatSpec,
  getResolutionSpec,
  RECORDING_FORMATS,
  resolveOutputResolution,
} from '../utils/gameDetection';
import {
  computeOptimizationProfile,
  computePerformanceBudget,
  HostHardwareSnapshot,
  OptimizationGoal,
  probeHostHardware,
} from '../utils/hardwareOptimizer';
import {
  buildCustomPresetFromInput,
  getPresetsForResolution,
  PRESET_RESOLUTION_GROUPS,
} from '../utils/presetsAndDesktop';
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
  onSaveCustomPreset: (presetOrName: string | RecordingPreset, tagline?: string) => void;
  onDeleteCustomPreset: (presetId: string) => void;
  onToggleMacro: (macroId: string) => void;
  onAddMacro: (macro: Omit<AutomationMacro, 'id'>) => void;
  onDeleteMacro: (macroId: string) => void;
  initialSubTab?: 'presets' | 'optimizer' | 'macros';
  focusCustomBuilderToken?: number;
  onGoToStudio: () => void;
}

type SubView = 'presets' | 'optimizer' | 'macros';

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
  initialSubTab,
  focusCustomBuilderToken,
  onGoToStudio,
}: PresetsViewProps) {
  const [subView, setSubView] = useState<SubView>(initialSubTab || 'presets');
  const [hwSnapshot, setHwSnapshot] = useState<HostHardwareSnapshot>(() => probeHostHardware());
  const [appliedGoal, setAppliedGoal] = useState<OptimizationGoal | null>(null);
  const customBuilderRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (initialSubTab) {
      setSubView(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    if (!focusCustomBuilderToken) return;
    setSubView('presets');
    const id = window.setTimeout(() => {
      customBuilderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(id);
  }, [focusCustomBuilderToken]);

  const initialMatrixRes = useMemo<Exclude<ResolutionId, 'custom'>>(() => {
    const found = PRESET_RESOLUTION_GROUPS.find((g) => g.id === settings.resolution);
    return found ? found.id : '2560x1440';
  }, [settings.resolution]);

  const [selectedMatrixRes, setSelectedMatrixRes] =
    useState<Exclude<ResolutionId, 'custom'>>(initialMatrixRes);

  // Full Custom Preset Builder state
  const [customName, setCustomName] = useState('');
  const [customTagline, setCustomTagline] = useState('');
  const [customRes, setCustomRes] = useState<ResolutionId>(settings.resolution);
  const [customWidth, setCustomWidth] = useState<number>(settings.customWidth ?? 2560);
  const [customHeight, setCustomHeight] = useState<number>(settings.customHeight ?? 1080);
  const [customFps, setCustomFps] = useState<number>(settings.fps);
  const [customBitrate, setCustomBitrate] = useState<number>(settings.videoBitrateKbps);
  const [customFormat, setCustomFormat] = useState<RecordingFormatId>(settings.format);
  const [customRateControl, setCustomRateControl] = useState<RateControlMode>(settings.rateControl);
  const [customCq, setCustomCq] = useState<number>(settings.cqLevel);
  const [customDownscale, setCustomDownscale] = useState<DownscaleFilter>(settings.downscaleFilter);
  const [customStoragePreset, setCustomStoragePreset] = useState<StoragePresetId>(
    settings.storagePreset
  );
  const [customHwEncoder, setCustomHwEncoder] = useState<HardwareEncoderTarget>(
    settings.hardwareEncoder
  );
  const [presetError, setPresetError] = useState('');
  const [customAppliedNotice, setCustomAppliedNotice] = useState('');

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

  const activeResolutionSpec = resolveOutputResolution(settings);
  const tierPresets = useMemo(
    () => getPresetsForResolution(selectedMatrixRes),
    [selectedMatrixRes]
  );

  const customPreviewEst = useMemo(
    () =>
      estimateStorageMetrics(
        customBitrate,
        customFormat,
        customStoragePreset,
        availableStorageBytes
      ),
    [availableStorageBytes, customBitrate, customFormat, customStoragePreset]
  );

  const handleRescanHardware = () => {
    setHwSnapshot(probeHostHardware());
  };

  const handleApplyOptimization = (goal: OptimizationGoal) => {
    const rec = computeOptimizationProfile(hwSnapshot, goal);
    onUpdateSettings(rec.settingsPatch);
    setAppliedGoal(goal);
  };

  const handleApplyCustomNow = () => {
    const draft = buildCustomPresetFromInput({
      name: customName.trim() || 'Custom Configuration',
      tagline: customTagline,
      resolution: customRes,
      customWidth,
      customHeight,
      fps: customFps,
      videoBitrateKbps: customBitrate,
      format: customFormat,
      storagePreset: customStoragePreset,
      rateControl: customRateControl,
      cqLevel: customCq,
      downscaleFilter: customDownscale,
      hardwareEncoder: customHwEncoder,
    });
    onUpdateSettings({
      ...draft.settings,
      activePresetId: 'custom',
    });
    const resSpec = getResolutionSpec(customRes, customWidth, customHeight);
    setCustomAppliedNotice(
      `Applied ${resSpec.width}×${resSpec.height} @ ${draft.settings.fps}fps (${((draft.settings.videoBitrateKbps ?? customBitrate) / 1000).toFixed(1)} Mbps)`
    );
  };

  const handleSaveCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) {
      setPresetError('Enter a name for your custom preset.');
      return;
    }
    setPresetError('');
    const created = buildCustomPresetFromInput({
      name: customName,
      tagline: customTagline,
      resolution: customRes,
      customWidth,
      customHeight,
      fps: customFps,
      videoBitrateKbps: customBitrate,
      format: customFormat,
      storagePreset: customStoragePreset,
      rateControl: customRateControl,
      cqLevel: customCq,
      downscaleFilter: customDownscale,
      hardwareEncoder: customHwEncoder,
    });
    onSaveCustomPreset(created);
    onApplyPreset(created);
    setCustomName('');
    setCustomTagline('');
    setCustomAppliedNotice(`Saved & applied "${created.name}"`);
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
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-8 space-y-7">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.06] pb-6">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#FAFAFA]">
              Resolution Presets &amp; Custom Encoder
            </h1>
            <p className="text-sm text-[#A1A1AA] mt-1">
              Pick any output resolution with dedicated Performance, Balanced, and Best Quality tiers — or dial in custom dimensions, FPS, and bitrate.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <div
              data-testid="active-output-summary"
              className="px-3 py-1.5 rounded-lg bg-[#111114] border border-white/[0.08] font-mono text-xs text-[#D4D4D8] tabular-nums"
            >
              Active: <span className="text-[#FAFAFA] font-semibold">{activeResolutionSpec.width}×{activeResolutionSpec.height}</span> · {settings.fps} fps · {(settings.videoBitrateKbps / 1000).toFixed(1)} Mbps
            </div>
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
          aria-label="Preset and optimizer sections"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-white/[0.07] overflow-x-auto no-scrollbar max-w-full"
        >
          {(
            [
              { id: 'presets', label: 'Resolution Presets & Custom' },
              { id: 'optimizer', label: 'Hardware Auto-Optimizer' },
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

        {/* SUBVIEW 1: RESOLUTION x QUALITY TIER MATRIX + CUSTOM BUILDER */}
        {subView === 'presets' && (
          <div className="space-y-8" data-testid="resolution-presets-matrix">
            {/* Resolution Selector Bar */}
            <section className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    1. Choose Target Output Resolution
                  </h2>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Every resolution includes tuned Performance, Balanced, and Best Quality profiles that set the real canvas and encoder output pixels.
                  </p>
                </div>
              </div>

              <div
                role="tablist"
                aria-label="Output resolutions"
                className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2"
              >
                {PRESET_RESOLUTION_GROUPS.map((group) => {
                  const selected = selectedMatrixRes === group.id;
                  const isCurrentOutput = settings.resolution === group.id;
                  return (
                    <button
                      key={group.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      data-testid={`res-group-${group.id}`}
                      onClick={() => setSelectedMatrixRes(group.id)}
                      className={`px-3 py-2.5 rounded-xl border text-left transition-all ${
                        selected
                          ? 'bg-[#18181F] border-white/35 text-[#FAFAFA]'
                          : 'bg-[#111114] border-white/[0.07] text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#FAFAFA]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold">{group.shortLabel}</span>
                        {isCurrentOutput && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" title="Currently active output" />
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-[#71717A] mt-0.5 tabular-nums">
                        {group.dimensionsLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3 Quality Tiers for Selected Resolution */}
            <section aria-label="Quality tier presets" className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {tierPresets.map((preset) => {
                const isActive = settings.activePresetId === preset.id;
                const res = getResolutionSpec(preset.settings.resolution ?? settings.resolution);
                const fmt = getFormatSpec(preset.settings.format ?? settings.format);
                const fps = preset.settings.fps ?? 60;
                const bitrate = preset.settings.videoBitrateKbps ?? 16000;
                const storagePreset = preset.settings.storagePreset ?? 'balanced';
                const rateControl = preset.settings.rateControl ?? 'CQP';
                const cq = preset.settings.cqLevel ?? 18;
                const filter = preset.settings.downscaleFilter ?? 'lanczos';
                const est = estimateStorageMetrics(
                  bitrate,
                  fmt.id,
                  storagePreset,
                  availableStorageBytes
                );

                const tierHeading =
                  preset.qualityTier === 'performance'
                    ? 'Performance'
                    : preset.qualityTier === 'balanced'
                      ? 'Balanced'
                      : 'Best Quality';

                const tierAccent =
                  preset.qualityTier === 'performance'
                    ? 'text-[#38BDF8]'
                    : preset.qualityTier === 'balanced'
                      ? 'text-[#34D399]'
                      : 'text-[#FB7185]';

                return (
                  <article
                    key={preset.id}
                    data-testid={`preset-card-${preset.id}`}
                    className={`rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all ${
                      isActive
                        ? 'bg-[#16161C] border border-white/35 shadow-[0_12px_32px_rgba(0,0,0,0.45)]'
                        : 'kexo-panel hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${tierAccent}`}>
                          {tierHeading}
                        </span>
                        <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
                          {res.width}×{res.height}
                        </span>
                      </div>

                      <div>
                        <h3 className="font-display text-base font-bold text-[#FAFAFA]">
                          {preset.name}
                        </h3>
                        <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">
                          {preset.tagline}
                        </p>
                      </div>

                      <dl className="grid grid-cols-2 gap-2 pt-1 text-xs">
                        <div className="rounded-lg bg-[#0D0D10] border border-white/[0.06] px-2.5 py-2">
                          <dt className="text-[10px] text-[#71717A]">Frame Rate</dt>
                          <dd className="font-mono font-semibold text-[#FAFAFA] tabular-nums mt-0.5">
                            {fps} fps
                          </dd>
                        </div>
                        <div className="rounded-lg bg-[#0D0D10] border border-white/[0.06] px-2.5 py-2">
                          <dt className="text-[10px] text-[#71717A]">Target Bitrate</dt>
                          <dd className="font-mono font-semibold text-[#FAFAFA] tabular-nums mt-0.5">
                            {(bitrate / 1000).toFixed(1)} Mbps
                          </dd>
                        </div>
                        <div className="rounded-lg bg-[#0D0D10] border border-white/[0.06] px-2.5 py-2">
                          <dt className="text-[10px] text-[#71717A]">Codec &amp; Rate</dt>
                          <dd className="font-mono text-[11px] text-[#E4E4E7] mt-0.5 truncate">
                            {fmt.codecLabel.split('/')[0].trim()} · {rateControl === 'CQP' ? `CQ ${cq}` : rateControl}
                          </dd>
                        </div>
                        <div className="rounded-lg bg-[#0D0D10] border border-white/[0.06] px-2.5 py-2">
                          <dt className="text-[10px] text-[#71717A]">Scaling</dt>
                          <dd className="font-mono text-[11px] text-[#E4E4E7] capitalize mt-0.5">
                            {filter}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="pt-3.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                        ~{est.mbPerMinute} MB/m · {est.gbPerHour} GB/h
                      </span>
                      <button
                        type="button"
                        data-testid={`apply-preset-${preset.id}`}
                        onClick={() => onApplyPreset(preset)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-[#FAFAFA] text-[#09090B]'
                            : 'bg-[#1C1C23] hover:bg-[#26262F] border border-white/[0.1] text-[#FAFAFA]'
                        }`}
                      >
                        {isActive ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Active</span>
                          </>
                        ) : (
                          <span>Apply</span>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>

            {/* Full Custom Options & Custom Preset Builder */}
            <section
              ref={customBuilderRef}
              data-testid="custom-preset-builder"
              className="rounded-2xl kexo-panel p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-4">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#FAFAFA]" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                      2. Custom Resolution, FPS &amp; Bitrate Options
                    </h2>
                    <p className="text-xs text-[#A1A1AA] mt-0.5">
                      Configure exact pixel dimensions (including ultrawide 21:9), custom FPS (24–240), bitrate up to 120 Mbps, codec, and rate control.
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs text-[#34D399] tabular-nums shrink-0">
                  Est. ~{customPreviewEst.mbPerMinute} MB/min · {customPreviewEst.gbPerHour} GB/hr
                </span>
              </div>

              <form onSubmit={handleSaveCustomSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label htmlFor="custom-res-select" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Resolution
                    </label>
                    <select
                      id="custom-res-select"
                      data-testid="custom-res-select"
                      value={customRes}
                      onChange={(e) => {
                        const next = e.target.value as ResolutionId;
                        setCustomRes(next);
                        if (next !== 'custom') {
                          const spec = getResolutionSpec(next);
                          setCustomWidth(spec.width);
                          setCustomHeight(spec.height);
                          setCustomBitrate(spec.recommendedBitrateKbps);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      {PRESET_RESOLUTION_GROUPS.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.shortLabel} ({g.dimensionsLabel})
                        </option>
                      ))}
                      <option value="custom">Custom Dimensions (W × H)</option>
                    </select>
                  </div>

                  {customRes === 'custom' && (
                    <>
                      <div>
                        <label htmlFor="custom-width-input" className="block text-xs text-[#A1A1AA] mb-1.5">
                          Width (px)
                        </label>
                        <input
                          id="custom-width-input"
                          data-testid="custom-width-input"
                          type="number"
                          min={320}
                          max={7680}
                          step={2}
                          value={customWidth}
                          onChange={(e) => setCustomWidth(Number(e.target.value) || 1920)}
                          className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                        />
                      </div>
                      <div>
                        <label htmlFor="custom-height-input" className="block text-xs text-[#A1A1AA] mb-1.5">
                          Height (px)
                        </label>
                        <input
                          id="custom-height-input"
                          data-testid="custom-height-input"
                          type="number"
                          min={320}
                          max={7680}
                          step={2}
                          value={customHeight}
                          onChange={(e) => setCustomHeight(Number(e.target.value) || 1080)}
                          className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label htmlFor="custom-fps-input" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Custom FPS (24–240)
                    </label>
                    <input
                      id="custom-fps-input"
                      data-testid="custom-fps-input"
                      type="number"
                      min={24}
                      max={240}
                      value={customFps}
                      onChange={(e) => setCustomFps(Number(e.target.value) || 60)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    />
                  </div>

                  <div>
                    <label htmlFor="custom-bitrate-input" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Bitrate (kbps · 2,000–120,000)
                    </label>
                    <input
                      id="custom-bitrate-input"
                      data-testid="custom-bitrate-input"
                      type="number"
                      min={2000}
                      max={120000}
                      step={500}
                      value={customBitrate}
                      onChange={(e) => setCustomBitrate(Number(e.target.value) || 16000)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    />
                  </div>

                  <div>
                    <label htmlFor="custom-format-select" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Format &amp; Codec
                    </label>
                    <select
                      id="custom-format-select"
                      value={customFormat}
                      onChange={(e) => setCustomFormat(e.target.value as RecordingFormatId)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      {RECORDING_FORMATS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.codecLabel} (.{f.extension})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="custom-rc-select" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Rate Control
                    </label>
                    <select
                      id="custom-rc-select"
                      value={customRateControl}
                      onChange={(e) => setCustomRateControl(e.target.value as RateControlMode)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      <option value="CQP">CQP (Constant Quality)</option>
                      <option value="CBR">CBR (Constant Bitrate / Stream)</option>
                      <option value="VBR">VBR (Variable Bitrate)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="custom-cq-input" className="block text-xs text-[#A1A1AA] mb-1.5">
                      CQ Level (14 best – 28 light)
                    </label>
                    <input
                      id="custom-cq-input"
                      type="number"
                      min={14}
                      max={28}
                      disabled={customRateControl !== 'CQP'}
                      value={customCq}
                      onChange={(e) => setCustomCq(Number(e.target.value) || 18)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] disabled:opacity-40 focus:outline-none focus:border-white/30"
                    />
                  </div>

                  <div>
                    <label htmlFor="custom-downscale-select" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Downscale Filter
                    </label>
                    <select
                      id="custom-downscale-select"
                      value={customDownscale}
                      onChange={(e) => setCustomDownscale(e.target.value as DownscaleFilter)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      <option value="lanczos">Lanczos (36-sample sharp)</option>
                      <option value="bicubic">Bicubic (Balanced)</option>
                      <option value="bilinear">Bilinear (Fastest)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="custom-hw-select" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Hardware Encoder
                    </label>
                    <select
                      id="custom-hw-select"
                      value={customHwEncoder}
                      onChange={(e) => setCustomHwEncoder(e.target.value as HardwareEncoderTarget)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      <option value="auto">Auto-Detect GPU</option>
                      <option value="nvenc">NVIDIA NVENC</option>
                      <option value="amf">AMD AMF / VCN</option>
                      <option value="quicksync">Intel QuickSync (QSV)</option>
                      <option value="videotoolbox">Apple VideoToolbox</option>
                      <option value="vaapi">Linux VA-API</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="custom-storage-select" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Storage Profile
                    </label>
                    <select
                      id="custom-storage-select"
                      value={customStoragePreset}
                      onChange={(e) => setCustomStoragePreset(e.target.value as StoragePresetId)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      <option value="ultra-efficiency">Ultra Efficiency</option>
                      <option value="balanced">Balanced</option>
                      <option value="archive-quality">Archive Max Quality</option>
                    </select>
                  </div>
                </div>

                {/* Save Name + Apply / Save Actions */}
                <div className="pt-4 border-t border-white/[0.06] grid grid-cols-1 md:grid-cols-[1fr_1fr_auto_auto] gap-3 items-end">
                  <div>
                    <label htmlFor="custom-preset-name" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Preset Name (to save)
                    </label>
                    <input
                      id="custom-preset-name"
                      data-testid="custom-preset-name-input"
                      type="text"
                      value={customName}
                      onChange={(e) => {
                        setCustomName(e.target.value);
                        if (presetError) setPresetError('');
                      }}
                      placeholder="e.g. Ultrawide 2560×1080 120fps"
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                    />
                  </div>

                  <div>
                    <label htmlFor="custom-preset-note" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Notes (Optional)
                    </label>
                    <input
                      id="custom-preset-note"
                      type="text"
                      value={customTagline}
                      onChange={(e) => setCustomTagline(e.target.value)}
                      placeholder="Short note for this profile..."
                      className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                    />
                  </div>

                  <button
                    type="button"
                    data-testid="apply-custom-now-btn"
                    onClick={handleApplyCustomNow}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1A1A22] hover:bg-[#24242E] border border-white/[0.12] text-xs font-semibold text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 h-[36px]"
                  >
                    <span>Apply Now</span>
                  </button>

                  <button
                    type="submit"
                    data-testid="save-custom-preset-btn"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0 h-[36px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save &amp; Apply</span>
                  </button>
                </div>

                {presetError && <p className="text-xs text-[#FB7185]">{presetError}</p>}
                {customAppliedNotice && (
                  <p className="text-xs text-[#34D399]" role="status">
                    {customAppliedNotice}
                  </p>
                )}
              </form>
            </section>

            {/* Saved Custom Presets */}
            {customPresets.length > 0 && (
              <section className="space-y-3" data-testid="saved-custom-presets">
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  Your Saved Custom Presets ({customPresets.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {customPresets.map((preset) => {
                    const isActive = settings.activePresetId === preset.id;
                    const res = getResolutionSpec(
                      preset.settings.resolution ?? settings.resolution,
                      preset.settings.customWidth,
                      preset.settings.customHeight
                    );
                    const fmt = getFormatSpec(preset.settings.format ?? settings.format);
                    const fps = preset.settings.fps ?? 60;
                    const bitrate = preset.settings.videoBitrateKbps ?? 16000;
                    return (
                      <article
                        key={preset.id}
                        className={`rounded-2xl p-4 flex flex-col justify-between gap-3 ${
                          isActive
                            ? 'bg-[#16161C] border border-white/35'
                            : 'kexo-panel hover:border-white/[0.16]'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-display text-sm font-semibold text-[#FAFAFA]">
                              {preset.name}
                            </h3>
                            <button
                              type="button"
                              onClick={() => onDeleteCustomPreset(preset.id)}
                              aria-label={`Delete preset ${preset.name}`}
                              className="p-1 rounded-lg text-[#71717A] hover:text-[#FB7185] hover:bg-white/[0.06] shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-xs text-[#A1A1AA]">{preset.tagline}</p>
                          <div className="font-mono text-[11px] text-[#D4D4D8] tabular-nums pt-0.5">
                            {res.width}×{res.height} · {fps} fps · {(bitrate / 1000).toFixed(1)} Mbps · {fmt.codecLabel.split('/')[0].trim()}
                          </div>
                        </div>
                        <div className="pt-2.5 border-t border-white/[0.06] flex justify-end">
                          <button
                            type="button"
                            onClick={() => onApplyPreset(preset)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                              isActive
                                ? 'bg-[#FAFAFA] text-[#09090B]'
                                : 'bg-[#1C1C23] hover:bg-[#26262F] border border-white/[0.08] text-[#FAFAFA]'
                            }`}
                          >
                            {isActive ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Active</span>
                              </>
                            ) : (
                              <span>Apply</span>
                            )}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* SUBVIEW 2: HARDWARE & GAMEPLAY OPTIMIZER */}
        {subView === 'optimizer' && (
          <div className="space-y-6" data-testid="hardware-optimizer-panel">
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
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
                    <div className="mt-1 font-mono text-lg font-semibold text-[#FAFAFA] tabular-nums">
                      {hwSnapshot.readinessScore}
                      <span className="text-xs text-[#71717A]">/100</span>
                    </div>
                    <div className="text-[11px] text-[#34D399] mt-0.5">{tierLabel}</div>
                  </div>

                  <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                    <div className="text-[11px] text-[#71717A]">CPU / Memory</div>
                    <div className="mt-1 font-mono text-base font-semibold text-[#FAFAFA] tabular-nums">
                      {hwSnapshot.cpuThreads}T · {hwSnapshot.memoryGb} GB
                    </div>
                    <div className="text-[11px] text-[#A1A1AA] mt-0.5 tabular-nums">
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
                      <div className="mt-1 font-mono text-base font-semibold text-[#FAFAFA] tabular-nums">
                        {perfBudget.estimatedCpuPct}%
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                      <div className="text-[11px] text-[#71717A]">Est. GPU</div>
                      <div className="mt-1 font-mono text-base font-semibold text-[#FAFAFA] tabular-nums">
                        {perfBudget.estimatedGpuPct}%
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3">
                      <div className="text-[11px] text-[#71717A]">Frame Time</div>
                      <div className="mt-1 font-mono text-base font-semibold text-[#FAFAFA] tabular-nums">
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
                  Automated triggers that switch scenes, toggle the HUD, or mark chapters automatically during gameplay recording.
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
