import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sliders,
  Gamepad2,
  Layers,
  Cpu,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  HardDrive,
  FolderOpen,
  RefreshCw,
  X,
  Zap,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Gauge,
  XCircle,
} from 'lucide-react';
import { StudioSettings } from '../types/studio';
import { DiskTargetInfo, StudioMediaEngine } from '../engine/mediaEngine';
import {
  evaluateRecordingReadiness,
  evaluateSsdBenchmarkVerdict,
  ReadinessFixAction,
  selectPreferredWindowsAudioDevice,
  SsdBenchmarkVerdict,
} from '../utils/streamReadiness';

interface RecordingSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: StudioSettings;
  mediaEngine: StudioMediaEngine;
  diskTargetInfo: DiskTargetInfo;
  displayLive: boolean;
  micLive: boolean;
  isRecording: boolean;
  activeCaptureLabel?: string | null;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onOpenCaptureSourcePicker: () => void;
  onPickDiskDirectory: () => void;
  onOpenDiskFolder: () => void;
  onToggleSystemAudio: (enabled: boolean) => void;
  onToggleMicAudio: (enabled: boolean, deviceId?: string) => void;
  onSelectMicDevice: (deviceId: string) => void;
  onOpenAutoConfig?: () => void;
}

export const RecordingSetupModal: React.FC<RecordingSetupModalProps> = ({
  isOpen,
  onClose,
  settings,
  mediaEngine,
  diskTargetInfo,
  displayLive,
  micLive,
  isRecording,
  activeCaptureLabel,
  onUpdateSettings,
  onOpenCaptureSourcePicker,
  onPickDiskDirectory,
  onOpenDiskFolder,
  onToggleSystemAudio,
  onToggleMicAudio,
  onSelectMicDevice,
  onOpenAutoConfig,
}) => {
  const [micDevices, setMicDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [dshowDevices, setDshowDevices] = useState<string[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [benchmarkingSsd, setBenchmarkingSsd] = useState(false);
  const [ssdVerdict, setSsdVerdict] = useState<SsdBenchmarkVerdict | null>(null);
  const [ssdBenchError, setSsdBenchError] = useState<string | null>(null);
  const ssdResultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (ssdVerdict) {
      ssdResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [ssdVerdict]);

  const isNativeDesktop = Boolean(
    typeof window !== 'undefined' && window.kexoDesktop?.isNativeDesktop
  );

  const captureMode =
    settings.recordingCaptureMode ||
    (settings.nativeGpuDirectCapture ? 'native-gpu-ffmpeg' : 'direct-game');
  const recordSystemAudio = settings.recordSystemAudio !== false;
  const recordMicAudio = Boolean(settings.recordMicAudio || micLive);
  const lowOverhead = settings.lowOverheadPreviewWhileRecording !== false;
  const hasDesktopAudio = mediaEngine.hasDesktopAudioTrack();

  const refreshAudioDevices = async () => {
    setLoadingDevices(true);
    try {
      const inputs = await mediaEngine.listAudioInputDevices();
      setMicDevices(inputs);
      if (isNativeDesktop && window.kexoDesktop?.listDshowAudioDevices) {
        const res = await window.kexoDesktop.listDshowAudioDevices();
        if (res?.ok && Array.isArray(res.devices)) {
          setDshowDevices(res.devices);
        }
      }
    } finally {
      setLoadingDevices(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    void refreshAudioDevices();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const activeFolderPath =
    settings.recordingFolderPath ||
    mediaEngine.getNativeDiskDirectoryPath() ||
    diskTargetInfo.label;

  const readiness = useMemo(
    () =>
      evaluateRecordingReadiness({
        displayLive,
        hasDesktopAudio,
        recordSystemAudio,
        recordMicAudio,
        micLive,
        captureMode,
        isNativeDesktop,
        hasDiskFolderSelected: Boolean(
          settings.recordingFolderPath ||
            mediaEngine.getNativeDiskDirectoryPath() ||
            diskTargetInfo.mode === 'direct-disk'
        ),
        diskFolderLabel: activeFolderPath,
        selectedNativeAudioDevice: settings.selectedNativeAudioDevice,
        supportsWebCodecs: typeof window !== 'undefined' && typeof VideoEncoder === 'function',
        lowOverheadPreview: lowOverhead,
      }),
    [
      displayLive,
      hasDesktopAudio,
      recordSystemAudio,
      recordMicAudio,
      micLive,
      captureMode,
      isNativeDesktop,
      settings.recordingFolderPath,
      mediaEngine,
      diskTargetInfo.mode,
      activeFolderPath,
      settings.selectedNativeAudioDevice,
      lowOverhead,
    ]
  );

  const handleRunSsdBenchmark = async () => {
    setBenchmarkingSsd(true);
    setSsdBenchError(null);
    try {
      if (isNativeDesktop && window.kexoDesktop?.benchmarkSsd) {
        const res = await window.kexoDesktop.benchmarkSsd(
          settings.recordingFolderPath || mediaEngine.getNativeDiskDirectoryPath() || undefined
        );
        if (res?.ok && typeof res.writeMBps === 'number') {
          setSsdVerdict(evaluateSsdBenchmarkVerdict(res.writeMBps));
        } else {
          setSsdBenchError(res?.error || 'Could not test SSD folder speed.');
        }
        return;
      }
      // Browser OPFS sequential write throughput benchmark (8 MB)
      if (navigator.storage && typeof navigator.storage.getDirectory === 'function') {
        const root = await navigator.storage.getDirectory();
        const name = `.kexo_bench_${Date.now()}.tmp`;
        const fh = await root.getFileHandle(name, { create: true });
        const writable = await fh.createWritable();
        const block = new Uint8Array(2 * 1024 * 1024);
        const start = performance.now();
        for (let i = 0; i < 4; i++) {
          await writable.write(block);
        }
        await writable.close();
        const elapsedSec = Math.max(0.005, (performance.now() - start) / 1000);
        await root.removeEntry(name).catch(() => {});
        setSsdVerdict(evaluateSsdBenchmarkVerdict(8 / elapsedSec));
      } else {
        setSsdBenchError('Direct SSD speed test requires the Desktop app or Chromium OPFS.');
      }
    } catch (err) {
      setSsdBenchError(err instanceof Error ? err.message : 'SSD speed test failed.');
    } finally {
      setBenchmarkingSsd(false);
    }
  };

  const handleFixReadiness = (action?: ReadinessFixAction) => {
    if (!action) return;
    switch (action) {
      case 'pick-source':
        onClose();
        onOpenCaptureSourcePicker();
        break;
      case 'enable-audio':
        onToggleSystemAudio(true);
        break;
      case 'pick-ssd':
        onPickDiskDirectory();
        break;
      case 'enable-direct-mode':
        onUpdateSettings({
          recordingCaptureMode: 'direct-game',
          zeroCopyCapture: true,
          nativeGpuDirectCapture: false,
          lowOverheadPreviewWhileRecording: true,
        });
        break;
      case 'select-ffmpeg-audio': {
        const best = selectPreferredWindowsAudioDevice(dshowDevices);
        if (best) {
          onUpdateSettings({ selectedNativeAudioDevice: best });
        }
        break;
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      data-testid="recording-setup-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recording-setup-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#0d1016] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800/90 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
              <Sliders className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 id="recording-setup-title" className="text-base font-semibold text-white">
                Recording Setup — What to Record
              </h2>
              <p className="text-xs text-zinc-400">
                Choose your capture mode, game &amp; microphone audio, and SSD save location.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenAutoConfig && (
              <button
                type="button"
                disabled={isRecording}
                data-testid="open-autoconfig-btn"
                onClick={() => {
                  onClose();
                  onOpenAutoConfig();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/25 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Auto-Config PC
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close recording setup"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-3.5">
          {isRecording && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Stop your current recording before switching Capture Mode or SSD folder.</span>
            </div>
          )}

          {/* Live Pre-Flight Readiness Summary */}
          <section
            data-testid="recording-preflight-panel"
            className="rounded-xl border border-zinc-800/90 bg-zinc-950/70 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-zinc-200">
                Pre-Flight Readiness Check
              </div>
              <div className="text-[11px] font-mono tabular-nums text-zinc-400">
                {readiness.passCount}/{readiness.totalCount} ready ·{' '}
                <span
                  className={
                    readiness.status === 'ready'
                      ? 'text-emerald-400'
                      : readiness.status === 'warning'
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }
                >
                  {readiness.status === 'ready'
                    ? 'All Clear'
                    : readiness.status === 'warning'
                      ? 'Review Recommended'
                      : 'Action Needed'}
                </span>
              </div>
            </div>
            <div className="divide-y divide-zinc-800/70">
              {readiness.checks.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-1.5 first:pt-0 last:pb-0 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.status === 'pass' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : item.status === 'warn' ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                    )}
                    <span className="font-medium text-zinc-200 shrink-0">{item.label}</span>
                    <span className="text-zinc-500 truncate">{item.detail}</span>
                  </div>
                  {item.fixAction && item.fixLabel && !isRecording && (
                    <button
                      type="button"
                      onClick={() => handleFixReadiness(item.fixAction)}
                      className="shrink-0 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
                    >
                      {item.fixLabel}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* 1. Video Source & Capture Mode */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-400">
                1. Video Source &amp; Engine (OBS-Grade FPS)
              </h3>
              <button
                type="button"
                disabled={isRecording}
                onClick={() => {
                  onClose();
                  onOpenCaptureSourcePicker();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-xs font-medium text-indigo-200 transition-colors hover:bg-indigo-500/25 disabled:opacity-50"
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                {displayLive ? `Source: ${activeCaptureLabel || 'Active'}` : 'Pick Game / Display'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                disabled={isRecording}
                data-testid="capture-mode-direct-game"
                onClick={() =>
                  onUpdateSettings({
                    recordingCaptureMode: 'direct-game',
                    zeroCopyCapture: true,
                    nativeGpuDirectCapture: false,
                  })
                }
                className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-all disabled:opacity-60 ${
                  captureMode === 'direct-game'
                    ? 'border-emerald-500 bg-emerald-500/12 text-white'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Zap className="h-4 w-4 text-emerald-400" />
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                    Best FPS
                  </span>
                </div>
                <div className="mt-1 text-xs font-semibold">Direct Game Capture</div>
                <div className="text-[11px] leading-snug text-zinc-400">
                  Zero-copy GPU passthrough. Bypasses 2D canvas for locked 60/120 FPS &amp; lowest CPU load.
                </div>
              </button>

              <button
                type="button"
                disabled={isRecording}
                data-testid="capture-mode-scene"
                onClick={() =>
                  onUpdateSettings({
                    recordingCaptureMode: 'scene-compositor',
                    nativeGpuDirectCapture: false,
                  })
                }
                className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-all disabled:opacity-60 ${
                  captureMode === 'scene-compositor'
                    ? 'border-indigo-500 bg-indigo-500/12 text-white'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Layers className="h-4 w-4 text-indigo-400" />
                </div>
                <div className="mt-1 text-xs font-semibold">Studio Scene</div>
                <div className="text-[11px] leading-snug text-zinc-400">
                  Records your full scene with webcam PiP, alerts, captions, and custom overlays.
                </div>
              </button>

              <button
                type="button"
                disabled={isRecording || !isNativeDesktop}
                data-testid="capture-mode-ffmpeg"
                onClick={() =>
                  onUpdateSettings({
                    recordingCaptureMode: 'native-gpu-ffmpeg',
                    nativeGpuDirectCapture: true,
                  })
                }
                className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-all disabled:opacity-50 ${
                  captureMode === 'native-gpu-ffmpeg'
                    ? 'border-sky-500 bg-sky-500/12 text-white'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Cpu className="h-4 w-4 text-sky-400" />
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                    Desktop
                  </span>
                </div>
                <div className="mt-1 text-xs font-semibold">Native FFmpeg GPU</div>
                <div className="text-[11px] leading-snug text-zinc-400">
                  Direct DXGI/NVENC/AMF/AV1 hardware recorder running outside Electron.
                </div>
              </button>
            </div>
          </section>

          {/* 2. Audio Sources */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                2. Audio to Record
              </h3>
              <button
                type="button"
                onClick={() => {
                  void refreshAudioDevices();
                }}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:border-zinc-700 hover:text-white"
              >
                <RefreshCw className={`h-3 w-3 ${loadingDevices ? 'animate-spin' : ''}`} />
                Refresh Devices
              </button>
            </div>

            <div className="space-y-2 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3.5">
              {/* System / Game Audio Toggle */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {recordSystemAudio ? (
                    <Volume2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-zinc-500" />
                  )}
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      Game &amp; Desktop Audio (System Loopback)
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {displayLive
                        ? hasDesktopAudio
                          ? 'Active — capturing live game & system audio.'
                          : 'No system audio track on current window — pick a Display or re-capture with audio.'
                        : 'Captures Windows game/system audio automatically when capture starts.'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="toggle-record-system-audio"
                  onClick={() => onToggleSystemAudio(!recordSystemAudio)}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    recordSystemAudio
                      ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {recordSystemAudio ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="border-t border-zinc-800/80" />

              {/* Microphone Toggle & Device Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {recordMicAudio ? (
                      <Mic className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <MicOff className="h-4 w-4 text-zinc-500" />
                    )}
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">
                        Microphone Voice Track
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {micLive
                          ? 'Live — microphone connected to recording mix.'
                          : 'Off — enable to record your commentary alongside game audio.'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="toggle-record-mic-audio"
                    onClick={() =>
                      onToggleMicAudio(!recordMicAudio, settings.selectedMicDeviceId || undefined)
                    }
                    className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      recordMicAudio
                        ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    {recordMicAudio ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex items-center gap-2 pl-6">
                  <label htmlFor="recording-mic-select" className="text-[11px] text-zinc-400 shrink-0">
                    Mic Device:
                  </label>
                  <select
                    id="recording-mic-select"
                    value={settings.selectedMicDeviceId || ''}
                    onChange={(e) => onSelectMicDevice(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">System Default Microphone</option>
                    {micDevices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {captureMode === 'native-gpu-ffmpeg' && isNativeDesktop && (
                <>
                  <div className="border-t border-zinc-800/80" />
                  <div className="flex items-center gap-2">
                    <label htmlFor="ffmpeg-audio-select" className="text-[11px] text-zinc-400 shrink-0">
                      FFmpeg Audio Device:
                    </label>
                    <select
                      id="ffmpeg-audio-select"
                      value={settings.selectedNativeAudioDevice || ''}
                      onChange={(e) =>
                        onUpdateSettings({ selectedNativeAudioDevice: e.target.value })
                      }
                      className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">None (Video Only — pick Stereo Mix / Mic below for audio)</option>
                      {dshowDevices.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* 3. SSD Save Location */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-zinc-400">
              3. SSD Recording Folder
            </h3>
            <div className="space-y-2.5 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                    <HardDrive className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span>Direct-to-SSD Destination</span>
                  </div>
                  <div
                    data-testid="recording-setup-ssd-path"
                    className="mt-1 truncate font-mono text-[11px] text-emerald-300"
                    title={activeFolderPath}
                  >
                    {activeFolderPath}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isRecording}
                    data-testid="recording-setup-pick-ssd"
                    onClick={onPickDiskDirectory}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    Choose SSD Folder
                  </button>
                  <button
                    type="button"
                    disabled={isRecording || benchmarkingSsd}
                    data-testid="benchmark-ssd-btn"
                    onClick={() => {
                      void handleRunSsdBenchmark();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Gauge className={`h-3.5 w-3.5 text-sky-400 ${benchmarkingSsd ? 'animate-spin' : ''}`} />
                    {benchmarkingSsd ? 'Testing...' : 'Test SSD Speed'}
                  </button>
                  {isNativeDesktop && (
                    <button
                      type="button"
                      onClick={onOpenDiskFolder}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Open
                    </button>
                  )}
                </div>
              </div>

              {ssdVerdict && (
                <div
                  ref={ssdResultRef}
                  data-testid="ssd-benchmark-result"
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2.5 text-xs"
                >
                  <div className="flex items-center gap-2 font-mono tabular-nums">
                    <span className="font-semibold text-emerald-400">{ssdVerdict.writeMBps} MB/s</span>
                    <span className="text-zinc-600" aria-hidden="true">·</span>
                    <span className="text-zinc-200 font-sans font-medium">{ssdVerdict.maxProfile}</span>
                  </div>
                  <span className="text-[11px] text-zinc-400">{ssdVerdict.summary}</span>
                </div>
              )}

              {ssdBenchError && (
                <div className="border-t border-zinc-800/80 pt-2 text-[11px] text-rose-400">
                  {ssdBenchError}
                </div>
              )}
            </div>
          </section>

          {/* 4. Performance & Auto-Record */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-zinc-400">
              4. Game FPS Optimization &amp; Auto-Record
            </h3>
            <div className="space-y-2 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      Low-Overhead Preview While Recording
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Throttles Studio preview while gaming so your GPU stays dedicated to the game (OBS-level FPS).
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ lowOverheadPreviewWhileRecording: !lowOverhead })
                  }
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    lowOverhead
                      ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {lowOverhead ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="border-t border-zinc-800/80" />

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Gamepad2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      Auto-Start Game Capture on Game Launch
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Automatically attaches to any launched game window without asking you to pick a window manually.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="toggle-auto-capture-on-game"
                  onClick={() =>
                    onUpdateSettings({
                      autoCaptureOnGameLaunch: settings.autoCaptureOnGameLaunch === false,
                    })
                  }
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    settings.autoCaptureOnGameLaunch !== false
                      ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {settings.autoCaptureOnGameLaunch !== false ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="border-t border-zinc-800/80" />

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="h-4 w-4 text-rose-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      Auto-Record When Game Launches
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Also begins recording to your SSD automatically as soon as the game starts.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ autoRecordOnGameLaunch: !settings.autoRecordOnGameLaunch })
                  }
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    settings.autoRecordOnGameLaunch
                      ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {settings.autoRecordOnGameLaunch ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-800/90 bg-zinc-950/70 px-5 py-3">
          <span className="text-[11px] text-zinc-400">
            Target: {settings.resolution} · {settings.fps} FPS ·{' '}
            {captureMode === 'direct-game'
              ? 'Zero-Copy GPU'
              : captureMode === 'native-gpu-ffmpeg'
                ? 'Native FFmpeg GPU'
                : 'Studio Scene'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
