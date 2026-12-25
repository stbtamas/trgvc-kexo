import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Cpu,
  Download,
  EyeOff,
  FolderOpen,
  GitBranch,
  HardDrive,
  Layers,
  LogIn,
  LogOut,
  Mic,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { DiskTargetInfo, FormatSupportStatus } from '../engine/mediaEngine';
import {
  AppAudioRoute,
  DownscaleFilter,
  HardwareEncoderTarget,
  HudCorner,
  NativeGpuCaptureCodec,
  RateControlMode,
  RecordingFormatId,
  ResolutionId,
  StoragePresetId,
  StudioSettings,
  VocalChainConfig,
} from '../types/studio';
import { KEXO_APP_VERSION } from '../utils/desktopInstaller';
import {
  OBS_NVENC_PROFILE_LIST,
  ObsNvencProfileId,
} from '../utils/obsArchitecture';
import {
  calculateMarathonCapacity,
  SEGMENT_STRATEGIES,
  SegmentStrategyId,
  STORAGE_OPTIMIZER_PROFILES,
} from '../utils/diskRecording';
import {
  generateGitHubReleaseWorkflowYaml,
  sanitizeGitHubRepoSlug,
} from '../utils/marathonSafety';
import {
  buildRecordingFilename,
  estimateStorageMetrics,
  getFormatSpec,
  getResolutionSpec,
  keyboardEventToBinding,
  KNOWN_GAMES,
  RECORDING_FORMATS,
  RESOLUTION_SPECS,
} from '../utils/gameDetection';
import {
  DesktopPlatform,
  detectHostPlatform,
  generateNativeBuildScript,
  generateTauriConfigJson,
  NATIVE_PLATFORM_SPECS,
} from '../utils/presetsAndDesktop';
import { SETTINGS_CATEGORIES, SettingsCategoryId } from '../utils/menuConfig';
import { formatBytes } from '../utils/studioLogic';
import {
  DEFAULT_APP_AUDIO_ROUTES,
  resolveVocalChainConfig,
  sanitizeAppProcessName,
  SessionHealthReport,
  summarizePerAppIsolation,
  VOCAL_CHAIN_PRESETS,
} from '../utils/ultimateSuite';
import {
  DEFAULT_DISK_QUOTA_CONFIG,
  DiskCleanupPlan,
  resolveFfmpegInstallSpec,
} from '../utils/nextGenSuite';
import { PWAInstallButton } from './PWAInstallButton';
import { SettingsSimplePanel } from './SettingsSimplePanel';
import { ToggleSwitch } from './ToggleSwitch';

interface SettingsViewProps {
  settings: StudioSettings;
  formatStatuses: FormatSupportStatus[];
  availableStorageBytes: number | null;
  diskTargetInfo: DiskTargetInfo;
  initialCategory?: SettingsCategoryId;
  authUserEmail?: string | null;
  authUserName?: string | null;
  autoCloudSync?: boolean;
  cloudSyncBusy?: boolean;
  lastCloudSyncLabel?: string | null;
  sessionHealth?: SessionHealthReport | null;
  diskCleanupPlan?: DiskCleanupPlan | null;
  onRunDiskCleanup?: () => void;
  onNotice?: (message: string) => void;
  onApplyAutoTune?: (patch: Partial<StudioSettings>) => void;
  onToggleAutoCloudSync?: (enabled: boolean) => void;
  onSignInGoogle?: () => Promise<void> | void;
  onSignOutGoogle?: () => Promise<void> | void;
  onSaveCloudBackup?: () => Promise<void> | void;
  onRestoreCloudBackup?: () => Promise<void> | void;
  onExportLocalBackup?: () => void;
  onImportLocalBackup?: (jsonText: string) => void;
  onPickDiskDirectory: () => void;
  onPickDiskFile: () => void;
  onClearDiskTarget: () => void;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onApply2k60HevcProfile?: () => void;
  onOpenAutoConfig?: () => void;
  onResetStudio: () => void;
}

export function SettingsView({
  settings,
  formatStatuses,
  availableStorageBytes,
  diskTargetInfo,
  initialCategory,
  authUserEmail,
  authUserName,
  autoCloudSync = true,
  cloudSyncBusy,
  lastCloudSyncLabel,
  sessionHealth = null,
  diskCleanupPlan = null,
  onRunDiskCleanup,
  onNotice,
  onApplyAutoTune,
  onToggleAutoCloudSync,
  onSignInGoogle,
  onSignOutGoogle,
  onSaveCloudBackup,
  onRestoreCloudBackup,
  onExportLocalBackup,
  onImportLocalBackup,
  onPickDiskDirectory,
  onPickDiskFile,
  onClearDiskTarget,
  onUpdateSettings,
  onApply2k60HevcProfile,
  onOpenAutoConfig,
  onResetStudio,
}: SettingsViewProps) {
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>(
    initialCategory || 'video'
  );
  const [settingsMode, setSettingsMode] = useState<'simple' | 'advanced'>(() => {
    if (typeof window === 'undefined') return 'simple';
    const saved = window.localStorage.getItem('kexo_settings_mode_v1');
    return saved === 'advanced' ? 'advanced' : 'simple';
  });
  const handleSettingsModeChange = (mode: 'simple' | 'advanced') => {
    setSettingsMode(mode);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('kexo_settings_mode_v1', mode);
    }
  };
  const [capturingKey, setCapturingKey] = useState<keyof StudioSettings['hotkeys'] | null>(null);
  const [gpuCaps, setGpuCaps] = useState<{
    available: boolean;
    supportsAv1Gpu?: boolean;
    supportsHevc10Bit?: boolean;
    supportsDdagrab?: boolean;
    encoders: string[];
  } | null>(null);
  const [scanningApps, setScanningApps] = useState(false);
  const [newAppExe, setNewAppExe] = useState('');
  const [newAppCategory, setNewAppCategory] = useState<AppAudioRoute['category']>('game');

  useEffect(() => {
    if (initialCategory) {
      setActiveCategory(initialCategory);
    }
  }, [initialCategory]);

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api?.checkRtmpEngine) return;
    let cancelled = false;
    api
      .checkRtmpEngine()
      .then((res) => {
        if (!cancelled && res) {
          setGpuCaps({
            available: Boolean(res.available),
            supportsAv1Gpu: res.supportsAv1Gpu,
            supportsHevc10Bit: res.supportsHevc10Bit,
            supportsDdagrab: res.supportsDdagrab,
            encoders: Array.isArray(res.encoders) ? res.encoders : [],
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const vocalChain = resolveVocalChainConfig(settings.vocalChain || 'broadcast');
  const appAudioRoutes =
    Array.isArray(settings.appAudioRoutes) && settings.appAudioRoutes.length > 0
      ? settings.appAudioRoutes
      : DEFAULT_APP_AUDIO_ROUTES;
  const appAudioSummary = summarizePerAppIsolation(appAudioRoutes);

  const updateVocalChain = (patch: Partial<VocalChainConfig>) => {
    onUpdateSettings({
      vocalChain: resolveVocalChainConfig({ ...vocalChain, ...patch }),
    });
  };

  const updateAppRoute = (id: string, patch: Partial<AppAudioRoute>) => {
    onUpdateSettings({
      appAudioRoutes: appAudioRoutes.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const handleAddAppRoute = () => {
    const clean = sanitizeAppProcessName(newAppExe);
    if (!clean) return;
    const exists = appAudioRoutes.some(
      (r) => r.processName.toLowerCase() === clean.toLowerCase()
    );
    if (exists) {
      setNewAppExe('');
      return;
    }
    const label = clean.replace(/\.exe$/i, '');
    const nextRoute: AppAudioRoute = {
      id: `app-${Date.now().toString(36)}`,
      label,
      processName: clean,
      category: newAppCategory,
      volumeDb: newAppCategory === 'music' ? -10 : 0,
      muted: false,
      sendToStream: newAppCategory !== 'music',
      sendToRecording: newAppCategory !== 'music',
      isolateStem: newAppCategory === 'game' || newAppCategory === 'comms',
    };
    onUpdateSettings({ appAudioRoutes: [...appAudioRoutes, nextRoute] });
    setNewAppExe('');
  };

  const handleScanRunningApps = async () => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api?.listAudioApps) return;
    setScanningApps(true);
    try {
      const res = await api.listAudioApps();
      if (res?.ok && Array.isArray(res.apps)) {
        const merged = [...appAudioRoutes];
        for (const app of res.apps) {
          if (!merged.some((r) => r.processName.toLowerCase() === app.processName.toLowerCase())) {
            merged.push({
              id: `app-${app.processName.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString(36).slice(-3)}`,
              label: app.label,
              processName: app.processName,
              category: app.category,
              volumeDb: app.category === 'music' ? -12 : 0,
              muted: false,
              sendToStream: app.category !== 'music',
              sendToRecording: app.category !== 'music',
              isolateStem: app.category === 'game' || app.category === 'comms',
            });
          }
        }
        onUpdateSettings({ appAudioRoutes: merged });
      }
    } finally {
      setScanningApps(false);
    }
  };

  const currentRes = getResolutionSpec(
    settings.resolution,
    settings.customWidth,
    settings.customHeight
  );
  const [orientationTab, setOrientationTab] = useState<'landscape' | 'vertical'>(
    currentRes.orientation
  );
  const hostPlatform = detectHostPlatform();
  const [selectedPlatform, setSelectedPlatform] = useState<DesktopPlatform>(hostPlatform);
  const [copiedTagCmd, setCopiedTagCmd] = useState(false);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setOrientationTab(currentRes.orientation);
  }, [currentRes.orientation]);

  const triggerTextDownload = (filename: string, content: string, mime = 'text/plain') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Capture live key combo when rebinding a shortcut
  useEffect(() => {
    if (!capturingKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturingKey(null);
        return;
      }
      const combo = keyboardEventToBinding(e);
      if (!combo) return;
      onUpdateSettings({
        hotkeys: {
          ...settings.hotkeys,
          [capturingKey]: combo,
        },
      });
      setCapturingKey(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturingKey, onUpdateSettings, settings.hotkeys]);

  const filteredResolutions = RESOLUTION_SPECS.filter((r) => r.orientation === orientationTab);
  const activeFormatSpec = getFormatSpec(settings.format);
  const storageEst = estimateStorageMetrics(
    settings.videoBitrateKbps,
    settings.format,
    settings.storagePreset,
    availableStorageBytes
  );
  const marathonEst = calculateMarathonCapacity({
    baseBitrateKbps: settings.videoBitrateKbps,
    formatId: settings.format,
    preset: settings.storagePreset,
    audioBitrateKbps: 320,
  });
  const sampleFile = buildRecordingFilename(
    settings.activeGameName || 'Gameplay',
    new Date(),
    activeFormatSpec.extension
  );

  const handleResolutionChange = (nextResId: ResolutionId) => {
    const spec = getResolutionSpec(nextResId, settings.customWidth, settings.customHeight);
    onUpdateSettings({
      resolution: nextResId,
      customWidth: nextResId === 'custom' ? spec.width : settings.customWidth,
      customHeight: nextResId === 'custom' ? spec.height : settings.customHeight,
      videoBitrateKbps: spec.recommendedBitrateKbps,
      activePresetId: 'custom',
    });
  };

  const handleOrientationSwitch = (orientation: 'landscape' | 'vertical') => {
    setOrientationTab(orientation);
    const matching = RESOLUTION_SPECS.find((r) => r.orientation === orientation && r.id === settings.resolution);
    if (!matching) {
      const fallback =
        orientation === 'vertical'
          ? RESOLUTION_SPECS.find((r) => r.id === '1080x1920')!
          : RESOLUTION_SPECS.find((r) => r.id === '1920x1080')!;
      handleResolutionChange(fallback.id);
    }
  };

  const updateHud = (patch: Partial<StudioSettings['privateHud']>) => {
    onUpdateSettings({
      privateHud: {
        ...settings.privateHud,
        ...patch,
      },
    });
  };

  const activeCategoryMeta =
    SETTINGS_CATEGORIES.find((c) => c.id === activeCategory) || SETTINGS_CATEGORIES[0];

  return (
    <main className="flex-1 overflow-y-auto bg-[#09090B]">
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-8">
        <div className="flex flex-col lg:grid lg:grid-cols-[240px_1fr] gap-8 items-start">
          {/* Clean Settings Category Sidebar */}
          <aside className="w-full lg:sticky lg:top-6 space-y-6">
            <div>
              <h1 className="font-display text-xl font-bold text-[#FAFAFA] tracking-tight">
                Settings
              </h1>
              <p className="mt-1 text-xs text-[#71717A] leading-relaxed">
                Organized by workflow so every control is one click away.
              </p>
            </div>

            <nav
              aria-label="Settings categories"
              data-testid="settings-category-nav"
              className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar pb-1 lg:pb-0"
            >
              {SETTINGS_CATEGORIES.map((cat) => {
                const selected = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`settings-cat-${cat.id}`}
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-3 py-2.5 rounded-xl text-left transition-colors whitespace-nowrap lg:whitespace-normal shrink-0 ${
                      selected
                        ? 'bg-white/[0.1] text-[#FAFAFA]'
                        : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#FAFAFA]'
                    }`}
                  >
                    <span className="block text-xs font-semibold leading-tight">
                      <span className="lg:hidden">{cat.shortLabel}</span>
                      <span className="hidden lg:inline">{cat.label}</span>
                    </span>
                    <span className="hidden lg:block text-[11px] text-[#71717A] mt-0.5 leading-snug">
                      {cat.description}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="hidden lg:block pt-4 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={onResetStudio}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.08] bg-[#111114] hover:bg-[#18181D] text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset Studio Defaults</span>
              </button>
            </div>
          </aside>

          {/* Active Category Content */}
          <div className="w-full min-w-0 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#FAFAFA] tracking-tight">
                  {activeCategoryMeta.label}
                </h2>
                <p className="mt-0.5 text-xs text-[#A1A1AA]">
                  {settingsMode === 'simple'
                    ? 'Everyday essentials — switch to Advanced anytime for every encoder and studio control.'
                    : activeCategoryMeta.description}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div
                  role="group"
                  aria-label="Settings detail mode"
                  className="inline-flex items-center p-1 rounded-xl bg-[#111114] border border-white/[0.08]"
                >
                  <button
                    type="button"
                    data-testid="settings-mode-simple"
                    aria-pressed={settingsMode === 'simple'}
                    onClick={() => handleSettingsModeChange('simple')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      settingsMode === 'simple'
                        ? 'bg-[#FAFAFA] text-[#09090B]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    Simple
                  </button>
                  <button
                    type="button"
                    data-testid="settings-mode-advanced"
                    aria-pressed={settingsMode === 'advanced'}
                    onClick={() => handleSettingsModeChange('advanced')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      settingsMode === 'advanced'
                        ? 'bg-[#FAFAFA] text-[#09090B]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    Advanced
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onResetStudio}
                  className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.09] bg-[#141418] text-xs font-medium text-[#D4D4D8] whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {settingsMode === 'simple' ? (
              <SettingsSimplePanel
                activeCategory={activeCategory}
                settings={settings}
                diskTargetInfo={diskTargetInfo}
                authUserEmail={authUserEmail}
                authUserName={authUserName}
                autoCloudSync={autoCloudSync}
                onUpdateSettings={onUpdateSettings}
                onApply2k60HevcProfile={onApply2k60HevcProfile}
                onPickDiskDirectory={onPickDiskDirectory}
                onOpenAutoConfig={onOpenAutoConfig}
                onSwitchToAdvanced={() => handleSettingsModeChange('advanced')}
                onToggleAutoCloudSync={onToggleAutoCloudSync}
                onSignInGoogle={onSignInGoogle}
                onSignOutGoogle={onSignOutGoogle}
              />
            ) : (
              <>
            {activeCategory === 'account-sync' && (
              <>
                <section
                  data-testid="cloud-backup-panel"
                  className="rounded-2xl kexo-panel p-6 space-y-5 border border-[#38BDF8]/20"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Cloud className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                        <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                          Account &amp; Automatic Cloud Settings Sync
                        </h2>
                      </div>
                      <p className="text-xs text-[#A1A1AA] max-w-xl leading-relaxed">
                        Sign in to save your recording resolution, custom dimensions, FPS, bitrate, codec, hotkeys, in-game HUD, and audio mix to your account. If you reinstall Kexo Studio or switch PCs, logging back in restores all your settings automatically.
                      </p>
                    </div>

                    {authUserEmail ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="px-3 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-right">
                          <div className="text-xs font-semibold text-[#FAFAFA] flex items-center gap-1.5">
                            <UserCheck className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                            <span>{authUserName || 'Kexo Account'}</span>
                          </div>
                          <div className="font-mono text-[10px] text-[#71717A]">
                            {authUserEmail}
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid="settings-signout-btn"
                          onClick={() => {
                            void onSignOutGoogle?.();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.09] text-xs font-medium text-[#D4D4D8] transition-colors whitespace-nowrap"
                        >
                          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid="settings-signin-google-btn"
                        onClick={() => {
                          void onSignInGoogle?.();
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0 self-start"
                      >
                        <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sign in with Google</span>
                      </button>
                    )}
                  </div>

                  {/* Auto-Sync Toggle */}
                  <div className="p-4 rounded-xl bg-[#0D0D10] border border-white/[0.07] flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#FAFAFA]">
                        Auto-Sync Settings on Login &amp; Changes
                      </div>
                      <p className="text-[11px] text-[#A1A1AA] mt-0.5 leading-relaxed">
                        Automatically restores your saved cloud settings when you sign in on a fresh install, and backs up new changes after a 3-second pause.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={autoCloudSync}
                      onChange={(v) => onToggleAutoCloudSync?.(v)}
                      ariaLabel="Automatically sync settings with your account"
                    />
                  </div>

                  {/* Save & Restore Controls */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={!authUserEmail || cloudSyncBusy}
                      data-testid="cloud-backup-save-btn"
                      onClick={() => {
                        void onSaveCloudBackup?.();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] disabled:opacity-40 transition-colors"
                    >
                      <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{cloudSyncBusy ? 'Syncing…' : 'Save Settings to Cloud'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!authUserEmail || cloudSyncBusy}
                      data-testid="cloud-backup-restore-btn"
                      onClick={() => {
                        void onRestoreCloudBackup?.();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] disabled:opacity-40 transition-colors"
                    >
                      <CloudDownload className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                      <span>Restore Saved Settings</span>
                    </button>
                  </div>

                  {lastCloudSyncLabel && (
                    <p
                      data-testid="cloud-sync-status-label"
                      className="font-mono text-[11px] text-[#34D399]"
                    >
                      {lastCloudSyncLabel}
                    </p>
                  )}

                  {/* Synced Fields Summary */}
                  <div className="pt-4 border-t border-white/[0.06] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-[#0D0D10] border border-white/[0.06]">
                      <div className="text-[10px] text-[#71717A]">Video &amp; Custom W×H</div>
                      <div className="font-mono text-[#E4E4E7] mt-0.5 truncate">
                        {currentRes.width}×{currentRes.height} · {settings.fps}fps
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#0D0D10] border border-white/[0.06]">
                      <div className="text-[10px] text-[#71717A]">Bitrate &amp; Codec</div>
                      <div className="font-mono text-[#E4E4E7] mt-0.5 truncate">
                        {(settings.videoBitrateKbps / 1000).toFixed(1)} Mbps · {activeFormatSpec.extension.toUpperCase()}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#0D0D10] border border-white/[0.06]">
                      <div className="text-[10px] text-[#71717A]">In-Game Hotkeys</div>
                      <div className="font-mono text-[#E4E4E7] mt-0.5 truncate">
                        {settings.hotkeys.startRecord} / {settings.hotkeys.pauseResume} / {settings.hotkeys.stopRecord}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#0D0D10] border border-white/[0.06]">
                      <div className="text-[10px] text-[#71717A]">In-Game HUD</div>
                      <div className="font-mono text-[#E4E4E7] mt-0.5 truncate">
                        {settings.privateHud.enabled ? settings.privateHud.corner : 'Hidden'}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Portable Offline JSON Backup */}
                <section className="rounded-2xl kexo-panel p-6 space-y-4">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-[#FAFAFA]">
                      Offline File Backup (.JSON)
                    </h3>
                    <p className="text-xs text-[#A1A1AA] mt-0.5">
                      Prefer a local file backup? Export your complete scenes, sources, and settings as a portable file you can import anytime.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      data-testid="local-backup-export-btn"
                      onClick={() => onExportLocalBackup?.()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#E4E4E7] transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                      <span>Export .JSON Backup</span>
                    </button>

                    <button
                      type="button"
                      data-testid="local-backup-import-btn"
                      onClick={() => importFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#E4E4E7] transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                      <span>Import .JSON Backup</span>
                    </button>

                    <input
                      ref={importFileRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        file
                          .text()
                          .then((txt) => {
                            onImportLocalBackup?.(txt);
                          })
                          .catch(() => {});
                        e.currentTarget.value = '';
                      }}
                    />
                  </div>
                </section>
              </>
            )}

            {activeCategory === 'storage' && (
              <>
        {/* 0. 100GB+ Direct-to-Disk Streaming Engine & Filesize Optimizer */}
        <section
          data-testid="disk-storage-optimizer-panel"
          className="rounded-2xl kexo-panel p-6 space-y-5 border border-[#10B981]/20"
        >
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  100GB+ Direct-to-Disk Recording &amp; Filesize Optimizer
                </h2>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#34D399]">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Zero-RAM Sequential Write Queue</span>
                </span>
              </div>
              <p className="text-xs text-[#A1A1AA]">
                Streams video chunks directly onto your SSD/HDD as they encode so RAM stays flat (~0 MB backlog) even during 12-hour, 100GB–1TB+ sessions.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onPickDiskDirectory}
                data-testid="pick-disk-folder-btn"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Choose SSD Folder</span>
              </button>
              {typeof window !== 'undefined' && window.kexoDesktop?.openRecordingsFolder ? (
                <button
                  type="button"
                  onClick={() => {
                    void window.kexoDesktop?.openRecordingsFolder?.(settings.recordingFolderPath);
                  }}
                  data-testid="open-ssd-folder-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-[#10B981]/30 text-xs font-medium text-[#34D399] transition-colors whitespace-nowrap"
                >
                  <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open SSD Folder</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPickDiskFile}
                  data-testid="pick-disk-file-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#E4E4E7] transition-colors whitespace-nowrap"
                >
                  <HardDrive className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                  <span>Pick Output File</span>
                </button>
              )}
              {diskTargetInfo.mode === 'direct-disk' && (
                <button
                  type="button"
                  onClick={onClearDiskTarget}
                  title="Reset recording folder to default"
                  className="p-2 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Active Destination & Marathon Capacity Readout */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.08]">
              <div className="text-[11px] text-[#71717A]">Active Write Pipeline</div>
              <div
                data-testid="active-disk-mode"
                className={`mt-1 text-xs font-semibold font-mono truncate ${
                  diskTargetInfo.mode === 'direct-disk'
                    ? 'text-[#34D399]'
                    : diskTargetInfo.mode === 'opfs'
                      ? 'text-[#93C5FD]'
                      : 'text-[#FBBF24]'
                }`}
              >
                {diskTargetInfo.label}
              </div>
              <div className="mt-1 text-[11px] text-[#71717A]">
                {diskTargetInfo.mode === 'direct-disk'
                  ? 'Unlimited native NTFS/exFAT/APFS file size'
                  : diskTargetInfo.mode === 'opfs'
                    ? 'Private disk cache active — pick folder for 100GB+ direct saves'
                    : '512 MB safe memory cap active'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.08]">
              <div className="text-[11px] text-[#71717A]">100 GB Marathon Capacity</div>
              <div className="mt-1 text-sm font-bold font-mono text-[#FAFAFA] tabular-nums">
                {marathonEst.hoursPer100Gb} hrs / 100 GB
              </div>
              <div className="mt-1 text-[11px] font-mono text-[#A1A1AA] tabular-nums">
                {marathonEst.gbPerHour} GB/hr · {marathonEst.hoursPer1Tb} hrs / 1 TB
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.08]">
              <label htmlFor="set-segment-strategy" className="block text-[11px] text-[#71717A]">
                File Size &amp; Crash-Safety Mode
              </label>
              <select
                id="set-segment-strategy"
                data-testid="segment-strategy-select"
                value={settings.diskSegmentStrategy || 'unlimited-single'}
                onChange={(e) =>
                  onUpdateSettings({
                    diskSegmentStrategy: e.target.value as SegmentStrategyId,
                  })
                }
                className="mt-1 w-full px-2.5 py-1.5 rounded-lg bg-[#16161B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
              >
                {SEGMENT_STRATEGIES.map((seg) => (
                  <option key={seg.id} value={seg.id}>
                    {seg.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 1-Click Storage Efficiency Optimizer Profiles */}
          <div className="space-y-2">
            <span className="block text-xs text-[#A1A1AA]">
              1-Click Filesize Optimization Profiles (Optimized for Long 100GB+ Recordings)
            </span>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {STORAGE_OPTIMIZER_PROFILES.map((prof) => {
                const isSelected =
                  settings.format === prof.format &&
                  settings.storagePreset === prof.storagePreset &&
                  settings.videoBitrateKbps === prof.videoBitrateKbps;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    data-testid={`storage-profile-${prof.id}`}
                    onClick={() =>
                      onUpdateSettings({
                        format: prof.format,
                        storagePreset: prof.storagePreset,
                        videoBitrateKbps: prof.videoBitrateKbps,
                        diskSegmentStrategy: prof.segmentStrategy,
                        activePresetId: 'custom',
                      })
                    }
                    className={`text-left p-3.5 rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-[#34D399]/50 bg-[#10B981]/10'
                        : 'border-white/[0.07] bg-[#0D0D10] hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#FAFAFA]">{prof.label}</span>
                      <span className="font-mono text-[11px] text-[#34D399]">{prof.badge}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#A1A1AA] leading-relaxed">
                      {prof.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Marathon Safety: Low-Disk Warning & Crash Guard */}
          <div
            data-testid="marathon-safety-settings"
            className="pt-4 border-t border-white/[0.06] grid grid-cols-1 md:grid-cols-2 gap-4 items-center"
          >
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.07]">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FAFAFA]">
                  <ShieldAlert className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                  <label htmlFor="set-low-disk-gb">Low-Disk Warning Threshold</label>
                </div>
                <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                  Alerts inside the Private HUD when free space drops below this mark.
                </p>
              </div>
              <select
                id="set-low-disk-gb"
                data-testid="low-disk-threshold-select"
                value={settings.lowDiskWarningGb}
                onChange={(e) =>
                  onUpdateSettings({ lowDiskWarningGb: Number(e.target.value) })
                }
                className="px-2.5 py-1.5 rounded-lg bg-[#16161B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30 shrink-0"
              >
                <option value={10}>10 GB</option>
                <option value={15}>15 GB</option>
                <option value={25}>25 GB</option>
                <option value={50}>50 GB</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.07]">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#FAFAFA]">
                  Critical Low-Disk Auto-Pause &amp; Crash Recovery
                </div>
                <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                  Auto-pauses below 2 GB free &amp; scans OPFS on launch to rescue interrupted recordings.
                </p>
              </div>
              <ToggleSwitch
                checked={settings.autoPauseOnLowDisk}
                onChange={(v) => onUpdateSettings({ autoPauseOnLowDisk: v })}
                ariaLabel="Auto-pause recording if disk becomes critically low"
              />
            </div>
          </div>
        </section>

        {/* Smart SSD Quota & Auto-Cleanup Manager */}
        {(() => {
          const quota = settings.diskQuota || DEFAULT_DISK_QUOTA_CONFIG;
          const usedBytes = diskCleanupPlan?.totalBytes || 0;
          const budgetBytes = Math.max(1, quota.maxBudgetGb * 1024 * 1024 * 1024);
          const pct = Math.min(100, Math.round((usedBytes / budgetBytes) * 100));
          const updateQuota = (patch: Partial<typeof quota>) =>
            onUpdateSettings({ diskQuota: { ...quota, ...patch } });
          return (
            <section
              data-testid="ssd-quota-panel"
              className="rounded-2xl kexo-panel p-6 space-y-4 border border-white/[0.08]"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Trash2 className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                    <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                      Smart SSD Quota &amp; Auto-Cleanup Manager
                    </h2>
                  </div>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Automatically prunes oldest unstarred raw recordings when your SSD budget fills up while keeping starred highlights, clips, and replays safe.
                  </p>
                </div>
                <ToggleSwitch
                  checked={quota.enabled}
                  onChange={(v) => updateQuota({ enabled: v })}
                  ariaLabel="Enable Smart SSD Quota auto-cleanup"
                  testId="toggle-ssd-quota"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#0D0D10] border border-white/[0.07] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#A1A1AA]">Max SSD Recording Budget</span>
                    <span className="font-mono font-semibold text-[#FAFAFA]">
                      {quota.maxBudgetGb} GB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={2000}
                    step={10}
                    value={quota.maxBudgetGb}
                    onChange={(e) => updateQuota({ maxBudgetGb: Number(e.target.value) })}
                    aria-label="Max SSD recording budget in GB"
                    className="studio-slider w-full"
                  />
                  <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        pct > 90 ? 'bg-[#E11D48]' : pct > 70 ? 'bg-amber-400' : 'bg-[#34D399]'
                      }`}
                      style={{ width: `${Math.max(2, pct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
                    <span>Used: {formatBytes(usedBytes)}</span>
                    <span>
                      {diskCleanupPlan?.protectedCount ?? 0} protected ·{' '}
                      {diskCleanupPlan?.toDeleteIds.length ?? 0} prunable
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#0D0D10] border border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#E4E4E7]">Protect Starred Recordings</span>
                    <ToggleSwitch
                      checked={quota.protectStarred}
                      onChange={(v) => updateQuota({ protectStarred: v })}
                      ariaLabel="Protect starred recordings from auto-cleanup"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#E4E4E7]">Protect Clips, Replays &amp; Thumbnails</span>
                    <ToggleSwitch
                      checked={quota.protectClips}
                      onChange={(v) => updateQuota({ protectClips: v })}
                      ariaLabel="Protect clips and replays from auto-cleanup"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#E4E4E7]">Auto-Clean After Recording Stops</span>
                    <ToggleSwitch
                      checked={quota.autoRunAfterRecord}
                      onChange={(v) => updateQuota({ autoRunAfterRecord: v })}
                      ariaLabel="Run auto-cleanup when recording stops"
                    />
                  </div>
                </div>
              </div>

              {onRunDiskCleanup && (
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                  <span className="text-xs text-[#A1A1AA]">
                    {diskCleanupPlan && diskCleanupPlan.toDeleteIds.length > 0
                      ? `${diskCleanupPlan.toDeleteIds.length} old recording(s) can reclaim ${formatBytes(diskCleanupPlan.reclaimableBytes)}.`
                      : 'Your SSD library is currently within budget.'}
                  </span>
                  <button
                    type="button"
                    data-testid="settings-run-cleanup-btn"
                    onClick={onRunDiskCleanup}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.12] text-xs font-semibold text-[#FAFAFA] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>Run Cleanup Now</span>
                  </button>
                </div>
              )}
            </section>
          );
        })()}
              </>
            )}

            {activeCategory === 'video' && (
              <>
        {/* 1. Resolution (up to 8K + Vertical), Frame Rate, & 2027 Codecs */}
        <section className="rounded-2xl kexo-panel p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                Resolution, Frame Rate &amp; 2027 Encoding
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Supports up to 8K UHD landscape and 8K Vertical (9:16) with high-efficiency storage presets.
              </p>
            </div>

            <div
              role="group"
              aria-label="Output orientation"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D0D10] border border-white/[0.07] self-start sm:self-auto shrink-0"
            >
              <button
                type="button"
                onClick={() => handleOrientationSwitch('landscape')}
                aria-pressed={orientationTab === 'landscape'}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  orientationTab === 'landscape'
                    ? 'bg-white/[0.12] text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                Landscape (16:9)
              </button>
              <button
                type="button"
                onClick={() => handleOrientationSwitch('vertical')}
                aria-pressed={orientationTab === 'vertical'}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  orientationTab === 'vertical'
                    ? 'bg-white/[0.12] text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                Vertical (9:16)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="set-resolution" className="block text-xs text-[#A1A1AA] mb-1.5">
                Output Resolution
              </label>
              <select
                id="set-resolution"
                value={settings.resolution}
                onChange={(e) => handleResolutionChange(e.target.value as ResolutionId)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
              >
                {filteredResolutions.map((res) => (
                  <option key={res.id} value={res.id}>
                    {res.label}
                  </option>
                ))}
                <option value="custom">Custom Dimensions (W × H)</option>
              </select>
            </div>

            <div>
              <label htmlFor="set-fps" className="block text-xs text-[#A1A1AA] mb-1.5">
                Target Frame Rate
              </label>
              <select
                id="set-fps"
                value={settings.fps}
                onChange={(e) =>
                  onUpdateSettings({ fps: Number(e.target.value), activePresetId: 'custom' })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
              >
                <option value={24}>24 fps (Cinema)</option>
                <option value={30}>30 fps (Lowest Storage)</option>
                <option value={60}>60 fps (Gameplay Standard)</option>
                <option value={90}>90 fps (Smooth High-FPS)</option>
                <option value={120}>120 fps (High-Refresh Esports)</option>
                {![24, 30, 60, 90, 120].includes(settings.fps) && (
                  <option value={settings.fps}>{settings.fps} fps (Custom)</option>
                )}
              </select>
            </div>

            <div>
              <label htmlFor="set-replay" className="block text-xs text-[#A1A1AA] mb-1.5">
                Replay Buffer Window
              </label>
              <select
                id="set-replay"
                data-testid="replay-buffer-window-select"
                value={settings.replayBufferSeconds}
                onChange={(e) =>
                  onUpdateSettings({
                    replayBufferSeconds: Number(
                      e.target.value
                    ) as StudioSettings['replayBufferSeconds'],
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
              >
                <option value={15}>15 seconds (60fps)</option>
                <option value={30}>30 seconds (60fps)</option>
                <option value={60}>60 seconds (60fps)</option>
                <option value={120}>2 minutes (60fps)</option>
                <option value={300}>5 minutes (60fps)</option>
              </select>
            </div>
          </div>

          {settings.resolution === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#0D0D10] border border-white/[0.08]">
              <div>
                <label htmlFor="set-custom-width" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Custom Width (px · 320–7680)
                </label>
                <input
                  id="set-custom-width"
                  type="number"
                  min={320}
                  max={7680}
                  step={2}
                  value={settings.customWidth ?? 2560}
                  onChange={(e) =>
                    onUpdateSettings({
                      resolution: 'custom',
                      customWidth: Number(e.target.value) || 1920,
                      activePresetId: 'custom',
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#141418] border border-white/[0.09] text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label htmlFor="set-custom-height" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Custom Height (px · 320–7680)
                </label>
                <input
                  id="set-custom-height"
                  type="number"
                  min={320}
                  max={7680}
                  step={2}
                  value={settings.customHeight ?? 1080}
                  onChange={(e) =>
                    onUpdateSettings({
                      resolution: 'custom',
                      customHeight: Number(e.target.value) || 1080,
                      activePresetId: 'custom',
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#141418] border border-white/[0.09] text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                />
              </div>
            </div>
          )}

          {/* Codec & Container Selector */}
          <div className="space-y-2.5">
            <span className="block text-xs text-[#A1A1AA]">
              Recording Format &amp; Codec (Best Quality / Lowest Resources / Least Storage)
            </span>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {RECORDING_FORMATS.map((fmt) => {
                const selected = settings.format === fmt.id;
                const status = formatStatuses.find((s) => s.id === fmt.id);
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ format: fmt.id as RecordingFormatId })}
                    aria-pressed={selected}
                    className={`text-left p-3.5 rounded-xl border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 ${
                      selected
                        ? 'border-white/30 bg-white/[0.07]'
                        : 'border-white/[0.07] bg-[#0D0D10] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#FAFAFA]">{fmt.codecLabel}</span>
                      <span className="font-mono text-[11px] text-[#71717A]">.{fmt.extension}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#A1A1AA] leading-relaxed">{fmt.summary}</p>
                    <div className="mt-2 flex items-center justify-between text-[10px] text-[#D4D4D8]">
                      <span>{fmt.resourceProfile}</span>
                      <span className={status?.nativeSupported ? 'text-[#34D399]' : 'text-[#71717A]'}>
                        {status?.nativeSupported ? 'Native Ready' : 'Auto Fallback'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Storage Efficiency Preset + Live Bitrate & Storage Calculator */}
          <div className="pt-4 border-t border-white/[0.06] space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D0D10] border border-white/[0.07] self-start">
                {(
                  [
                    { id: 'ultra-efficiency', label: 'Ultra Efficiency' },
                    { id: 'balanced', label: 'Balanced' },
                    { id: 'archive-quality', label: 'Max Quality' },
                  ] as { id: StoragePresetId; label: string }[]
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateSettings({ storagePreset: preset.id })}
                    aria-pressed={settings.storagePreset === preset.id}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      settings.storagePreset === preset.id
                        ? 'bg-white/[0.12] text-[#FAFAFA]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#D4D4D8]">
                <span>Effective: {storageEst.effectiveBitrateKbps.toLocaleString()} kbps</span>
                <span aria-hidden="true" className="text-[#52525B]">·</span>
                <span className="text-[#34D399]">{storageEst.mbPerMinute} MB/min</span>
                <span aria-hidden="true" className="text-[#52525B]">·</span>
                <span>{storageEst.gbPerHour} GB/hr</span>
                {availableStorageBytes !== null && (
                  <>
                    <span aria-hidden="true" className="text-[#52525B]">·</span>
                    <span className="text-[#A1A1AA]">
                      {formatBytes(availableStorageBytes)} free
                    </span>
                  </>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="set-bitrate" className="text-[#A1A1AA]">
                  Base Target Video Bitrate
                </label>
                <span className="font-mono text-[#FAFAFA]">
                  {settings.videoBitrateKbps.toLocaleString()} kbps
                </span>
              </div>
              <input
                id="set-bitrate"
                type="range"
                min={2000}
                max={120000}
                step={500}
                value={settings.videoBitrateKbps}
                onChange={(e) =>
                  onUpdateSettings({ videoBitrateKbps: Number(e.target.value), activePresetId: 'custom' })
                }
                className="studio-slider w-full"
              />
            </div>

            {/* OBS Advanced Encoder Controls */}
            <div className="pt-4 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="set-rate-control" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Rate Control
                </label>
                <select
                  id="set-rate-control"
                  value={settings.rateControl}
                  onChange={(e) =>
                    onUpdateSettings({
                      rateControl: e.target.value as RateControlMode,
                      activePresetId: 'custom',
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                >
                  <option value="CQP">CQP (Best Local Quality)</option>
                  <option value="CBR">CBR (Live Streaming)</option>
                  <option value="VBR">VBR (Variable Bitrate)</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label htmlFor="set-cq" className="text-[#A1A1AA]">
                    CQ / CRF Level
                  </label>
                  <span className="font-mono text-[#FAFAFA]">CQ {settings.cqLevel}</span>
                </div>
                <input
                  id="set-cq"
                  type="range"
                  min={14}
                  max={28}
                  step={1}
                  disabled={settings.rateControl !== 'CQP'}
                  value={settings.cqLevel}
                  onChange={(e) =>
                    onUpdateSettings({ cqLevel: Number(e.target.value), activePresetId: 'custom' })
                  }
                  className="studio-slider w-full mt-2 disabled:opacity-40"
                />
              </div>

              <div>
                <label htmlFor="set-downscale" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Downscale Filter
                </label>
                <select
                  id="set-downscale"
                  value={settings.downscaleFilter}
                  onChange={(e) =>
                    onUpdateSettings({
                      downscaleFilter: e.target.value as DownscaleFilter,
                      activePresetId: 'custom',
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                >
                  <option value="lanczos">Lanczos (36-sample sharp)</option>
                  <option value="bicubic">Bicubic (Balanced)</option>
                  <option value="bilinear">Bilinear (Fastest)</option>
                </select>
              </div>

              <div>
                <label htmlFor="set-hw-enc" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Hardware Encoder Target
                </label>
                <select
                  id="set-hw-enc"
                  value={settings.hardwareEncoder}
                  onChange={(e) =>
                    onUpdateSettings({
                      hardwareEncoder: e.target.value as HardwareEncoderTarget,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                >
                  <option value="auto">Auto-Detect GPU</option>
                  <option value="nvenc">NVIDIA NVENC (Win / Linux)</option>
                  <option value="amf">AMD AMF / VCN</option>
                  <option value="videotoolbox">Apple VideoToolbox (macOS)</option>
                  <option value="vaapi">Linux VA-API / PipeWire</option>
                  <option value="quicksync">Intel QuickSync (QSV)</option>
                </select>
              </div>
            </div>

            {/* Crash-Proof Fragmented MP4 & Windows Auto-HDR Tone Mapping */}
            <div className="pt-4 border-t border-white/[0.06] grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#FAFAFA]">
                    Crash-Proof Fragmented MP4 (fMP4)
                  </div>
                  <p className="text-[11px] text-[#A1A1AA] mt-0.5 leading-relaxed">
                    Writes self-contained 2-second MP4 fragments straight to your SSD so recordings stay playable even after a PC crash or power cut.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.crashSafeFragmentedMp4 !== false}
                  onChange={(v) => onUpdateSettings({ crashSafeFragmentedMp4: v })}
                  ariaLabel="Enable Crash-Proof Fragmented MP4 recording"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="set-hdr-tonemap" className="text-xs font-semibold text-[#FAFAFA]">
                    HDR-to-SDR Tone Mapping
                  </label>
                  <span className="font-mono text-[10px] text-[#38BDF8]">
                    {settings.hdrToneMapping === 'off' ? 'SDR Native' : 'Auto-HDR Fix'}
                  </span>
                </div>
                <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
                  Fixes washed-out or blown-out highlights when gaming with Windows Auto-HDR enabled.
                </p>
                <select
                  id="set-hdr-tonemap"
                  data-testid="hdr-tonemap-select"
                  value={settings.hdrToneMapping || 'off'}
                  onChange={(e) =>
                    onUpdateSettings({
                      hdrToneMapping: e.target.value as StudioSettings['hdrToneMapping'],
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-[#141418] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                >
                  <option value="off">Off (Standard SDR Monitor — Zero-Copy)</option>
                  <option value="auto-sdr">Auto SDR Balance (Windows Auto-HDR)</option>
                  <option value="filmic">Filmic Gaming (Deep Shadows &amp; Highlights)</option>
                </select>
              </div>
            </div>

            {/* Native GPU Direct Capture Engine (AV1 & HEVC 10-bit) + Session Encoding Health Guard */}
            <div className="pt-4 border-t border-white/[0.06] grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Native GPU Direct Capture Engine */}
              <div
                data-testid="native-gpu-capture-panel"
                className="p-4 rounded-xl bg-[#0D0D10] border border-white/[0.08] space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-3.5 h-3.5 text-[#34D399] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-[#FAFAFA]">
                        Native GPU Direct Capture (AV1 &amp; HEVC 10-bit)
                      </span>
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] mt-1 leading-relaxed">
                      Bypasses browser compositing on Kexo Desktop using Windows DXGI Desktop Duplication (<span className="font-mono text-[#E4E4E7]">ddagrab</span>) straight into NVENC / AMF / QSV hardware encoders and SSD fMP4.
                    </p>
                  </div>
                  <div data-testid="native-gpu-capture-toggle" className="shrink-0">
                    <ToggleSwitch
                      checked={Boolean(settings.nativeGpuDirectCapture)}
                      onChange={(v) => onUpdateSettings({ nativeGpuDirectCapture: v })}
                      ariaLabel="Enable Native GPU Direct Capture Engine"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label
                      htmlFor="set-native-gpu-codec"
                      className="text-[11px] text-[#A1A1AA]"
                    >
                      Hardware Codec Profile
                    </label>
                    <span className="font-mono text-[10px] text-[#A1A1AA] whitespace-nowrap">
                      {gpuCaps ? (
                        gpuCaps.available ? (
                          <span className="text-[#34D399]">
                            {gpuCaps.supportsAv1Gpu
                              ? 'AV1 GPU Ready'
                              : gpuCaps.supportsHevc10Bit
                                ? 'HEVC 10-bit Ready'
                                : 'GPU H.264 Ready'}
                            {gpuCaps.supportsDdagrab ? ' · DXGI' : ''}
                          </span>
                        ) : (
                          <span className="text-amber-300">Install FFmpeg for Native GPU</span>
                        )
                      ) : (
                        <span>Desktop App Engine</span>
                      )}
                    </span>
                  </div>
                  <select
                    id="set-native-gpu-codec"
                    data-testid="native-gpu-codec-select"
                    value={settings.nativeGpuCaptureCodec || 'hevc-8bit'}
                    onChange={(e) =>
                      onUpdateSettings({
                        nativeGpuCaptureCodec: e.target.value as NativeGpuCaptureCodec,
                      })
                    }
                    className="w-full px-3 py-1.5 rounded-lg bg-[#141418] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                  >
                    <option value="hevc-8bit">H.265 / HEVC 8-bit GPU (.mp4 · 2K60 Recommended)</option>
                    <option value="h264-8bit">H.264 8-bit GPU (.mp4 · Universal Compatibility)</option>
                    <option value="hevc-10bit">H.265 / HEVC 10-bit HDR GPU (.mp4)</option>
                    <option value="av1-8bit">AV1 8-bit GPU (High Compression)</option>
                    <option value="av1-10bit">AV1 10-bit HDR GPU (RTX 40/50 · RX 7000 · Arc)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="set-nvenc-profile"
                    className="block text-[11px] text-[#A1A1AA] mb-1"
                  >
                    NVENC Tuning Profile (OBS Engine)
                  </label>
                  <select
                    id="set-nvenc-profile"
                    data-testid="nvenc-profile-select"
                    value={settings.nvencProfile || 'safe-gaming'}
                    onChange={(e) =>
                      onUpdateSettings({
                        nvencProfile: e.target.value as ObsNvencProfileId,
                      })
                    }
                    className="w-full px-3 py-1.5 rounded-lg bg-[#141418] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                  >
                    {OBS_NVENC_PROFILE_LIST.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.label} — {profile.shortLabel}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-[#71717A] leading-relaxed">
                    {
                      OBS_NVENC_PROFILE_LIST.find(
                        (p) => p.id === (settings.nvencProfile || 'safe-gaming')
                      )?.tagline
                    }
                  </p>
                </div>
              </div>

              {/* Session Encoding Health & Bottleneck Guard */}
              <div
                data-testid="encoding-health-panel"
                className="p-4 rounded-xl bg-[#0D0D10] border border-white/[0.08] flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Activity
                        className={`w-3.5 h-3.5 shrink-0 ${
                          !sessionHealth || sessionHealth.status === 'healthy'
                            ? 'text-[#34D399]'
                            : 'text-amber-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-semibold text-[#FAFAFA]">
                        Session Encoding Health &amp; Bottleneck Guard
                      </span>
                    </div>
                    <p className="text-[11px] text-[#E4E4E7] mt-1 font-medium">
                      {sessionHealth?.headline || 'Optimal Capture & Encoding Health'}
                    </p>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5 leading-relaxed">
                      {sessionHealth?.detail ||
                        'Continuously inspects GPU frame pacing, SSD write flush queues, and upload packet loss to prevent choppy recordings.'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      data-testid="encoding-health-score"
                      className={`font-mono text-lg font-bold tabular-nums ${
                        !sessionHealth || sessionHealth.score >= 85
                          ? 'text-[#34D399]'
                          : sessionHealth.score >= 60
                            ? 'text-amber-300'
                            : 'text-[#FB7185]'
                      }`}
                    >
                      {sessionHealth?.score ?? 100}
                    </div>
                    <div className="font-mono text-[9px] uppercase tracking-wider text-[#71717A]">
                      Health / 100
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <span className="text-[11px] text-[#A1A1AA] truncate">
                    {sessionHealth?.autoTuneSummary ||
                      'Zero-Copy & Hardware Guard active — ready for 120 fps capture'}
                  </span>
                  <button
                    type="button"
                    data-testid="encoding-autotune-btn"
                    onClick={() => {
                      const patch: Partial<StudioSettings> = sessionHealth?.autoTunePatch || {
                        zeroCopyCapture: true,
                        crashSafeFragmentedMp4: true,
                        rateControl: 'VBR',
                        cqLevel: 18,
                      };
                      if (onApplyAutoTune) {
                        onApplyAutoTune(patch);
                      } else {
                        onUpdateSettings(patch);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-[11px] font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0"
                  >
                    {sessionHealth?.autoTunePatch ? 'Auto-Tune Now' : 'Apply Optimal Guard'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Game Recognition & Auto File Naming */}
        <section className="rounded-2xl kexo-panel p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                Game Recognition &amp; Automatic File Naming
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Detects the captured game window title automatically and stamps every recording with game name, date, and time.
              </p>
            </div>
            <div className="inline-flex items-center gap-2.5 text-xs text-[#E4E4E7] shrink-0">
              <span>Auto-detect window</span>
              <ToggleSwitch
                checked={settings.autoDetectGame}
                onChange={(v) => onUpdateSettings({ autoDetectGame: v })}
                ariaLabel="Auto-detect game from captured window"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label htmlFor="set-game-name" className="block text-xs text-[#A1A1AA] mb-1.5">
                Current / Default Game Title
              </label>
              <input
                id="set-game-name"
                type="text"
                list="settings-known-games"
                value={settings.activeGameName}
                onChange={(e) => onUpdateSettings({ activeGameName: e.target.value })}
                placeholder="Any game title..."
                className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm text-[#FAFAFA] focus:outline-none focus:border-white/30"
              />
              <datalist id="settings-known-games">
                {KNOWN_GAMES.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-[#0D0D10] border border-white/[0.07]">
              <div className="text-[11px] text-[#71717A]">Output Filename Preview</div>
              <div className="font-mono text-xs text-[#FAFAFA] truncate mt-0.5">
                {sampleFile.filename}
              </div>
            </div>
          </div>

          {/* True Auto-Record on Game Launch (Windows Companion) */}
          <div
            data-testid="auto-record-settings-panel"
            className="pt-4 border-t border-white/[0.06] space-y-3"
          >
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
              <h3 className="text-xs font-semibold text-[#FAFAFA]">
                Auto-Record on Game Launch (Windows Companion)
              </h3>
            </div>
            <p className="text-[11px] text-[#A1A1AA]">
              When Kexo Windows Companion detects a supported game launching, automatically arm your scene, HUD, and recording — and save cleanly when you exit the game.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] text-xs text-[#E4E4E7]">
                <span>Auto-start recording on game launch</span>
                <ToggleSwitch
                  checked={settings.autoRecordOnGameLaunch}
                  onChange={(v) => onUpdateSettings({ autoRecordOnGameLaunch: v })}
                  ariaLabel="Auto-start recording on game launch"
                />
              </div>
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] text-xs text-[#E4E4E7]">
                <span>Auto-stop &amp; save when game closes</span>
                <ToggleSwitch
                  checked={settings.autoRecordStopOnGameExit}
                  onChange={(v) => onUpdateSettings({ autoRecordStopOnGameExit: v })}
                  ariaLabel="Auto-stop and save recording when game closes"
                />
              </div>
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] text-xs text-[#E4E4E7]">
                <span>Auto-switch to Gameplay scene</span>
                <ToggleSwitch
                  checked={settings.autoSwitchGameplayScene}
                  onChange={(v) => onUpdateSettings({ autoSwitchGameplayScene: v })}
                  ariaLabel="Auto-switch to Gameplay scene on game launch"
                />
              </div>
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] text-xs text-[#E4E4E7]">
                <span>Auto-arm Replay Buffer on game launch</span>
                <ToggleSwitch
                  checked={settings.autoRecordReplayBuffer}
                  onChange={(v) => onUpdateSettings({ autoRecordReplayBuffer: v })}
                  ariaLabel="Auto-arm Replay Buffer on game launch"
                />
              </div>
            </div>
          </div>
        </section>
              </>
            )}

            {activeCategory === 'hud-hotkeys' && (
              <>
        {/* 3. Private Non-Recorded In-Game HUD Overlay */}
        <section className="rounded-2xl kexo-panel p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  Private Performance HUD Overlay
                </h2>
                <span className="inline-flex items-center gap-1 text-xs text-[#A1A1AA]">
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Visible only to you · Never recorded</span>
                </span>
              </div>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Floats strictly above the video canvas in a separate DOM layer so FPS, storage, and timer never burn into exported gameplay.
              </p>
            </div>
            <div className="inline-flex items-center gap-2.5 text-xs text-[#E4E4E7] shrink-0">
              <span>Show Private HUD</span>
              <ToggleSwitch
                checked={settings.privateHud.enabled}
                onChange={(v) => updateHud({ enabled: v })}
                ariaLabel="Show Private HUD"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="hud-corner" className="block text-xs text-[#A1A1AA] mb-1.5">
                Overlay Corner
              </label>
              <select
                id="hud-corner"
                value={settings.privateHud.corner}
                onChange={(e) => updateHud({ corner: e.target.value as HudCorner })}
                className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm text-[#FAFAFA] focus:outline-none focus:border-white/30"
              >
                <option value="top-left">Top Left</option>
                <option value="top-right">Top Right</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="bottom-right">Bottom Right</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="hud-opacity" className="text-[#A1A1AA]">
                  HUD Opacity
                </label>
                <span className="font-mono text-[#FAFAFA]">{settings.privateHud.opacity}%</span>
              </div>
              <input
                id="hud-opacity"
                type="range"
                min={40}
                max={100}
                step={5}
                value={settings.privateHud.opacity}
                onChange={(e) => updateHud({ opacity: Number(e.target.value) })}
                className="studio-slider w-full mt-2"
              />
            </div>

            <div className="flex items-center justify-between pt-5 text-xs text-[#E4E4E7]">
              <span>Compact single-row bar</span>
              <ToggleSwitch
                checked={settings.privateHud.compact}
                onChange={(v) => updateHud({ compact: v })}
                ariaLabel="Compact single-row HUD bar"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-6 text-xs text-[#D4D4D8]">
            <div className="inline-flex items-center gap-2.5">
              <ToggleSwitch
                checked={settings.privateHud.showGameName}
                onChange={(v) => updateHud({ showGameName: v })}
                ariaLabel="Show game name in Private HUD"
              />
              <span>Game Name</span>
            </div>
            <div className="inline-flex items-center gap-2.5">
              <ToggleSwitch
                checked={settings.privateHud.showFps}
                onChange={(v) => updateHud({ showFps: v })}
                ariaLabel="Show live FPS in Private HUD"
              />
              <span>Live FPS</span>
            </div>
            <div className="inline-flex items-center gap-2.5">
              <ToggleSwitch
                checked={settings.privateHud.showStorage}
                onChange={(v) => updateHud({ showStorage: v })}
                ariaLabel="Show storage in Private HUD"
              />
              <span>Storage &amp; File Size</span>
            </div>
            <div className="inline-flex items-center gap-2.5">
              <ToggleSwitch
                checked={settings.privateHud.showTimer}
                onChange={(v) => updateHud({ showTimer: v })}
                ariaLabel="Show recording timer in Private HUD"
              />
              <span>Recording Time</span>
            </div>
            <div className="inline-flex items-center gap-2.5" data-testid="hud-show-chat-toggle">
              <ToggleSwitch
                checked={settings.privateHud.showInGameChat !== false}
                onChange={(v) => updateHud({ showInGameChat: v })}
                ariaLabel="Show transparent in-game chat feed in Private HUD"
              />
              <span>In-Game Chat Feed</span>
            </div>
          </div>
        </section>

        {/* 4. Configurable Shortcuts for Record, Pause, Stop & HUD */}
        <section className="rounded-2xl kexo-panel p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                Configurable Keyboard Shortcuts
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Click any shortcut to press a new key or modifier combo (e.g. F9, Ctrl+Shift+R, Alt+P). Press Esc to cancel.
              </p>
            </div>
            <div className="inline-flex items-center gap-2.5 text-xs text-[#E4E4E7] shrink-0">
              <span>Enabled</span>
              <ToggleSwitch
                checked={settings.hotkeysEnabled}
                onChange={(v) => onUpdateSettings({ hotkeysEnabled: v })}
                ariaLabel="Enable keyboard shortcuts"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                ['startRecord', 'Start / Stop Recording'],
                ['pauseResume', 'Pause / Resume'],
                ['stopRecord', 'Explicit Stop'],
                ['toggleHud', 'Toggle Private HUD'],
                ['privacyShield', 'Privacy Shield (Boss Key)'],
                ['screenshot', 'Capture Screenshot'],
                ['saveReplay', 'Save Replay Clip'],
                ['toggleMuteMic', 'Mute Microphone'],
                ['transition', 'Studio Transition'],
              ] as [keyof StudioSettings['hotkeys'], string][]
            ).map(([hkKey, label]) => {
              const isCapturing = capturingKey === hkKey;
              return (
                <div
                  key={hkKey}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#0D0D10] border border-white/[0.07]"
                >
                  <span className="text-xs text-[#D4D4D8] truncate">{label}</span>
                  <button
                    type="button"
                    data-testid={`hotkey-btn-${hkKey}`}
                    onClick={() => setCapturingKey(isCapturing ? null : hkKey)}
                    aria-label={`Rebind ${label} shortcut (currently ${settings.hotkeys[hkKey]})`}
                    className={`min-w-[68px] px-2.5 py-1 rounded-lg border font-mono text-xs transition-colors whitespace-nowrap shrink-0 ${
                      isCapturing
                        ? 'bg-[#FAFAFA] border-[#FAFAFA] text-[#09090B] font-semibold'
                        : 'bg-[#18181D] border-white/[0.1] text-[#FAFAFA] hover:border-white/30'
                    }`}
                  >
                    {isCapturing ? 'Press...' : settings.hotkeys[hkKey]}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
              </>
            )}

            {activeCategory === 'audio' && (
              <>
        {/* 5. Audio & Canvas Preferences */}
        <section className="rounded-2xl kexo-panel p-6 space-y-4">
          <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">Audio &amp; Canvas Workspace</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-sample-rate" className="block text-xs text-[#A1A1AA] mb-1.5">
                Audio Sample Rate
              </label>
              <select
                id="set-sample-rate"
                value={settings.audioSampleRate}
                onChange={(e) =>
                  onUpdateSettings({
                    audioSampleRate: Number(e.target.value) as StudioSettings['audioSampleRate'],
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
              >
                <option value={48000}>48 kHz (Broadcast Standard)</option>
                <option value={44100}>44.1 kHz</option>
              </select>
            </div>

            <div>
              <label htmlFor="set-audio-ch" className="block text-xs text-[#A1A1AA] mb-1.5">
                Channel Layout
              </label>
              <select
                id="set-audio-ch"
                value={settings.audioChannels}
                onChange={(e) =>
                  onUpdateSettings({
                    audioChannels: e.target.value as StudioSettings['audioChannels'],
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm text-[#FAFAFA] focus:outline-none focus:border-white/30"
              >
                <option value="stereo">Stereo (2.0)</option>
                <option value="mono">Mono (1.0)</option>
              </select>
            </div>
          </div>

          {/* Smart Audio: Voice Auto-Ducking & Split Track Recording */}
          <div
            data-testid="smart-audio-settings-panel"
            className="pt-4 border-t border-white/[0.06] space-y-3"
          >
            <div className="flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#93C5FD]" aria-hidden="true" />
              <h3 className="text-xs font-semibold text-[#FAFAFA]">
                Smart Audio: Voice Auto-Ducking &amp; Split Track Recording
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#FAFAFA]">Voice Auto-Ducking</div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                      Lowers loud game/desktop audio smoothly whenever you speak into your mic.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.audioDuckingEnabled}
                    onChange={(v) => onUpdateSettings({ audioDuckingEnabled: v })}
                    ariaLabel="Enable Voice Auto-Ducking"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="set-ducking-db" className="text-[#A1A1AA]">
                      Ducking Attenuation
                    </label>
                    <span className="font-mono text-[#FAFAFA]">
                      -{Math.abs(settings.audioDuckingAmountDb)} dB
                    </span>
                  </div>
                  <input
                    id="set-ducking-db"
                    data-testid="ducking-amount-slider"
                    type="range"
                    min={3}
                    max={18}
                    step={1}
                    disabled={!settings.audioDuckingEnabled}
                    value={Math.min(18, Math.max(3, Math.abs(settings.audioDuckingAmountDb)))}
                    onChange={(e) =>
                      onUpdateSettings({ audioDuckingAmountDb: -Math.abs(Number(e.target.value)) })
                    }
                    className="studio-slider w-full disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#FAFAFA]">
                      Multi-Track Audio Stems (Master + Game + Mic)
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                      Saves separate 320 kbps Game Audio and Microphone stems directly to your SSD alongside your MP4 so you can mute teammates or rebalance audio in Premiere &amp; DaVinci Resolve.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.splitAudioTracksEnabled}
                    onChange={(v) => onUpdateSettings({ splitAudioTracksEnabled: v })}
                    ariaLabel="Record multi-track game and microphone audio stems"
                  />
                </div>
                <div className="text-[11px] font-mono text-[#71717A]">
                  Stems: <span className="text-[#D4D4D8]">_MicTrack.webm · _Game_Track.webm</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#FAFAFA]">
                      Mic Noise Gate (Keyboard &amp; Fan Suppressor)
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                      Silences mechanical keyboard clicks and PC fan hum automatically between voice phrases while keeping callouts clear.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.micNoiseGateEnabled !== false}
                    onChange={(v) => onUpdateSettings({ micNoiseGateEnabled: v })}
                    ariaLabel="Enable microphone noise gate"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="set-noise-gate-db" className="text-[#A1A1AA]">
                      Gate Open Threshold
                    </label>
                    <span className="font-mono text-[#FAFAFA]">
                      {settings.micNoiseGateThresholdDb ?? -44} dB
                    </span>
                  </div>
                  <input
                    id="set-noise-gate-db"
                    data-testid="mic-noise-gate-slider"
                    type="range"
                    min={-60}
                    max={-24}
                    step={2}
                    disabled={settings.micNoiseGateEnabled === false}
                    value={settings.micNoiseGateThresholdDb ?? -44}
                    onChange={(e) =>
                      onUpdateSettings({ micNoiseGateThresholdDb: Number(e.target.value) })
                    }
                    className="studio-slider w-full disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#FAFAFA]">
                      Audio-Spike Auto-Highlights
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                      Automatically drops a Hype Highlight chapter marker whenever your mic spikes during clutch moments.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.autoHighlightOnAudioSpike}
                    onChange={(v) => onUpdateSettings({ autoHighlightOnAudioSpike: v })}
                    ariaLabel="Enable Audio-Spike Auto-Highlights"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="set-spike-threshold" className="text-[#A1A1AA]">
                      Spike Trigger Threshold
                    </label>
                    <span className="font-mono text-[#FAFAFA]">
                      {Math.round((settings.audioSpikeThreshold ?? 0.74) * 100)}% peak
                    </span>
                  </div>
                  <input
                    id="set-spike-threshold"
                    type="range"
                    min={45}
                    max={95}
                    step={5}
                    disabled={!settings.autoHighlightOnAudioSpike}
                    value={Math.round((settings.audioSpikeThreshold ?? 0.74) * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ audioSpikeThreshold: Number(e.target.value) / 100 })
                    }
                    className="studio-slider w-full disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#FAFAFA]">
                      Simultaneous Dual-Canvas (16:9 + 9:16)
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                      Records a ready-to-post 9:16 Vertical Short at the exact same time as your 16:9 landscape master.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.dualCanvasVerticalEnabled}
                    onChange={(v) => onUpdateSettings({ dualCanvasVerticalEnabled: v })}
                    ariaLabel="Enable simultaneous Dual-Canvas 16:9 and 9:16 recording"
                  />
                </div>
                <div>
                  <label htmlFor="set-dual-framing" className="block text-[11px] text-[#A1A1AA] mb-1">
                    Vertical 9:16 Layout
                  </label>
                  <select
                    id="set-dual-framing"
                    disabled={!settings.dualCanvasVerticalEnabled}
                    value={settings.dualCanvasFraming || 'split-cam'}
                    onChange={(e) =>
                      onUpdateSettings({
                        dualCanvasFraming: e.target.value as StudioSettings['dualCanvasFraming'],
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#16161B] border border-white/[0.1] text-xs text-[#FAFAFA] focus:outline-none disabled:opacity-40"
                  >
                    <option value="split-cam">Split Cam (Facecam Top + Gameplay Bottom)</option>
                    <option value="center">Center Crop (9:16)</option>
                    <option value="gameplay-focus">Action Zoom (Crosshair Focus)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* 1-Click Pro Broadcast Vocal Chain (HPF -> 3-Band EQ -> De-Esser -> Limiter) */}
          <div
            data-testid="vocal-chain-panel"
            className="pt-4 border-t border-white/[0.06] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                <div>
                  <h3 className="text-xs font-semibold text-[#FAFAFA]">
                    1-Click Pro Broadcast Vocal Chain (Live DSP)
                  </h3>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Real-time High-Pass Filter, 3-Band EQ, 6.5 kHz De-Esser, and Brickwall Limiter built directly into the Kexo audio engine.
                  </p>
                </div>
              </div>
              <div className="inline-flex items-center gap-2 text-xs text-[#E4E4E7]">
                <span>AI Voice Isolation</span>
                <ToggleSwitch
                  checked={vocalChain.aiVoiceIsolation}
                  onChange={(v) => updateVocalChain({ aiVoiceIsolation: v })}
                  ariaLabel="Enable AI voice isolation"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {VOCAL_CHAIN_PRESETS.map((preset) => {
                const active = vocalChain.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`vocal-preset-${preset.id}`}
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ vocalChain: { ...preset.config } })}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-white/[0.1] border-white/30 text-[#FAFAFA]'
                        : 'bg-[#0D0D10] border-white/[0.07] text-[#D4D4D8] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{preset.label}</div>
                    <div className="text-[10px] text-[#A1A1AA] mt-0.5 leading-snug">
                      {preset.tagline}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 p-3.5 rounded-xl bg-[#0D0D10] border border-white/[0.07]">
              <div>
                <div className="flex items-center justify-between text-[10px] mb-1">
                  <span className="text-[#A1A1AA]">High-Pass</span>
                  <span className="font-mono text-[#FAFAFA]">{vocalChain.highPassHz} Hz</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={180}
                  step={5}
                  aria-label="Vocal high-pass filter frequency"
                  value={vocalChain.highPassHz}
                  onChange={(e) => updateVocalChain({ highPassHz: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-[10px] mb-1">
                  <span className="text-[#A1A1AA]">EQ Low</span>
                  <span className="font-mono text-[#FAFAFA]">
                    {vocalChain.eqLowGainDb >= 0 ? `+${vocalChain.eqLowGainDb}` : vocalChain.eqLowGainDb} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-9}
                  max={9}
                  step={0.5}
                  aria-label="Vocal low EQ gain"
                  value={vocalChain.eqLowGainDb}
                  onChange={(e) => updateVocalChain({ eqLowGainDb: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-[10px] mb-1">
                  <span className="text-[#A1A1AA]">EQ Mid</span>
                  <span className="font-mono text-[#FAFAFA]">
                    {vocalChain.eqMidGainDb >= 0 ? `+${vocalChain.eqMidGainDb}` : vocalChain.eqMidGainDb} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-9}
                  max={9}
                  step={0.5}
                  aria-label="Vocal mid EQ gain"
                  value={vocalChain.eqMidGainDb}
                  onChange={(e) => updateVocalChain({ eqMidGainDb: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-[10px] mb-1">
                  <span className="text-[#A1A1AA]">EQ Air</span>
                  <span className="font-mono text-[#FAFAFA]">
                    {vocalChain.eqHighGainDb >= 0 ? `+${vocalChain.eqHighGainDb}` : vocalChain.eqHighGainDb} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-9}
                  max={9}
                  step={0.5}
                  aria-label="Vocal high EQ gain"
                  value={vocalChain.eqHighGainDb}
                  onChange={(e) => updateVocalChain({ eqHighGainDb: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-[10px] mb-1">
                  <span className="text-[#A1A1AA]">De-Esser</span>
                  <span className="font-mono text-[#FAFAFA]">{vocalChain.deEsserGainDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={0}
                  step={0.5}
                  aria-label="Vocal de-esser cut"
                  value={vocalChain.deEsserGainDb}
                  onChange={(e) => updateVocalChain({ deEsserGainDb: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-[10px] mb-1">
                  <span className="text-[#A1A1AA]">Limiter</span>
                  <span className="font-mono text-[#FAFAFA]">{vocalChain.limiterThresholdDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-9}
                  max={-0.5}
                  step={0.5}
                  aria-label="Vocal brickwall limiter threshold"
                  value={vocalChain.limiterThresholdDb}
                  onChange={(e) => updateVocalChain({ limiterThresholdDb: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
            </div>
          </div>

          {/* Per-App Windows Audio Isolation (No Voicemeeter) */}
          <div
            data-testid="per-app-audio-panel"
            className="pt-4 border-t border-white/[0.06] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                <div>
                  <h3 className="text-xs font-semibold text-[#FAFAFA]">
                    Per-App Audio Isolation (No Voicemeeter Required)
                  </h3>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Route Game, Discord, Spotify, and Browser independently to Stream, Recording, or Isolated Stems — keep Spotify in your headphones only for DMCA safety.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono text-[10px] text-[#A1A1AA]">
                  {appAudioSummary.isolatedStemsCount} Stems · {appAudioSummary.streamExcludedCount} DMCA-Safe
                </span>
                <ToggleSwitch
                  checked={settings.perAppAudioEnabled !== false}
                  onChange={(v) => onUpdateSettings({ perAppAudioEnabled: v })}
                  ariaLabel="Enable per-app audio isolation"
                />
              </div>
            </div>

            <div className="space-y-2">
              {appAudioRoutes.map((route) => {
                const isCustom = !DEFAULT_APP_AUDIO_ROUTES.some((d) => d.id === route.id);
                return (
                  <div
                    key={route.id}
                    data-testid={`app-route-${route.id}`}
                    className="p-3 rounded-xl bg-[#0D0D10] border border-white/[0.07] grid grid-cols-1 md:grid-cols-[minmax(160px,1.2fr)_minmax(120px,1fr)_auto] gap-3 items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[#FAFAFA] truncate">
                          {route.label}
                        </span>
                        <span className="font-mono text-[10px] text-[#71717A] truncate">
                          {route.processName}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateAppRoute(route.id, { muted: !route.muted })}
                        aria-label={route.muted ? `Unmute ${route.label}` : `Mute ${route.label}`}
                        className={`p-1.5 rounded-lg border transition-colors ${
                          route.muted
                            ? 'bg-[#E11D48]/15 border-[#E11D48]/35 text-[#FDA4AF]'
                            : 'bg-[#18181D] border-white/[0.08] text-[#D4D4D8] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {route.muted ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={-36}
                        max={6}
                        step={1}
                        disabled={route.muted}
                        aria-label={`${route.label} volume in dB`}
                        value={route.volumeDb}
                        onChange={(e) =>
                          updateAppRoute(route.id, { volumeDb: Number(e.target.value) })
                        }
                        className="studio-slider flex-1 disabled:opacity-40"
                      />
                      <span className="font-mono text-[10px] text-[#A1A1AA] w-10 text-right tabular-nums">
                        {route.volumeDb > 0 ? `+${route.volumeDb}` : route.volumeDb}dB
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 justify-end">
                      <button
                        type="button"
                        data-testid={`app-stream-${route.id}`}
                        aria-pressed={route.sendToStream}
                        onClick={() =>
                          updateAppRoute(route.id, { sendToStream: !route.sendToStream })
                        }
                        className={`px-2 py-1 rounded-md border text-[10px] font-semibold transition-colors ${
                          route.sendToStream
                            ? 'bg-[#10B981]/15 border-[#10B981]/35 text-[#34D399]'
                            : 'bg-[#18181D] border-white/[0.08] text-[#71717A] hover:text-[#D4D4D8]'
                        }`}
                      >
                        Stream {route.sendToStream ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        data-testid={`app-rec-${route.id}`}
                        aria-pressed={route.sendToRecording}
                        onClick={() =>
                          updateAppRoute(route.id, { sendToRecording: !route.sendToRecording })
                        }
                        className={`px-2 py-1 rounded-md border text-[10px] font-semibold transition-colors ${
                          route.sendToRecording
                            ? 'bg-[#38BDF8]/15 border-[#38BDF8]/35 text-[#7DD3FC]'
                            : 'bg-[#18181D] border-white/[0.08] text-[#71717A] hover:text-[#D4D4D8]'
                        }`}
                      >
                        Rec {route.sendToRecording ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        data-testid={`app-stem-${route.id}`}
                        aria-pressed={route.isolateStem}
                        onClick={() =>
                          updateAppRoute(route.id, { isolateStem: !route.isolateStem })
                        }
                        className={`px-2 py-1 rounded-md border text-[10px] font-semibold transition-colors ${
                          route.isolateStem
                            ? 'bg-[#A855F7]/15 border-[#A855F7]/35 text-[#D8B4FE]'
                            : 'bg-[#18181D] border-white/[0.08] text-[#71717A] hover:text-[#D4D4D8]'
                        }`}
                      >
                        Stem
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              appAudioRoutes: appAudioRoutes.filter((r) => r.id !== route.id),
                            })
                          }
                          aria-label={`Remove ${route.label}`}
                          className="p-1 rounded text-[#71717A] hover:text-[#FB7185]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                value={newAppExe}
                onChange={(e) => setNewAppExe(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddAppRoute();
                  }
                }}
                placeholder="Add process (e.g. Valorant.exe, OBS.exe)"
                aria-label="Custom app executable name"
                data-testid="add-app-route-input"
                className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
              />
              <select
                aria-label="App audio category"
                value={newAppCategory}
                onChange={(e) => setNewAppCategory(e.target.value as AppAudioRoute['category'])}
                className="px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA]"
              >
                <option value="game">Game</option>
                <option value="comms">Comms</option>
                <option value="music">Music (DMCA-Safe)</option>
                <option value="browser">Browser</option>
              </select>
              <button
                type="button"
                data-testid="add-app-route-btn"
                onClick={handleAddAppRoute}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add App</span>
              </button>
              {typeof window !== 'undefined' && window.kexoDesktop?.listAudioApps && (
                <button
                  type="button"
                  disabled={scanningApps}
                  onClick={() => {
                    void handleScanRunningApps();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${scanningApps ? 'animate-spin' : ''}`} />
                  <span>{scanningApps ? 'Scanning…' : 'Scan Running Apps'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-6 text-xs text-[#E4E4E7]">
            <div className="inline-flex items-center gap-2.5">
              <ToggleSwitch
                checked={settings.snapToGuides}
                onChange={(v) => onUpdateSettings({ snapToGuides: v })}
                ariaLabel="Snap sources to edges and centerlines"
              />
              <span>Snap sources to edges &amp; centerlines</span>
            </div>

            <div className="inline-flex items-center gap-2.5">
              <ToggleSwitch
                checked={settings.showSafeMargins}
                onChange={(v) => onUpdateSettings({ showSafeMargins: v })}
                ariaLabel="Show 90% broadcast safe margin"
              />
              <span>Show 90% broadcast safe margin</span>
            </div>

            <div className="inline-flex items-center gap-2.5">
              <ToggleSwitch
                checked={settings.vodAudioTrackExclusion}
                onChange={(v) => onUpdateSettings({ vodAudioTrackExclusion: v })}
                ariaLabel="Exclude music track from VOD audio"
              />
              <span>Exclude music track from VOD audio</span>
            </div>
          </div>
        </section>
              </>
            )}

            {activeCategory === 'desktop-app' && (
              <>
        {/* 6. Cross-Platform Desktop App (Windows · macOS · Linux + Installable PWA) */}
        <section
          aria-label="Cross-platform desktop app"
          className="rounded-2xl kexo-panel p-6 space-y-5"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-[#FAFAFA]" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  Kexo Desktop App (Windows · macOS · Linux)
                </h2>
              </div>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Standalone 100% offline Electron desktop app for Windows (.exe), macOS (.dmg), and Linux (.AppImage / .deb) — zero browser dependency, real OS hotkeys, and capture-excluded In-Game HUD.
              </p>
            </div>
            <PWAInstallButton showFallbackAction />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {NATIVE_PLATFORM_SPECS.map((spec) => {
              const selected = selectedPlatform === spec.id;
              const isDetected = hostPlatform === spec.id;
              return (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => setSelectedPlatform(spec.id)}
                  aria-pressed={selected}
                  className={`text-left p-4 rounded-xl border transition-all ${
                    selected
                      ? 'border-white/30 bg-white/[0.07]'
                      : 'border-white/[0.07] bg-[#0D0D10] hover:border-white/[0.16]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-[#FAFAFA]">
                      {spec.name}
                    </span>
                    {isDetected && (
                      <span className="font-mono text-[10px] text-[#34D399]">Detected OS</span>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[#E4E4E7]">
                    {spec.installerFormats}
                  </div>
                  <p className="mt-2 text-[11px] text-[#A1A1AA] leading-relaxed">
                    {spec.captureApi} · {spec.hardwareEncoders}
                  </p>
                  <div className="mt-2 text-[10px] text-[#71717A]">{spec.minOs}</div>
                </button>
              );
            })}
          </div>

          <div className="pt-3.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#A1A1AA]">
              Native Electron package (<code className="font-mono text-[#D4D4D8]">club.trgvc.kexo</code>) for{' '}
              <strong className="text-[#FAFAFA]">
                {NATIVE_PLATFORM_SPECS.find((p) => p.id === selectedPlatform)?.name}
              </strong>{' '}
              ({NATIVE_PLATFORM_SPECS.find((p) => p.id === selectedPlatform)?.architectures})
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  triggerTextDownload(
                    'tauri.conf.json',
                    generateTauriConfigJson(KEXO_APP_VERSION),
                    'application/json'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.09] text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Config JSON</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const script = generateNativeBuildScript(selectedPlatform);
                  triggerTextDownload(script.filename, script.content, 'text/plain');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  Download {NATIVE_PLATFORM_SPECS.find((p) => p.id === selectedPlatform)?.name} Build Script
                </span>
              </button>
            </div>
          </div>

          {/* GitHub Releases & Hardware NVENC/AMF/QSV Build Pipeline */}
          <div
            data-testid="github-release-pipeline-panel"
            className="pt-4 border-t border-white/[0.06] space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-[#FAFAFA]">
                  GitHub Releases Auto-Publisher &amp; Direct Native Binaries
                </h3>
              </div>
              <span className="font-mono text-[11px] text-[#A1A1AA]">
                .github/workflows/build-native-apps.yml
              </span>
            </div>
            <p className="text-[11px] text-[#A1A1AA]">
              Every push to main compiles and publishes real offline Kexo-Studio-Setup-{KEXO_APP_VERSION}.exe, macOS Universal .dmg, and Linux .AppImage / .deb binaries directly to your GitHub Releases page.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <label htmlFor="set-github-repo" className="text-[#A1A1AA]">
                    GitHub Repository (owner/repo)
                  </label>
                  {settings.githubReleaseRepo.trim() && (
                    <span
                      className={`font-mono ${
                        sanitizeGitHubRepoSlug(settings.githubReleaseRepo)
                          ? 'text-[#34D399]'
                          : 'text-[#FB7185]'
                      }`}
                    >
                      {sanitizeGitHubRepoSlug(settings.githubReleaseRepo)
                        ? 'Live GitHub Feed Ready'
                        : 'Use owner/repo format'}
                    </span>
                  )}
                </div>
                <input
                  id="set-github-repo"
                  data-testid="github-repo-input"
                  type="text"
                  value={settings.githubReleaseRepo}
                  onChange={(e) => onUpdateSettings({ githubReleaseRepo: e.target.value })}
                  placeholder="e.g. trgvc/kexo-studio"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="download-gh-workflow-btn"
                  onClick={() =>
                    triggerTextDownload(
                      'release-kexo-desktop.yml',
                      generateGitHubReleaseWorkflowYaml(settings.githubReleaseRepo),
                      'text/yaml'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                  <span>Download CI Workflow</span>
                </button>

                <button
                  type="button"
                  data-testid="copy-release-tag-btn"
                  onClick={() => {
                    const cmd = `git tag v${KEXO_APP_VERSION} && git push origin v${KEXO_APP_VERSION}`;
                    navigator.clipboard?.writeText(cmd).catch(() => {});
                    setCopiedTagCmd(true);
                    window.setTimeout(() => setCopiedTagCmd(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/30 text-xs font-mono text-[#34D399] transition-colors whitespace-nowrap"
                >
                  {copiedTagCmd ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copied v{KEXO_APP_VERSION} tag cmd</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Release Tag Cmd</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 1-Click Built-In FFmpeg Engine Installer */}
        <FfmpegInstallerCard
          selectedPlatform={selectedPlatform}
          onNotice={onNotice}
        />
              </>
            )}
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

function FfmpegInstallerCard({
  selectedPlatform,
  onNotice,
}: {
  selectedPlatform: DesktopPlatform;
  onNotice?: (message: string) => void;
}) {
  const [probe, setProbe] = useState<{
    available: boolean;
    ffmpegPath: string;
    preferredEncoder: string;
    encoders: string[];
    supportsAv1Gpu?: boolean;
    supportsHevc10Bit?: boolean;
    supportsDdagrab?: boolean;
  } | null>(null);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<{
    phase: string;
    percent: number;
    message: string;
  } | null>(null);

  const isNative = typeof window !== 'undefined' && Boolean(window.kexoDesktop?.isNativeDesktop);
  const installSpec = resolveFfmpegInstallSpec(
    selectedPlatform === 'macos' ? 'darwin' : selectedPlatform === 'linux' ? 'linux' : 'win32'
  );

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api?.isNativeDesktop || !api.checkRtmpEngine) return;
    void api.checkRtmpEngine().then((res) => {
      if (res) setProbe(res);
    });
    const unsub = api.onFfmpegInstallProgress?.((payload) => {
      setProgress(payload);
    });
    return () => {
      unsub?.();
    };
  }, []);

  const handleInstall = async () => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api?.isNativeDesktop || !api.installFfmpegEngine) {
      onNotice?.(
        `1-Click FFmpeg auto-install runs automatically inside Kexo Desktop (${installSpec.sourceLabel}).`
      );
      return;
    }
    setInstalling(true);
    setProgress({ phase: 'downloading', percent: 4, message: 'Starting verified FFmpeg download...' });
    try {
      const res = await api.installFfmpegEngine();
      if (res?.ok && res.probe) {
        setProbe(res.probe);
        onNotice?.(`FFmpeg Engine installed (${res.probe.preferredEncoder}) and ready for GPU recording!`);
      } else {
        onNotice?.(res?.error || 'FFmpeg installation failed.');
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <section
      data-testid="ffmpeg-installer-panel"
      className="rounded-2xl kexo-panel p-6 space-y-4 border border-sky-500/20"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
              1-Click Built-In FFmpeg GPU Engine
            </h2>
            <span
              className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold ${
                probe?.available
                  ? 'bg-[#10B981]/15 text-[#34D399]'
                  : 'bg-sky-500/15 text-sky-300'
              }`}
            >
              {probe?.available
                ? `READY · ${probe.preferredEncoder.toUpperCase()}`
                : isNative
                  ? 'NOT INSTALLED'
                  : 'DESKTOP ENGINE'}
            </span>
          </div>
          <p className="text-xs text-[#A1A1AA]">
            Powers 60–120 FPS NVENC/AMF/QSV/AV1 Direct GPU Capture, Native RTMPS Multi-Streaming, 1-Click Discord &lt;10 MB Compression, and Batch Auto-Clipper — installed locally inside Kexo with zero manual PATH setup.
          </p>
        </div>

        <button
          type="button"
          data-testid="ffmpeg-install-btn"
          disabled={installing}
          onClick={() => void handleInstall()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" />
          <span>
            {installing
              ? `Installing (${progress?.percent ?? 10}%)...`
              : probe?.available
                ? 'Re-verify / Repair FFmpeg'
                : '1-Click Install FFmpeg Engine'}
          </span>
        </button>
      </div>

      {progress && (
        <div className="rounded-xl bg-[#0D0D10] border border-white/[0.08] p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-[#E4E4E7]">{progress.message}</span>
            <span className="text-[#38BDF8]">{progress.percent}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="h-full bg-[#38BDF8] transition-all duration-200"
              style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-[#0D0D10] border border-white/[0.07]">
          <div className="text-[10px] text-[#71717A] uppercase tracking-wider">Verified Source</div>
          <div className="mt-1 font-medium text-[#E4E4E7] truncate">{installSpec.sourceLabel}</div>
          <div className="mt-0.5 font-mono text-[10px] text-[#A1A1AA]">
            ~{installSpec.estimatedSizeMb} MB · HTTPS allowlisted
          </div>
        </div>
        <div className="p-3 rounded-xl bg-[#0D0D10] border border-white/[0.07]">
          <div className="text-[10px] text-[#71717A] uppercase tracking-wider">Hardware Encoders</div>
          <div className="mt-1 font-mono text-[11px] text-[#34D399] truncate">
            {probe?.encoders && probe.encoders.length > 0
              ? probe.encoders.slice(0, 4).join(' · ')
              : 'NVENC · AMF · QSV · AV1 · HEVC'}
          </div>
          <div className="mt-0.5 text-[10px] text-[#A1A1AA]">
            {probe?.supportsDdagrab ? 'DXGI ddagrab 120 FPS supported' : 'Direct GPU pipeline ready'}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-[#0D0D10] border border-white/[0.07]">
          <div className="text-[10px] text-[#71717A] uppercase tracking-wider">Install Location</div>
          <div className="mt-1 font-mono text-[11px] text-[#E4E4E7] truncate">
            {probe?.ffmpegPath || 'Kexo userData/bin/' + installSpec.binaryName}
          </div>
          <div className="mt-0.5 text-[10px] text-[#A1A1AA]">Auto-detected on every launch</div>
        </div>
      </div>
    </section>
  );
}
