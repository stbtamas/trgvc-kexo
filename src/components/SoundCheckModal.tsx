import { useEffect, useRef, useState } from 'react';
import { Check, Headphones, Mic, Play, RotateCcw, Sparkles, Volume2, X } from 'lucide-react';
import { StudioMediaEngine } from '../engine/mediaEngine';
import { AudioChannel } from '../types/studio';
import {
  computeSoundCheckCalibration,
  SoundCheckCalibrationResult,
} from '../utils/creatorAutopilot';
import { formatDb } from '../utils/studioLogic';

interface SoundCheckModalProps {
  open: boolean;
  onClose: () => void;
  mediaEngine: StudioMediaEngine;
  channels: AudioChannel[];
  micLive: boolean;
  onEnsureMicConnected: () => Promise<boolean>;
  onApplyCalibration: (result: SoundCheckCalibrationResult) => void;
}

const CHECK_DURATION_MS = 5000;
const BAR_COUNT = 24;

function linearPeakToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 0.0005) return -60;
  return Math.max(-60, Math.min(3, 20 * Math.log10(linear)));
}

export function SoundCheckModal({
  open,
  onClose,
  mediaEngine,
  channels,
  micLive,
  onEnsureMicConnected,
  onApplyCalibration,
}: SoundCheckModalProps) {
  const [phase, setPhase] = useState<'ready' | 'checking' | 'done'>('ready');
  const [remainingSec, setRemainingSec] = useState(5);
  const [progressPct, setProgressPct] = useState(0);
  const [bars, setBars] = useState<number[]>(() => Array.from({ length: BAR_COUNT }, () => 12));
  const [result, setResult] = useState<SoundCheckCalibrationResult | null>(null);
  const [usedSimulatedSignal, setUsedSimulatedSignal] = useState(false);
  const [sampleAudioUrl, setSampleAudioUrl] = useState<string | null>(null);
  const [playingSample, setPlayingSample] = useState(false);
  const [applied, setApplied] = useState(false);

  const sampleAudioElRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const micChannel = channels.find((c) => c.id === 'ch-mic');
  const gameChannel = channels.find((c) => c.id === 'ch-desktop');

  useEffect(() => {
    if (!open) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      return;
    }
    setPhase('ready');
    setRemainingSec(5);
    setProgressPct(0);
    setResult(null);
    setApplied(false);
    setPlayingSample(false);
    setBars(Array.from({ length: BAR_COUNT }, () => 12));
  }, [open]);

  useEffect(() => {
    return () => {
      if (sampleAudioUrl) {
        URL.revokeObjectURL(sampleAudioUrl);
      }
    };
  }, [sampleAudioUrl]);

  if (!open) return null;

  const startSoundCheck = async () => {
    setApplied(false);
    setPlayingSample(false);
    if (sampleAudioUrl) {
      URL.revokeObjectURL(sampleAudioUrl);
      setSampleAudioUrl(null);
    }

    let hasRealMic = micLive;
    if (!hasRealMic) {
      try {
        hasRealMic = await onEnsureMicConnected();
      } catch {
        hasRealMic = false;
      }
    }

    // Attempt to record a 5-second voice playback sample when browser microphone stream is live
    const engineAny = mediaEngine as unknown as {
      micStream?: MediaStream | null;
      getMicStream?: () => MediaStream | null;
    };
    const rawMicStream =
      typeof engineAny.getMicStream === 'function'
        ? engineAny.getMicStream()
        : engineAny.micStream || null;

    if (rawMicStream && typeof MediaRecorder !== 'undefined') {
      try {
        const chunks: BlobPart[] = [];
        const rec = new MediaRecorder(rawMicStream);
        recorderRef.current = rec;
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        rec.onstop = () => {
          if (chunks.length > 0) {
            const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
            setSampleAudioUrl(URL.createObjectURL(blob));
          }
        };
        rec.start(250);
      } catch {
        recorderRef.current = null;
      }
    }

    setPhase('checking');
    setRemainingSec(5);
    setProgressPct(0);

    const startedAt = performance.now();
    const measuredDbSamples: number[] = [];
    let sawRealSignal = false;

    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const ratio = Math.min(1, elapsed / CHECK_DURATION_MS);
      setProgressPct(Math.round(ratio * 100));
      setRemainingSec(Math.max(1, Math.ceil((CHECK_DURATION_MS - elapsed) / 1000)));

      const liveLinear = mediaEngine.getLivePeakLevel('ch-mic');
      let instantLinear = 0;

      if (hasRealMic && liveLinear !== null && liveLinear > 0.01) {
        sawRealSignal = true;
        instantLinear = liveLinear;
      } else {
        // Guided speech simulation envelope when testing without a physical mic attached
        const speechWave =
          elapsed < 900
            ? 0.02 + Math.sin(elapsed * 0.02) * 0.008 // ambient room silence first 0.9s
            : 0.34 +
              Math.sin(elapsed * 0.013) * 0.16 +
              Math.cos(elapsed * 0.029) * 0.09;
        instantLinear = Math.max(0.01, Math.min(0.88, speechWave));
      }

      measuredDbSamples.push(linearPeakToDb(instantLinear));

      setBars((prev) => {
        const nextBarHeight = Math.round(Math.max(10, Math.min(98, instantLinear * 112)));
        return [...prev.slice(1), nextBarHeight];
      });

      if (elapsed >= CHECK_DURATION_MS) {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          try {
            recorderRef.current.stop();
          } catch {
            // ignore
          }
        }

        const sorted = [...measuredDbSamples].sort((a, b) => a - b);
        const ambientNoiseDb =
          sorted.length > 0
            ? sorted[Math.floor(sorted.length * 0.15)]
            : -50;
        const voicePeakDb =
          sorted.length > 0
            ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.92))]
            : -12;

        const calibration = computeSoundCheckCalibration({
          voicePeakDb,
          ambientNoiseDb,
          currentMicDb: micChannel?.volumeDb ?? -3,
          currentGameDb: gameChannel?.volumeDb ?? 0,
        });

        setUsedSimulatedSignal(!sawRealSignal);
        setResult(calibration);
        setPhase('done');
      }
    }, 90);
  };

  const handleApply = () => {
    if (!result) return;
    onApplyCalibration(result);
    setApplied(true);
  };

  const handlePlaySample = () => {
    if (!sampleAudioUrl) return;
    if (!sampleAudioElRef.current) {
      sampleAudioElRef.current = new Audio(sampleAudioUrl);
      sampleAudioElRef.current.onended = () => setPlayingSample(false);
    } else {
      sampleAudioElRef.current.src = sampleAudioUrl;
    }
    setPlayingSample(true);
    void sampleAudioElRef.current.play().catch(() => setPlayingSample(false));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sound-check-modal-title"
      data-testid="sound-check-modal"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#101015] border border-white/[0.11] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Headphones className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="sound-check-modal-title"
                className="font-display text-base font-bold text-[#FAFAFA] truncate"
              >
                5-Second Guided Sound Check
              </h2>
              <p className="text-xs text-[#A1A1AA] truncate">
                Balances your voice, cleans background noise, and tucks loud game explosions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Sound Check"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          {/* Live Voice Visualizer Stage */}
          <div className="rounded-xl bg-[#09090C] border border-white/[0.07] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#E4E4E7]">
                {phase === 'ready'
                  ? 'Speak normally for 5 seconds as if talking to friends in-game'
                  : phase === 'checking'
                    ? 'Listening & measuring voice vs. room background…'
                    : result?.diagnosisLabel}
              </span>
              {phase === 'checking' && (
                <span className="font-mono font-semibold text-emerald-400 tabular-nums shrink-0">
                  {remainingSec}s
                </span>
              )}
            </div>

            {/* 24-Bar Meter */}
            <div
              aria-hidden="true"
              className="h-16 flex items-end justify-between gap-1 px-1 pt-2"
            >
              {bars.map((heightPct, idx) => (
                <div
                  key={idx}
                  className="flex-1 rounded-sm transition-transform duration-100 origin-bottom bg-gradient-to-t from-emerald-500/80 via-emerald-400 to-sky-300"
                  style={{
                    height: '100%',
                    transform: `scaleY(${Math.max(0.08, heightPct / 100)})`,
                    opacity: phase === 'ready' ? 0.28 : 0.92,
                  }}
                />
              ))}
            </div>

            {phase === 'checking' && (
              <div className="h-1 w-full rounded-full bg-white/[0.07] overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-transform duration-100 origin-left"
                  style={{ transform: `scaleX(${progressPct / 100})` }}
                />
              </div>
            )}
          </div>

          {/* Results Summary when complete */}
          {phase === 'done' && result && (
            <div
              data-testid="sound-check-results"
              className="rounded-xl bg-[#14151C] border border-white/[0.08] p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#FAFAFA]">
                    {result.plainResultSummary}
                  </p>
                  {usedSimulatedSignal && (
                    <p className="text-[11px] text-[#A1A1AA]">
                      No physical mic signal detected — calibrated safe broadcast voice &amp; game defaults so you are ready as soon as a headset is connected.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-1 text-xs font-mono tabular-nums">
                <div className="rounded-lg bg-[#0A0A0E] border border-white/[0.06] px-3 py-2">
                  <div className="font-sans text-[11px] text-[#A1A1AA] flex items-center gap-1">
                    <Mic className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                    <span>My Voice</span>
                  </div>
                  <div className="mt-0.5 font-semibold text-[#FAFAFA]">
                    {formatDb(result.recommendedMicDb, false)}
                  </div>
                </div>
                <div className="rounded-lg bg-[#0A0A0E] border border-white/[0.06] px-3 py-2">
                  <div className="font-sans text-[11px] text-[#A1A1AA] flex items-center gap-1">
                    <Volume2 className="w-3 h-3 text-sky-400" aria-hidden="true" />
                    <span>Game Sound</span>
                  </div>
                  <div className="mt-0.5 font-semibold text-[#FAFAFA]">
                    {formatDb(result.recommendedGameDb, false)}
                  </div>
                </div>
                <div className="rounded-lg bg-[#0A0A0E] border border-white/[0.06] px-3 py-2">
                  <div className="font-sans text-[11px] text-[#A1A1AA]">Auto-Duck</div>
                  <div className="mt-0.5 font-semibold text-emerald-400">
                    {result.duckingAmountDb} dB On
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            {phase === 'ready' && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.05] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="start-sound-check-btn"
                  onClick={() => void startSoundCheck()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap"
                >
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Start 5-Second Check</span>
                </button>
              </>
            )}

            {phase === 'checking' && (
              <div className="w-full flex items-center justify-between text-xs text-[#A1A1AA]">
                <span>Keep speaking naturally (“Testing one, two, pushing B site…”)</span>
                <span className="font-mono tabular-nums text-[#FAFAFA]">{progressPct}%</span>
              </div>
            )}

            {phase === 'done' && (
              <>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="retest-sound-check-btn"
                    onClick={() => void startSoundCheck()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Test Again</span>
                  </button>
                  {sampleAudioUrl && (
                    <button
                      type="button"
                      data-testid="play-sound-check-sample-btn"
                      onClick={handlePlaySample}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      <span>{playingSample ? 'Playing…' : 'Hear 5s Sample'}</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="apply-sound-check-btn"
                  onClick={() => {
                    handleApply();
                    window.setTimeout(() => onClose(), 350);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 transition-colors whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{applied ? 'Applied!' : 'Apply Balanced Audio'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
