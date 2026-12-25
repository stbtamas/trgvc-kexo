import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cpu,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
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
  HostHardwareSnapshot,
  probeHostHardware,
} from '../utils/hardwareOptimizer';
import {
  buildCustomPresetFromInput,
  PRESET_RESOLUTION_GROUPS,
} from '../utils/presetsAndDesktop';
import { buildHardwareSmartPresets } from '../utils/smartPresets';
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
  onOpenAutoConfig?: () => void;
  onGoToStudio: () => void;
}

type SimplifiedSubTab = 'smart' | 'custom' | 'macros';

function mapInitialTab(tab?: 'presets' | 'optimizer' | 'macros'): SimplifiedSubTab {
  if (tab === 'macros') return 'macros';
  return 'smart';
}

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
  onOpenAutoConfig,
  onGoToStudio,
}: PresetsViewProps) {
  const [activeTab, setActiveTab] = useState<SimplifiedSubTab>(() =>
    mapInitialTab(initialSubTab)
  );
  const [hwSnapshot, setHwSnapshot] = useState<HostHardwareSnapshot>(() => probeHostHardware());
  const [desktopProbe, setDesktopProbe] = useState<{
    isNativeDesktop: boolean;
    ffmpegAvailable: boolean;
    gpuEncoders: string[];
    monitorWidth: number | null;
    monitorRefreshHz: number | null;
  }>({
    isNativeDesktop: Boolean(typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop),
    ffmpegAvailable: false,
    gpuEncoders: [],
    monitorWidth: null,
    monitorRefreshHz: null,
  });
  const [showAdvancedCustom, setShowAdvancedCustom] = useState(false);
  const customBuilderRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api?.isNativeDesktop) return;
    let cancelled = false;
    void Promise.all([
      api.checkRtmpEngine ? api.checkRtmpEngine().catch(() => null) : Promise.resolve(null),
      api.listMonitors ? api.listMonitors().catch(() => null) : Promise.resolve(null),
    ]).then(([rtmp, monRes]) => {
      if (cancelled) return;
      const primary =
        monRes?.ok && Array.isArray(monRes.monitors)
          ? monRes.monitors.find((m) => m.isPrimary) || monRes.monitors[0] || null
          : null;
      setDesktopProbe({
        isNativeDesktop: true,
        ffmpegAvailable: Boolean(rtmp?.available),
        gpuEncoders: Array.isArray(rtmp?.encoders) ? rtmp.encoders : [],
        monitorWidth: primary?.width ?? null,
        monitorRefreshHz: primary?.refreshRate ?? null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (initialSubTab) {
      setActiveTab(mapInitialTab(initialSubTab));
    }
  }, [initialSubTab]);

  useEffect(() => {
    if (!focusCustomBuilderToken) return;
    setActiveTab('custom');
    const id = window.setTimeout(() => {
      customBuilderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(id);
  }, [focusCustomBuilderToken]);

  // Custom Preset Builder state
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

  const smartPresets = useMemo(
    () =>
      buildHardwareSmartPresets({
        hw: hwSnapshot,
        isNativeDesktop: desktopProbe.isNativeDesktop,
        ffmpegAvailable: desktopProbe.ffmpegAvailable,
        gpuEncoders: desktopProbe.gpuEncoders,
        ssdWriteMBps: null,
        monitorWidth: desktopProbe.monitorWidth,
        monitorRefreshHz: desktopProbe.monitorRefreshHz,
      }),
    [desktopProbe, hwSnapshot]
  );

  const activeResolutionSpec = resolveOutputResolution(settings);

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
      `Applied ${resSpec.width}×${resSpec.height} · ${draft.settings.fps} FPS · ${((draft.settings.videoBitrateKbps ?? customBitrate) / 1000).toFixed(1)} Mbps`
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
    setCustomAppliedNotice(`Saved and applied "${created.name}"`);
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

  const detectedEngineText = desktopProbe.ffmpegAvailable
    ? `Native GPU Engine (${desktopProbe.gpuEncoders[0] || hwSnapshot.encoderLabel})`
    : `${hwSnapshot.encoderLabel} · Direct Game Capture`;

  return (
    <main className="flex-1 overflow-y-auto bg-[#09090B]">
      <div className="max-w-5xl mx-auto px-5 md:px-8 py-8 space-y-6">
        {/* Clean Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#FAFAFA]">
              Recording Presets
            </h1>
            <p className="text-sm text-[#A1A1AA] mt-1">
              Built automatically for your graphics card and CPU. Pick one click — or customize everything yourself.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <div
              data-testid="active-output-summary"
              className="px-3 py-1.5 rounded-lg bg-[#111114] border border-white/[0.08] font-mono text-xs text-[#D4D4D8] tabular-nums"
            >
              <span className="text-[#FAFAFA] font-semibold">
                {activeResolutionSpec.width}×{activeResolutionSpec.height}
              </span>{' '}
              · {settings.fps} FPS · {(settings.videoBitrateKbps / 1000).toFixed(1)} Mbps
            </div>
            {onOpenAutoConfig && (
              <button
                type="button"
                data-testid="presets-open-autoconfig-btn"
                onClick={onOpenAutoConfig}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-sky-500/15 border border-sky-500/35 text-sky-300 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Auto-Config PC</span>
              </button>
            )}
            <button
              type="button"
              onClick={onGoToStudio}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#16161B] border border-white/[0.08] text-[#FAFAFA] hover:bg-[#1E1E24] transition-colors whitespace-nowrap shrink-0"
            >
              Open Studio
            </button>
          </div>
        </div>

        {/* Simple 3-Tab Switcher */}
        <div
          role="tablist"
          aria-label="Preset sections"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-white/[0.07]"
        >
          {(
            [
              { id: 'smart', label: 'Recommended for Your PC' },
              { id: 'custom', label: 'Custom' },
              { id: 'macros', label: 'Automation' },
            ] as { id: SimplifiedSubTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              data-testid={`presets-tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: HARDWARE-SPECIFIC SMART PRESETS (SIMPLE, 4 CLEAR CARDS) */}
        {activeTab === 'smart' && (
          <div className="space-y-6" data-testid="presets-smart-view">
            {/* Compact Detected PC Strip */}
            <section className="rounded-xl border border-white/[0.08] bg-[#111116] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                  <Cpu className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#FAFAFA] truncate">
                    Detected Hardware · {detectedEngineText}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-[#A1A1AA]">
                    <span className="truncate max-w-[260px]" title={hwSnapshot.gpuRenderer}>
                      {hwSnapshot.gpuRenderer}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{hwSnapshot.cpuThreads} CPU threads</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {hwSnapshot.screenWidth}×{hwSnapshot.screenHeight} display
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRescanHardware}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Rescan PC</span>
              </button>
            </section>

            {/* 4 Clean Hardware-Specific Preset Cards */}
            <section
              aria-label="Hardware-tuned presets"
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              {smartPresets.map((preset) => {
                const isActive = settings.activePresetId === preset.id;
                return (
                  <article
                    key={preset.id}
                    data-testid={`smart-preset-card-${preset.id}`}
                    className={`rounded-2xl p-5 flex flex-col justify-between gap-4 border transition-colors ${
                      isActive
                        ? 'bg-[#151822] border-emerald-500/50'
                        : preset.recommended
                          ? 'bg-[#12141C] border-sky-500/35 hover:border-sky-400/55'
                          : 'bg-[#111116] border-white/[0.08] hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-medium ${
                            preset.recommended
                              ? 'text-sky-400'
                              : isActive
                                ? 'text-emerald-400'
                                : 'text-[#A1A1AA]'
                          }`}
                        >
                          {preset.badge}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                          {preset.fpsImpactLabel}
                        </span>
                      </div>

                      <div>
                        <h2 className="font-display text-base font-bold text-[#FAFAFA]">
                          {preset.name}
                        </h2>
                        <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                          {preset.summary}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-xs font-mono tabular-nums text-[#E4E4E7]">
                        <span className="font-semibold text-white">{preset.resolutionLabel}</span>
                        <span className="text-[#52525B]" aria-hidden="true">·</span>
                        <span className="font-semibold text-white">{preset.fps} FPS</span>
                        <span className="text-[#52525B]" aria-hidden="true">·</span>
                        <span>{preset.codecShortLabel}</span>
                        <span className="text-[#52525B]" aria-hidden="true">·</span>
                        <span className="text-[#A1A1AA]">~{preset.estimatedGbPerHour} GB/hr</span>
                      </div>
                    </div>

                    <div className="pt-3.5 border-t border-white/[0.06] flex items-center justify-between gap-3">
                      <span className="text-[11px] text-[#71717A] truncate">
                        Best for: {preset.bestFor}
                      </span>
                      <button
                        type="button"
                        data-testid={`apply-smart-preset-${preset.id}`}
                        onClick={() => onApplyPreset(preset.recordingPreset)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-emerald-500 text-zinc-950'
                            : preset.recommended
                              ? 'bg-[#FAFAFA] text-[#09090B] hover:bg-white'
                              : 'bg-white/[0.08] text-[#FAFAFA] hover:bg-white/[0.14]'
                        }`}
                      >
                        {isActive ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Active</span>
                          </>
                        ) : (
                          <span>Use Preset</span>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>

            {/* Clean escape hatch to Custom */}
            <div className="rounded-xl border border-white/[0.07] bg-[#101014] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#A1A1AA]">
                Want to manually set your own resolution, custom FPS (up to 240), bitrate, or codec?
              </div>
              <button
                type="button"
                data-testid="goto-custom-preset-btn"
                onClick={() => setActiveTab('custom')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Custom Settings</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: CUSTOM PRESET BUILDER & SAVED CUSTOM PRESETS */}
        {activeTab === 'custom' && (
          <div className="space-y-6" data-testid="presets-custom-view">
            <section
              ref={customBuilderRef}
              data-testid="custom-preset-builder"
              className="rounded-2xl border border-white/[0.08] bg-[#111116] p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-4">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Custom Recording Settings
                  </h2>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Dial in exact resolution, frame rate, and quality — or save reusable presets for later.
                  </p>
                </div>
                <span className="font-mono text-xs text-emerald-400 tabular-nums shrink-0">
                  Est. ~{customPreviewEst.mbPerMinute} MB/min · {customPreviewEst.gbPerHour} GB/hr
                </span>
              </div>

              <form onSubmit={handleSaveCustomSubmit} className="space-y-5">
                {/* Core 4 everyday custom controls */}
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
                      className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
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
                          className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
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
                          className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label htmlFor="custom-fps-input" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Frame Rate (FPS)
                    </label>
                    <input
                      id="custom-fps-input"
                      data-testid="custom-fps-input"
                      type="number"
                      min={24}
                      max={240}
                      value={customFps}
                      onChange={(e) => setCustomFps(Number(e.target.value) || 60)}
                      className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
                    />
                  </div>

                  <div>
                    <label htmlFor="custom-bitrate-input" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Video Bitrate (kbps)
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
                      className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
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
                      className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
                    >
                      {RECORDING_FORMATS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.codecLabel} (.{f.extension})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Collapsible Advanced Encoder Options */}
                <div className="pt-2">
                  <button
                    type="button"
                    data-testid="toggle-advanced-custom-btn"
                    onClick={() => setShowAdvancedCustom((v) => !v)}
                    className="text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors"
                  >
                    {showAdvancedCustom
                      ? 'Hide advanced encoder options'
                      : 'Show advanced encoder options (Rate Control, CQP, GPU Encoder, Scaling)'}
                  </button>

                  {showAdvancedCustom && (
                    <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 pt-3.5 border-t border-white/[0.06]">
                      <div>
                        <label htmlFor="custom-rc-select" className="block text-xs text-[#A1A1AA] mb-1.5">
                          Rate Control
                        </label>
                        <select
                          id="custom-rc-select"
                          value={customRateControl}
                          onChange={(e) => setCustomRateControl(e.target.value as RateControlMode)}
                          className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
                        >
                          <option value="CQP">CQP (Constant Quality)</option>
                          <option value="CBR">CBR (Constant Bitrate)</option>
                          <option value="VBR">VBR (Variable Bitrate)</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="custom-cq-input" className="block text-xs text-[#A1A1AA] mb-1.5">
                          CQ Level (14–28)
                        </label>
                        <input
                          id="custom-cq-input"
                          type="number"
                          min={14}
                          max={28}
                          disabled={customRateControl !== 'CQP'}
                          value={customCq}
                          onChange={(e) => setCustomCq(Number(e.target.value) || 18)}
                          className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA] disabled:opacity-40"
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
                          className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA]"
                        >
                          <option value="lanczos">Lanczos (Sharpest)</option>
                          <option value="bicubic">Bicubic (Balanced)</option>
                          <option value="bilinear">Bilinear (Fastest)</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="custom-hw-select" className="block text-xs text-[#A1A1AA] mb-1.5">
                          GPU Encoder
                        </label>
                        <select
                          id="custom-hw-select"
                          value={customHwEncoder}
                          onChange={(e) => setCustomHwEncoder(e.target.value as HardwareEncoderTarget)}
                          className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA]"
                        >
                          <option value="auto">Auto-Detect GPU</option>
                          <option value="nvenc">NVIDIA NVENC</option>
                          <option value="amf">AMD AMF</option>
                          <option value="quicksync">Intel QuickSync</option>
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
                          className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA]"
                        >
                          <option value="ultra-efficiency">Small Files</option>
                          <option value="balanced">Balanced</option>
                          <option value="archive-quality">Archive Master</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                {/* Save & Apply Actions */}
                <div className="pt-4 border-t border-white/[0.06] grid grid-cols-1 md:grid-cols-[1fr_1fr_auto_auto] gap-3 items-end">
                  <div>
                    <label htmlFor="custom-preset-name" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Preset Name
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
                      placeholder="e.g. Ultrawide 120 FPS"
                      className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA] placeholder-[#52525B]"
                    />
                  </div>

                  <div>
                    <label htmlFor="custom-preset-note" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Note (Optional)
                    </label>
                    <input
                      id="custom-preset-note"
                      type="text"
                      value={customTagline}
                      onChange={(e) => setCustomTagline(e.target.value)}
                      placeholder="Short reminder..."
                      className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA] placeholder-[#52525B]"
                    />
                  </div>

                  <button
                    type="button"
                    data-testid="apply-custom-now-btn"
                    onClick={handleApplyCustomNow}
                    className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-semibold text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 h-[36px]"
                  >
                    Apply Now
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

                {presetError && <p className="text-xs text-rose-400">{presetError}</p>}
                {customAppliedNotice && (
                  <p className="text-xs text-emerald-400" role="status">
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
                        className={`rounded-2xl p-4 flex flex-col justify-between gap-3 border ${
                          isActive
                            ? 'bg-[#151822] border-emerald-500/50'
                            : 'bg-[#111116] border-white/[0.08]'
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
                              className="p-1 rounded-lg text-[#71717A] hover:text-rose-400 hover:bg-white/[0.06] shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {preset.tagline && (
                            <p className="text-xs text-[#A1A1AA]">{preset.tagline}</p>
                          )}
                          <div className="font-mono text-[11px] text-[#D4D4D8] tabular-nums pt-0.5">
                            {res.width}×{res.height} · {fps} FPS · {(bitrate / 1000).toFixed(1)} Mbps ·{' '}
                            {fmt.codecLabel.split('/')[0].trim()}
                          </div>
                        </div>
                        <div className="pt-2.5 border-t border-white/[0.06] flex justify-end">
                          <button
                            type="button"
                            onClick={() => onApplyPreset(preset)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                              isActive
                                ? 'bg-emerald-500 text-zinc-950'
                                : 'bg-white/[0.08] hover:bg-white/[0.14] text-[#FAFAFA]'
                            }`}
                          >
                            {isActive ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Active</span>
                              </>
                            ) : (
                              <span>Use Preset</span>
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

        {/* TAB 3: AUTOMATION MACROS */}
        {activeTab === 'macros' && (
          <div className="space-y-6" data-testid="presets-macros-view">
            <section className="rounded-2xl border border-white/[0.08] bg-[#111116] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Automatic Triggers
                  </h2>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Automatically switch scenes, show your game HUD, or drop highlights when you start playing.
                  </p>
                </div>
              </div>

              <form
                onSubmit={handleAddMacroSubmit}
                className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2"
              >
                <div>
                  <label htmlFor="macro-trigger" className="block text-xs text-[#A1A1AA] mb-1.5">
                    When
                  </label>
                  <select
                    id="macro-trigger"
                    value={macroTrigger}
                    onChange={(e) => setMacroTrigger(e.target.value as AutomationMacro['trigger'])}
                    className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA]"
                  >
                    <option value="on-record-start">Recording Starts</option>
                    <option value="on-record-stop">Recording Stops</option>
                    <option value="on-game-detected">Game Launches</option>
                    <option value="on-mic-mute">Microphone Muted</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="macro-action" className="block text-xs text-[#A1A1AA] mb-1.5">
                    Do This
                  </label>
                  <select
                    id="macro-action"
                    value={macroAction}
                    onChange={(e) => setMacroAction(e.target.value as AutomationMacro['action'])}
                    className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA]"
                  >
                    <option value="enable-replay">Enable Replay Buffer</option>
                    <option value="switch-scene">Switch Studio Scene</option>
                    <option value="show-hud">Show In-Game HUD</option>
                    <option value="mark-chapter">Add Highlight Marker</option>
                  </select>
                </div>

                {macroAction === 'switch-scene' ? (
                  <div>
                    <label htmlFor="macro-scene" className="block text-xs text-[#A1A1AA] mb-1.5">
                      Scene
                    </label>
                    <select
                      id="macro-scene"
                      value={macroSceneId}
                      onChange={(e) => setMacroSceneId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA]"
                    >
                      {scenes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="hidden md:block" />
                )}

                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] h-[36px] whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Trigger</span>
                  </button>
                </div>
              </form>

              <div className="divide-y divide-white/[0.06] pt-2">
                {macros.map((m) => (
                  <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[#E4E4E7]">{m.name}</span>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <ToggleSwitch
                        checked={m.enabled}
                        onChange={() => onToggleMacro(m.id)}
                        ariaLabel={`Toggle ${m.name}`}
                      />
                      <button
                        type="button"
                        onClick={() => onDeleteMacro(m.id)}
                        aria-label={`Delete trigger ${m.name}`}
                        className="p-1.5 rounded-lg text-[#71717A] hover:text-rose-400 hover:bg-white/[0.06]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
