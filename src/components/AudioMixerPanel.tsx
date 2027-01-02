import { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Headphones,
  Mic,
  MicOff,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { StudioMediaEngine } from '../engine/mediaEngine';
import { AudioChannel, AudioTrackRouting, VocalChainPresetId } from '../types/studio';
import { clampSyncOffsetMs } from '../utils/sessionReport';
import { formatDb } from '../utils/studioLogic';
import { ToggleSwitch } from './ToggleSwitch';

interface AudioMixerPanelProps {
  channels: AudioChannel[];
  mediaEngine: StudioMediaEngine;
  isVisible: boolean;
  micLive: boolean;
  vocalPreset?: VocalChainPresetId;
  onToggleMicLive: () => void;
  onUpdateChannel: (channelId: string, patch: Partial<AudioChannel>) => void;
  onChangeVocalPreset?: (preset: VocalChainPresetId) => void;
  onOpenSoundCheck?: () => void;
}

const VOCAL_PRESET_OPTIONS: Array<{ id: VocalChainPresetId; label: string }> = [
  { id: 'off', label: 'Raw' },
  { id: 'crisp', label: 'Crisp' },
  { id: 'broadcast', label: 'Broadcast' },
  { id: 'esports', label: 'Esports' },
];

function resolveChannelRouting(ch: AudioChannel): AudioTrackRouting {
  if (ch.trackRouting) return ch.trackRouting;
  return ch.kind === 'media'
    ? { stream: true, vod: false, record: false }
    : { stream: true, vod: true, record: true };
}

export function AudioMixerPanel({
  channels,
  mediaEngine,
  isVisible,
  micLive,
  vocalPreset = 'broadcast',
  onToggleMicLive,
  onUpdateChannel,
  onChangeVocalPreset,
  onOpenSoundCheck,
}: AudioMixerPanelProps) {
  const [expandedFilterId, setExpandedFilterId] = useState<string | null>(null);
  const [clippedChannels, setClippedChannels] = useState<Record<string, boolean>>({});
  const barRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const peakHoldRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const peakHoldValues = useRef<Record<string, number>>({});
  const channelsRef = useRef(channels);
  channelsRef.current = channels;

  // Honest zero-React-rerender live Web Audio metering with decaying peak-hold ticks & clip latch
  useEffect(() => {
    if (!isVisible) return;
    const updateMeters = () => {
      let clipChanged = false;
      const newClips: Record<string, boolean> = {};

      channelsRef.current.forEach((ch) => {
        const el = barRefs.current[ch.id];
        const holdEl = peakHoldRefs.current[ch.id];
        if (!el) return;

        let level = 0;
        if (!ch.muted && ch.volumeDb > -60) {
          const livePeak = mediaEngine.getLivePeakLevel(ch.id);
          if (livePeak !== null) {
            level = livePeak;
          }
        }

        const pct = Math.round(Math.min(1, Math.max(0, level)) * 100);
        el.style.width = `${pct}%`;
        el.style.background =
          pct > 85
            ? 'linear-gradient(90deg, #10B981 0%, #F59E0B 72%, #F43F5E 100%)'
            : pct > 65
              ? 'linear-gradient(90deg, #10B981 0%, #F59E0B 100%)'
              : '#10B981';

        const prevHold = peakHoldValues.current[ch.id] ?? 0;
        const nextHold = pct >= prevHold ? pct : Math.max(0, prevHold - 3.5);
        peakHoldValues.current[ch.id] = nextHold;
        if (holdEl) {
          holdEl.style.left = `${Math.min(99, nextHold)}%`;
          holdEl.style.opacity = nextHold > 2 ? '1' : '0';
          holdEl.style.backgroundColor = nextHold > 92 ? '#F43F5E' : nextHold > 72 ? '#F59E0B' : '#E4E4E7';
        }

        if (pct >= 95) {
          newClips[ch.id] = true;
          clipChanged = true;
        }
      });

      if (clipChanged) {
        setClippedChannels((prev) => ({ ...prev, ...newClips }));
      }
    };

    updateMeters();
    const id = window.setInterval(updateMeters, 120);
    return () => window.clearInterval(id);
  }, [isVisible, mediaEngine]);

  const toggleRoute = (ch: AudioChannel, key: keyof AudioTrackRouting) => {
    const current = resolveChannelRouting(ch);
    onUpdateChannel(ch.id, {
      trackRouting: {
        ...current,
        [key]: !current[key],
      },
    });
  };

  return (
    <section aria-label="Audio Mixer" data-testid="audio-mixer-panel" className="flex flex-col">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.06]">
        <h2 className="font-display text-xs font-semibold tracking-wide text-[#FAFAFA]">
          Audio Mixer
        </h2>
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenSoundCheck && (
            <button
              type="button"
              data-testid="mixer-sound-check-btn"
              onClick={onOpenSoundCheck}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 transition-colors whitespace-nowrap shrink-0"
            >
              <Headphones className="w-3 h-3" aria-hidden="true" />
              <span>5s Check</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMicLive}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              micLive
                ? 'bg-[#10B981]/15 text-[#34D399] hover:bg-[#10B981]/25'
                : 'bg-white/[0.06] text-[#D4D4D8] hover:bg-white/[0.11] hover:text-[#FAFAFA]'
            }`}
          >
            {micLive ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
          <span>{micLive ? 'Mic Live' : 'Connect Mic'}</span>
          </button>
        </div>
      </div>

      <div className="divide-y divide-white/[0.05]">
        {channels.map((ch) => {
          const filterOpen = expandedFilterId === ch.id;
          const routing = resolveChannelRouting(ch);
          const syncOffsetMs = clampSyncOffsetMs(ch.syncOffsetMs ?? 0);
          const activeFilterCount =
            [
              ch.filters.noiseSuppression,
              ch.filters.compressor,
              ch.filters.highPassFilter,
            ].filter(Boolean).length + (syncOffsetMs > 0 ? 1 : 0);
          const isClipped = Boolean(clippedChannels[ch.id]);

          return (
            <div key={ch.id} className="px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-medium text-[#E4E4E7] truncate">{ch.name}</span>
                  {syncOffsetMs > 0 && (
                    <span className="font-mono text-[10px] tabular-nums text-sky-400 shrink-0">
                      +{syncOffsetMs}ms
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isClipped && (
                    <button
                      type="button"
                      onClick={() =>
                        setClippedChannels((prev) => ({ ...prev, [ch.id]: false }))
                      }
                      title="Audio peaked near 0 dBFS — click to clear clip indicator"
                      className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300 hover:bg-rose-500/30"
                    >
                      CLIP
                    </button>
                  )}
                  <span className="font-mono text-[11px] tabular-nums text-[#71717A]">
                    {formatDb(ch.volumeDb, ch.muted)}
                  </span>
                </div>
              </div>

              {/* Real live peak meter bar + decaying peak-hold marker */}
              <div
                className="h-1.5 w-full rounded-full bg-[#1C1C22] overflow-hidden relative"
                aria-hidden="true"
              >
                <div
                  ref={(el) => {
                    barRefs.current[ch.id] = el;
                  }}
                  className="h-full rounded-full transition-[width] duration-100"
                  style={{ width: '0%', background: '#10B981' }}
                />
                <div
                  ref={(el) => {
                    peakHoldRefs.current[ch.id] = el;
                  }}
                  className="absolute top-0 bottom-0 w-0.5 transition-[left,opacity] duration-100"
                  style={{ left: '0%', opacity: 0, backgroundColor: '#E4E4E7' }}
                />
              </div>

              {/* Fader + mute/monitor/DSP controls */}
              <div className="flex items-center gap-1.5">
                <input
                  type="range"
                  min={-60}
                  max={6}
                  step={0.5}
                  value={ch.volumeDb}
                  aria-label={`${ch.name} volume`}
                  onChange={(e) =>
                    onUpdateChannel(ch.id, { volumeDb: parseFloat(e.target.value), muted: false })
                  }
                  className="studio-slider flex-1"
                />

                <button
                  type="button"
                  onClick={() => onUpdateChannel(ch.id, { muted: !ch.muted })}
                  aria-label={ch.muted ? `Unmute ${ch.name}` : `Mute ${ch.name}`}
                  aria-pressed={ch.muted}
                  className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                    ch.muted
                      ? 'bg-[#E11D48]/15 text-[#FB7185] hover:bg-[#E11D48]/25'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06]'
                  }`}
                >
                  {ch.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateChannel(ch.id, { monitoring: !ch.monitoring })}
                  aria-label={`Toggle monitor for ${ch.name}`}
                  aria-pressed={ch.monitoring}
                  title="Audio Monitoring (Headphones)"
                  className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                    ch.monitoring
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06]'
                  }`}
                >
                  <Headphones className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setExpandedFilterId(filterOpen ? null : ch.id)}
                  aria-label={`Audio filters for ${ch.name}`}
                  aria-expanded={filterOpen}
                  title="Audio Filters & Sync Offset"
                  className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                    filterOpen || activeFilterCount > 0
                      ? 'bg-white/[0.1] text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Track routing matrix: Stream / VOD (DMCA-Safe) / Recording */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] text-[#71717A]">Bus</span>
                <div className="flex items-center gap-1" role="group" aria-label={`${ch.name} track routing`}>
                  {(
                    [
                      { key: 'stream', label: 'Stream', activeCls: 'bg-sky-500/20 text-sky-300 border-sky-500/35' },
                      { key: 'vod', label: 'VOD', activeCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35' },
                      { key: 'record', label: 'Rec', activeCls: 'bg-violet-500/20 text-violet-300 border-violet-500/35' },
                    ] as const
                  ).map((bus) => {
                    const enabled = routing[bus.key];
                    return (
                      <button
                        key={bus.key}
                        type="button"
                        data-testid={`track-route-${ch.id}-${bus.key}`}
                        aria-pressed={enabled}
                        onClick={() => toggleRoute(ch, bus.key)}
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                          enabled
                            ? bus.activeCls
                            : 'border-white/[0.06] bg-white/[0.02] text-[#71717A] hover:text-[#D4D4D8]'
                        }`}
                      >
                        {bus.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filterOpen && (
                <div className="pt-2.5 mt-1 border-t border-white/[0.06] space-y-2.5 text-xs text-[#D4D4D8]">
                  {/* Sync Offset (ms) real Web Audio DelayNode control */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[#D4D4D8]">
                        <Clock className="w-3.5 h-3.5 text-sky-400" />
                        Sync Offset
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          data-testid={`sync-offset-value-${ch.id}`}
                          className="font-mono text-[11px] tabular-nums text-sky-300"
                        >
                          {syncOffsetMs} ms
                        </span>
                        {syncOffsetMs > 0 && (
                          <button
                            type="button"
                            aria-label={`Reset sync offset for ${ch.name}`}
                            onClick={() => onUpdateChannel(ch.id, { syncOffsetMs: 0 })}
                            className="p-0.5 rounded text-[#A1A1AA] hover:text-white"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={500}
                      step={10}
                      value={syncOffsetMs}
                      data-testid={`sync-offset-${ch.id}`}
                      aria-label={`${ch.name} sync offset milliseconds`}
                      onChange={(e) =>
                        onUpdateChannel(ch.id, {
                          syncOffsetMs: clampSyncOffsetMs(Number(e.target.value)),
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </div>

                  {/* Quick Broadcast Vocal Chain Preset on Mic Channel */}
                  {ch.id === 'ch-mic' && onChangeVocalPreset && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span>Vocal Chain DSP</span>
                        <span className="text-[11px] text-[#71717A]">EQ + De-Esser</span>
                      </div>
                      <div className="grid grid-cols-4 gap-1 rounded-lg bg-white/[0.04] p-1">
                        {VOCAL_PRESET_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`vocal-preset-${opt.id}`}
                            aria-pressed={vocalPreset === opt.id}
                            onClick={() => onChangeVocalPreset(opt.id)}
                            className={`rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                              vocalPreset === opt.id
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <span>Noise Suppression</span>
                    <ToggleSwitch
                      checked={ch.filters.noiseSuppression}
                      onChange={(v) =>
                        onUpdateChannel(ch.id, {
                          filters: { ...ch.filters, noiseSuppression: v },
                        })
                      }
                      ariaLabel={`${ch.name} noise suppression`}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Broadcast Compressor</span>
                    <ToggleSwitch
                      checked={ch.filters.compressor}
                      onChange={(v) =>
                        onUpdateChannel(ch.id, {
                          filters: { ...ch.filters, compressor: v },
                        })
                      }
                      ariaLabel={`${ch.name} broadcast compressor`}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span>High-Pass Filter (80 Hz)</span>
                    <ToggleSwitch
                      checked={ch.filters.highPassFilter}
                      onChange={(v) =>
                        onUpdateChannel(ch.id, {
                          filters: { ...ch.filters, highPassFilter: v },
                        })
                      }
                      ariaLabel={`${ch.name} high-pass filter`}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
