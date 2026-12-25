import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Gauge,
  HardDrive,
  Monitor,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import { StudioSettings } from '../types/studio';
import {
  AUTO_CONFIG_GOALS,
  AutoConfigGoalId,
  computeAutoConfigRecommendation,
  probeBrowserGpuRenderer,
} from '../utils/autoConfigWizard';
import { StreamDestinationConfig } from '../utils/livestreamEngine';

interface AutoConfigWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  diskFolderPath?: string | null;
  onApplyRecommendation: (
    settingsPatch: Partial<StudioSettings>,
    streamPatch: Partial<StreamDestinationConfig>,
    summaryLabel: string
  ) => void;
}

interface ProbedHardwareSnapshot {
  cpuCores: number;
  memoryGb: number | null;
  gpuRenderer: string;
  isNativeDesktop: boolean;
  ffmpegAvailable: boolean;
  gpuEncoders: string[];
  ssdWriteMBps: number | null;
  monitorWidth: number | null;
  monitorHeight: number | null;
  monitorRefreshHz: number | null;
  primaryMonitorIndex: number | null;
}

async function runQuickWebOpfsSsdProbe(): Promise<number | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    const probeName = `.kexo-autoconfig-${Date.now()}.tmp`;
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
    try {
      await root.removeEntry(probeName);
    } catch {
      // ignore cleanup errors
    }
    return Number(((bytes.byteLength / (1024 * 1024)) / (elapsedMs / 1000)).toFixed(1));
  } catch {
    return null;
  }
}

export const AutoConfigWizardModal: React.FC<AutoConfigWizardModalProps> = ({
  isOpen,
  onClose,
  diskFolderPath,
  onApplyRecommendation,
}) => {
  const [goal, setGoal] = useState<AutoConfigGoalId>('record-and-stream');
  const [preferredFps, setPreferredFps] = useState<60 | 120>(60);
  const [preferredCodec, setPreferredCodec] = useState<'hevc-mp4' | 'h264-mp4'>('hevc-mp4');
  const [uploadMbps, setUploadMbps] = useState<number>(30);
  const [scanning, setScanning] = useState(false);
  const [probedHw, setProbedHw] = useState<ProbedHardwareSnapshot | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);
  const resultRef = useRef<HTMLElement | null>(null);

  const handleRunScan = useCallback(async () => {
    setScanning(true);
    setAppliedNotice(null);
    try {
      const cpuCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 8 : 8;
      let memoryGb =
        typeof navigator !== 'undefined' && 'deviceMemory' in navigator
          ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || null
          : null;
      let gpuRenderer = probeBrowserGpuRenderer();

      const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
      const isNativeDesktop = Boolean(desktopApi?.isNativeDesktop);
      let ffmpegAvailable = false;
      let gpuEncoders: string[] = [];
      let ssdWriteMBps: number | null = null;
      let monitorWidth: number | null =
        typeof window !== 'undefined' && window.screen?.width
          ? Math.round(window.screen.width * (window.devicePixelRatio || 1))
          : null;
      let monitorHeight: number | null =
        typeof window !== 'undefined' && window.screen?.height
          ? Math.round(window.screen.height * (window.devicePixelRatio || 1))
          : null;
      let monitorRefreshHz: number | null = null;
      let primaryMonitorIndex: number | null = null;

      if (isNativeDesktop && desktopApi) {
        if (desktopApi.getHardwareTelemetry) {
          try {
            const hwTel = await desktopApi.getHardwareTelemetry();
            if (hwTel?.ok) {
              if (hwTel.gpuName && hwTel.gpuName.trim()) {
                gpuRenderer = hwTel.gpuName.trim();
              }
              if (typeof hwTel.ramTotalGb === 'number' && hwTel.ramTotalGb > 0) {
                memoryGb = Math.round(hwTel.ramTotalGb);
              }
            }
          } catch {
            // ignore
          }
        }
        if (desktopApi.listMonitors) {
          try {
            const monRes = await desktopApi.listMonitors();
            if (monRes?.ok && Array.isArray(monRes.monitors) && monRes.monitors.length > 0) {
              const primary = monRes.monitors.find((m) => m.isPrimary) || monRes.monitors[0];
              if (primary) {
                monitorWidth = primary.width;
                monitorHeight = primary.height;
                monitorRefreshHz = primary.refreshRate || null;
                primaryMonitorIndex = primary.index;
              }
            }
          } catch {
            // ignore
          }
        }
        if (desktopApi.checkRtmpEngine) {
          try {
            const rtmp = await desktopApi.checkRtmpEngine();
            ffmpegAvailable = Boolean(rtmp?.available);
            if (Array.isArray(rtmp?.encoders)) {
              gpuEncoders = rtmp.encoders;
            }
          } catch {
            // ignore
          }
        }
        if (desktopApi.benchmarkSsd) {
          try {
            const bench = await desktopApi.benchmarkSsd(diskFolderPath || undefined);
            if (bench?.ok && typeof bench.writeMBps === 'number') {
              ssdWriteMBps = bench.writeMBps;
            }
          } catch {
            // ignore
          }
        }
      } else {
        ssdWriteMBps = await runQuickWebOpfsSsdProbe();
      }

      setProbedHw({
        cpuCores,
        memoryGb,
        gpuRenderer,
        isNativeDesktop,
        ffmpegAvailable,
        gpuEncoders,
        ssdWriteMBps,
        monitorWidth,
        monitorHeight,
        monitorRefreshHz,
        primaryMonitorIndex,
      });
    } finally {
      setScanning(false);
    }
  }, [diskFolderPath]);

  // Automatically probe hardware as soon as the wizard opens so recommendations are ready immediately
  useEffect(() => {
    if (!isOpen) {
      setAppliedNotice(null);
      return;
    }
    if (!probedHw && !scanning) {
      void handleRunScan();
    }
  }, [handleRunScan, isOpen, probedHw, scanning]);

  // Recompute recommendation live whenever the user changes workflow goal or upload speed!
  const recommendation = useMemo(() => {
    if (!probedHw) return null;
    return computeAutoConfigRecommendation({
      cpuCores: probedHw.cpuCores,
      deviceMemoryGb: probedHw.memoryGb,
      gpuRenderer: probedHw.gpuRenderer,
      isNativeDesktop: probedHw.isNativeDesktop,
      ffmpegAvailable: probedHw.ffmpegAvailable,
      gpuEncoders: probedHw.gpuEncoders,
      ssdWriteMBps: probedHw.ssdWriteMBps,
      uploadMbps,
      goal,
      preferredFps,
      preferredCodec,
      monitorWidth: probedHw.monitorWidth,
      monitorHeight: probedHw.monitorHeight,
      monitorRefreshHz: probedHw.monitorRefreshHz,
      primaryMonitorIndex: probedHw.primaryMonitorIndex,
    });
  }, [goal, preferredCodec, preferredFps, probedHw, uploadMbps]);

  useEffect(() => {
    if (appliedNotice) {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [appliedNotice]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleApply = () => {
    if (!recommendation) return;
    const codecTag =
      recommendation.settingsPatch.format === 'hevc-mp4' ? 'H.265 (.mp4)' : 'H.264 (.mp4)';
    const summaryLabel = `${recommendation.settingsPatch.resolution} · ${recommendation.settingsPatch.fps} FPS · ${codecTag} · ${recommendation.tierLabel}`;
    onApplyRecommendation(
      recommendation.settingsPatch,
      recommendation.streamPatch,
      summaryLabel
    );
    setAppliedNotice(`Applied optimal profile: ${summaryLabel}`);
  };

  return (
    <div
      data-testid="autoconfig-wizard-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="autoconfig-wizard-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#0d1016] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800/90 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/15 text-sky-400">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 id="autoconfig-wizard-title" className="text-base font-semibold text-white">
                Hardware Auto-Config Wizard
              </h2>
              <p className="text-xs text-zinc-400">
                Benchmarks your GPU, display refresh rate, SSD speed, and upload bandwidth for zero-lag capture.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close auto-config wizard"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Step 1: Primary Goal */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-zinc-300">
              1. What is your primary workflow?
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {AUTO_CONFIG_GOALS.map((g) => {
                const active = goal === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    data-testid={`autoconfig-goal-${g.id}`}
                    aria-pressed={active}
                    onClick={() => {
                      setGoal(g.id);
                      if (g.id === 'competitive-fps') {
                        // Keep user's explicit FPS choice; only switch if user explicitly picks 120 FPS below
                      } else {
                        setPreferredFps(60);
                      }
                      setAppliedNotice(null);
                    }}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-sky-500/60 bg-sky-500/10 text-white'
                        : 'border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{g.label}</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{g.summary}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 1b: Frame Rate Lock & Video Format (.mp4) */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3 space-y-2">
              <div className="text-xs font-semibold text-zinc-200">Target Frame Rate Lock</div>
              <div className="grid grid-cols-2 gap-1.5">
                {([
                  { fps: 60 as const, label: '60 FPS (Default)' },
                  { fps: 120 as const, label: '120 FPS (Opt-In)' },
                ]).map((opt) => {
                  const active = preferredFps === opt.fps;
                  return (
                    <button
                      key={opt.fps}
                      type="button"
                      data-testid={`autoconfig-fps-${opt.fps}`}
                      aria-pressed={active}
                      onClick={() => {
                        setPreferredFps(opt.fps);
                        setAppliedNotice(null);
                      }}
                      className={`rounded-lg border px-2 py-2 text-[11px] font-semibold transition-colors truncate ${
                        active
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3 space-y-2">
              <div className="text-xs font-semibold text-zinc-200">Video Codec &amp; Container</div>
              <div className="grid grid-cols-2 gap-1.5">
                {([
                  { id: 'hevc-mp4' as const, label: 'H.265 (.mp4)' },
                  { id: 'h264-mp4' as const, label: 'H.264 (.mp4)' },
                ]).map((opt) => {
                  const active = preferredCodec === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`autoconfig-codec-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => {
                        setPreferredCodec(opt.id);
                        setAppliedNotice(null);
                      }}
                      className={`rounded-lg border px-2 py-2 text-[11px] font-semibold transition-colors truncate ${
                        active
                          ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                          : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Step 2: Upload Bandwidth + Re-Scan Action */}
          <section className="rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <Wifi className="h-4 w-4 text-sky-400" />
                <span>Internet Upload Speed</span>
              </div>
              <span className="font-mono text-xs tabular-nums font-semibold text-sky-300">
                {uploadMbps} Mbps
              </span>
            </div>
            <input
              type="range"
              min={4}
              max={100}
              step={1}
              value={uploadMbps}
              data-testid="autoconfig-upload-slider"
              aria-label="Internet upload speed in Mbps"
              onChange={(e) => {
                setUploadMbps(Number(e.target.value));
                setAppliedNotice(null);
              }}
              className="studio-slider w-full"
            />
            <div className="flex items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-zinc-400">
                We reserve 35% upload headroom so live streams never spike your in-game ping.
              </p>
              <button
                type="button"
                disabled={scanning}
                data-testid="autoconfig-scan-btn"
                onClick={() => {
                  void handleRunScan();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-sky-400 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Gauge className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
                {scanning ? 'Scanning Hardware...' : probedHw ? 'Re-Scan Hardware' : 'Scan Hardware & SSD'}
              </button>
            </div>
          </section>

          {/* Results */}
          {recommendation && probedHw && (
            <section
              ref={resultRef}
              data-testid="autoconfig-result-panel"
              className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Cpu className="h-4 w-4 text-emerald-400" />
                  <span>{recommendation.tierLabel}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-zinc-400">
                  <span>{recommendation.gpuVendorLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{probedHw.cpuCores} threads</span>
                  {probedHw.memoryGb !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{probedHw.memoryGb} GB RAM</span>
                    </>
                  )}
                  {probedHw.monitorWidth && probedHw.monitorHeight && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-sky-300">
                        <Monitor className="h-3 w-3" />
                        {probedHw.monitorWidth}×{probedHw.monitorHeight}
                        {probedHw.monitorRefreshHz ? `@${probedHw.monitorRefreshHz}Hz` : ''}
                      </span>
                    </>
                  )}
                  {probedHw.ssdWriteMBps !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-400">{probedHw.ssdWriteMBps} MB/s SSD</span>
                    </>
                  )}
                </div>
              </div>

              <div className="divide-y divide-zinc-800/70">
                {recommendation.reasons.map((item) => (
                  <div key={item.label} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-400">{item.label}</span>
                      <span className="font-mono text-xs tabular-nums font-semibold text-zinc-100">
                        {item.value}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">{item.rationale}</p>
                  </div>
                ))}
              </div>

              {appliedNotice && (
                <div
                  data-testid="autoconfig-applied-notice"
                  className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{appliedNotice}</span>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-zinc-800/90 px-5 py-3.5">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400 font-mono tabular-nums">
            <HardDrive className="h-3.5 w-3.5 text-zinc-500" />
            <span>
              {recommendation
                ? `Est. disk usage: ~${recommendation.estimatedDiskGBPerHour} GB/hr`
                : 'Scanning hardware...'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!recommendation || scanning}
              data-testid="autoconfig-apply-btn"
              onClick={handleApply}
              className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-40 whitespace-nowrap"
            >
              Apply Optimal Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
