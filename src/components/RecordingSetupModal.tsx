import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { StudioSettings } from '../types/studio';
import { DiskTargetInfo, StudioMediaEngine } from '../engine/mediaEngine';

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
}) => {
  const [micDevices, setMicDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [dshowDevices, setDshowDevices] = useState<string[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);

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

  if (!isOpen) return null;

  const activeFolderPath =
    settings.recordingFolderPath ||
    mediaEngine.getNativeDiskDirectoryPath() ||
    diskTargetInfo.label;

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
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recording setup"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {isRecording && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Stop your current recording before switching Capture Mode or SSD folder.</span>
            </div>
          )}

          {/* 1. Video Source & Capture Mode */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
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
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              3. SSD Recording Folder
            </h3>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3.5">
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
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isRecording}
                  data-testid="recording-setup-pick-ssd"
                  onClick={onPickDiskDirectory}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  Choose SSD Folder
                </button>
                {isNativeDesktop && (
                  <button
                    type="button"
                    onClick={onOpenDiskFolder}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Open
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* 4. Performance & Auto-Record */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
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
                  <Sparkles className="h-4 w-4 text-rose-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      Auto-Capture &amp; Record on Game Launch
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Automatically attaches to the launched game window + audio and starts recording to your SSD.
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
