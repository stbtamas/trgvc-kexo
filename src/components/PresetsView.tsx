import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Cpu,
  Gauge,
  Plus,
  ShieldCheck,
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
  HostHardwareSnapshot,
  probeHostHardware,
} from '../utils/hardwareOptimizer';
import {
  buildCustomPresetFromInput,
  PRESET_RESOLUTION_GROUPS,
} from '../utils/presetsAndDesktop';
import {
  buildHardwareSmartPresets,
  computeRemainingRecordingTimeLabel,
  recommendPresetFromPcTest,
  resolveActiveSimplePresetId,
} from '../utils/smartPresets';
import { analyze16x9Compliance } from '../utils/widescreen16x9';
import { translatePresetToPlainEnglish } from '../utils/creatorAutopilot';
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

async function runQuickOpfsWriteTestMBps(): Promise<number | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    const probeName = `.kexo-pctest-${Date.now()}.tmp`;
    const handle = await root.getFileHandle(probeName, { create: true });
    const writable = await handle.createWritable();
    const bytes = new Uint8Array(4 * 1024 * 1024);
    for (let i = 0; i < bytes.length; i += 4096) {
      bytes[i] = (i >> 12) & 0xff;
    }
    const start = performance.now();
    await writable.write(bytes);
    await writable.close();
    const elapsedMs = Math.max(1, performance.now() - start);
    await root.removeEntry(probeName).catch(() => {});
    return Number(((bytes.byteLength / (1024 * 1024)) / (elapsedMs / 1000)).toFixed(0));
  } catch {
    return null;
  }
}

const SIMPLE_RES_CHOICES: Array<{ id: ResolutionId; label: string }> = [
  { id: '1280x720', label: '720p HD · 16:9' },
  { id: '1920x1080', label: '1080p Full HD · 16:9' },
  { id: '2560x1440', label: '1440p 2K · 16:9' },
  { id: '3840x2160', label: '4K UHD · 16:9' },
];

const SIMPLE_FPS_CHOICES = [
  { fps: 30, label: '30 FPS' },
  { fps: 60, label: '60 FPS' },
  { fps: 120, label: '120 FPS' },
] as const;

const BITRATE_QUICK_STEPS = [
  { kbps: 10000, label: '10 Mbps' },
  { kbps: 20000, label: '20 Mbps' },
  { kbps: 36000, label: '36 Mbps' },
  { kbps: 52000, label: '52 Mbps' },
] as const;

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

  const [ssdWriteMBps, setSsdWriteMBps] = useState<number | null>(null);
  const [testingPc, setTestingPc] = useState(false);
  const [hasRunPcTest, setHasRunPcTest] = useState(false);
  const [pcTestNotice, setPcTestNotice] = useState<string>('');

  const activeSimpleId = resolveActiveSimplePresetId(settings.activePresetId);
  const [customExpanded, setCustomExpanded] = useState<boolean>(
    () => activeSimpleId === 'custom' || Boolean(focusCustomBuilderToken)
  );
  const [showAdvancedCustom, setShowAdvancedCustom] = useState(false);
  const [showAutomation, setShowAutomation] = useState<boolean>(initialSubTab === 'macros');

  const customBuilderRef = useRef<HTMLElement | null>(null);
  const automationRef = useRef<HTMLElement | null>(null);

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
    if (initialSubTab === 'macros') {
      setShowAutomation(true);
      const id = window.setTimeout(() => {
        automationRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [initialSubTab]);

  // Custom Preset Builder state (kept synced when user applies a preset so Custom starts from current/recommended baseline)
  const [customName, setCustomName] = useState('');
  const [customTagline, setCustomTagline] = useState('');
  const [customRes, setCustomRes] = useState<ResolutionId>(settings.resolution);
  const [customWidth, setCustomWidth] = useState<number>(settings.customWidth ?? 2560);
  const [customHeight, setCustomHeight] = useState<number>(settings.customHeight ?? 1440);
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
  const [customNvencProfile, setCustomNvencProfile] = useState<
    NonNullable<StudioSettings['nvencProfile']>
  >(settings.nvencProfile ?? 'balanced');
  const [presetError, setPresetError] = useState('');
  const [customAppliedNotice, setCustomAppliedNotice] = useState('');

  const syncCustomDraftFromSettings = useCallback((src: Partial<StudioSettings>) => {
    if (src.resolution) setCustomRes(src.resolution);
    if (src.customWidth) setCustomWidth(src.customWidth);
    if (src.customHeight) setCustomHeight(src.customHeight);
    if (typeof src.fps === 'number') setCustomFps(src.fps);
    if (typeof src.videoBitrateKbps === 'number') setCustomBitrate(src.videoBitrateKbps);
    if (src.format) setCustomFormat(src.format);
    if (src.rateControl) setCustomRateControl(src.rateControl);
    if (typeof src.cqLevel === 'number') setCustomCq(src.cqLevel);
    if (src.downscaleFilter) setCustomDownscale(src.downscaleFilter);
    if (src.storagePreset) setCustomStoragePreset(src.storagePreset);
    if (src.hardwareEncoder) setCustomHwEncoder(src.hardwareEncoder);
    if (src.nvencProfile) setCustomNvencProfile(src.nvencProfile);
  }, []);

  useEffect(() => {
    if (!focusCustomBuilderToken) return;
    setCustomExpanded(true);
    const id = window.setTimeout(() => {
      customBuilderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(id);
  }, [focusCustomBuilderToken]);

  const [macroTrigger, setMacroTrigger] = useState<AutomationMacro['trigger']>('on-record-start');
  const [macroAction, setMacroAction] = useState<AutomationMacro['action']>('enable-replay');
  const [macroSceneId, setMacroSceneId] = useState<string>(scenes[0]?.id ?? '');

  const hwContext = useMemo(
    () => ({
      hw: hwSnapshot,
      isNativeDesktop: desktopProbe.isNativeDesktop,
      ffmpegAvailable: desktopProbe.ffmpegAvailable,
      gpuEncoders: desktopProbe.gpuEncoders,
      ssdWriteMBps,
      monitorWidth: desktopProbe.monitorWidth,
      monitorRefreshHz: desktopProbe.monitorRefreshHz,
    }),
    [desktopProbe, hwSnapshot, ssdWriteMBps]
  );

  const smartPresets = useMemo(() => buildHardwareSmartPresets(hwContext), [hwContext]);
  const pcTestRec = useMemo(() => recommendPresetFromPcTest(hwContext), [hwContext]);
  const recommendedPreset = useMemo(
    () => smartPresets.find((p) => p.id === pcTestRec.recommendedId) || smartPresets[1],
    [pcTestRec.recommendedId, smartPresets]
  );

  const activeResolutionSpec = resolveOutputResolution(settings);
  const active16x9Info = useMemo(
    () => analyze16x9Compliance(activeResolutionSpec.width, activeResolutionSpec.height),
    [activeResolutionSpec.height, activeResolutionSpec.width]
  );
  const activeStorageEst = useMemo(
    () =>
      estimateStorageMetrics(
        settings.videoBitrateKbps,
        settings.format,
        settings.storagePreset,
        availableStorageBytes
      ),
    [availableStorageBytes, settings.format, settings.storagePreset, settings.videoBitrateKbps]
  );
  const activeRemainingTimeLabel = useMemo(
    () => computeRemainingRecordingTimeLabel(availableStorageBytes, activeStorageEst.mbPerMinute),
    [availableStorageBytes, activeStorageEst.mbPerMinute]
  );

  const activePlainSummary = useMemo(
    () =>
      translatePresetToPlainEnglish({
        activePresetId: settings.activePresetId,
        resolutionShort: `${activeResolutionSpec.height}p`,
        aspectRatioLabel: active16x9Info.ratioLabel,
        fps: settings.fps,
        remainingTimeLabel: activeRemainingTimeLabel,
        autoProtectEnabled: settings.autoProtectFps !== false,
      }),
    [
      active16x9Info.ratioLabel,
      activeRemainingTimeLabel,
      activeResolutionSpec.height,
      settings.activePresetId,
      settings.autoProtectFps,
      settings.fps,
    ]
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

  const handleRunPcTest = async () => {
    setTestingPc(true);
    setPcTestNotice('');
    try {
      const freshHw = probeHostHardware();
      let measuredSsd: number | null = null;
      const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;

      if (api?.isNativeDesktop) {
        const [hwTel, rtmp, monRes, bench] = await Promise.all([
          api.getHardwareTelemetry ? api.getHardwareTelemetry().catch(() => null) : Promise.resolve(null),
          api.checkRtmpEngine ? api.checkRtmpEngine().catch(() => null) : Promise.resolve(null),
          api.listMonitors ? api.listMonitors().catch(() => null) : Promise.resolve(null),
          api.benchmarkSsd
            ? api.benchmarkSsd(settings.recordingFolderPath || undefined).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (hwTel?.ok && hwTel.gpuName?.trim()) {
          freshHw.gpuRenderer = hwTel.gpuName.trim();
        }
        if (hwTel?.ok && typeof hwTel.ramTotalGb === 'number' && hwTel.ramTotalGb > 0) {
          freshHw.memoryGb = Math.round(hwTel.ramTotalGb);
        }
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
        if (bench?.ok && typeof bench.writeMBps === 'number') {
          measuredSsd = Math.round(bench.writeMBps);
        }
      } else {
        measuredSsd = await runQuickOpfsWriteTestMBps();
      }

      setHwSnapshot(freshHw);
      setSsdWriteMBps(measuredSsd);
      setHasRunPcTest(true);
    } finally {
      setTestingPc(false);
    }
  };

  const handleSelectSimpleTier = (preset: RecordingPreset) => {
    onApplyPreset(preset);
    syncCustomDraftFromSettings(preset.settings);
    setCustomExpanded(false);
    setCustomAppliedNotice('');
  };

  const handleApplyRecommendedFromTest = () => {
    onApplyPreset(recommendedPreset.recordingPreset);
    syncCustomDraftFromSettings(recommendedPreset.recordingPreset.settings);
    setCustomExpanded(false);
    setPcTestNotice(
      `Applied ${recommendedPreset.name} (${recommendedPreset.resolutionLabel} · ${recommendedPreset.fps} FPS)`
    );
  };

  const handleSelectCustomCard = (seedFromRecommended = false) => {
    const seed = seedFromRecommended ? recommendedPreset.recordingPreset.settings : settings;
    syncCustomDraftFromSettings(seed);
    setCustomExpanded(true);
    onUpdateSettings({
      ...(seedFromRecommended ? recommendedPreset.recordingPreset.settings : {}),
      activePresetId: 'custom',
    });
    window.setTimeout(() => {
      customBuilderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const commitCustomDraft = (overrides?: {
    resolution?: ResolutionId;
    customWidth?: number;
    customHeight?: number;
    fps?: number;
    videoBitrateKbps?: number;
    format?: RecordingFormatId;
    nvencProfile?: NonNullable<StudioSettings['nvencProfile']>;
  }) => {
    const nextRes = overrides?.resolution ?? customRes;
    const nextW = overrides?.customWidth ?? customWidth;
    const nextH = overrides?.customHeight ?? customHeight;
    const nextFps = overrides?.fps ?? customFps;
    const nextBitrate = overrides?.videoBitrateKbps ?? customBitrate;
    const nextFmt = overrides?.format ?? customFormat;
    const nextProfile = overrides?.nvencProfile ?? customNvencProfile;

    const draft = buildCustomPresetFromInput({
      name: customName.trim() || 'Custom Settings',
      tagline: customTagline,
      resolution: nextRes,
      customWidth: nextW,
      customHeight: nextH,
      fps: nextFps,
      videoBitrateKbps: nextBitrate,
      format: nextFmt,
      storagePreset: customStoragePreset,
      rateControl: customRateControl,
      cqLevel: customCq,
      downscaleFilter: customDownscale,
      hardwareEncoder: customHwEncoder,
      nvencProfile: nextProfile,
    });
    onUpdateSettings({
      ...draft.settings,
      nvencProfile: nextProfile,
      recordingContainerMode:
        nextFmt === 'hevc-mp4' || nextFmt === 'h264-mp4'
          ? 'hybrid-mp4'
          : settings.recordingContainerMode,
      activePresetId: 'custom',
    });
    const resSpec = getResolutionSpec(nextRes, nextW, nextH);
    setCustomAppliedNotice(
      `Custom active: ${resSpec.width}×${resSpec.height} · ${draft.settings.fps} FPS · ${(
        (draft.settings.videoBitrateKbps ?? nextBitrate) / 1000
      ).toFixed(1)} Mbps`
    );
  };

  const handleSaveCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) {
      setPresetError('Enter a name to save this custom preset.');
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
      nvencProfile: customNvencProfile,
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

  const customResSpec = getResolutionSpec(customRes, customWidth, customHeight);
  const isCustomActive = activeSimpleId === 'custom';

  return (
    <main className="flex-1 overflow-y-auto kexo-ambient-stage">
      <div className="max-w-5xl mx-auto px-5 md:px-8 py-8 space-y-6">
        {/* Clean Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#FAFAFA]">
              Quality Presets
            </h1>
            <p className="text-sm text-[#A1A1AA] mt-1" data-testid="presets-plain-readiness">
              {activePlainSummary.readinessLine} — pick a simple quality goal below or run a 2-second PC Test.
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
              ·{' '}
              <span className={active16x9Info.isExact16x9 ? 'text-emerald-400' : 'text-amber-300'}>
                {active16x9Info.ratioLabel}
              </span>{' '}
              · {settings.fps} FPS · {(settings.videoBitrateKbps / 1000).toFixed(1)} Mbps
            </div>
            {!active16x9Info.isExact16x9 && (
              <button
                type="button"
                data-testid="presets-lock-16x9-btn"
                onClick={() => {
                  const target = active16x9Info.nearest16x9;
                  const nextResId = target.resolutionId;
                  setCustomRes(nextResId);
                  setCustomWidth(target.width);
                  setCustomHeight(target.height);
                  onUpdateSettings({
                    resolution: nextResId,
                    customWidth: target.width,
                    customHeight: target.height,
                  });
                }}
                className="px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-zinc-950 transition-colors whitespace-nowrap shrink-0"
              >
                Reset to 16:9 Widescreen
              </button>
            )}
            <button
              type="button"
              onClick={onGoToStudio}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#16161B] border border-white/[0.08] text-[#FAFAFA] hover:bg-[#1E1E24] transition-colors whitespace-nowrap shrink-0"
            >
              Back to Studio
            </button>
          </div>
        </div>

        {/* Step 1: Inline PC Test Banner */}
        <section
          data-testid="pc-test-panel"
          className="rounded-2xl border border-white/[0.08] bg-[#111116] p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#17171F] text-[#38BDF8]">
                <Cpu className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  PC Test — Find Your Recommended Preset
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-[#A1A1AA]">
                  <span className="truncate max-w-[300px]" title={hwSnapshot.gpuRenderer}>
                    {hwSnapshot.gpuRenderer}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{hwSnapshot.cpuThreads} CPU threads</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {desktopProbe.monitorWidth || hwSnapshot.screenWidth}×
                    {hwSnapshot.screenHeight} display
                  </span>
                  {ssdWriteMBps !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-400">{ssdWriteMBps} MB/s storage</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={testingPc}
              data-testid="run-pc-test-btn"
              onClick={() => void handleRunPcTest()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <Gauge className={`w-4 h-4 ${testingPc ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{testingPc ? 'Running PC Test…' : hasRunPcTest ? 'Run PC Test Again' : 'Run PC Test'}</span>
            </button>
          </div>

          {/* Self-Healing FPS Guardrail Row (Plain-English Beginner Safety Net) */}
          <div
            data-testid="presets-autoprotect-row"
            className="pt-3 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#FAFAFA]">
                  Auto-Protect Game FPS (Self-Healing Guardrail)
                </div>
                <p className="text-xs text-[#A1A1AA]">
                  Keeps your game smooth by automatically easing background encoder effort if GPU load ever spikes during intense fights.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0" data-testid="presets-autoprotect-toggle">
              <span className="text-xs font-medium text-[#D4D4D8]">
                {settings.autoProtectFps !== false ? 'Protected' : 'Off'}
              </span>
              <ToggleSwitch
                checked={settings.autoProtectFps !== false}
                onChange={() =>
                  onUpdateSettings({ autoProtectFps: settings.autoProtectFps === false })
                }
                ariaLabel="Toggle Auto-Protect Game FPS"
              />
            </div>
          </div>

          {/* Clean Unboxed Pre-Flight Readiness Strip */}
          <div
            data-testid="preflight-readiness-strip"
            className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[#A1A1AA]"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-sans text-[#71717A]">Pre-Flight</span>
              <span className="text-[#E4E4E7]">
                {desktopProbe.isNativeDesktop && desktopProbe.ffmpegAvailable
                  ? 'Bundled Native GPU FFmpeg'
                  : 'Hardware WebCodecs'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {settings.nvencProfile === 'safe-gaming'
                  ? 'Safe Gaming (P1)'
                  : settings.nvencProfile === 'quality'
                    ? 'Max Detail (P5)'
                    : 'OBS Balanced (P4)'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {settings.rateControl === 'CQP'
                  ? `CQP ${settings.cqLevel}`
                  : `${settings.rateControl} ${(settings.videoBitrateKbps / 1000).toFixed(0)} Mbps`}
              </span>
              <span aria-hidden="true">·</span>
              <span className={active16x9Info.isExact16x9 ? 'text-emerald-400' : 'text-amber-300'}>
                {active16x9Info.isExact16x9
                  ? '16:9 Widescreen (No Stretch)'
                  : `${active16x9Info.ratioLabel} Aspect`}
              </span>
            </div>
            <div className="flex items-center gap-x-2 text-[#D4D4D8]">
              <span>~{activeStorageEst.gbPerHour} GB/hr</span>
              {activeRemainingTimeLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400">{activeRemainingTimeLabel}</span>
                </>
              )}
            </div>
          </div>

          {hasRunPcTest && (
            <div
              data-testid="pc-test-result"
              className="pt-3.5 border-t border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-emerald-400">
                  Recommended for your PC: {pcTestRec.recommendedName} ({recommendedPreset.resolutionLabel} ·{' '}
                  {recommendedPreset.fps} FPS)
                </div>
                <p className="text-xs text-[#A1A1AA]">{pcTestRec.reason}</p>
                {pcTestNotice && (
                  <p className="text-xs text-[#FAFAFA] pt-0.5" role="status">
                    {pcTestNotice}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="apply-recommended-pc-test-btn"
                  onClick={handleApplyRecommendedFromTest}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Apply {pcTestRec.recommendedName}</span>
                </button>
                <button
                  type="button"
                  data-testid="customize-from-pc-test-btn"
                  onClick={() => handleSelectCustomCard(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
                >
                  <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Customize</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Step 2: 4 Crystal-Clear Preset Cards (Low PC, Balanced, Max Quality, Custom) */}
        <section
          aria-label="Recording quality presets"
          data-testid="presets-smart-view"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {smartPresets.map((preset) => {
            const isActive = activeSimpleId === preset.id;
            return (
              <article
                key={preset.id}
                data-testid={`smart-preset-card-${preset.id}`}
                className={`rounded-2xl p-5 flex flex-col justify-between gap-4 border transition-colors ${
                  isActive
                    ? 'bg-[#151822] border-emerald-500/55'
                    : preset.recommended
                      ? 'bg-[#12141C] border-sky-500/35 hover:border-sky-400/55'
                      : 'bg-[#111116] border-white/[0.08] hover:border-white/[0.18]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`font-medium ${
                        isActive
                          ? 'text-emerald-400'
                          : preset.recommended
                            ? 'text-sky-400'
                            : 'text-[#A1A1AA]'
                      }`}
                    >
                      {preset.recommended ? 'Recommended for Your PC' : preset.subtitle}
                    </span>
                  </div>

                  <div>
                    <h2 className="font-display text-lg font-bold text-[#FAFAFA]">
                      {preset.name}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                      {preset.summary}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs font-mono tabular-nums text-[#E4E4E7]">
                    <span className="font-semibold text-white">{preset.resolutionLabel}</span>
                    <span className="text-[#52525B]" aria-hidden="true">·</span>
                    <span className="font-semibold text-white">{preset.fps} FPS</span>
                    <span className="text-[#52525B]" aria-hidden="true">·</span>
                    <span className="text-[#A1A1AA]">~{preset.estimatedGbPerHour} GB/hr</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                  <div className="text-[11px] text-[#71717A]">
                    {preset.codecShortLabel} · {preset.fpsImpactLabel}
                  </div>
                  <button
                    type="button"
                    data-testid={`apply-smart-preset-${preset.id}`}
                    onClick={() => handleSelectSimpleTier(preset.recordingPreset)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-emerald-500 text-zinc-950'
                        : preset.recommended
                          ? 'bg-[#FAFAFA] text-[#09090B] hover:bg-white'
                          : 'bg-white/[0.08] text-[#FAFAFA] hover:bg-white/[0.14]'
                    }`}
                  >
                    {isActive ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Active</span>
                      </>
                    ) : (
                      <span>Select {preset.name}</span>
                    )}
                  </button>
                </div>
              </article>
            );
          })}

          {/* 4th Card: Custom */}
          <article
            data-testid="smart-preset-card-custom"
            className={`rounded-2xl p-5 flex flex-col justify-between gap-4 border transition-colors ${
              isCustomActive
                ? 'bg-[#151822] border-emerald-500/55'
                : 'bg-[#111116] border-white/[0.08] hover:border-white/[0.18]'
            }`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className={`font-medium ${isCustomActive ? 'text-emerald-400' : 'text-[#A1A1AA]'}`}>
                  Manual Tuning
                </span>
              </div>

              <div>
                <h2 className="font-display text-lg font-bold text-[#FAFAFA]">Custom</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                  Start from your PC Test settings and pick your own resolution, FPS, quality, or format.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs font-mono tabular-nums text-[#E4E4E7]">
                <span className="font-semibold text-white">
                  {customResSpec.width}×{customResSpec.height}
                </span>
                <span className="text-[#52525B]" aria-hidden="true">·</span>
                <span className="font-semibold text-white">{customFps} FPS</span>
                <span className="text-[#52525B]" aria-hidden="true">·</span>
                <span className="text-[#A1A1AA]">~{customPreviewEst.gbPerHour} GB/hr</span>
              </div>
            </div>

            <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
              <div className="text-[11px] text-[#71717A]">
                {(customBitrate / 1000).toFixed(0)} Mbps · Editable below
              </div>
              <button
                type="button"
                data-testid="select-custom-preset-btn"
                onClick={() => handleSelectCustomCard(false)}
                className={`w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  isCustomActive
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'bg-white/[0.08] text-[#FAFAFA] hover:bg-white/[0.14]'
                }`}
              >
                {isCustomActive ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Custom Active</span>
                  </>
                ) : (
                  <>
                    <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Select Custom</span>
                  </>
                )}
              </button>
            </div>
          </article>
        </section>

        {/* Inline Custom Settings Editor (Visible when Custom is active or expanded) */}
        {(isCustomActive || customExpanded) && (
          <section
            ref={customBuilderRef}
            data-testid="custom-preset-builder"
            className="rounded-2xl border border-white/[0.08] bg-[#111116] p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#FAFAFA]">
                  Custom Settings
                </h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Adjust any setting below — changes apply immediately to your next recording.
                </p>
              </div>
              <span className="font-mono text-xs text-emerald-400 tabular-nums shrink-0">
                Est. ~{customPreviewEst.mbPerMinute} MB/min · {customPreviewEst.gbPerHour} GB/hr
              </span>
            </div>

            {/* Easy 1-Click Custom Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* 1. Resolution */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#D4D4D8]">1. Resolution</label>
                <div className="grid grid-cols-2 gap-2">
                  {SIMPLE_RES_CHOICES.map((choice) => {
                    const active = customRes === choice.id;
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        data-testid={`custom-res-btn-${choice.id}`}
                        onClick={() => {
                          const spec = getResolutionSpec(choice.id);
                          setCustomRes(choice.id);
                          setCustomWidth(spec.width);
                          setCustomHeight(spec.height);
                          commitCustomDraft({
                            resolution: choice.id,
                            customWidth: spec.width,
                            customHeight: spec.height,
                          });
                        }}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-emerald-500/60 bg-emerald-500/12 text-white'
                            : 'border-white/[0.08] bg-[#09090B] text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        {choice.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Frame Rate */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#D4D4D8]">2. Frame Rate</label>
                <div className="grid grid-cols-3 gap-2">
                  {SIMPLE_FPS_CHOICES.map((choice) => {
                    const active = customFps === choice.fps;
                    return (
                      <button
                        key={choice.fps}
                        type="button"
                        data-testid={`custom-fps-btn-${choice.fps}`}
                        onClick={() => {
                          setCustomFps(choice.fps);
                          commitCustomDraft({ fps: choice.fps });
                        }}
                        className={`px-3 py-2 rounded-lg border text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-emerald-500/60 bg-emerald-500/12 text-white'
                            : 'border-white/[0.08] bg-[#09090B] text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        {choice.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Video Quality / Bitrate */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="custom-bitrate-slider" className="text-xs font-medium text-[#D4D4D8]">
                    3. Video Quality &amp; Bitrate
                  </label>
                  <span className="font-mono text-xs tabular-nums text-white font-semibold">
                    {(customBitrate / 1000).toFixed(0)} Mbps
                  </span>
                </div>
                <input
                  id="custom-bitrate-slider"
                  data-testid="custom-bitrate-input"
                  type="range"
                  min={6000}
                  max={80000}
                  step={2000}
                  value={Math.min(80000, Math.max(6000, customBitrate))}
                  onChange={(e) => {
                    const next = Number(e.target.value) || 20000;
                    setCustomBitrate(next);
                    commitCustomDraft({ videoBitrateKbps: next });
                  }}
                  className="studio-slider w-full"
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
                  {BITRATE_QUICK_STEPS.map((step) => (
                    <button
                      key={step.kbps}
                      type="button"
                      onClick={() => {
                        setCustomBitrate(step.kbps);
                        commitCustomDraft({ videoBitrateKbps: step.kbps });
                      }}
                      className={`px-2 py-1 rounded-md border text-[11px] transition-colors truncate ${
                        Math.abs(customBitrate - step.kbps) < 1500
                          ? 'border-white/30 bg-white/[0.1] text-white'
                          : 'border-white/[0.06] bg-[#09090B] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {step.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Video Format */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#D4D4D8]">4. Video Format</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'h264-mp4' as RecordingFormatId,
                        label: 'H.264 (.mp4)',
                        note: 'Plays everywhere',
                      },
                      {
                        id: 'hevc-mp4' as RecordingFormatId,
                        label: 'H.265 (.mp4)',
                        note: '40% smaller file',
                      },
                      {
                        id: 'av1-webm' as RecordingFormatId,
                        label: 'AV1',
                        note: 'Next-gen GPU',
                      },
                    ] as const
                  ).map((fmt) => {
                    const active = customFormat === fmt.id;
                    return (
                      <button
                        key={fmt.id}
                        type="button"
                        data-testid={`custom-format-btn-${fmt.id}`}
                        onClick={() => {
                          setCustomFormat(fmt.id);
                          commitCustomDraft({ format: fmt.id });
                        }}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-emerald-500/60 bg-emerald-500/12 text-white'
                            : 'border-white/[0.08] bg-[#09090B] text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        <div className="text-xs font-semibold text-white whitespace-nowrap">{fmt.label}</div>
                        <div className="text-[11px] text-[#A1A1AA] truncate">{fmt.note}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5. GPU Encoder Effort */}
              <div className="space-y-2 md:col-span-2">
                <label className="block text-xs font-medium text-[#D4D4D8]">
                  5. GPU Encoder Effort (NVENC / AMF / QSV)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'safe-gaming' as const,
                        label: 'Safe Gaming (P1)',
                        note: 'Zero GPU load · Competitive FPS',
                      },
                      {
                        id: 'balanced' as const,
                        label: 'OBS Balanced (P4)',
                        note: '2-pass qres + Spatial AQ · Recommended',
                      },
                      {
                        id: 'quality' as const,
                        label: 'Max Detail (P5)',
                        note: '16-frame lookahead + Psychovisual AQ',
                      },
                    ] as const
                  ).map((opt) => {
                    const active = customNvencProfile === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`custom-nvenc-profile-btn-${opt.id}`}
                        onClick={() => {
                          setCustomNvencProfile(opt.id);
                          commitCustomDraft({ nvencProfile: opt.id });
                        }}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-emerald-500/60 bg-emerald-500/12 text-white'
                            : 'border-white/[0.08] bg-[#09090B] text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        <div className="text-xs font-semibold text-white whitespace-nowrap">{opt.label}</div>
                        <div className="text-[11px] text-[#A1A1AA] truncate">{opt.note}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Collapsible Advanced & Save Custom Profile */}
            <div className="pt-3 border-t border-white/[0.06] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="toggle-advanced-custom-btn"
                  onClick={() => setShowAdvancedCustom((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors"
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${showAdvancedCustom ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                  <span>
                    {showAdvancedCustom
                      ? 'Hide advanced encoder & save options'
                      : 'Advanced encoder options & save named preset'}
                  </span>
                </button>
                {customAppliedNotice && (
                  <span className="text-xs text-emerald-400 font-mono tabular-nums" role="status">
                    {customAppliedNotice}
                  </span>
                )}
              </div>

              {showAdvancedCustom && (
                <form onSubmit={handleSaveCustomSubmit} className="space-y-4 pt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label htmlFor="custom-res-select" className="block text-xs text-[#A1A1AA] mb-1">
                        All Resolutions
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
                          }
                        }}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
                      >
                        {PRESET_RESOLUTION_GROUPS.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.shortLabel} ({g.dimensionsLabel})
                          </option>
                        ))}
                        <option value="custom">Custom W × H</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="custom-format-select" className="block text-xs text-[#A1A1AA] mb-1">
                        All Formats
                      </label>
                      <select
                        id="custom-format-select"
                        value={customFormat}
                        onChange={(e) => setCustomFormat(e.target.value as RecordingFormatId)}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
                      >
                        {RECORDING_FORMATS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.codecLabel} (.{f.extension})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="custom-rc-select" className="block text-xs text-[#A1A1AA] mb-1">
                        Rate Control
                      </label>
                      <select
                        id="custom-rc-select"
                        value={customRateControl}
                        onChange={(e) => setCustomRateControl(e.target.value as RateControlMode)}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
                      >
                        <option value="CQP">CQP (Constant Quality)</option>
                        <option value="CBR">CBR (Constant Bitrate)</option>
                        <option value="VBR">VBR (Variable Bitrate)</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="custom-cq-input" className="block text-xs text-[#A1A1AA] mb-1">
                        CQ Level (14–28)
                      </label>
                      <input
                        id="custom-cq-input"
                        type="number"
                        min={14}
                        max={28}
                        disabled={customRateControl !== 'CQP'}
                        value={customCq}
                        onChange={(e) => setCustomCq(Number(e.target.value) || 20)}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA] disabled:opacity-40"
                      />
                    </div>

                    <div>
                      <label htmlFor="custom-hw-select" className="block text-xs text-[#A1A1AA] mb-1">
                        GPU Encoder
                      </label>
                      <select
                        id="custom-hw-select"
                        value={customHwEncoder}
                        onChange={(e) => setCustomHwEncoder(e.target.value as HardwareEncoderTarget)}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA]"
                      >
                        <option value="auto">Auto-Detect GPU</option>
                        <option value="nvenc">NVIDIA NVENC</option>
                        <option value="amf">AMD AMF</option>
                        <option value="quicksync">Intel QuickSync</option>
                        <option value="videotoolbox">Apple VideoToolbox</option>
                        <option value="vaapi">Linux VA-API</option>
                      </select>
                    </div>
                  </div>

                  {customRes === 'custom' && (
                    <div className="grid grid-cols-2 gap-3 max-w-sm">
                      <div>
                        <label htmlFor="custom-width-input" className="block text-xs text-[#A1A1AA] mb-1">
                          Width (px)
                        </label>
                        <input
                          id="custom-width-input"
                          type="number"
                          min={320}
                          max={7680}
                          step={2}
                          value={customWidth}
                          onChange={(e) => setCustomWidth(Number(e.target.value) || 1920)}
                          className="w-full px-2.5 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
                        />
                      </div>
                      <div>
                        <label htmlFor="custom-height-input" className="block text-xs text-[#A1A1AA] mb-1">
                          Height (px)
                        </label>
                        <input
                          id="custom-height-input"
                          type="number"
                          min={320}
                          max={7680}
                          step={2}
                          value={customHeight}
                          onChange={(e) => setCustomHeight(Number(e.target.value) || 1080)}
                          className="w-full px-2.5 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA]"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto_auto] gap-3 items-end pt-2 border-t border-white/[0.06]">
                    <div>
                      <label htmlFor="custom-preset-name" className="block text-xs text-[#A1A1AA] mb-1">
                        Save Preset Name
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
                        placeholder="e.g. Warzone 120 FPS"
                        className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA] placeholder-[#52525B]"
                      />
                    </div>
                    <div>
                      <label htmlFor="custom-preset-note" className="block text-xs text-[#A1A1AA] mb-1">
                        Note (Optional)
                      </label>
                      <input
                        id="custom-preset-note"
                        type="text"
                        value={customTagline}
                        onChange={(e) => setCustomTagline(e.target.value)}
                        placeholder="Short note..."
                        className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-[#FAFAFA] placeholder-[#52525B]"
                      />
                    </div>
                    <button
                      type="button"
                      data-testid="apply-custom-now-btn"
                      onClick={() => commitCustomDraft()}
                      className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-semibold text-[#FAFAFA] transition-colors whitespace-nowrap h-[36px]"
                    >
                      Apply Custom
                    </button>
                    <button
                      type="submit"
                      data-testid="save-custom-preset-btn"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap h-[36px]"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save Preset</span>
                    </button>
                  </div>
                  {presetError && <p className="text-xs text-rose-400">{presetError}</p>}
                </form>
              )}
            </div>
          </section>
        )}

        {/* Saved Custom Presets (if user created any) */}
        {customPresets.length > 0 && (
          <section className="space-y-3" data-testid="saved-custom-presets">
            <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
              Saved Custom Presets ({customPresets.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
                      <div className="font-mono text-[11px] text-[#D4D4D8] tabular-nums">
                        {res.width}×{res.height} · {fps} FPS · {(bitrate / 1000).toFixed(1)} Mbps ·{' '}
                        {fmt.codecLabel.split('/')[0].trim()}
                      </div>
                    </div>
                    <div className="pt-2.5 border-t border-white/[0.06] flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          onApplyPreset(preset);
                          syncCustomDraftFromSettings(preset.settings);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          isActive
                            ? 'bg-emerald-500 text-zinc-950'
                            : 'bg-white/[0.08] hover:bg-white/[0.14] text-[#FAFAFA]'
                        }`}
                      >
                        {isActive ? 'Active' : 'Use Preset'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Quiet Collapsible Automation Triggers Section */}
        <section
          ref={automationRef}
          data-testid="presets-macros-view"
          className="rounded-2xl border border-white/[0.07] bg-[#101014] p-5 space-y-4"
        >
          <button
            type="button"
            aria-expanded={showAutomation}
            data-testid="toggle-automation-section-btn"
            onClick={() => setShowAutomation((v) => !v)}
            className="w-full flex items-center justify-between gap-3 text-left"
          >
            <span className="inline-flex items-center gap-2.5">
              <Zap className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              <span>
                <span className="block font-display text-sm font-semibold text-[#FAFAFA]">
                  Automatic Game &amp; Scene Triggers
                </span>
                <span className="block text-xs text-[#A1A1AA]">
                  Optional rules when a game launches or recording starts ({macros.filter((m) => m.enabled).length} active)
                </span>
              </span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[#A1A1AA] transition-transform ${showAutomation ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {showAutomation && (
            <div className="pt-3 border-t border-white/[0.06] space-y-4">
              <form
                onSubmit={handleAddMacroSubmit}
                className="grid grid-cols-1 md:grid-cols-4 gap-3"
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
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Trigger</span>
                  </button>
                </div>
              </form>

              <div className="divide-y divide-white/[0.06]">
                {macros.map((m) => (
                  <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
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
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
