import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Gauge,
  HardDrive,
  Lock,
  Radio,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
  Wifi,
} from 'lucide-react';
import { LiveBroadcastStats } from '../engine/whipBroadcaster';
import { ResolutionId, StudioSettings } from '../types/studio';
import { getResolutionSpec } from '../utils/gameDetection';
import {
  buildDualEncodeSummary,
  evaluateBandwidthFor2k60,
  validateAndBuildSrtUrl,
  type BandwidthProbeEvaluation,
} from '../utils/captureStreamPro';
import {
  applyStreamQualityProfile,
  buildSafeDesktopRtmpsCommand,
  evaluateStreamSafety,
  getStreamPlatformPreset,
  maskStreamKey,
  STREAM_PLATFORM_PRESETS,
  STREAM_QUALITY_PROFILES,
  StreamDestinationConfig,
  StreamPlatformId,
  StreamQualityProfileId,
  validateStreamEndpointUrl,
} from '../utils/livestreamEngine';
import { formatTimecode } from '../utils/studioLogic';
import { ToggleSwitch } from './ToggleSwitch';

interface LiveStreamViewProps {
  config: StreamDestinationConfig;
  settings: StudioSettings;
  isLive: boolean;
  liveDurationSec: number;
  liveStats: LiveBroadcastStats | null;
  reconnectStatus?: string | null;
  congestionReport?: import('../utils/nativeGpuPipeline').StreamCongestionReport | null;
  privacyShieldActive: boolean;
  onUpdateConfig: (patch: Partial<StreamDestinationConfig>) => void;
  onSelectPlatform: (platformId: StreamPlatformId) => void;
  onStartBroadcast: (testMode: boolean) => void;
  onStopBroadcast: () => void;
  onTogglePrivacyShield: () => void;
  onSyncStudioToStream: () => void;
  onUpdateStreamMeta?: (patch: {
    streamTitle?: string;
    streamCategory?: string;
    streamTags?: string;
  }) => void;
}

export function LiveStreamView({
  config,
  settings,
  isLive,
  liveDurationSec,
  liveStats,
  reconnectStatus,
  congestionReport,
  privacyShieldActive,
  onUpdateConfig,
  onSelectPlatform,
  onStartBroadcast,
  onStopBroadcast,
  onTogglePrivacyShield,
  onSyncStudioToStream,
  onUpdateStreamMeta,
}: LiveStreamViewProps) {
  const [revealKey, setRevealKey] = useState(false);
  const [revealSrtPass, setRevealSrtPass] = useState(false);
  const [showRelayCmd, setShowRelayCmd] = useState(false);
  const [copiedRelay, setCopiedRelay] = useState(false);
  const [copiedMeta, setCopiedMeta] = useState(false);
  const [bwTesting, setBwTesting] = useState(false);
  const [bwProgressPct, setBwProgressPct] = useState(0);
  const [bwResult, setBwResult] = useState<BandwidthProbeEvaluation | null>(null);
  const [bwError, setBwError] = useState<string | null>(null);
  const [bwApplied, setBwApplied] = useState(false);
  const [nativeRtmpInfo, setNativeRtmpInfo] = useState<{
    isDesktop: boolean;
    available: boolean;
    encoder: string;
  }>({ isDesktop: false, available: false, encoder: '' });

  // Probe Native Desktop FFmpeg RTMPS/Simulcast engine on mount
  useEffect(() => {
    const api = typeof window !== 'undefined' ? window.kexoDesktop : undefined;
    if (!api?.isNativeDesktop || !api.checkRtmpEngine) return;
    let cancelled = false;
    void api
      .checkRtmpEngine()
      .then((res) => {
        if (cancelled) return;
        setNativeRtmpInfo({
          isDesktop: true,
          available: Boolean(res?.available),
          encoder: res?.preferredEncoder || 'libx264',
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-relock stream key visibility after 5 seconds for safety
  useEffect(() => {
    if (!revealKey) return;
    const timer = window.setTimeout(() => setRevealKey(false), 5000);
    return () => window.clearTimeout(timer);
  }, [revealKey]);

  const activePreset = useMemo(
    () => getStreamPlatformPreset(config.platformId),
    [config.platformId]
  );

  const urlValidation = useMemo(
    () => validateStreamEndpointUrl(config.ingestUrl, activePreset.protocol),
    [config.ingestUrl, activePreset.protocol]
  );

  const safety = useMemo(
    () => evaluateStreamSafety(config, settings),
    [config, settings]
  );

  const relayCommand = useMemo(
    () => buildSafeDesktopRtmpsCommand(config),
    [config]
  );

  const srtValidation = useMemo(
    () =>
      activePreset.protocol === 'srt'
        ? validateAndBuildSrtUrl({
            rawUrl: config.ingestUrl,
            latencyMs: config.srtLatencyMs ?? 200,
            passphrase: config.srtPassphrase,
            streamId: config.streamKey,
          })
        : null,
    [activePreset.protocol, config.ingestUrl, config.srtLatencyMs, config.srtPassphrase, config.streamKey]
  );

  const dualEncodeSummary = useMemo(
    () =>
      buildDualEncodeSummary({
        streamResolution: config.resolution,
        streamFps: config.fps,
        streamBitrateKbps: config.bitrateKbps,
        recordResolution: config.dualEncodeRecordResolution || '2560x1440',
        recordFps: config.fps,
        recordCqLevel: config.dualEncodeRecordCq ?? 18,
        encoderLabel: nativeRtmpInfo.encoder || 'Hardware GPU',
      }),
    [
      config.bitrateKbps,
      config.dualEncodeRecordCq,
      config.dualEncodeRecordResolution,
      config.fps,
      config.resolution,
      nativeRtmpInfo.encoder,
    ]
  );

  const runBandwidthTest = async () => {
    if (bwTesting) return;
    setBwTesting(true);
    setBwError(null);
    setBwApplied(false);
    setBwProgressPct(8);
    try {
      const probeSizes = [131072, 262144, 524288, 1048576];
      const rttSamples: number[] = [];
      let totalBytes = 0;
      let totalUploadMs = 0;

      for (let i = 0; i < probeSizes.length; i++) {
        const payload = new Uint8Array(probeSizes[i]);
        // Fill deterministic non-zero pattern so proxies cannot compress away payload size
        for (let b = 0; b < payload.length; b += 4096) {
          payload[b] = (b * 31 + i * 17) & 0xff;
        }
        const t0 = performance.now();
        const res = await fetch('/api/stream/bandwidth-probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: payload,
          cache: 'no-store',
        });
        const elapsedMs = Math.max(1, performance.now() - t0);
        if (!res.ok) {
          throw new Error(`Probe returned HTTP ${res.status}`);
        }
        rttSamples.push(elapsedMs);
        totalBytes += probeSizes[i];
        totalUploadMs += elapsedMs;
        setBwProgressPct(Math.round(((i + 1) / probeSizes.length) * 100));
      }

      const avgRtt = rttSamples.reduce((a, b) => a + b, 0) / Math.max(1, rttSamples.length);
      let jitterSum = 0;
      for (let i = 1; i < rttSamples.length; i++) {
        jitterSum += Math.abs(rttSamples[i] - rttSamples[i - 1]);
      }
      const jitterMs = rttSamples.length > 1 ? jitterSum / (rttSamples.length - 1) : 2;
      // Convert bytes / elapsed ms into Mbps (capped at realistic 120 Mbps for local loopback testing)
      const rawMbps = (totalBytes * 8) / (Math.max(12, totalUploadMs) * 1000);
      const measuredMbps = Math.min(120, Math.max(1.5, rawMbps));

      const evaluation = evaluateBandwidthFor2k60({
        uploadMbps: measuredMbps,
        jitterMs,
        rttMs: avgRtt,
      });
      setBwResult(evaluation);
    } catch (err) {
      setBwError(
        err instanceof Error
          ? err.message
          : 'Unable to run upload bandwidth test. Check network connection.'
      );
    } finally {
      setBwTesting(false);
    }
  };

  const applyBandwidthRecommendation = () => {
    if (!bwResult) return;
    onUpdateConfig({
      resolution: bwResult.recommendedResolution,
      fps: bwResult.recommendedFps,
      bitrateKbps: bwResult.recommendedBitrateKbps,
      adaptiveBitrate: true,
      autoReconnect: true,
    });
    setBwApplied(true);
    window.setTimeout(() => setBwApplied(false), 2500);
  };

  const resSpec = getResolutionSpec(config.resolution);

  const toggleSecondaryPlatform = (id: StreamPlatformId) => {
    const exists = config.secondaryPlatformIds.includes(id);
    const next = exists
      ? config.secondaryPlatformIds.filter((p) => p !== id)
      : [...config.secondaryPlatformIds, id];
    onUpdateConfig({ secondaryPlatformIds: next });
  };

  const handleCopyRelay = async () => {
    try {
      await navigator.clipboard.writeText(relayCommand);
      setCopiedRelay(true);
      window.setTimeout(() => setCopiedRelay(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <main className="flex-1 overflow-y-auto bg-[#09090B]">
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-8 space-y-8">
        {/* Header + Primary Broadcast Actions */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/[0.06] pb-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#FAFAFA]">
                Go Live Studio
              </h1>
              {isLive && (
                <span
                  data-testid="live-broadcast-indicator"
                  className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[#FB7185]"
                >
                  <span className="w-2 h-2 rounded-full bg-[#E11D48] animate-pulse" />
                  <span>
                    {liveStats?.mode === 'test-loopback' ? 'TEST LIVE' : 'ON AIR'} ·{' '}
                    {formatTimecode(liveDurationSec)}
                  </span>
                </span>
              )}
            </div>
            <p className="text-sm text-[#A1A1AA] mt-1">
              One-click 2K60 livestreaming presets for YouTube, Twitch, Kick, TikTok, and SRT with Direct Native GPU hardware encoding and memory-only key protection.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onTogglePrivacyShield}
              aria-pressed={privacyShieldActive}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                privacyShieldActive
                  ? 'bg-[#E11D48]/20 border border-[#E11D48]/45 text-[#FDA4AF]'
                  : 'bg-[#16161B] border border-white/[0.08] text-[#E4E4E7] hover:bg-[#1E1E24]'
              }`}
            >
              {privacyShieldActive ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : (
                <Shield className="w-3.5 h-3.5" />
              )}
              <span>{privacyShieldActive ? 'Privacy Shield On' : 'Privacy Shield (F7)'}</span>
            </button>

            {isLive ? (
              <button
                type="button"
                data-testid="stop-broadcast-btn"
                onClick={onStopBroadcast}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-xs font-semibold text-white shadow-[0_0_20px_rgba(225,29,72,0.35)] transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>End Broadcast</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="test-broadcast-btn"
                  onClick={() => onStartBroadcast(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16161B] hover:bg-[#202028] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
                >
                  <Wifi className="w-3.5 h-3.5 text-[#34D399]" />
                  <span>Safe Test Broadcast</span>
                </button>
                <button
                  type="button"
                  data-testid="go-live-btn"
                  onClick={() =>
                    onStartBroadcast(
                      activePreset.protocol !== 'whip' && !nativeRtmpInfo.isDesktop
                    )
                  }
                  disabled={
                    (activePreset.protocol === 'whip' || nativeRtmpInfo.isDesktop) &&
                    !safety.readyToBroadcast
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white disabled:opacity-40 text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0"
                >
                  <Radio className="w-3.5 h-3.5 text-[#E11D48]" />
                  <span>
                    {activePreset.protocol === 'whip'
                      ? 'Go Live (WebRTC WHIP)'
                      : activePreset.protocol === 'srt'
                        ? nativeRtmpInfo.isDesktop
                          ? 'Go Live (SRT 2K60)'
                          : 'Start SRT 2K60 Preview'
                        : nativeRtmpInfo.isDesktop
                          ? config.multistreamEnabled && config.secondaryPlatformIds.length > 0
                            ? `Go Multi-Live (${1 + config.secondaryPlatformIds.length} Platforms)`
                            : `Go Live (${activePreset.shortName} RTMPS)`
                          : `Start ${activePreset.shortName} Preview`}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Active Live Broadcast Telemetry & Encoder Health Strip */}
        {isLive && liveStats && (
          <section
            aria-label="Live broadcast telemetry"
            data-testid="live-telemetry-strip"
            className="rounded-2xl bg-[#16161B] border border-[#E11D48]/35 p-4 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex flex-wrap items-center gap-3.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#FAFAFA]">
                <Radio className="w-3.5 h-3.5 text-[#E11D48]" />
                <span>
                  {liveStats.activeTargets && liveStats.activeTargets.length > 1
                    ? liveStats.activeTargets.join(' + ')
                    : activePreset.name}
                </span>
              </span>
              <span className="font-mono text-[#D4D4D8]">{liveStats.connectionState}</span>
              <span className="font-mono text-[#34D399]">
                {liveStats.bitrateKbps.toLocaleString()} kbps
              </span>
              <span className="font-mono text-[#FAFAFA]">{liveStats.fps} fps</span>
              <span
                className={`font-mono ${
                  liveStats.droppedFrames > 0 ? 'text-[#FBBF24]' : 'text-[#A1A1AA]'
                }`}
              >
                Dropped: {liveStats.droppedFrames}
              </span>
              {typeof liveStats.rttMs === 'number' && liveStats.rttMs > 0 && (
                <span className="font-mono text-[#A1A1AA]">RTT: {liveStats.rttMs}ms</span>
              )}
              {liveStats.abrStatus && (
                <span
                  data-testid="live-abr-status"
                  className={`font-mono text-[11px] ${
                    liveStats.abrStatus === 'stepping-down'
                      ? 'text-[#FBBF24]'
                      : liveStats.abrStatus === 'recovering'
                        ? 'text-[#38BDF8]'
                        : 'text-[#34D399]'
                  }`}
                >
                  ABR: {liveStats.abrReason || liveStats.abrStatus}
                </span>
              )}
              {typeof liveStats.delayRemainingSec === 'number' && liveStats.delayRemainingSec > 0 && (
                <span data-testid="live-delay-badge" className="font-mono text-[#FBBF24]">
                  Delay Queue: {liveStats.delayRemainingSec}s
                </span>
              )}
              {typeof liveStats.reconnectAttempts === 'number' && liveStats.reconnectAttempts > 0 && (
                <span className="font-mono text-[#FB7185]">
                  Reconnects: {liveStats.reconnectAttempts}
                </span>
              )}
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-mono text-[#34D399]">
              <Lock className="w-3.5 h-3.5" />
              <span>
                {liveStats.encoderLabel ? `${liveStats.encoderLabel} · ` : ''}
                {liveStats.encrypted ? 'DTLS / TLS Encrypted' : 'Unencrypted'}
              </span>
            </div>
          </section>
        )}

        {reconnectStatus && (
          <section
            data-testid="live-reconnect-banner"
            role="status"
            className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-200"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{reconnectStatus}</span>
            </span>
            <button
              type="button"
              onClick={onStopBroadcast}
              className="rounded-lg border border-amber-400/30 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 whitespace-nowrap"
            >
              Cancel Reconnect
            </button>
          </section>
        )}

        {isLive && congestionReport && congestionReport.status !== 'optimal' && (
          <section
            data-testid="live-congestion-guard"
            className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
              congestionReport.status === 'severe'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="space-y-0.5">
              <div className="font-semibold">{congestionReport.headline}</div>
              <div className="text-[11px] opacity-90">{congestionReport.detail}</div>
            </div>
            {congestionReport.recommendedBitrateKbps && (
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({ bitrateKbps: congestionReport.recommendedBitrateKbps! })
                }
                className="rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap"
              >
                Step Down to {(congestionReport.recommendedBitrateKbps / 1000).toFixed(1)} Mbps
              </button>
            )}
          </section>
        )}

        {/* Direct Native GPU Live Streaming & Enhanced RTMP (HEVC / AV1 2K60) */}
        <section
          aria-label="Direct Native GPU Streaming Engine"
          data-testid="native-gpu-stream-card"
          className="rounded-2xl kexo-panel p-5 space-y-4 border border-emerald-500/20"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                Direct Native GPU Streaming &amp; Enhanced RTMP (2K60)
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Encodes straight from GPU VRAM (NVENC / AMF / QSV) with zero browser overhead, native WASAPI game sound, and automatic reconnect.
              </p>
            </div>
            <ToggleSwitch
              checked={config.useNativeGpuStream !== false}
              onChange={(v) => onUpdateConfig({ useNativeGpuStream: v })}
              ariaLabel="Use Direct Native GPU Live Streaming"
              testId="live-native-gpu-toggle"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'h264',
                  label: 'H.264 Hardware GPU',
                  note: 'Universal compatibility (Twitch, Kick, YouTube)',
                },
                {
                  id: 'hevc',
                  label: 'HEVC (H.265) Enhanced RTMP',
                  note: '40% sharper 2K60 at 14–18 Mbps (YouTube / SRT)',
                },
                {
                  id: 'av1',
                  label: 'AV1 Enhanced RTMP',
                  note: 'Best 2K60 clarity at low bitrate (RTX 40/50 · RX 7000 · Arc)',
                },
              ] as const
            ).map((codec) => {
              const active = (config.streamVideoCodec || (config.platformId === 'youtube' ? 'hevc' : 'h264')) === codec.id;
              return (
                <button
                  key={codec.id}
                  type="button"
                  data-testid={`live-codec-${codec.id}`}
                  aria-pressed={active}
                  disabled={isLive}
                  onClick={() => onUpdateConfig({ streamVideoCodec: codec.id })}
                  className={`rounded-xl border p-3 text-left transition-colors disabled:opacity-60 ${
                    active
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : 'border-white/[0.08] bg-[#0B0B0E] hover:border-white/[0.16]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#FAFAFA]">{codec.label}</div>
                  <div className="text-[11px] text-[#A1A1AA] mt-0.5">{codec.note}</div>
                </button>
              );
            })}
          </div>
        </section>

        {reconnectStatus && (
          <section
            data-testid="live-reconnect-banner"
            role="status"
            className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-200"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{reconnectStatus}</span>
            </span>
            <button
              type="button"
              onClick={onStopBroadcast}
              className="rounded-lg border border-amber-400/30 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 whitespace-nowrap"
            >
              Cancel Reconnect
            </button>
          </section>
        )}

        {isLive && congestionReport && congestionReport.status !== 'optimal' && (
          <section
            data-testid="live-congestion-guard"
            className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
              congestionReport.status === 'severe'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="space-y-0.5">
              <div className="font-semibold">{congestionReport.headline}</div>
              <div className="text-[11px] opacity-90">{congestionReport.detail}</div>
            </div>
            {congestionReport.recommendedBitrateKbps && (
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({ bitrateKbps: congestionReport.recommendedBitrateKbps! })
                }
                className="rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap"
              >
                Step Down to {(congestionReport.recommendedBitrateKbps / 1000).toFixed(1)} Mbps
              </button>
            )}
          </section>
        )}

        {/* Direct Native GPU Live Streaming & Enhanced RTMP (HEVC / AV1 2K60) */}
        <section
          aria-label="Direct Native GPU Streaming Engine"
          data-testid="native-gpu-stream-card"
          className="rounded-2xl kexo-panel p-5 space-y-4 border border-emerald-500/20"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                Direct Native GPU Streaming &amp; Enhanced RTMP (2K60)
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Encodes straight from GPU VRAM (NVENC / AMF / QSV) with zero browser overhead, native WASAPI game sound, and automatic reconnect.
              </p>
            </div>
            <ToggleSwitch
              checked={config.useNativeGpuStream !== false}
              onChange={(v) => onUpdateConfig({ useNativeGpuStream: v })}
              ariaLabel="Use Direct Native GPU Live Streaming"
              testId="live-native-gpu-toggle"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'h264',
                  label: 'H.264 Hardware GPU',
                  note: 'Universal compatibility (Twitch, Kick, YouTube)',
                },
                {
                  id: 'hevc',
                  label: 'HEVC (H.265) Enhanced RTMP',
                  note: '40% sharper 2K60 at 14–18 Mbps (YouTube / SRT)',
                },
                {
                  id: 'av1',
                  label: 'AV1 Enhanced RTMP',
                  note: 'Best 2K60 clarity at low bitrate (RTX 40/50 · RX 7000 · Arc)',
                },
              ] as const
            ).map((codec) => {
              const active = (config.streamVideoCodec || (config.platformId === 'youtube' ? 'hevc' : 'h264')) === codec.id;
              return (
                <button
                  key={codec.id}
                  type="button"
                  data-testid={`live-codec-${codec.id}`}
                  aria-pressed={active}
                  disabled={isLive}
                  onClick={() => onUpdateConfig({ streamVideoCodec: codec.id })}
                  className={`rounded-xl border p-3 text-left transition-colors disabled:opacity-60 ${
                    active
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : 'border-white/[0.08] bg-[#0B0B0E] hover:border-white/[0.16]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#FAFAFA]">{codec.label}</div>
                  <div className="text-[11px] text-[#A1A1AA] mt-0.5">{codec.note}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Pre-Stream 2K 60fps Upload Bandwidth Test & Readiness Card */}
        <section
          aria-label="2K 60fps upload bandwidth test"
          data-testid="bandwidth-test-card"
          className="rounded-2xl kexo-panel p-5 space-y-4 border border-sky-500/20"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                <Gauge className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  2K 60fps Upload Bandwidth &amp; Stability Check
                </h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Tests real upload throughput and latency jitter before going live to verify 2560×1440 @ 60fps (14–24 Mbps) readiness.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="run-bandwidth-test-btn"
                onClick={() => void runBandwidthTest()}
                disabled={bwTesting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-xs font-semibold text-zinc-950 transition-colors whitespace-nowrap"
              >
                <Activity className={`w-3.5 h-3.5 ${bwTesting ? 'animate-pulse' : ''}`} />
                <span>{bwTesting ? `Testing… ${bwProgressPct}%` : 'Run 2K60 Bandwidth Test'}</span>
              </button>
              {bwResult && (
                <button
                  type="button"
                  data-testid="apply-bandwidth-rec-btn"
                  onClick={applyBandwidthRecommendation}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 transition-colors whitespace-nowrap"
                >
                  {bwApplied ? <Check className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>
                    {bwApplied
                      ? 'Applied!'
                      : `Apply ${bwResult.supports2k60 ? '2K60' : 'Recommended'} (${(bwResult.recommendedBitrateKbps / 1000).toFixed(0)} Mbps)`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {bwTesting && (
            <div className="w-full h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-200"
                style={{ width: `${bwProgressPct}%` }}
              />
            </div>
          )}

          {bwError && (
            <p className="text-xs text-[#FB7185]">{bwError}</p>
          )}

          {bwResult && (
            <div
              data-testid="bandwidth-test-result"
              className="rounded-xl bg-[#0D0D10] border border-white/[0.08] p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
            >
              <div className="md:col-span-7 space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-display text-sm font-semibold ${
                      bwResult.supports2k60 ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {bwResult.headline}
                  </span>
                  {bwResult.suggestSrt && (
                    <span className="font-mono text-[10px] text-sky-400">
                      · SRT Recommended
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">{bwResult.detail}</p>
              </div>
              <div className="md:col-span-5 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-[#141418] border border-white/[0.06] p-2">
                  <div className="text-[10px] text-[#71717A]">Upload</div>
                  <div className="font-mono text-xs font-semibold text-[#FAFAFA] tabular-nums">
                    {bwResult.uploadMbps} Mbps
                  </div>
                </div>
                <div className="rounded-lg bg-[#141418] border border-white/[0.06] p-2">
                  <div className="text-[10px] text-[#71717A]">Jitter</div>
                  <div className="font-mono text-xs font-semibold text-[#FAFAFA] tabular-nums">
                    {bwResult.jitterMs} ms
                  </div>
                </div>
                <div className="rounded-lg bg-[#141418] border border-white/[0.06] p-2">
                  <div className="text-[10px] text-[#71717A]">Headroom</div>
                  <div className="font-mono text-xs font-semibold text-emerald-400 tabular-nums">
                    {bwResult.headroomPct}%
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Stream Title, Category & Tags Metadata Manager */}
        <section
          aria-label="Stream metadata manager"
          data-testid="stream-metadata-panel"
          className="rounded-2xl kexo-panel p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                Stream Title, Category &amp; Tags
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Keep your stream info ready in one place — also auto-fills your YouTube Upload Description Pack.
              </p>
            </div>
            <button
              type="button"
              data-testid="copy-stream-meta-btn"
              onClick={() => {
                const pack = [
                  `Title: ${settings.streamTitle || 'Live Gameplay'}`,
                  `Category: ${settings.streamCategory || settings.activeGameName || 'Gaming'}`,
                  `Tags: ${settings.streamTags || 'Gaming, Live, KexoStudio'}`,
                ].join('\n');
                void navigator.clipboard
                  ?.writeText(pack)
                  .then(() => {
                    setCopiedMeta(true);
                    window.setTimeout(() => setCopiedMeta(false), 1800);
                  })
                  .catch(() => {});
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] text-xs font-semibold text-[#FAFAFA] shrink-0"
            >
              {copiedMeta ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedMeta ? 'Copied Info' : 'Copy Stream Info'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label htmlFor="live-stream-title" className="block text-[11px] font-medium text-[#A1A1AA] mb-1">
                Stream / Broadcast Title
              </label>
              <input
                id="live-stream-title"
                type="text"
                value={settings.streamTitle ?? ''}
                onChange={(e) => onUpdateStreamMeta?.({ streamTitle: e.target.value })}
                placeholder="e.g. Late Night Ranked Grind · 2K 60fps"
                className="w-full px-3 py-2 rounded-xl bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] placeholder:text-[#52525B] focus:outline-none focus:border-white/25"
              />
            </div>
            <div>
              <label htmlFor="live-stream-category" className="block text-[11px] font-medium text-[#A1A1AA] mb-1">
                Game / Category
              </label>
              <input
                id="live-stream-category"
                type="text"
                value={settings.streamCategory ?? ''}
                onChange={(e) => onUpdateStreamMeta?.({ streamCategory: e.target.value })}
                placeholder="e.g. Valorant, Just Chatting"
                className="w-full px-3 py-2 rounded-xl bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] placeholder:text-[#52525B] focus:outline-none focus:border-white/25"
              />
            </div>
            <div className="md:col-span-3">
              <label htmlFor="live-stream-tags" className="block text-[11px] font-medium text-[#A1A1AA] mb-1">
                Comma-Separated Tags
              </label>
              <input
                id="live-stream-tags"
                type="text"
                value={settings.streamTags ?? ''}
                onChange={(e) => onUpdateStreamMeta?.({ streamTags: e.target.value })}
                placeholder="Gaming, Ranked, Highlights, 2K60"
                className="w-full px-3 py-2 rounded-xl bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#E4E4E7] placeholder:text-[#52525B] focus:outline-none focus:border-white/25"
              />
            </div>
          </div>
        </section>

        {/* 1. Major Platform Presets Grid */}
        <section aria-label="Streaming platform presets" className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                1. Choose Your Platform Preset
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Automatically configures encrypted ingest servers, recommended bitrate caps, keyframe pacing, and aspect ratio.
              </p>
            </div>
            <button
              type="button"
              onClick={onSyncStudioToStream}
              className="text-xs font-medium text-[#D4D4D8] hover:text-[#FAFAFA] underline underline-offset-4 self-start sm:self-auto"
            >
              Sync Studio Canvas to {resSpec.shortLabel} {config.fps}fps
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {STREAM_PLATFORM_PRESETS.map((preset) => {
              const selected = config.platformId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`platform-preset-${preset.id}`}
                  aria-pressed={selected}
                  onClick={() => onSelectPlatform(preset.id)}
                  className={`text-left rounded-2xl p-4 transition-all ${
                    selected
                      ? 'bg-[#16161B] border border-white/30 shadow-[0_12px_32px_rgba(0,0,0,0.45)]'
                      : 'kexo-panel hover:border-white/[0.16]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-[#FAFAFA]">
                      {preset.name}
                    </span>
                    <span className="font-mono text-[10px] uppercase text-[#A1A1AA]">
                      {preset.protocol}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#A1A1AA] leading-relaxed">{preset.tagline}</p>
                  <div className="mt-3 pt-2.5 border-t border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-[#D4D4D8]">
                    <span>
                      {getResolutionSpec(preset.recommendedResolution).shortLabel} ·{' '}
                      {preset.recommendedFps}fps
                    </span>
                    <span className="text-[#34D399]">
                      {(preset.recommendedBitrateKbps / 1000).toFixed(1)} Mbps
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 1b. One-Click 2K & Broadcast Quality Presets */}
        <section aria-label="Livestream quality presets" data-testid="live-2k-presets" className="space-y-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
              2K &amp; Broadcast Quality Presets
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              One-click native 2K (2560×1440) livestream tuning for maximum sharpness, clean motion, and zero pixelation.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {STREAM_QUALITY_PROFILES.map((profile) => {
              const isSelected =
                config.resolution === profile.resolution &&
                config.fps === profile.fps &&
                config.bitrateKbps === profile.bitrateKbps;
              return (
                <button
                  key={profile.id}
                  type="button"
                  data-testid={`live-quality-${profile.id}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    const next = applyStreamQualityProfile(config, profile.id as StreamQualityProfileId);
                    onUpdateConfig({
                      resolution: next.resolution,
                      fps: next.fps,
                      bitrateKbps: next.bitrateKbps,
                    });
                  }}
                  className={`text-left rounded-2xl p-4 flex flex-col justify-between gap-2.5 transition-all ${
                    isSelected
                      ? 'bg-[#16161B] border border-white/30 shadow-[0_12px_28px_rgba(0,0,0,0.45)]'
                      : 'kexo-panel hover:border-white/[0.16]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-semibold text-[#FAFAFA] leading-snug">
                        {profile.name}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] leading-relaxed">{profile.description}</p>
                  </div>
                  <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px] font-mono">
                    <span className="text-[#D4D4D8]">
                      {getResolutionSpec(profile.resolution).shortLabel} · {profile.fps}fps
                    </span>
                    <span className="text-[#34D399]">
                      {(profile.bitrateKbps / 1000).toFixed(0)} Mbps
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Encrypted Ingest & Memory-Only Stream Key Vault + Safety Checklist */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 7 Columns: Stream Destination, Vault & Broadcast Settings */}
          <div className="lg:col-span-7 rounded-2xl kexo-panel p-6 space-y-5">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                2. Encrypted Connection &amp; Key Vault ({activePreset.name})
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">{activePreset.setupDocsHint}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="stream-title" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Stream Title
                </label>
                <input
                  id="stream-title"
                  type="text"
                  value={config.streamTitle}
                  onChange={(e) => onUpdateConfig({ streamTitle: e.target.value })}
                  placeholder="Ranked Grind · 1440p60"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm text-[#FAFAFA] focus:outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label htmlFor="stream-category" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Game / Category
                </label>
                <input
                  id="stream-category"
                  type="text"
                  value={config.streamCategory}
                  onChange={(e) => onUpdateConfig({ streamCategory: e.target.value })}
                  placeholder="Cyberpunk 2077"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-sm text-[#FAFAFA] focus:outline-none focus:border-white/30"
                />
              </div>
            </div>

            {/* Ingest Server URL */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="stream-ingest-url" className="text-xs text-[#A1A1AA]">
                  Ingest Server URL
                </label>
                <span
                  className={`font-mono text-[11px] ${
                    urlValidation.valid && urlValidation.encrypted
                      ? 'text-[#34D399]'
                      : urlValidation.valid
                        ? 'text-[#FBBF24]'
                        : 'text-[#FB7185]'
                  }`}
                >
                  {urlValidation.valid && urlValidation.encrypted
                    ? 'TLS Encrypted'
                    : urlValidation.valid
                      ? 'Unencrypted Warning'
                      : 'Blocked / Invalid URL'}
                </span>
              </div>
              <input
                id="stream-ingest-url"
                type="url"
                value={config.ingestUrl}
                onChange={(e) => onUpdateConfig({ ingestUrl: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
              />
              {urlValidation.error && (
                <p className="text-xs text-[#FB7185]">{urlValidation.error}</p>
              )}
              {urlValidation.warning && (
                <p className="text-xs text-[#FBBF24]">{urlValidation.warning}</p>
              )}
            </div>

            {/* Memory-Only Stream Key Vault */}
            <div className="rounded-xl bg-[#0D0D10] border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="stream-key-input" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FAFAFA]">
                  <Lock className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                  <span>Stream Key (Memory-Only Vault)</span>
                </label>
                <span className="font-mono text-[11px] text-[#71717A]">
                  {maskStreamKey(config.streamKey)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="stream-key-input"
                  data-testid="stream-key-input"
                  type={revealKey ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  value={config.streamKey}
                  onChange={(e) => onUpdateConfig({ streamKey: e.target.value })}
                  placeholder="Paste secret stream key (never saved to storage)"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#141418] border border-white/[0.09] font-mono text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                />
                <button
                  type="button"
                  onClick={() => setRevealKey((v) => !v)}
                  aria-label={revealKey ? 'Hide stream key' : 'Briefly reveal stream key'}
                  className="p-2 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-[#D4D4D8] shrink-0"
                >
                  {revealKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
                {config.streamKey && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateConfig({ streamKey: '' });
                      setRevealKey(false);
                    }}
                    aria-label="Clear stream key from memory"
                    className="p-2 rounded-lg bg-[#18181D] hover:bg-[#E11D48]/20 border border-white/[0.08] text-[#A1A1AA] hover:text-[#FB7185] shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <p className="text-[11px] text-[#71717A]">
                Protected in RAM only — automatically wiped on tab close and never written to browser storage, cloud sync, or terminal logs.
              </p>
            </div>

            {/* SRT Low-Latency Transport Settings (shown when SRT 2K60 preset is selected) */}
            {activePreset.protocol === 'srt' && (
              <div
                data-testid="srt-settings-panel"
                className="rounded-xl bg-[#0D0D10] border border-sky-500/25 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#FAFAFA]">
                    SRT Low-Latency Transport &amp; AES Encryption
                  </span>
                  <span className="font-mono text-[11px] text-sky-400">
                    {srtValidation?.encrypted ? 'AES Encrypted' : 'UDP ARQ Recovery'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="srt-latency" className="block text-[11px] text-[#A1A1AA] mb-1">
                      SRT Latency Buffer
                    </label>
                    <select
                      id="srt-latency"
                      data-testid="srt-latency-select"
                      value={config.srtLatencyMs ?? 200}
                      onChange={(e) => onUpdateConfig({ srtLatencyMs: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg bg-[#141418] border border-white/[0.09] font-mono text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
                    >
                      <option value={120}>120 ms (Ultra-Low Latency Fiber)</option>
                      <option value={200}>200 ms (Recommended 2K60 Default)</option>
                      <option value={400}>400 ms (Jitter-Proof Wi-Fi / Mobile)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="srt-passphrase" className="block text-[11px] text-[#A1A1AA] mb-1">
                      Optional AES Passphrase (RAM Only)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="srt-passphrase"
                        data-testid="srt-passphrase-input"
                        type={revealSrtPass ? 'text' : 'password'}
                        autoComplete="off"
                        spellCheck={false}
                        value={config.srtPassphrase || ''}
                        onChange={(e) => onUpdateConfig({ srtPassphrase: e.target.value })}
                        placeholder="10–79 chars for AES-128/256"
                        className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#141418] border border-white/[0.09] font-mono text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                      />
                      <button
                        type="button"
                        onClick={() => setRevealSrtPass((v) => !v)}
                        aria-label={revealSrtPass ? 'Hide SRT passphrase' : 'Show SRT passphrase'}
                        className="p-2 rounded-lg bg-[#18181D] border border-white/[0.08] text-[#D4D4D8] shrink-0"
                      >
                        {revealSrtPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
                {srtValidation?.error && (
                  <p className="text-[11px] text-[#FB7185]">{srtValidation.error}</p>
                )}
                {!srtValidation?.error && srtValidation?.warning && (
                  <p className="text-[11px] text-[#A1A1AA]">{srtValidation.warning}</p>
                )}
              </div>
            )}

            {/* Resolution, FPS, Bitrate & Delay */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label htmlFor="stream-resolution" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Stream Output Resolution
                </label>
                <select
                  id="stream-resolution"
                  value={config.resolution}
                  onChange={(e) => onUpdateConfig({ resolution: e.target.value as ResolutionId })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                >
                  <option value="2560x1440">2560 × 1440 (2K QHD — Best Quality)</option>
                  <option value="1440x2560">1440 × 2560 (2K Vertical 9:16)</option>
                  <option value="1920x1080">1920 × 1080 (1080p Full HD)</option>
                  <option value="1080x1920">1080 × 1920 (1080p Vertical 9:16)</option>
                  <option value="3840x2160">3840 × 2160 (4K UHD)</option>
                </select>
              </div>

              <div>
                <label htmlFor="stream-fps" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Stream Frame Rate
                </label>
                <select
                  id="stream-fps"
                  value={config.fps}
                  onChange={(e) =>
                    onUpdateConfig({ fps: Number(e.target.value) as 30 | 60 })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                >
                  <option value={60}>60 fps (Ultra-Smooth Gameplay)</option>
                  <option value={30}>30 fps (Lower Bandwidth)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label htmlFor="stream-bitrate" className="text-[#A1A1AA]">
                    Upload Bitrate
                  </label>
                  <span className="font-mono text-[#FAFAFA]">
                    {config.bitrateKbps.toLocaleString()} kbps
                  </span>
                </div>
                <input
                  id="stream-bitrate"
                  type="range"
                  min={2500}
                  max={Math.max(24000, activePreset.maxBitrateKbps)}
                  step={500}
                  value={config.bitrateKbps}
                  onChange={(e) => onUpdateConfig({ bitrateKbps: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <label htmlFor="stream-delay" className="block text-xs text-[#A1A1AA] mb-1.5">
                  Anti-Stream-Snipe Delay
                </label>
                <select
                  id="stream-delay"
                  value={config.streamDelaySec}
                  onChange={(e) =>
                    onUpdateConfig({
                      streamDelaySec: Number(e.target.value) as 0 | 10 | 30 | 60,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs font-mono text-[#FAFAFA] focus:outline-none focus:border-white/30"
                >
                  <option value={0}>0s (Ultra-Low Latency)</option>
                  <option value={10}>10s Competitive Delay</option>
                  <option value={30}>30s Tournament Safe</option>
                  <option value={60}>60s High-Stakes Anti-Snipe</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0D0D10] border border-white/[0.06] px-3.5 py-2.5">
                <span className="text-xs text-[#E4E4E7]">Auto-Record Local Backup</span>
                <ToggleSwitch
                  checked={config.autoRecordWhileLive}
                  onChange={(v) => onUpdateConfig({ autoRecordWhileLive: v })}
                  ariaLabel="Auto-record local backup while live"
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0D0D10] border border-white/[0.06] px-3.5 py-2.5">
                <span className="text-xs text-[#E4E4E7]">VOD DMCA Music Isolation</span>
                <ToggleSwitch
                  checked={config.vodDmcaProtection}
                  onChange={(v) => onUpdateConfig({ vodDmcaProtection: v })}
                  ariaLabel="Enable VOD DMCA music isolation"
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0D0D10] border border-white/[0.06] px-3.5 py-2.5">
                <span className="text-xs text-[#E4E4E7]">Start with Privacy Shield</span>
                <ToggleSwitch
                  checked={config.privacyShieldOnStart}
                  onChange={(v) => onUpdateConfig({ privacyShieldOnStart: v })}
                  ariaLabel="Start stream with Privacy Shield active"
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0D0D10] border border-white/[0.06] px-3.5 py-2.5">
                <span className="text-xs text-[#E4E4E7]">Auto-Reconnect on Drop</span>
                <ToggleSwitch
                  checked={config.autoReconnect !== false}
                  onChange={(v) => onUpdateConfig({ autoReconnect: v })}
                  ariaLabel="Automatically reconnect stream on network drop"
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0D0D10] border border-white/[0.06] px-3.5 py-2.5">
                <span className="text-xs text-[#E4E4E7]">Adaptive Bitrate (ABR)</span>
                <ToggleSwitch
                  checked={config.adaptiveBitrate !== false}
                  onChange={(v) => onUpdateConfig({ adaptiveBitrate: v })}
                  ariaLabel="Enable dynamic adaptive bitrate on upload congestion"
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0D0D10] border border-white/[0.06] px-3.5 py-2.5">
                <span className="text-xs text-[#E4E4E7]">Multistream Simulcast</span>
                <ToggleSwitch
                  checked={config.multistreamEnabled}
                  onChange={(v) => onUpdateConfig({ multistreamEnabled: v })}
                  ariaLabel="Enable multistream simulcast targets"
                />
              </div>
            </div>

            {/* Simultaneous Dual-Encode: Stream 2K60 CBR + Record Higher-Quality CQP Master */}
            <div
              data-testid="dual-encode-panel"
              className="rounded-xl bg-[#0D0D10] border border-white/[0.08] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <HardDrive className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="text-xs font-semibold text-[#FAFAFA]">
                      Simultaneous Dual-Encode (Stream CBR + Record CQP Master)
                    </div>
                    <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                      Run two hardware GPU encodes at once: clean {config.resolution === '2560x1440' ? '2K60' : 'live'} CBR to viewers + high-detail CQP archive straight to your SSD.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={Boolean(config.dualEncodeEnabled)}
                  onChange={(v) => onUpdateConfig({ dualEncodeEnabled: v })}
                  ariaLabel="Enable simultaneous dual-encode stream and CQP recording"
                  testId="toggle-dual-encode"
                />
              </div>

              {config.dualEncodeEnabled && (
                <div className="pt-3 border-t border-white/[0.06] space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="dual-record-res" className="block text-[11px] text-[#A1A1AA] mb-1">
                        Local SSD Master Resolution
                      </label>
                      <select
                        id="dual-record-res"
                        data-testid="dual-encode-res-select"
                        value={config.dualEncodeRecordResolution || '2560x1440'}
                        onChange={(e) =>
                          onUpdateConfig({
                            dualEncodeRecordResolution: e.target.value as ResolutionId,
                          })
                        }
                        className="w-full px-3 py-1.5 rounded-lg bg-[#141418] border border-white/[0.09] font-mono text-xs text-[#FAFAFA]"
                      >
                        <option value="2560x1440">2560 × 1440 (2K QHD CQP Master)</option>
                        <option value="3840x2160">3840 × 2160 (4K UHD CQP Master)</option>
                        <option value="1920x1080">1920 × 1080 (1080p CQP Master)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="dual-record-cq" className="block text-[11px] text-[#A1A1AA] mb-1">
                        SSD Master CQP Quality
                      </label>
                      <select
                        id="dual-record-cq"
                        data-testid="dual-encode-cq-select"
                        value={config.dualEncodeRecordCq ?? 18}
                        onChange={(e) =>
                          onUpdateConfig({ dualEncodeRecordCq: Number(e.target.value) })
                        }
                        className="w-full px-3 py-1.5 rounded-lg bg-[#141418] border border-white/[0.09] font-mono text-xs text-[#FAFAFA]"
                      >
                        <option value={16}>CQ 16 — Near-Lossless YouTube Edit</option>
                        <option value={18}>CQ 18 — Balanced Crisp Archive (Default)</option>
                        <option value={21}>CQ 21 — Compact Long-Session SSD</option>
                      </select>
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#141418] border border-white/[0.06] px-3 py-2 space-y-1 text-[11px]">
                    <div className="font-mono text-[#FAFAFA]">{dualEncodeSummary.streamLegLabel}</div>
                    <div className="font-mono text-emerald-400">
                      {dualEncodeSummary.recordLegLabel} · ~{dualEncodeSummary.estimatedSsdMbPerMin} MB/min
                    </div>
                  </div>
                </div>
              )}
            </div>

            {config.multistreamEnabled && (
              <div
                data-testid="multistream-targets-panel"
                className="rounded-xl bg-[#0D0D10] border border-white/[0.07] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-medium text-[#FAFAFA]">
                    Simultaneous Multistream Destinations
                  </div>
                  <span className="font-mono text-[10px] text-[#34D399]">
                    Single GPU Encode · Multi-Push
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {STREAM_PLATFORM_PRESETS.filter(
                    (p) => p.id !== config.platformId && p.protocol === 'rtmps'
                  ).map((p) => {
                    const active = config.secondaryPlatformIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        data-testid={`multistream-toggle-${p.id}`}
                        onClick={() => toggleSecondaryPlatform(p.id)}
                        aria-pressed={active}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[#FAFAFA] text-[#09090B]'
                            : 'bg-[#18181D] text-[#A1A1AA] border border-white/[0.08] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {p.shortName}
                      </button>
                    );
                  })}
                </div>

                {config.secondaryPlatformIds.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                    {config.secondaryPlatformIds.map((secId) => {
                      const secPreset = getStreamPlatformPreset(secId);
                      const secKeyVal = config.secondaryStreamKeys?.[secId] || '';
                      return (
                        <div key={secId} className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-2 items-center">
                          <label
                            htmlFor={`sec-key-${secId}`}
                            className="text-[11px] font-medium text-[#D4D4D8] truncate"
                          >
                            {secPreset.shortName} Key
                          </label>
                          <input
                            id={`sec-key-${secId}`}
                            data-testid={`multistream-key-${secId}`}
                            type="password"
                            autoComplete="off"
                            spellCheck={false}
                            value={secKeyVal}
                            onChange={(e) =>
                              onUpdateConfig({
                                secondaryStreamKeys: {
                                  ...(config.secondaryStreamKeys || {}),
                                  [secId]: e.target.value,
                                },
                              })
                            }
                            placeholder={`Paste ${secPreset.shortName} stream key (RAM only)`}
                            className="w-full px-3 py-1.5 rounded-lg bg-[#141418] border border-white/[0.09] font-mono text-xs text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/30"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right 5 Columns: Pre-Flight Stream Safety Checklist + Safe Desktop Relay */}
          <div className="lg:col-span-5 space-y-5">
            <section
              aria-label="Stream safety checklist"
              data-testid="stream-safety-checklist"
              className="rounded-2xl kexo-panel p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Broadcast Safety Guard
                  </h2>
                </div>
                <span className="font-mono text-sm font-semibold text-[#34D399]">
                  {safety.score}%
                </span>
              </div>

              <ul className="space-y-2.5">
                {safety.checks.map((chk) => (
                  <li
                    key={chk.id}
                    className="rounded-xl bg-[#0D0D10] border border-white/[0.06] p-3 flex items-start gap-2.5"
                  >
                    {chk.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          chk.severity === 'critical' ? 'text-[#FB7185]' : 'text-[#FBBF24]'
                        }`}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#FAFAFA]">{chk.label}</div>
                      <p className="text-[11px] text-[#A1A1AA] mt-0.5 leading-snug">{chk.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            {/* Secret-Redacted Native Desktop RTMPS Relay Drawer */}
            <section className="rounded-2xl kexo-panel p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#FAFAFA]" aria-hidden="true" />
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Native Desktop RTMPS &amp; Simulcast
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRelayCmd((v) => !v)}
                  className="text-xs text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  {showRelayCmd ? 'Hide' : 'Show Command'}
                </button>
              </div>
              {nativeRtmpInfo.isDesktop && (
                <div className="rounded-xl bg-[#0D0D10] border border-white/[0.07] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#D4D4D8]">Desktop Relay Engine</span>
                  <span
                    className={`font-mono text-[11px] ${
                      nativeRtmpInfo.available ? 'text-[#34D399]' : 'text-[#FBBF24]'
                    }`}
                  >
                    {nativeRtmpInfo.available
                      ? `Ready · ${nativeRtmpInfo.encoder}`
                      : 'Install FFmpeg (winget install Gyan.FFmpeg)'}
                  </span>
                </div>
              )}
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Kexo Desktop pushes live directly to YouTube, Twitch, Kick, and TikTok over encrypted RTMPS (including simultaneous multi-streaming from a single GPU encode), while browsers stream natively via WebRTC WHIP.
              </p>

              {showRelayCmd && (
                <div className="space-y-2 pt-1">
                  <pre className="p-3 rounded-xl bg-[#09090B] border border-white/[0.08] font-mono text-[11px] text-[#D4D4D8] overflow-x-auto leading-relaxed">
                    {relayCommand}
                  </pre>
                  <button
                    type="button"
                    onClick={handleCopyRelay}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.09] text-xs font-medium text-[#FAFAFA]"
                  >
                    {copiedRelay ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#34D399]" />
                        <span>Copied Redacted Command</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Safe Command</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}
