import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Gauge,
  HardDrive,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import { StudioSettings } from '../types/studio';
import {
  AUTO_CONFIG_GOALS,
  AutoConfigGoalId,
  AutoConfigRecommendation,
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
  const [goal, setGoal] = useState<AutoConfigGoalId>('competitive-fps');
  const [uploadMbps, setUploadMbps] = useState<number>(25);
  const [scanning, setScanning] = useState(false);
  const [scanSummary, setScanSummary] = useState<{
    cpuCores: number;
    memoryGb: number | null;
    gpuRenderer: string;
    ssdWriteMBps: number | null;
  } | null>(null);
  const [recommendation, setRecommendation] = useState<AutoConfigRecommendation | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);
  const resultRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setAppliedNotice(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (recommendation || appliedNotice) {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [recommendation, appliedNotice]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleRunScan = async () => {
    setScanning(true);
    setAppliedNotice(null);
    try {
      const cpuCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 8 : 8;
      const memoryGb =
        typeof navigator !== 'undefined' && 'deviceMemory' in navigator
          ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || null
          : null;
      const gpuRenderer = probeBrowserGpuRenderer();

      const desktopApi = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
      const isNativeDesktop = Boolean(desktopApi?.isNativeDesktop);
      let ffmpegAvailable = false;
      let gpuEncoders: string[] = [];
      let ssdWriteMBps: number | null = null;

      if (isNativeDesktop && desktopApi) {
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

      const rec = computeAutoConfigRecommendation({
        cpuCores,
        deviceMemoryGb: memoryGb,
        gpuRenderer,
        isNativeDesktop,
        ffmpegAvailable,
        gpuEncoders,
        ssdWriteMBps,
        uploadMbps,
        goal,
      });

      setScanSummary({
        cpuCores,
        memoryGb,
        gpuRenderer,
        ssdWriteMBps,
      });
      setRecommendation(rec);
    } finally {
      setScanning(false);
    }
  };

  const handleApply = () => {
    if (!recommendation) return;
    const summaryLabel = `${recommendation.settingsPatch.resolution} · ${recommendation.settingsPatch.fps} FPS · ${recommendation.tierLabel}`;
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
                Benchmarks your GPU, CPU, SSD throughput, and upload speed to lock drop-free settings.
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

          {/* Step 2: Upload Bandwidth + Scan Action */}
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
              onChange={(e) => setUploadMbps(Number(e.target.value))}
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
                {scanning ? 'Scanning Hardware...' : 'Scan Hardware & SSD'}
              </button>
            </div>
          </section>

          {/* Results */}
          {recommendation && scanSummary && (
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
                  <span>{scanSummary.cpuCores} threads</span>
                  {scanSummary.ssdWriteMBps !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-400">{scanSummary.ssdWriteMBps} MB/s SSD</span>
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
                : 'Run scan to calculate optimal settings'}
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
              disabled={!recommendation}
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
