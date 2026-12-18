import { Eye, EyeOff } from 'lucide-react';
import { PrivateHudConfig } from '../types/studio';
import { formatViewerCount, LiveViewerSnapshot } from '../utils/liveViewers';
import { formatBytes, formatTimecode } from '../utils/studioLogic';

interface PrivateGameHudProps {
  config: PrivateHudConfig;
  gameName: string;
  liveFps: number;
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
}

const CORNER_CLASSES: Record<PrivateHudConfig['corner'], string> = {
  'top-left': 'top-3 left-3',
  'top-right': 'top-3 right-3',
  'bottom-left': 'bottom-3 left-3',
  'bottom-right': 'bottom-3 right-3',
};

/**
 * Private In-Game Performance HUD rendered strictly in the HTML DOM layer above
 * the compositor <canvas>. Because MediaRecorder captures canvas.captureStream(),
 * this HUD is visible only to the user and NEVER recorded into the video file.
 */
export function PrivateGameHud({
  config,
  gameName,
  liveFps,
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
}: PrivateGameHudProps) {
  if (!config.enabled) return null;

  const showViewersRow = isLive || Boolean(viewerSnapshot?.isLive);
  const effectiveViewerCount = viewerSnapshot?.isLive
    ? viewerSnapshot.viewerCount
    : isLive
      ? 0
      : null;

  const stateLabel = isLive
    ? isRecording
      ? 'LIVE · REC'
      : 'LIVE'
    : isRecording
      ? isPaused
        ? 'PAUSED'
        : 'REC'
      : 'READY';
  const stateColor =
    isLive || (isRecording && !isPaused)
      ? 'text-[#FB7185]'
      : isRecording && isPaused
        ? 'text-[#F59E0B]'
        : 'text-[#A1A1AA]';

  return (
    <div
      data-testid="private-game-hud"
      aria-label="Private game overlay (not recorded)"
      style={{ opacity: Math.max(0.35, Math.min(1, config.opacity / 100)) }}
      className={`pointer-events-none select-none absolute z-20 ${CORNER_CLASSES[config.corner]} rounded-xl border border-white/[0.12] bg-[#09090B]/80 backdrop-blur-xl shadow-[0_14px_34px_rgba(0,0,0,0.65)] transition-opacity duration-150 ${
        config.compact ? 'px-3.5 py-1.5' : 'px-4 py-3 min-w-[244px]'
      }`}
    >
      {config.compact ? (
        <div className="flex items-center gap-3 text-[11px] font-mono text-[#FAFAFA]">
          <span className={`font-semibold ${stateColor}`}>{stateLabel}</span>
          {showViewersRow && (
            <span className="inline-flex items-center gap-1 text-[#FB7185]">
              <Eye className="w-3 h-3" aria-hidden="true" />
              <span>{formatViewerCount(effectiveViewerCount)}</span>
            </span>
          )}
          {config.showTimer && <span>{formatTimecode(recordDurationSec)}</span>}
          {config.showFps && <span className="text-[#34D399]">{liveFps} FPS</span>}
          {config.showStorage && (
            <span className="text-[#D4D4D8]">
              {isRecording ? formatBytes(recordedBytes) : `${mbPerMinute} MB/m`}
            </span>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {/* Header: Game Name + Private / Not Recorded indicator */}
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-2">
            {config.showGameName ? (
              <span className="text-xs font-semibold text-[#FAFAFA] truncate max-w-[162px] tracking-tight">
                {gameName || 'Unrecognized Game'}
              </span>
            ) : (
              <span className="text-xs font-semibold text-[#FAFAFA] tracking-tight">Game HUD</span>
            )}
            <span className="inline-flex items-center gap-1 text-[10px] text-[#A1A1AA] shrink-0">
              <EyeOff className="w-3 h-3" aria-hidden="true" />
              <span>Private</span>
            </span>
          </div>

          {/* Metrics Grid */}
          <div className="grid grid-cols-3 gap-3 text-[11px]">
            {config.showFps && (
              <div>
                <div className="text-[10px] text-[#71717A]">FPS</div>
                <div className="font-mono font-semibold text-[#34D399] mt-0.5">{liveFps}</div>
              </div>
            )}

            {config.showTimer && (
              <div>
                <div className={`text-[10px] font-semibold ${stateColor}`}>{stateLabel}</div>
                <div className="font-mono font-semibold text-[#FAFAFA] mt-0.5">
                  {formatTimecode(recordDurationSec)}
                </div>
              </div>
            )}

            {config.showStorage && (
              <div>
                <div className="text-[10px] text-[#71717A]">
                  {isRecording ? 'Size' : 'Est. Rate'}
                </div>
                <div className="font-mono font-semibold text-[#E4E4E7] mt-0.5">
                  {isRecording ? formatBytes(recordedBytes) : `${mbPerMinute} MB/m`}
                </div>
              </div>
            )}
          </div>

          {/* Real-Time Live Viewer Count Row (shown while livestreaming or connected to live stream) */}
          {showViewersRow && (
            <div
              data-testid="hud-live-viewers"
              className="pt-1.5 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px]"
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

          {/* Bottom Storage & Profile Metadata Line */}
          {config.showStorage && (
            <div className="pt-1.5 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[10px] font-mono text-[#A1A1AA]">
              <span>
                {resolutionShort} · {codecLabel}
              </span>
              {availableStorageBytes !== null && (
                <span>{formatBytes(availableStorageBytes)} free</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
