import { AlertTriangle, Cpu, Eye, EyeOff, HardDrive } from 'lucide-react';
import { PrivateHudConfig } from '../types/studio';
import { HudFpsTelemetry } from '../utils/captureStability';
import { DiskWriteTelemetry } from '../utils/diskRecording';
import { formatViewerCount, LiveViewerSnapshot } from '../utils/liveViewers';
import { DiskSpaceHealth } from '../utils/marathonSafety';
import {
  formatHardwareTelemetryLine,
  HardwareTelemetrySnapshot,
} from '../utils/nextGenSuite';
import { formatBytes, formatTimecode } from '../utils/studioLogic';

interface PrivateGameHudProps {
  config: PrivateHudConfig;
  gameName: string;
  liveFps: number;
  hudFpsTelemetry?: HudFpsTelemetry | null;
  aspectRatioLabel?: string;
  isRecording: boolean;
  isPaused: boolean;
  recordDurationSec: number;
  recordedBytes: number;
  availableStorageBytes: number | null;
  mbPerMinute: number;
  resolutionShort: string;
  codecLabel: string;
  isLive?: boolean;
  viewerSnapshot?: LiveViewerSnapshot | null;
  diskTelemetry?: DiskWriteTelemetry | null;
  diskSpaceHealth?: DiskSpaceHealth | null;
  audioDuckingEnabled?: boolean;
  hotkeyStart?: string;
  hotkeyPause?: string;
  inGameChatLines?: Array<{
    id: string;
    tag: string;
    tagColor: string;
    author: string;
    text: string;
  }>;
  healthWarning?: string | null;
  hardwareTelemetry?: HardwareTelemetrySnapshot | null;
  showHardwareTelemetry?: boolean;
  showFrameTimeGraph?: boolean;
}

const CORNER_CLASSES: Record<PrivateHudConfig['corner'], string> = {
  'top-left': 'top-3 left-3',
  'top-right': 'top-3 right-3',
  'bottom-left': 'bottom-3 left-3',
  'bottom-right': 'bottom-3 right-3',
};

/**
 * Private In-Game Performance & Recording Status HUD rendered strictly in the HTML DOM layer above
 * the compositor <canvas> so it is visible only to the user and NEVER burned into exported video.
 */
export function PrivateGameHud({
  config,
  gameName,
  liveFps,
  hudFpsTelemetry = null,
  aspectRatioLabel = '16:9',
  isRecording,
  isPaused,
  recordDurationSec,
  recordedBytes,
  availableStorageBytes,
  mbPerMinute,
  resolutionShort,
  codecLabel,
  isLive = false,
  viewerSnapshot = null,
  diskTelemetry = null,
  diskSpaceHealth = null,
  audioDuckingEnabled = false,
  hotkeyStart = 'F9',
  hotkeyPause = 'F10',
  inGameChatLines = [],
  healthWarning = null,
  hardwareTelemetry = null,
  showHardwareTelemetry = false,
  showFrameTimeGraph = true,
}: PrivateGameHudProps) {
  if (!config.enabled) return null;

  const hasDetectedGame = Boolean(gameName && gameName.trim().length > 0);
  const showViewersRow = isLive || Boolean(viewerSnapshot?.isLive);
  const effectiveViewerCount = viewerSnapshot?.isLive
    ? viewerSnapshot.viewerCount
    : isLive
      ? 0
      : null;

  const isActiveRec = isRecording && !isPaused;
  const statusBannerText = isActiveRec
    ? isLive
      ? 'LIVE · RECORDING'
      : 'RECORDING'
    : isRecording && isPaused
      ? 'PAUSED'
      : isLive
        ? 'LIVE ON AIR'
        : hasDetectedGame
          ? 'IN GAME'
          : `READY · ${hotkeyStart}`;

  const statusBannerClass = isActiveRec
    ? 'bg-[#E11D48]/20 border-[#E11D48]/45 text-[#FFE4E6]'
    : isRecording && isPaused
      ? 'bg-amber-500/15 border-amber-500/40 text-[#FEF3C7]'
      : isLive
        ? 'bg-[#FB7185]/20 border-[#FB7185]/45 text-[#FDA4AF]'
        : 'bg-white/[0.04] border-white/[0.1] text-[#E4E4E7]';

  const dotClass = isActiveRec
    ? 'bg-[#E11D48] animate-pulse'
    : isRecording && isPaused
      ? 'bg-[#F59E0B]'
      : isLive
        ? 'bg-[#FB7185] animate-pulse'
        : 'bg-[#34D399]';

  const storageModeShort =
    diskTelemetry?.storageMode === 'direct-disk'
      ? 'SSD Direct'
      : diskTelemetry?.storageMode === 'opfs'
        ? 'OPFS Disk'
        : '100GB+ Ready';

  const displayFpsVal = hudFpsTelemetry ? hudFpsTelemetry.displayFps : liveFps;
  const isFpsMeasured = hudFpsTelemetry
    ? hudFpsTelemetry.isLiveMeasured
    : isActiveRec || isLive;
  const frameTimeMsVal = hudFpsTelemetry
    ? hudFpsTelemetry.frameTimeMs
    : Number((1000 / Math.max(1, displayFpsVal)).toFixed(1));
  const hasDualGameRec = Boolean(
    hudFpsTelemetry &&
      hudFpsTelemetry.gameFps !== null &&
      hudFpsTelemetry.recFps !== null &&
      Math.abs(hudFpsTelemetry.gameFps - hudFpsTelemetry.recFps) >= 4
  );
  const fpsTone = hudFpsTelemetry?.statusTone || (isFpsMeasured ? 'healthy' : 'idle');
  const fpsColorClass =
    fpsTone === 'critical'
      ? 'text-[#FB7185]'
      : fpsTone === 'warn'
        ? 'text-[#FBBF24]'
        : fpsTone === 'idle'
          ? 'text-[#D4D4D8]'
          : 'text-[#34D399]';

  const fpsHeaderLabel = !isFpsMeasured
    ? 'FPS Cap'
    : hasDualGameRec
      ? 'Game / Rec FPS'
      : isActiveRec
        ? 'Rec FPS'
        : 'Live FPS';

  const fpsPrimaryValue = !isFpsMeasured
    ? `${displayFpsVal}`
    : hasDualGameRec && hudFpsTelemetry
      ? `${hudFpsTelemetry.gameFps} / ${hudFpsTelemetry.recFps}`
      : `${displayFpsVal}`;

  return (
    <div
      data-testid="private-game-hud"
      data-hud-status={
        isActiveRec ? 'recording' : isRecording && isPaused ? 'paused' : isLive ? 'live' : 'idle'
      }
      data-hud-fps={displayFpsVal}
      data-hud-fps-live={isFpsMeasured ? 'true' : 'false'}
      aria-label="Private game overlay (not recorded)"
      style={{
        opacity: Math.max(0.45, Math.min(1, config.opacity / 100)),
        textShadow: '0 1px 3px rgba(0,0,0,0.95), 0 0 8px rgba(0,0,0,0.88)',
      }}
      className={`pointer-events-none select-none absolute z-20 ${CORNER_CLASSES[config.corner]} bg-[#09090B]/88 backdrop-blur-md border border-white/[0.12] rounded-xl shadow-[0_12px_32px_rgba(0,0,0,0.65)] transition-opacity duration-150 ${
        config.compact ? 'px-2.5 py-1.5' : 'px-2.5 py-2 min-w-[224px] max-w-[260px]'
      }`}
    >
      {config.compact ? (
        <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-[#FAFAFA]">
          <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
          <span className="font-bold tracking-wide">{statusBannerText}</span>
          {config.showTimer && <span>{formatTimecode(recordDurationSec)}</span>}
          {config.showFps && (
            <span className={fpsColorClass}>
              {hudFpsTelemetry ? hudFpsTelemetry.compactLabel : `${displayFpsVal} FPS`}
            </span>
          )}
          {config.showStorage && (
            <span className="text-[#D4D4D8]">
              {isRecording ? formatBytes(recordedBytes) : `${mbPerMinute} MB/m`}
            </span>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          {/* Unmistakable Recording Status Banner */}
          <div
            data-testid="hud-recording-status"
            className={`px-2 py-1 rounded-lg border flex items-center justify-between gap-3 ${statusBannerClass}`}
          >
            <span className="inline-flex items-center gap-2 text-[11px] font-bold tracking-wider">
              <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
              <span>{statusBannerText}</span>
            </span>
            {config.showTimer && (
              <span className="font-mono text-xs font-bold tabular-nums text-[#FAFAFA]">
                {formatTimecode(recordDurationSec)}
              </span>
            )}
          </div>

          {/* Game Name + Private Badge */}
          <div className="flex items-center justify-between gap-2 text-[11px]">
            {config.showGameName ? (
              <span className="font-semibold text-[#FAFAFA] truncate max-w-[170px] tracking-tight">
                {gameName || 'No Game Detected'}
              </span>
            ) : (
              <span className="font-semibold text-[#FAFAFA]">Game HUD</span>
            )}
            <span className="inline-flex items-center gap-1 text-[10px] text-[#A1A1AA] shrink-0">
              <EyeOff className="w-3 h-3" aria-hidden="true" />
              <span>Private</span>
            </span>
          </div>

          {/* Core Metrics */}
          <div className="grid grid-cols-[auto_1fr_auto] gap-3 text-[11px] pt-1 border-t border-white/[0.06]">
            {config.showFps && (
              <div className="whitespace-nowrap" data-testid="hud-fps-metric">
                <div className="text-[10px] text-[#71717A]">{fpsHeaderLabel}</div>
                <div className={`font-mono font-semibold mt-0.5 tabular-nums ${fpsColorClass}`}>
                  {fpsPrimaryValue}
                  {isFpsMeasured && (
                    <span className="text-[10px] font-normal text-[#A1A1AA] ml-1">
                      {frameTimeMsVal.toFixed(1)}ms
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="whitespace-nowrap">
              <div className="text-[10px] text-[#71717A]">
                {audioDuckingEnabled ? 'Audio · Duck' : 'Audio'}
              </div>
              <div className="font-mono font-semibold text-[#E4E4E7] mt-0.5">48k · 320k</div>
            </div>

            {config.showStorage && (
              <div className="whitespace-nowrap text-right">
                <div className="text-[10px] text-[#71717A]">
                  {isRecording ? 'Written' : 'Est. Rate'}
                </div>
                <div className="font-mono font-semibold text-[#E4E4E7] mt-0.5 tabular-nums">
                  {isRecording ? formatBytes(recordedBytes) : `${mbPerMinute} MB/m`}
                </div>
              </div>
            )}
          </div>

          {/* Disk Streaming Health Row (shown during recording) */}
          {isRecording && diskTelemetry && (
            <div
              data-testid="hud-disk-stream"
              className="pt-1 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[10px] font-mono text-[#A1A1AA]"
            >
              <span
                className={`inline-flex items-center gap-1 ${
                  diskTelemetry.health === 'optimal' ? 'text-[#34D399]' : 'text-[#FBBF24]'
                }`}
              >
                <HardDrive className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>
                  {storageModeShort}
                  {diskTelemetry.segmentIndex > 1 ? ` · P${diskTelemetry.segmentIndex}` : ''}
                </span>
              </span>
              <span className="tabular-nums">{diskTelemetry.writeRateMBps.toFixed(1)} MB/s</span>
            </div>
          )}

          {/* Marathon Safety Alert: Low Disk Space or Write Backpressure */}
          {isRecording &&
            ((diskSpaceHealth && diskSpaceHealth.severity !== 'healthy') ||
              (diskTelemetry && diskTelemetry.health === 'warning')) && (
              <div
                data-testid="hud-safety-warning"
                className={`px-2 py-1 rounded-md border flex items-center gap-1.5 text-[10px] font-medium ${
                  diskSpaceHealth?.severity === 'critical'
                    ? 'bg-[#E11D48]/20 border-[#E11D48]/45 text-[#FDA4AF]'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                }`}
              >
                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {diskSpaceHealth && diskSpaceHealth.severity !== 'healthy'
                    ? diskSpaceHealth.message
                    : diskTelemetry?.healthNote || 'Disk write queue busy'}
                </span>
              </div>
            )}

          {/* Live Viewers Row */}
          {showViewersRow && (
            <div
              data-testid="hud-live-viewers"
              className="pt-1 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px]"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#FB7185]">
                <Eye className="w-3 h-3" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  {formatViewerCount(effectiveViewerCount)} watching
                </span>
              </span>
              {viewerSnapshot && viewerSnapshot.peakViewers > 0 && (
                <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums">
                  Peak {formatViewerCount(viewerSnapshot.peakViewers)}
                </span>
              )}
            </div>
          )}

          {/* Live Hardware Telemetry & Frame-Time Graph */}
          {showHardwareTelemetry && hardwareTelemetry && (
            <div
              data-testid="hud-hardware-telemetry"
              className="pt-1 border-t border-white/[0.06] space-y-1 text-[10px] font-mono text-[#7DD3FC]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 truncate">
                  <Cpu className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{formatHardwareTelemetryLine(hardwareTelemetry)}</span>
                </span>
                <span className="text-[#A1A1AA] shrink-0">P99 {hardwareTelemetry.p99FrameMs}ms</span>
              </div>
              {showFrameTimeGraph && hardwareTelemetry.frameTimesMs.length > 1 && (
                <svg
                  viewBox="0 0 180 20"
                  className="w-full h-4 overflow-visible"
                  aria-label="Live frame-time graph"
                >
                  <polyline
                    fill="none"
                    stroke="#34D399"
                    strokeWidth="1.6"
                    points={hardwareTelemetry.frameTimesMs
                      .map((ms, idx, arr) => {
                        const px = (idx / Math.max(1, arr.length - 1)) * 180;
                        const py = 19 - Math.min(1, Math.max(0, ms / 45)) * 17;
                        return `${px.toFixed(1)},${py.toFixed(1)}`;
                      })
                      .join(' ')}
                  />
                </svg>
              )}
            </div>
          )}

          {/* Encoding Health Bottleneck Guard Warning */}
          {healthWarning && (
            <div
              data-testid="hud-health-warning"
              className="px-2 py-1 rounded-md border bg-amber-500/15 border-amber-500/40 text-amber-200 flex items-center gap-1.5 text-[10px] font-medium"
            >
              <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{healthWarning}</span>
            </div>
          )}

          {/* Transparent Click-Through In-Game Chat HUD Feed */}
          {config.showInGameChat !== false && inGameChatLines.length > 0 && (
            <div
              data-testid="hud-ingame-chat"
              className="pt-1.5 border-t border-white/[0.06] space-y-1 max-w-[260px]"
            >
              {inGameChatLines.slice(-4).map((line) => (
                <div
                  key={line.id}
                  className="text-[11px] leading-snug text-[#F4F4F5] truncate"
                >
                  <span
                    className="font-mono text-[9px] font-bold mr-1"
                    style={{ color: line.tagColor }}
                  >
                    [{line.tag}]
                  </span>
                  <span className="font-semibold text-[#FAFAFA] mr-1">{line.author}:</span>
                  <span className="text-[#E4E4E7]">{line.text}</span>
                </div>
              ))}
            </div>
          )}

          {/* Bottom Hotkey & 16:9 Format Footer */}
          <div className="pt-1 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-[#71717A]">
            <span>
              {hotkeyStart} Rec · {hotkeyPause} Pause
            </span>
            <span>
              {resolutionShort} · {aspectRatioLabel}
              {availableStorageBytes !== null ? ` · ${formatBytes(availableStorageBytes)}` : ''}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
