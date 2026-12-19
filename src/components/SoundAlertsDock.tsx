import { useRef, useState } from 'react';
import { BellRing, Music2, Play, Trash2, Upload, Volume2, Zap } from 'lucide-react';
import { SoundboardPad, StreamAlertKind } from '../types/studio';
import { STREAM_ALERT_TEMPLATES } from '../utils/broadcastFx';
import { ToggleSwitch } from './ToggleSwitch';

interface SoundAlertsDockProps {
  pads: SoundboardPad[];
  onTriggerPad: (pad: SoundboardPad) => void;
  onUpdatePadVolume: (padId: string, volume: number) => void;
  onAddCustomPad: (label: string, audioDataUrl: string) => void;
  onDeleteCustomPad: (padId: string) => void;
  onTriggerAlert: (payload: {
    kind: StreamAlertKind;
    headline: string;
    subtext: string;
    accent: string;
    playSound: boolean;
  }) => void;
}

export function SoundAlertsDock({
  pads,
  onTriggerPad,
  onUpdatePadVolume,
  onAddCustomPad,
  onDeleteCustomPad,
  onTriggerAlert,
}: SoundAlertsDockProps) {
  const [activePadId, setActivePadId] = useState<string | null>(null);
  const [selectedKind, setSelectedKind] = useState<StreamAlertKind>('subscriber');
  const currentTemplate =
    STREAM_ALERT_TEMPLATES.find((t) => t.kind === selectedKind) ?? STREAM_ALERT_TEMPLATES[0];
  const [headline, setHeadline] = useState(currentTemplate.defaultHeadline);
  const [subtext, setSubtext] = useState(currentTemplate.defaultSubtext);
  const [playAlertSound, setPlayAlertSound] = useState(true);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelectKind = (kind: StreamAlertKind) => {
    setSelectedKind(kind);
    const tpl = STREAM_ALERT_TEMPLATES.find((t) => t.kind === kind);
    if (tpl) {
      setHeadline(tpl.defaultHeadline);
      setSubtext(tpl.defaultSubtext);
    }
  };

  const handlePlayPad = (pad: SoundboardPad) => {
    setActivePadId(pad.id);
    onTriggerPad(pad);
    window.setTimeout(() => {
      setActivePadId((curr) => (curr === pad.id ? null : curr));
    }, 340);
  };

  const handleUploadFile = (file: File | null) => {
    setUploadError(null);
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setUploadError('Keep custom SFX under 3 MB for instant zero-latency playback.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onAddCustomPad(file.name, reader.result);
      }
    };
    reader.onerror = () => {
      setUploadError('Could not read audio file.');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      data-testid="sound-alerts-dock"
      className="flex-1 overflow-y-auto p-3.5 space-y-5"
    >
      {/* 1. Broadcast Soundboard */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Music2 className="w-3.5 h-3.5 text-[#FB7185]" aria-hidden="true" />
            <h3 className="font-display text-xs font-semibold text-[#FAFAFA]">
              Live Soundboard
            </h3>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            data-testid="upload-sfx-btn"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#16161B] hover:bg-[#22222A] border border-white/[0.09] text-[11px] font-medium text-[#E4E4E7] transition-colors"
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
            <span>Add SFX</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/mpeg,audio/wav,audio/ogg,audio/webm,.mp3,.wav,.ogg"
            className="hidden"
            onChange={(e) => {
              handleUploadFile(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
          />
        </div>

        <p className="text-[11px] text-[#71717A]">
          Plays straight into your mixed stream &amp; recording bus. Press{' '}
          <span className="font-mono text-[#D4D4D8]">Shift+1..6</span> anytime.
        </p>

        {uploadError && (
          <p className="text-[11px] text-[#FDA4AF] bg-[#E11D48]/10 border border-[#E11D48]/30 rounded-lg px-2.5 py-1.5">
            {uploadError}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2" data-testid="soundboard-grid">
          {pads.map((pad) => {
            const flashing = activePadId === pad.id;
            return (
              <div
                key={pad.id}
                className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 min-w-0 overflow-hidden transition-all ${
                  flashing
                    ? 'bg-white/[0.12] border-white/40 scale-[0.98]'
                    : 'bg-[#111115] border-white/[0.08] hover:border-white/[0.18]'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5 min-w-0">
                  <button
                    type="button"
                    data-testid={`sfx-pad-${pad.id}`}
                    onClick={() => handlePlayPad(pad)}
                    className="flex-1 text-left min-w-0 group"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: pad.accent }}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-semibold text-[#FAFAFA] truncate group-hover:text-white">
                        {pad.label}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[10px] font-mono text-[#71717A]">
                      <Play className="w-2.5 h-2.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                      <span className="truncate">{pad.hotkey || 'Custom'}</span>
                    </div>
                  </button>

                  {pad.synthPreset === 'custom' && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomPad(pad.id)}
                      aria-label={`Remove ${pad.label}`}
                      className="p-1 rounded text-[#71717A] hover:text-[#FB7185] shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-[12px_minmax(0,1fr)] items-center gap-1.5 w-full overflow-hidden">
                  <Volume2 className="w-3 h-3 text-[#71717A] shrink-0" aria-hidden="true" />
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={Math.round(pad.volume * 100)}
                    onChange={(e) => onUpdatePadVolume(pad.id, Number(e.target.value) / 100)}
                    aria-label={`${pad.label} volume`}
                    className="studio-slider w-full min-w-0"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Animated On-Canvas Stream Alerts */}
      <section className="pt-4 border-t border-white/[0.06] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <BellRing className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
            <h3 className="font-display text-xs font-semibold text-[#FAFAFA]">
              Animated Stream Alerts
            </h3>
          </div>
          <span className="font-mono text-[10px] text-[#71717A]">On-Canvas</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {STREAM_ALERT_TEMPLATES.map((tpl) => {
            const selected = tpl.kind === selectedKind;
            return (
              <button
                key={tpl.kind}
                type="button"
                data-testid={`alert-kind-${tpl.kind}`}
                onClick={() => handleSelectKind(tpl.kind)}
                className={`px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                  selected
                    ? 'bg-white/[0.12] border-white/30 text-[#FAFAFA]'
                    : 'bg-[#111115] border-white/[0.07] text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: tpl.accent }}
                  aria-hidden="true"
                />
                <span className="truncate">{tpl.label}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          <div>
            <label htmlFor="alert-headline-input" className="block text-[10px] text-[#A1A1AA] mb-1">
              Banner Headline
            </label>
            <input
              id="alert-headline-input"
              type="text"
              maxLength={48}
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
            />
          </div>

          <div>
            <label htmlFor="alert-subtext-input" className="block text-[10px] text-[#A1A1AA] mb-1">
              Viewer Message
            </label>
            <input
              id="alert-subtext-input"
              type="text"
              maxLength={84}
              value={subtext}
              onChange={(e) => setSubtext(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/30"
            />
          </div>

          <div className="flex items-center justify-between py-1 text-[11px] text-[#D4D4D8]">
            <span>Play alert sound effect</span>
            <ToggleSwitch
              checked={playAlertSound}
              onChange={setPlayAlertSound}
              ariaLabel="Play alert sound effect when triggering stream alert"
            />
          </div>

          <button
            type="button"
            data-testid="trigger-stream-alert-btn"
            onClick={() =>
              onTriggerAlert({
                kind: selectedKind,
                headline,
                subtext,
                accent: currentTemplate.accent,
                playSound: playAlertSound,
              })
            }
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#E11D48] hover:bg-[#F43F5E] text-xs font-semibold text-white transition-colors"
          >
            <Zap className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Trigger Alert on Canvas</span>
          </button>
        </div>
      </section>
    </div>
  );
}
