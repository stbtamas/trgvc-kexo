import { LiveBroadcastStats } from '../engine/whipBroadcaster';
import { formatViewerCount, LiveViewerSnapshot } from '../utils/liveViewers';
import { evaluateStreamResilience } from '../utils/streamReadiness';
import { computeObsThreeTierStats } from '../utils/obsArchitecture';
import { computeRemainingRecordingTimeLabel } from '../utils/smartPresets';
import { formatBytes, formatTimecode } from '../utils/studioLogic';

interface StudioStatsBarProps {
  liveFps: number;
  targetFps: number;
  gameFps?: number | null;
  recFps?: number | null;
  fpsIsLiveMeasured?: boolean;
  aspectRatioLabel?: string;
  resolutionShort: string;
  codecLabel: string;
  captureModeLabel?: string;
  audioStatusLabel?: string;
  droppedFrames?: number;
  dropRatePct?: number;
  writeRateMBps?: number;
  mbPerMinute: number;
  availableStorageBytes: number | null;
  isLive: boolean;
  liveDurationSec: number;
  liveStats: LiveBroadcastStats | null;
  targetStreamBitrateKbps?: number;
  viewerSnapshot: LiveViewerSnapshot | null;
  isRecording: boolean;
  isPaused: boolean;
  recordDurationSec: number;
  recordedBytes: number;
  compact?: boolean;
}

export function StudioStatsBar({
  liveFps,
  targetFps,
  gameFps = null,
  recFps = null,
  fpsIsLiveMeasured = true,
  aspectRatioLabel = '16:9',
  resolutionShort,
  codecLabel,
  captureModeLabel = 'Zero-Copy GPU',
  audioStatusLabel = 'Game Audio',
  droppedFrames = 0,
  dropRatePct = 0,
  writeRateMBps = 0,
  mbPerMinute,
  availableStorageBytes,
  isLive,
  liveDurationSec,
  liveStats,
  targetStreamBitrateKbps = 6000,
  viewerSnapshot,
  isRecording,
  isPaused,
  recordDurationSec,
  recordedBytes,
  compact = false,
}: StudioStatsBarProps) {
  const diskText =
    availableStorageBytes !== null ? formatBytes(availableStorageBytes) : 'SSD Ready';
  const remainingTimeLabel = computeRemainingRecordingTimeLabel(
    availableStorageBytes,
    mbPerMinute
  );
  const viewerPart = viewerSnapshot?.isLive
    ? `${formatViewerCount(viewerSnapshot.viewerCount)} watching`
    : isLive
      ? '0 watching'
      : null;

  const streamResilience = isLive
    ? evaluateStreamResilience({
        targetBitrateKbps: targetStreamBitrateKbps,
        actualBitrateKbps: liveStats?.bitrateKbps ?? targetStreamBitrateKbps,
        packetLossPct: 0,
        rttMs: liveStats?.rttMs ?? 28,
        droppedFramesPct: dropRatePct,
      })
    : null;

  const dropColor =
    droppedFrames === 0
      ? 'text-[#34D399]'
      : dropRatePct >= 2
        ? 'text-[#FB7185]'
        : 'text-[#FBBF24]';

  const approxTotalFrames = Math.max(
    1,
    Math.round(Math.max(recordDurationSec, liveDurationSec, 1) * Math.max(24, targetFps))
  );
  const obsTierStats = computeObsThreeTierStats({
    activeFps: liveFps,
    targetFps,
    totalFrames: approxTotalFrames,
    encoderDroppedFrames: isRecording ? droppedFrames : 0,
    networkDroppedFrames: isLive ? liveStats?.droppedFrames ?? 0 : 0,
  });

  const hasDistinctHighRefreshGameFps =
    typeof gameFps === 'number' &&
    gameFps > 0 &&
    typeof recFps === 'number' &&
    recFps > 0 &&
    Math.abs(gameFps - recFps) >= 4;

  const primaryMeasuredFps =
    typeof gameFps === 'number' && gameFps > 0 && !isRecording
      ? gameFps
      : typeof recFps === 'number' && recFps > 0 && isRecording
        ? recFps
        : liveFps;

  const activeFrameTimeBase =
    typeof gameFps === 'number' && gameFps > 0 ? gameFps : primaryMeasuredFps;
  const frameTimeMs =
    activeFrameTimeBase > 0 ? (1000 / Math.max(activeFrameTimeBase, 1)).toFixed(1) : '16.7';

  if (compact) {
    return (
      <div
        aria-label="Live Performance Telemetry"
        data-testid="studio-performance-strip"
        className="px-3 pb-2 flex justify-center shrink-0"
      >
        <div className="w-full max-w-[1200px] flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-2.5 gap-y-1 px-2.5 py-1.5 rounded-xl bg-[#0C0C0F] border border-white/[0.06] text-[10.5px] text-[#A1A1AA] overflow-hidden">
          <div className="flex flex-wrap lg:flex-nowrap items-center gap-x-2 gap-y-1 font-mono tabular-nums whitespace-nowrap min-w-0">
            <span data-testid="statsbar-fps-readout">
              <span className="text-[#71717A] font-sans mr-1">
                {!fpsIsLiveMeasured && !isRecording && !isLive
                  ? 'FPS Cap'
                  : hasDistinctHighRefreshGameFps
                    ? 'Game / Rec'
                    : isRecording
                      ? 'Rec FPS'
                      : 'Live FPS'}
              </span>{' '}
              <span className="text-[#FAFAFA] font-medium">
                {!fpsIsLiveMeasured && !isRecording && !isLive
                  ? `${targetFps}`
                  : hasDistinctHighRefreshGameFps
                    ? `${Math.round(gameFps!)} / ${Math.round(recFps!)}`
                    : `${Math.round(primaryMeasuredFps)}/${targetFps}`}
              </span>
            </span>
            <span className="text-white/15" aria-hidden="true">·</span>
            <span>
              <span className="text-[#71717A] font-sans mr-1">Frame</span>
              <span className="text-[#D4D4D8]">{frameTimeMs}ms</span>
            </span>
            <span className="text-white/15" aria-hidden="true">·</span>
            <span title={obsTierStats.advice}>
              <span className="text-[#71717A] font-sans mr-1">R/E/N</span>
              <span className={dropColor}>
                {obsTierStats.renderLagPct.toFixed(1)}/{obsTierStats.encodeLagPct.toFixed(1)}/{obsTierStats.networkDropPct.toFixed(1)}%
              </span>
            </span>
            <span className="text-white/15" aria-hidden="true">·</span>
            <span className="font-sans text-[#D4D4D8] truncate">{captureModeLabel}</span>
            <span className="text-white/15" aria-hidden="true">·</span>
            <span className="font-sans text-[#D4D4D8] truncate">{audioStatusLabel}</span>
          </div>

          <div className="flex items-center gap-x-2 font-mono tabular-nums whitespace-nowrap shrink-0">
            {isRecording ? (
              <span className="text-[#34D399]">
                {isPaused ? 'PAUSED' : 'REC'} {formatTimecode(recordDurationSec)} · {formatBytes(recordedBytes)}
                {writeRateMBps > 0 ? ` · ${writeRateMBps.toFixed(1)} MB/s` : ''}
                {remainingTimeLabel ? ` · ${remainingTimeLabel}` : ''}
              </span>
            ) : (
              <span className="text-[#71717A]">
                {resolutionShort} {aspectRatioLabel} · {codecLabel} · {diskText}
                {remainingTimeLabel ? ` (${remainingTimeLabel})` : ''}
              </span>
            )}
            {isLive && streamResilience && (
              <>
                <span className="text-white/15" aria-hidden="true">·</span>
                <span
                  className={
                    streamResilience.grade === 'critical'
                      ? 'text-[#FB7185]'
                      : streamResilience.grade === 'degraded'
                        ? 'text-[#FBBF24]'
                        : 'text-[#34D399]'
                  }
                >
                  LIVE {streamResilience.label} ({liveStats?.bitrateKbps ?? 0} kb/s)
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <footer
      aria-label="Broadcast Stats"
      data-testid="vertical-stats-bar"
      className="rounded-xl kexo-panel border border-white/[0.07] px-3.5 py-2.5 shrink-0"
    >
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-x-4 gap-y-2 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#71717A]">FPS</span>
          <span className="font-mono text-[#FAFAFA] tabular-nums">
            {liveFps.toFixed(0)} / {targetFps}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2" title={obsTierStats.advice}>
          <span className="text-[#71717A]">Lag R/E/N</span>
          <span className={`font-mono tabular-nums ${dropColor}`}>
            {obsTierStats.renderLagPct.toFixed(1)}/{obsTierStats.encodeLagPct.toFixed(1)}/{obsTierStats.networkDropPct.toFixed(1)}%
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#71717A]">Frame Time</span>
          <span className="font-mono text-[#D4D4D8] tabular-nums">{frameTimeMs} ms</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#71717A]">Engine</span>
          <span className="text-[#D4D4D8] truncate">{captureModeLabel}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#71717A]">Disk</span>
          <span className="font-mono text-[#D4D4D8] tabular-nums">
            {isRecording && writeRateMBps > 0
              ? `${writeRateMBps.toFixed(1)} MB/s`
              : `${diskText}${remainingTimeLabel ? ` · ${remainingTimeLabel}` : ''}`}
          </span>
        </div>
      </div>

      <div className="mt-2 pt-2 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
        <div className="flex items-center justify-between gap-2 bg-[#09090B]/80 rounded-lg px-2.5 py-1.5 border border-white/[0.05]">
          <span className="text-[#A1A1AA] font-medium">Stream</span>
          <span
            className={`font-mono tabular-nums truncate ${
              isLive || viewerSnapshot?.isLive ? 'text-[#FB7185]' : 'text-[#71717A]'
            }`}
          >
            {isLive
              ? `LIVE · ${streamResilience?.label ?? 'Active'} · ${formatTimecode(liveDurationSec)} · ${viewerPart ?? '0 watching'} · ${liveStats?.bitrateKbps ?? 0} kb/s`
              : viewerPart
                ? `${viewerPart} · Peak ${formatViewerCount(viewerSnapshot?.peakViewers ?? 0)}`
                : `Inactive · ${audioStatusLabel}`}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 bg-[#09090B]/80 rounded-lg px-2.5 py-1.5 border border-white/[0.05]">
          <span className="text-[#A1A1AA] font-medium">Recording</span>
          <span
            className={`font-mono tabular-nums ${
              isRecording ? 'text-[#34D399]' : 'text-[#71717A]'
            }`}
          >
            {isRecording
              ? `${isPaused ? 'PAUSED' : 'REC'} · ${formatTimecode(recordDurationSec)} · ${formatBytes(recordedBytes)}`
              : `${resolutionShort} · ${codecLabel} · ~${mbPerMinute.toFixed(0)} MB/min`}
          </span>
        </div>
      </div>
    </footer>
  );
}
