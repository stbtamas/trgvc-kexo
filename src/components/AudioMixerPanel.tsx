import { useEffect, useRef, useState } from 'react';
import { Headphones, Mic, MicOff, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { StudioMediaEngine } from '../engine/mediaEngine';
import { AudioChannel } from '../types/studio';
import { dbToGain, formatDb } from '../utils/studioLogic';
import { ToggleSwitch } from './ToggleSwitch';

interface AudioMixerPanelProps {
  channels: AudioChannel[];
  mediaEngine: StudioMediaEngine;
  isVisible: boolean;
  micLive: boolean;
  onToggleMicLive: () => void;
  onUpdateChannel: (channelId: string, patch: Partial<AudioChannel>) => void;
}

export function AudioMixerPanel({
  channels,
  mediaEngine,
  isVisible,
  micLive,
  onToggleMicLive,
  onUpdateChannel,
}: AudioMixerPanelProps) {
  const [expandedFilterId, setExpandedFilterId] = useState<string | null>(null);
  const barRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const channelsRef = useRef(channels);
  channelsRef.current = channels;

  // Zero-React-re-render DOM meter updates only while Studio tab is visible
  useEffect(() => {
    if (!isVisible) return;
    const updateMeters = () => {
      const t = performance.now() * 0.0025;
      channelsRef.current.forEach((ch, idx) => {
        const el = barRefs.current[ch.id];
        if (!el) return;
        let level = 0;
        if (!ch.muted && ch.volumeDb > -60) {
          const livePeak = mediaEngine.getLivePeakLevel(ch.id);
          if (livePeak !== null) {
            level = livePeak;
          } else {
            const gain = Math.min(1.15, dbToGain(ch.volumeDb, ch.muted));
            const wave =
              0.24 +
              0.15 * Math.abs(Math.sin(t + idx * 1.7)) +
              0.09 * Math.abs(Math.sin(t * 2.1 + idx * 0.9));
            level = Math.min(0.95, wave * gain);
          }
        }
        const pct = Math.round(level * 100);
        el.style.width = `${pct}%`;
        el.style.background =
          pct > 85
            ? 'linear-gradient(90deg, #10B981 0%, #F59E0B 72%, #F43F5E 100%)'
            : pct > 65
              ? 'linear-gradient(90deg, #10B981 0%, #F59E0B 100%)'
              : '#10B981';
      });
    };

    updateMeters();
    const id = window.setInterval(updateMeters, 180);
    return () => window.clearInterval(id);
  }, [isVisible, mediaEngine]);

  return (
    <section aria-label="Audio Mixer" className="flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
        <h2 className="font-display text-xs font-semibold tracking-wide text-[#FAFAFA]">
          Audio Mixer
        </h2>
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

      <div className="divide-y divide-white/[0.05]">
        {channels.map((ch) => {
          const filterOpen = expandedFilterId === ch.id;
          const activeFilterCount = [
            ch.filters.noiseSuppression,
            ch.filters.compressor,
            ch.filters.highPassFilter,
          ].filter(Boolean).length;

          return (
            <div key={ch.id} className="px-4 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#E4E4E7] truncate">{ch.name}</span>
                <span className="font-mono text-[11px] text-[#71717A] shrink-0">
                  {formatDb(ch.volumeDb, ch.muted)}
                </span>
              </div>

              {/* Zero-rerender live peak meter bar */}
              <div
                className="h-1.5 w-full rounded-full bg-[#1C1C22] overflow-hidden relative"
                aria-hidden="true"
              >
                <div
                  ref={(el) => {
                    barRefs.current[ch.id] = el;
                  }}
                  className="h-full rounded-full transition-[width] duration-150"
                  style={{ width: ch.muted ? '0%' : '28%', background: '#10B981' }}
                />
              </div>

              {/* Fader + controls */}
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
                  title="Audio Monitoring"
                  className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                    ch.monitoring
                      ? 'bg-white/[0.12] text-[#FAFAFA]'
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
                  title="Audio Filters"
                  className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                    filterOpen || activeFilterCount > 0
                      ? 'bg-white/[0.1] text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>

              {filterOpen && (
                <div className="pt-2.5 mt-1 border-t border-white/[0.06] space-y-2.5 text-xs text-[#D4D4D8]">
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
