import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Cloud,
  Cpu,
  FolderOpen,
  HardDrive,
  LogIn,
  LogOut,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { DiskTargetInfo } from '../engine/mediaEngine';
import {
  RecordingFormatId,
  RecordingPreset,
  ResolutionId,
  StudioSettings,
  VocalChainPresetId,
} from '../types/studio';
import { probeHostHardware } from '../utils/hardwareOptimizer';
import { SettingsCategoryId } from '../utils/menuConfig';
import { describeCqpQualityLevel } from '../utils/performanceOpt';
import { buildHardwareSmartPresets } from '../utils/smartPresets';
import { resolveVocalChainConfig } from '../utils/ultimateSuite';
import { ToggleSwitch } from './ToggleSwitch';

interface SettingsSimplePanelProps {
  activeCategory: SettingsCategoryId;
  settings: StudioSettings;
  diskTargetInfo: DiskTargetInfo;
  authUserEmail?: string | null;
  authUserName?: string | null;
  autoCloudSync: boolean;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onApply2k60HevcProfile?: () => void;
  onPickDiskDirectory: () => void;
  onOpenAutoConfig?: () => void;
  onSwitchToAdvanced: () => void;
  onToggleAutoCloudSync?: (enabled: boolean) => void;
  onSignInGoogle?: () => Promise<void> | void;
  onSignOutGoogle?: () => Promise<void> | void;
}

const SIMPLE_RESOLUTIONS: Array<{ id: ResolutionId; label: string }> = [
  { id: '1280x720', label: '720p HD' },
  { id: '1920x1080', label: '1080p Full HD' },
  { id: '2560x1440', label: '1440p 2K' },
  { id: '3840x2160', label: '4K UHD' },
];

const SIMPLE_FPS_OPTIONS = [30, 60, 120] as const;

const SIMPLE_FORMAT_OPTIONS: Array<{
  id: RecordingFormatId;
  label: string;
  note: string;
}> = [
  {
    id: 'hevc-mp4',
    label: 'H.265 / HEVC (.mp4)',
    note: 'Crisp 2K60 · 40% smaller MP4',
  },
  {
    id: 'h264-mp4',
    label: 'H.264 (.mp4)',
    note: 'Universal MP4 compatibility',
  },
  {
    id: 'av1-webm',
    label: 'AV1 (Next-Gen)',
    note: 'RTX 40/50 · RX 7000 · Arc',
  },
];

const SIMPLE_REPLAY_OPTIONS: Array<{ sec: 15 | 30 | 60 | 120 | 300; label: string }> = [
  { sec: 15, label: '15 sec' },
  { sec: 30, label: '30 sec' },
  { sec: 60, label: '1 min' },
  { sec: 120, label: '2 min' },
  { sec: 300, label: '5 min' },
];

const VOCAL_OPTIONS: Array<{ id: VocalChainPresetId; label: string; note: string }> = [
  { id: 'off', label: 'Raw', note: 'No voice effects' },
  { id: 'crisp', label: 'Crisp', note: 'Clean light polish' },
  { id: 'broadcast', label: 'Broadcast', note: 'Warm podcast clarity' },
  { id: 'esports', label: 'Esports', note: 'Cuts keyboard & loud comms' },
];

export const SettingsSimplePanel: React.FC<SettingsSimplePanelProps> = ({
  activeCategory,
  settings,
  diskTargetInfo,
  authUserEmail,
  authUserName,
  autoCloudSync,
  onUpdateSettings,
  onApply2k60HevcProfile,
  onPickDiskDirectory,
  onOpenAutoConfig,
  onSwitchToAdvanced,
  onToggleAutoCloudSync,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const hw = useMemo(() => probeHostHardware(), []);
  const [desktopEncoders, setDesktopEncoders] = useState<{
    isNativeDesktop: boolean;
    ffmpegAvailable: boolean;
    gpuEncoders: string[];
    supportsScaleCuda: boolean;
  }>({
    isNativeDesktop: Boolean(typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop),
    ffmpegAvailable: false,
    gpuEncoders: [],
    supportsScaleCuda: false,
  });
  const [monitors, setMonitors] = useState<
    Array<{ index: number; label: string; width: number; height: number; refreshRate: number }>
  >([]);
  const [audioApps, setAudioApps] = useState<Array<{ processName: string; label: string }>>([]);

  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api?.isNativeDesktop) return;
    let cancelled = false;
    if (api.checkRtmpEngine) {
      void api
        .checkRtmpEngine()
        .then((res) => {
          if (cancelled) return;
          setDesktopEncoders({
            isNativeDesktop: true,
            ffmpegAvailable: Boolean(res?.available),
            gpuEncoders: Array.isArray(res?.encoders) ? res.encoders : [],
            supportsScaleCuda: Boolean(res?.supportsScaleCuda),
          });
        })
        .catch(() => {});
    }
    if (api.listMonitors) {
      void api
        .listMonitors()
        .then((res) => {
          if (!cancelled && res?.ok && Array.isArray(res.monitors)) {
            setMonitors(res.monitors);
          }
        })
        .catch(() => {});
    }
    if (api.listAudioApps) {
      void api
        .listAudioApps()
        .then((res) => {
          if (!cancelled && res?.ok && Array.isArray(res.apps)) {
            setAudioApps(res.apps);
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const smartPresets = useMemo(() => {
    const primaryMon = monitors[0] || null;
    return buildHardwareSmartPresets({
      hw,
      isNativeDesktop: desktopEncoders.isNativeDesktop,
      ffmpegAvailable: desktopEncoders.ffmpegAvailable,
      gpuEncoders: desktopEncoders.gpuEncoders,
      ssdWriteMBps: null,
      monitorWidth: primaryMon?.width ?? null,
      monitorRefreshHz: primaryMon?.refreshRate ?? null,
    });
  }, [desktopEncoders, hw, monitors]);

  const captureMode =
    settings.recordingCaptureMode ||
    (settings.nativeGpuDirectCapture ? 'native-gpu-ffmpeg' : 'direct-game');

  const applySmartPreset = (preset: RecordingPreset) => {
    onUpdateSettings({
      ...preset.settings,
      activePresetId: preset.id,
    });
  };

  return (
    <div data-testid="settings-simple-panel" className="space-y-5">
      {/* VIDEO & QUALITY (SIMPLE) */}
      {activeCategory === 'video' && (
        <>
          {/* 1-Click Hardware Presets */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#111116] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#FAFAFA]">
                  Quick Quality Preset (Tuned for Your PC)
                </h3>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Pick one option below and Kexo handles resolution, codec, and bitrate automatically.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onApply2k60HevcProfile && (
                  <button
                    type="button"
                    data-testid="simple-lock-2k60-hevc-btn"
                    onClick={onApply2k60HevcProfile}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Lock 2K 60 FPS · H.265 (.mp4)</span>
                  </button>
                )}
                {onOpenAutoConfig && (
                  <button
                    type="button"
                    data-testid="settings-open-autoconfig-btn"
                    onClick={onOpenAutoConfig}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Auto-Configure for My PC</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {smartPresets.map((p) => {
                const active = settings.activePresetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`simple-preset-${p.id}`}
                    aria-pressed={active}
                    onClick={() => applySmartPreset(p.recordingPreset)}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      active
                        ? 'border-emerald-500/60 bg-emerald-500/10'
                        : 'border-white/[0.08] bg-[#0B0B0E] hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{p.name}</span>
                      {active ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <span className="text-[11px] text-[#71717A]">{p.badge}</span>
                      )}
                    </div>
                    <div className="mt-1 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                      {p.resolutionLabel} · {p.fps} FPS · ~{p.estimatedGbPerHour} GB/hr
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Everyday Controls */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#111116] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#FAFAFA]">Basic Capture Controls</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Resolution</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {SIMPLE_RESOLUTIONS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          resolution: r.id,
                          activePresetId: 'custom',
                        })
                      }
                      className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        settings.resolution === r.id
                          ? 'border-white/35 bg-white/[0.12] text-white'
                          : 'border-white/[0.07] bg-[#0B0B0E] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1.5">Frame Rate</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {SIMPLE_FPS_OPTIONS.map((fps) => (
                    <button
                      key={fps}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          fps,
                          activePresetId: 'custom',
                        })
                      }
                      className={`rounded-lg border px-2.5 py-2 text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap ${
                        settings.fps === fps
                          ? 'border-white/35 bg-white/[0.12] text-white'
                          : 'border-white/[0.07] bg-[#0B0B0E] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {fps} FPS
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Video Format & Codec (.mp4) */}
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A1AA]">
                Video Format &amp; Hardware Codec
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {SIMPLE_FORMAT_OPTIONS.map((fmt) => {
                  const active = settings.format === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      data-testid={`simple-format-${fmt.id}`}
                      aria-pressed={active}
                      onClick={() =>
                        onUpdateSettings({
                          format: fmt.id,
                          recordingContainerMode:
                            fmt.id === 'hevc-mp4' || fmt.id === 'h264-mp4'
                              ? 'hybrid-mp4'
                              : settings.recordingContainerMode,
                          activePresetId: 'custom',
                        })
                      }
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? 'border-emerald-500/55 bg-emerald-500/10 text-white'
                          : 'border-white/[0.08] bg-[#0B0B0E] text-[#A1A1AA] hover:border-white/[0.18] hover:text-white'
                      }`}
                    >
                      <div className="text-xs font-semibold text-white">{fmt.label}</div>
                      <div className="text-[11px] text-[#A1A1AA] mt-0.5">{fmt.note}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Native PC Full-Hardware Engine & Multi-Monitor Target */}
            <div className="space-y-3 pt-2 border-t border-white/[0.06]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label htmlFor="native-monitor-select" className="block text-xs font-medium text-[#FAFAFA]">
                    Target Display &amp; Native GPU Engine
                  </label>
                  <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                    Captures straight from GPU VRAM via DXGI Desktop Duplication with{' '}
                    {desktopEncoders.supportsScaleCuda ? '100% GPU VRAM scaling' : 'hardware GPU encoding'}.
                  </p>
                </div>
                <span className="font-mono text-[11px] text-emerald-400">
                  {settings.nativeOnlyMode !== false ? 'Native PC Only' : 'Hybrid Mode'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="native-monitor-select" className="block text-[11px] text-[#A1A1AA] mb-1">
                    Capture Monitor
                  </label>
                  <select
                    id="native-monitor-select"
                    data-testid="simple-monitor-select"
                    value={settings.selectedMonitorIndex ?? 0}
                    onChange={(e) =>
                      onUpdateSettings({
                        selectedMonitorIndex: Number(e.target.value) || 0,
                        recordingCaptureMode: 'native-gpu-ffmpeg',
                        nativeGpuDirectCapture: true,
                      })
                    }
                    className="w-full rounded-lg border border-white/[0.1] bg-[#0B0B0E] px-3 py-2 text-xs text-[#FAFAFA] focus:outline-none focus:border-emerald-500/60"
                  >
                    {monitors.length > 0 ? (
                      monitors.map((m) => (
                        <option key={m.index} value={m.index}>
                          {m.label}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value={0}>Monitor 1 (Primary Display · DXGI 0)</option>
                        <option value={1}>Monitor 2 (Secondary Display · DXGI 1)</option>
                        <option value={2}>Monitor 3 (Display · DXGI 2)</option>
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="native-container-select" className="block text-[11px] text-[#A1A1AA] mb-1">
                    Recording Container (Crash Safety)
                  </label>
                  <select
                    id="native-container-select"
                    data-testid="simple-container-select"
                    value={settings.recordingContainerMode || 'mkv-auto-remux'}
                    onChange={(e) =>
                      onUpdateSettings({
                        recordingContainerMode: e.target.value as 'mkv-auto-remux' | 'hybrid-mp4' | 'fmp4',
                      })
                    }
                    className="w-full rounded-lg border border-white/[0.1] bg-[#0B0B0E] px-3 py-2 text-xs text-[#FAFAFA] focus:outline-none focus:border-emerald-500/60"
                  >
                    <option value="mkv-auto-remux">
                      Crash-Proof MKV → Auto-Remux MP4 (Best)
                    </option>
                    <option value="hybrid-mp4">
                      Hybrid MP4 (OBS 30.2+ Crash-Safe · Instant Edit)
                    </option>
                    <option value="fmp4">Fragmented MP4 Direct (.mp4)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="divide-y divide-white/[0.06] pt-2 border-t border-white/[0.06]">
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-[#FAFAFA]">
                    Native PC Engine Only (No Browser Recording Fallback)
                  </div>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Locks recording and 2K60 streaming strictly to the native hardware GPU engine so Kexo always uses your PC’s full performance.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.nativeOnlyMode !== false}
                  onChange={(v) =>
                    onUpdateSettings({
                      nativeOnlyMode: v,
                      recordingCaptureMode: v ? 'native-gpu-ffmpeg' : captureMode,
                      nativeGpuDirectCapture: v ? true : settings.nativeGpuDirectCapture,
                    })
                  }
                  ariaLabel="Use Native PC Engine only without browser fallback"
                  testId="simple-native-only-toggle"
                />
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-[#FAFAFA]">
                    Disable Live Preview (OBS 0% GPU Performance Mode)
                  </div>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Turns off the studio preview canvas completely so 100% of GPU power stays dedicated to your game.
                  </p>
                </div>
                <ToggleSwitch
                  checked={Boolean(settings.disablePreviewMode)}
                  onChange={(v) => onUpdateSettings({ disablePreviewMode: v })}
                  ariaLabel="Disable live preview for zero GPU overhead"
                  testId="simple-disable-preview-toggle"
                />
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-[#FAFAFA]">
                    Auto-Pause Preview While Gaming (0% GPU)
                  </div>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Sleeps the live preview when minimized or recording natively so your game gets 100% GPU FPS.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.autoPausePreviewWhileGaming !== false}
                  onChange={(v) => onUpdateSettings({ autoPausePreviewWhileGaming: v })}
                  ariaLabel="Auto-pause live preview while gaming"
                  testId="simple-auto-pause-preview"
                />
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-[#FAFAFA]">
                    Smart Constant Quality (CQP — Smaller Files)
                  </div>
                  <p className="text-[11px] text-[#A1A1AA]">
                    {(() => {
                      const cqp = describeCqpQualityLevel(settings.cqLevel ?? 18);
                      return `${cqp.tierLabel} (CQ ${cqp.cqLevel}) — ${cqp.summary}`;
                    })()}
                  </p>
                </div>
                <ToggleSwitch
                  checked={(settings.rateControl || 'CQP') === 'CQP'}
                  onChange={(v) =>
                    onUpdateSettings({
                      rateControl: v ? 'CQP' : 'VBR',
                      cqLevel: settings.cqLevel ?? 18,
                      activePresetId: 'custom',
                    })
                  }
                  ariaLabel="Smart constant quality CQP encoding"
                  testId="simple-cqp-toggle"
                />
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-[#FAFAFA]">
                    Protect In-Game FPS (Low-Overhead Preview)
                  </div>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Slows down the studio preview while recording so your game keeps full FPS.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.lowOverheadPreviewWhileRecording !== false}
                  onChange={(v) => onUpdateSettings({ lowOverheadPreviewWhileRecording: v })}
                  ariaLabel="Low overhead preview while recording"
                />
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-[#FAFAFA]">
                    Auto-Record When a Game Launches
                  </div>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Starts recording automatically as soon as Kexo detects a game.
                  </p>
                </div>
                <ToggleSwitch
                  checked={settings.autoRecordOnGameLaunch}
                  onChange={(v) => onUpdateSettings({ autoRecordOnGameLaunch: v })}
                  ariaLabel="Auto-record when game launches"
                />
              </div>
            </div>

            {/* Auto-Freeze on Alt+Tab (Zero Private Screen Leaks) */}
            <div className="pt-3 border-t border-white/[0.06] space-y-2">
              <div>
                <div className="text-xs font-medium text-[#FAFAFA]">
                  Auto-Freeze on Alt+Tab (Zero Screen Leaks)
                </div>
                <p className="text-[11px] text-[#A1A1AA]">
                  Automatically protects your stream and recording if you Alt+Tab to Discord, passwords, or your desktop.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'off',
                      label: 'Off',
                      note: 'Keep capturing desktop',
                    },
                    {
                      id: 'freeze-frame',
                      label: 'Freeze Last Game Frame',
                      note: 'Holds clean gameplay frame',
                    },
                    {
                      id: 'switch-brb',
                      label: 'Auto-Switch to BRB',
                      note: 'Swaps to Be Right Back scene',
                    },
                  ] as const
                ).map((opt) => {
                  const active = (settings.altTabPrivacyMode || 'off') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`simple-alttab-privacy-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => onUpdateSettings({ altTabPrivacyMode: opt.id })}
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? 'border-emerald-500/50 bg-emerald-500/10'
                          : 'border-white/[0.08] bg-[#0B0B0E] hover:border-white/[0.16]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-white">{opt.label}</div>
                      <div className="text-[11px] text-[#A1A1AA] mt-0.5">{opt.note}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* HDR-to-SDR Tone-Mapping & True 10-Bit HDR10 Recording */}
            <div className="pt-3 border-t border-white/[0.06] space-y-2">
              <div>
                <div className="text-xs font-medium text-[#FAFAFA]">
                  HDR Color Pipeline (OLED / Windows HDR)
                </div>
                <p className="text-[11px] text-[#A1A1AA]">
                  Fix washed-out grey HDR capture on stream or record native 10-bit HDR10 (PQ BT.2020) directly to SSD.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'off',
                      label: 'Standard SDR',
                      note: 'Default BT.709 color',
                    },
                    {
                      id: 'auto-sdr',
                      label: 'Auto HDR → SDR',
                      note: 'Fixes washed-out HDR streams',
                    },
                    {
                      id: 'hdr10-passthrough',
                      label: 'True 10-Bit HDR10',
                      note: 'Native PQ BT.2020 recording',
                    },
                  ] as const
                ).map((opt) => {
                  const active = (settings.hdrToneMapping || 'off') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`simple-hdr-mode-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => onUpdateSettings({ hdrToneMapping: opt.id })}
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? 'border-sky-500/50 bg-sky-500/10'
                          : 'border-white/[0.08] bg-[#0B0B0E] hover:border-white/[0.16]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-white">{opt.label}</div>
                      <div className="text-[11px] text-[#A1A1AA] mt-0.5">{opt.note}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}

      {/* AUDIO & MIC (SIMPLE) */}
      {activeCategory === 'audio' && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#111116] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FAFAFA]">Audio Essentials</h3>

          <div className="divide-y divide-white/[0.06]">
            <div className="py-3 first:pt-0 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-[#FAFAFA]">
                  Zero-Setup Native WASAPI Game Audio (0.0 dB Unity)
                </div>
                <p className="text-[11px] text-[#A1A1AA]">
                  Pipes bit-exact 48 kHz Windows/macOS game audio straight into the hardware encoder — no Virtual Audio Cable or Stereo Mix required.
                </p>
              </div>
              <ToggleSwitch
                checked={settings.recordSystemAudio !== false}
                onChange={(v) => onUpdateSettings({ recordSystemAudio: v })}
                ariaLabel="Record game and desktop audio"
              />
            </div>

            <div className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <label htmlFor="isolated-game-audio-select" className="block text-xs font-medium text-[#FAFAFA]">
                  Game Audio Isolation Target
                </label>
                <p className="text-[11px] text-[#A1A1AA]">
                  Capture full native game sound or lock to a specific detected game process (excluding Spotify/browsers).
                </p>
              </div>
              <select
                id="isolated-game-audio-select"
                data-testid="simple-audio-isolation-select"
                value={settings.isolatedGameAudioProcess || ''}
                onChange={(e) => onUpdateSettings({ isolatedGameAudioProcess: e.target.value })}
                className="rounded-lg border border-white/[0.1] bg-[#0B0B0E] px-3 py-1.5 text-xs text-[#FAFAFA] focus:outline-none focus:border-emerald-500/60"
              >
                <option value="">All Native Game &amp; System Audio (WASAPI Loopback)</option>
                {audioApps.map((app) => (
                  <option key={app.processName} value={app.processName}>
                    Isolate {app.label} ({app.processName})
                  </option>
                ))}
              </select>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-[#FAFAFA]">Record Microphone Voice</div>
                <p className="text-[11px] text-[#A1A1AA]">
                  Include your commentary alongside gameplay audio.
                </p>
              </div>
              <ToggleSwitch
                checked={Boolean(settings.recordMicAudio)}
                onChange={(v) => onUpdateSettings({ recordMicAudio: v })}
                ariaLabel="Record microphone voice"
              />
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-[#FAFAFA]">
                  Record Separate Game &amp; Mic Audio Tracks
                </div>
                <p className="text-[11px] text-[#A1A1AA]">
                  Saves Game Audio and Microphone as separate tracks inside one MP4 for easy editing in Premiere or DaVinci Resolve.
                </p>
              </div>
              <ToggleSwitch
                checked={Boolean(settings.splitAudioTracksEnabled)}
                onChange={(v) => onUpdateSettings({ splitAudioTracksEnabled: v })}
                ariaLabel="Record separate game and microphone audio tracks"
                testId="simple-multitrack-audio"
              />
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-[#FAFAFA]">
                  3-Track Per-App Audio Isolation (Game / Discord / Mic)
                </div>
                <p className="text-[11px] text-[#A1A1AA]">
                  Splits Track 1 (Game Audio), Track 2 (Discord &amp; Voice Chat), and Track 3 (Microphone) while excluding browser/music (DMCA-safe).
                </p>
              </div>
              <ToggleSwitch
                checked={Boolean(settings.threeTrackAudioEnabled)}
                onChange={(v) =>
                  onUpdateSettings({
                    threeTrackAudioEnabled: v,
                    splitAudioTracksEnabled: v ? true : settings.splitAudioTracksEnabled,
                    perAppAudioEnabled: v ? true : settings.perAppAudioEnabled,
                  })
                }
                ariaLabel="Enable 3-track per-app audio isolation for game, Discord, and microphone"
                testId="simple-three-track-audio"
              />
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-[#FAFAFA]">
                  Auto-Lower Game Volume When You Speak
                </div>
                <p className="text-[11px] text-[#A1A1AA]">
                  Gently dips loud gameplay so teammates and viewers hear your voice clearly.
                </p>
              </div>
              <ToggleSwitch
                checked={settings.audioDuckingEnabled}
                onChange={(v) => onUpdateSettings({ audioDuckingEnabled: v })}
                ariaLabel="Auto-duck game volume when speaking"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-white/[0.06] space-y-2">
            <div className="text-xs font-medium text-[#FAFAFA]">Microphone Voice Polish</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {VOCAL_OPTIONS.map((opt) => {
                const active = (settings.vocalChain?.preset || 'broadcast') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ vocalChain: resolveVocalChainConfig(opt.id) })
                    }
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : 'border-white/[0.08] bg-[#0B0B0E] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{opt.label}</div>
                    <div className="text-[11px] text-[#A1A1AA] mt-0.5">{opt.note}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* STORAGE & SAVE FOLDER (SIMPLE) */}
      {activeCategory === 'storage' && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#111116] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#FAFAFA]">Recording Save Folder</h3>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Pick a fast SSD so long recordings write straight to disk without using RAM.
              </p>
              <div className="mt-2 inline-flex items-center gap-2 font-mono text-xs text-emerald-400">
                <HardDrive className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[360px]">
                  {settings.recordingFolderPath || diskTargetInfo.label}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onPickDiskDirectory}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Choose SSD Folder</span>
            </button>
          </div>

          <div className="pt-4 border-t border-white/[0.06] space-y-2">
            <div className="text-xs font-medium text-[#FAFAFA]">Instant Replay Length</div>
            <p className="text-[11px] text-[#A1A1AA]">
              How many seconds back Kexo saves when you hit the Save Replay hotkey.
            </p>
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              {SIMPLE_REPLAY_OPTIONS.map((opt) => (
                <button
                  key={opt.sec}
                  type="button"
                  onClick={() => onUpdateSettings({ replayBufferSeconds: opt.sec })}
                  className={`rounded-lg border px-2 py-2 text-xs font-mono tabular-nums transition-colors whitespace-nowrap ${
                    settings.replayBufferSeconds === opt.sec
                      ? 'border-white/35 bg-white/[0.12] text-white font-semibold'
                      : 'border-white/[0.08] bg-[#0B0B0E] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* HUD & HOTKEYS (SIMPLE) */}
      {activeCategory === 'hud-hotkeys' && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#111116] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FAFAFA]">In-Game HUD &amp; Key Shortcuts</h3>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-[#FAFAFA]">Show Invisible In-Game HUD</div>
              <p className="text-[11px] text-[#A1A1AA]">
                Shows recording status and FPS in-game only — hidden from your recorded video.
              </p>
            </div>
            <ToggleSwitch
              checked={settings.privateHud.enabled}
              onChange={(v) =>
                onUpdateSettings({ privateHud: { ...settings.privateHud, enabled: v } })
              }
              ariaLabel="Show invisible in-game HUD"
            />
          </div>

          <div className="pt-3 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {[
              { label: 'Start / Stop Recording', key: settings.hotkeys.startRecord },
              { label: 'Save Instant Replay', key: settings.hotkeys.saveReplay },
              { label: 'Take Screenshot', key: settings.hotkeys.screenshot },
              { label: 'Mute / Unmute Mic', key: settings.hotkeys.toggleMuteMic },
            ].map((hk) => (
              <div
                key={hk.label}
                className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#0B0B0E] px-3.5 py-2.5"
              >
                <span className="text-[#D4D4D8]">{hk.label}</span>
                <span className="font-mono text-[11px] text-[#FAFAFA]">{hk.key}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ACCOUNT & CLOUD SYNC (SIMPLE) */}
      {activeCategory === 'account-sync' && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#111116] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400">
                <Cloud className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#FAFAFA]">
                  {authUserEmail ? authUserName || authUserEmail : 'Sign In to Sync Settings'}
                </h3>
                <p className="text-xs text-[#A1A1AA]">
                  {authUserEmail
                    ? `Signed in as ${authUserEmail}`
                    : 'Keep your scenes, presets, and hotkeys backed up across updates.'}
                </p>
              </div>
            </div>
            {authUserEmail ? (
              onSignOutGoogle && (
                <button
                  type="button"
                  onClick={() => void onSignOutGoogle()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.1]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              )
            ) : (
              onSignInGoogle && (
                <button
                  type="button"
                  onClick={() => void onSignInGoogle()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FAFAFA] px-3.5 py-2 text-xs font-semibold text-[#09090B] hover:bg-white"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In with Google</span>
                </button>
              )
            )}
          </div>

          {onToggleAutoCloudSync && (
            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-[#FAFAFA]">Auto-Sync Settings to Cloud</div>
                <p className="text-[11px] text-[#A1A1AA]">
                  Saves changes automatically whenever you update presets or hotkeys.
                </p>
              </div>
              <ToggleSwitch
                checked={autoCloudSync}
                onChange={onToggleAutoCloudSync}
                ariaLabel="Auto-sync settings to cloud"
              />
            </div>
          )}
        </section>
      )}

      {/* DESKTOP APP (SIMPLE) */}
      {activeCategory === 'desktop-app' && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#111116] p-5 space-y-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-[#FAFAFA]">Native Desktop Engine</h3>
          </div>
          <p className="text-xs text-[#A1A1AA] leading-relaxed">
            {desktopEncoders.isNativeDesktop
              ? 'You are running the native Kexo Desktop app with direct-to-SSD recording, invisible in-game HUD, and hardware GPU encoding.'
              : 'Install the native Windows, macOS, or Linux desktop app for zero-overhead GPU capture, direct SSD saving, and click-through in-game HUD.'}
          </p>
        </section>
      )}

      {/* Clean Footer Switch to Advanced */}
      <div className="rounded-xl border border-white/[0.07] bg-[#0F0F13] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-[#A1A1AA]">
          Looking for fine-grained encoder tuning, CQP levels, 3-band EQ, custom hotkeys, or developer build tools?
        </span>
        <button
          type="button"
          data-testid="simple-switch-to-advanced-btn"
          onClick={onSwitchToAdvanced}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.12] whitespace-nowrap shrink-0"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Switch to Advanced Mode</span>
        </button>
      </div>
    </div>
  );
};
