import React, { useEffect, useState } from 'react';
import {
  Camera,
  CameraOff,
  Circle,
  Columns2,
  Eye,
  History,
  Monitor,
  MonitorOff,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Settings,
  Shield,
  ShieldAlert,
  Sliders,
  Square,
  Tv,
} from 'lucide-react';
import { LiveBroadcastStats } from '../engine/whipBroadcaster';
import { SceneSource, StudioSettings } from '../types/studio';
import { getResolutionSpec } from '../utils/gameDetection';
import {
  formatViewerCount,
  LiveViewerSnapshot,
  sanitizeViewerTarget,
  ViewerPlatform,
} from '../utils/liveViewers';
import { getStreamPlatformPreset, StreamDestinationConfig } from '../utils/livestreamEngine';
import { formatTimecode } from '../utils/studioLogic';
import { SourceInspector } from './SourceInspector';

interface VerticalLiveControlDeckProps {
  streamConfig: StreamDestinationConfig;
  settings: StudioSettings;
  isLive: boolean;
  liveDurationSec: number;
  liveStats: LiveBroadcastStats | null;
  viewerPlatform: ViewerPlatform;
  viewerTarget: string;
  viewerSnapshot: LiveViewerSnapshot | null;
  viewerLoading: boolean;
  isRecording: boolean;
  isPaused: boolean;
  recordDurationSec: number;
  studioMode: boolean;
  replayBufferActive: boolean;
  privacyShieldActive: boolean;
  displayLive: boolean;
  cameraLive: boolean;
  selectedSource: SceneSource | null;
  onUpdateSelectedSource: (patch: Partial<SceneSource>) => void;
  onSetViewerTrack: (platform: ViewerPlatform, target: string) => void;
  onRefreshViewers: () => void;
  onStartBroadcast: (testMode: boolean) => void;
  onStopBroadcast: () => void;
  onToggleRecord: () => void;
  onTogglePause: () => void;
  onToggleStudioMode: () => void;
  onToggleReplayBuffer: () => void;
  onTogglePrivacyShield: () => void;
  onToggleDisplayCapture: () => void;
  onToggleCameraCapture: () => void;
  onOpenManageBroadcast: () => void;
  onOpenSettings: () => void;
}

export function VerticalLiveControlDeck({
  streamConfig,
  settings,
  isLive,
  liveDurationSec,
  liveStats,
  viewerPlatform,
  viewerTarget,
  viewerSnapshot,
  viewerLoading,
  isRecording,
  isPaused,
  recordDurationSec,
  studioMode,
  replayBufferActive,
  privacyShieldActive,
  displayLive,
  cameraLive,
  selectedSource,
  onUpdateSelectedSource,
  onSetViewerTrack,
  onRefreshViewers,
  onStartBroadcast,
  onStopBroadcast,
  onToggleRecord,
  onTogglePause,
  onToggleStudioMode,
  onToggleReplayBuffer,
  onTogglePrivacyShield,
  onToggleDisplayCapture,
  onToggleCameraCapture,
  onOpenManageBroadcast,
  onOpenSettings,
}: VerticalLiveControlDeckProps) {
  const [topMode, setTopMode] = useState<'live' | 'inspector'>('live');
  const [trackPlatform, setTrackPlatform] = useState<ViewerPlatform>(viewerPlatform);
  const [trackInput, setTrackInput] = useState(viewerTarget);
  const [trackHint, setTrackHint] = useState<string | null>(null);

  useEffect(() => {
    setTrackPlatform(viewerPlatform);
    setTrackInput(viewerTarget);
  }, [viewerPlatform, viewerTarget]);

  const platform = getStreamPlatformPreset(streamConfig.platformId);
  const resSpec = getResolutionSpec(streamConfig.resolution);

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeViewerTarget(trackPlatform, trackInput);
    if (!clean) {
      setTrackHint(
        trackPlatform === 'youtube'
          ? 'Enter a YouTube Live URL or 11-char ID.'
          : `Enter a valid ${trackPlatform} channel name.`
      );
      return;
    }
    setTrackHint(null);
    onSetViewerTrack(trackPlatform, clean);
  };

  const displayViewers = viewerSnapshot?.isLive
    ? formatViewerCount(viewerSnapshot.viewerCount)
    : isLive
      ? '0'
      : '—';

  const delta =
    viewerSnapshot?.isLive &&
    viewerSnapshot.viewerCount !== null &&
    viewerSnapshot.previousCount !== null
      ? viewerSnapshot.viewerCount - viewerSnapshot.previousCount
      : 0;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Top Panel: Live Control Panel <-> Source Inspector */}
      <section
        aria-label="Broadcast Control and Inspector"
        className="flex-1 flex flex-col min-h-0 border-b border-white/[0.06] overflow-hidden"
      >
        <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Center dock panel"
            className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#09090B] border border-white/[0.06] w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={topMode === 'live'}
              onClick={() => setTopMode('live')}
              className={`inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                topMode === 'live'
                  ? 'bg-white/[0.12] text-[#FAFAFA]'
                  : 'text-[#71717A] hover:text-[#D4D4D8]'
              }`}
            >
              <Radio className="w-3 h-3" aria-hidden="true" />
              <span>Live Control</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={topMode === 'inspector'}
              onClick={() => setTopMode('inspector')}
              className={`inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                topMode === 'inspector'
                  ? 'bg-white/[0.12] text-[#FAFAFA]'
                  : 'text-[#71717A] hover:text-[#D4D4D8]'
              }`}
            >
              <Sliders className="w-3 h-3" aria-hidden="true" />
              <span>Inspector</span>
            </button>
          </div>
        </div>

        {topMode === 'live' ? (
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {/* Platform & Live Viewers Summary Card */}
            <div className="rounded-xl bg-[#09090B] border border-white/[0.07] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: isLive
                        ? '#E11D48'
                        : platform.id === 'twitch'
                          ? '#9146FF'
                          : platform.id === 'kick'
                            ? '#53FC18'
                            : '#EF4444',
                    }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-[#FAFAFA] truncate">
                    {platform.name}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#A1A1AA] shrink-0">
                  {isLive ? formatTimecode(liveDurationSec) : 'Standby'}
                </span>
              </div>

              {/* Live Viewer Count Highlight Strip */}
              <div
                data-testid="live-control-viewer-card"
                className="rounded-lg bg-[#111114] border border-white/[0.06] px-2.5 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#71717A]">
                    <Eye
                      className={`w-3 h-3 ${viewerSnapshot?.isLive || isLive ? 'text-[#FB7185]' : 'text-[#71717A]'}`}
                      aria-hidden="true"
                    />
                    <span>Live Viewers</span>
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="font-mono text-base font-bold text-[#FAFAFA] tabular-nums">
                      {displayViewers}
                    </span>
                    {delta !== 0 && (
                      <span
                        className={`font-mono text-[10px] ${
                          delta > 0 ? 'text-[#34D399]' : 'text-[#FB7185]'
                        }`}
                      >
                        {delta > 0 ? `+${delta}` : delta}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  {viewerTarget && (
                    <button
                      type="button"
                      onClick={onRefreshViewers}
                      disabled={viewerLoading}
                      aria-label="Refresh live viewer count"
                      title="Refresh live viewer count"
                      className="p-1 rounded-md text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors disabled:opacity-40"
                    >
                      <RefreshCw className={`w-3 h-3 ${viewerLoading ? 'animate-spin' : ''}`} />
                    </button>
                  )}
                  <span className="font-mono text-[10px] text-[#71717A] tabular-nums">
                    {viewerSnapshot?.peakViewers
                      ? `Peak ${formatViewerCount(viewerSnapshot.peakViewers)}`
                      : viewerSnapshot?.statusText || 'Link stream'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-[#111114] px-2.5 py-1.5 border border-white/[0.05]">
                  <span className="block text-[#71717A]">Output</span>
                  <span className="font-mono text-[#E4E4E7] whitespace-nowrap">
                    {resSpec.shortLabel} · {streamConfig.fps}
                  </span>
                </div>
                <div className="rounded-lg bg-[#111114] px-2.5 py-1.5 border border-white/[0.05]">
                  <span className="block text-[#71717A]">Bitrate</span>
                  <span className="font-mono text-[#E4E4E7] whitespace-nowrap">
                    {liveStats
                      ? `${liveStats.bitrateKbps.toLocaleString()} kb/s`
                      : `${(streamConfig.bitrateKbps / 1000).toFixed(1)} Mbps`}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenManageBroadcast}
                className="w-full py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors"
              >
                Select Stream &amp; Broadcast Setup
              </button>
            </div>

            {/* Live Viewer & Chat Stream Linker */}
            <div className="rounded-xl bg-[#09090B] border border-white/[0.07] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#D4D4D8]">
                <span className="inline-flex items-center gap-1.5">
                  <Tv className="w-3.5 h-3.5 text-[#FB7185]" aria-hidden="true" />
                  <span>Live Viewers &amp; Chat Sync</span>
                </span>
                <select
                  aria-label="Viewer count platform"
                  value={trackPlatform}
                  onChange={(e) => setTrackPlatform(e.target.value as ViewerPlatform)}
                  className="px-1.5 py-0.5 rounded bg-[#16161B] border border-white/[0.08] text-[10px] text-[#FAFAFA] focus:outline-none"
                >
                  <option value="youtube">YouTube</option>
                  <option value="twitch">Twitch</option>
                  <option value="kick">Kick</option>
                </select>
              </div>
              <form onSubmit={handleTrackSubmit} className="flex gap-1.5">
                <input
                  type="text"
                  value={trackInput}
                  onChange={(e) => setTrackInput(e.target.value)}
                  placeholder={
                    trackPlatform === 'youtube'
                      ? 'YouTube Live URL or ID'
                      : `${trackPlatform} channel name`
                  }
                  aria-label="Broadcast URL or channel for live viewer tracking"
                  data-testid="viewer-track-input"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#111114] border border-white/[0.08] text-[11px] text-[#FAFAFA] placeholder-[#52525B] focus:outline-none focus:border-white/25"
                />
                <button
                  type="submit"
                  data-testid="viewer-track-btn"
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-medium text-[#FAFAFA] shrink-0 transition-colors"
                >
                  Track
                </button>
              </form>
              {trackHint && <p className="text-[11px] text-[#FDA4AF]">{trackHint}</p>}
              <p className="text-[11px] text-[#71717A] leading-relaxed">
                Game: <span className="text-[#D4D4D8]">{settings.activeGameName}</span> · VOD DMCA
                guard {streamConfig.vodDmcaProtection ? 'ON' : 'OFF'}.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            <SourceInspector
              source={selectedSource}
              onUpdateSource={onUpdateSelectedSource}
            />
          </div>
        )}
      </section>

      {/* Bottom Panel: OBS-Style Broadcast Controls Stack */}
      <section aria-label="Controls" className="p-3 space-y-1.5 bg-[#0D0D10]/70 shrink-0">
        <h2 className="font-display text-[11px] font-semibold uppercase tracking-wider text-[#71717A] px-0.5 mb-1">
          Controls
        </h2>

        {/* Row 1: Streaming + Manage Broadcast (concise labels — zero truncation at 900px) */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => (isLive ? onStopBroadcast() : onStartBroadcast(true))}
            data-testid="vertical-go-live-btn"
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              isLive
                ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white'
                : 'bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-[#FAFAFA]'
            }`}
          >
            <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{isLive ? 'End Live' : 'Go Live'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenManageBroadcast}
            className="inline-flex items-center justify-center px-2 py-2 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] transition-colors whitespace-nowrap"
          >
            Broadcast
          </button>
        </div>

        {/* Row 2: Recording (+ Pause when recording) */}
        <div className={isRecording ? 'grid grid-cols-[1fr_auto] gap-1.5' : 'block'}>
          <button
            type="button"
            onClick={onToggleRecord}
            className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
              isRecording
                ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white'
                : 'bg-[#FAFAFA] hover:bg-white text-[#09090B]'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                <span>Stop Recording ({formatTimecode(recordDurationSec)})</span>
              </>
            ) : (
              <>
                <Circle className="w-3 h-3 fill-[#E11D48] text-[#E11D48]" aria-hidden="true" />
                <span>Start Recording</span>
              </>
            )}
          </button>
          {isRecording && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-label={isPaused ? 'Resume recording' : 'Pause recording'}
              className="px-2.5 py-2 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs text-[#FAFAFA]"
            >
              {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {/* Row 3: Capture Feeds */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleDisplayCapture}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              displayLive
                ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30'
                : 'bg-[#18181D] hover:bg-[#222229] border border-white/[0.07] text-[#D4D4D8]'
            }`}
          >
            {displayLive ? (
              <MonitorOff className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Monitor className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{displayLive ? 'Stop Capture' : 'Capture Game'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleCameraCapture}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              cameraLive
                ? 'bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30'
                : 'bg-[#18181D] hover:bg-[#222229] border border-white/[0.07] text-[#D4D4D8]'
            }`}
          >
            {cameraLive ? (
              <CameraOff className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Camera className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{cameraLive ? 'Stop Cam' : 'Camera'}</span>
          </button>
        </div>

        {/* Row 4: Studio Mode + Replay Buffer */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleStudioMode}
            aria-pressed={studioMode}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              studioMode
                ? 'bg-white/[0.14] text-[#FAFAFA] border border-white/25'
                : 'bg-[#18181D] hover:bg-[#222229] border border-white/[0.07] text-[#D4D4D8]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Studio Mode</span>
          </button>
          <button
            type="button"
            onClick={onToggleReplayBuffer}
            aria-pressed={replayBufferActive}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              replayBufferActive
                ? 'bg-white/[0.14] text-[#FAFAFA] border border-white/25'
                : 'bg-[#18181D] hover:bg-[#222229] border border-white/[0.07] text-[#D4D4D8]'
            }`}
          >
            <History className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Replay {settings.replayBufferSeconds}s</span>
          </button>
        </div>

        {/* Row 5: Privacy Shield + Settings */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onTogglePrivacyShield}
            aria-pressed={privacyShieldActive}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              privacyShieldActive
                ? 'bg-[#E11D48]/20 text-[#FDA4AF] border border-[#E11D48]/40'
                : 'bg-[#18181D] hover:bg-[#222229] border border-white/[0.07] text-[#D4D4D8]'
            }`}
          >
            {privacyShieldActive ? (
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Shield className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{privacyShieldActive ? 'Shield On' : 'Privacy Shield'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.07] text-xs font-medium text-[#D4D4D8] transition-colors whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </div>
      </section>
    </div>
  );
}
