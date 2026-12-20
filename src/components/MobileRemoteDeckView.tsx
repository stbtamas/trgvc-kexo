import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  Camera,
  CheckCircle2,
  Circle,
  History,
  Layers,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Shield,
  ShieldOff,
  Smartphone,
  Square,
  Timer,
  Trophy,
  Volume2,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  RemoteCommandType,
  RemoteDeckStateSnapshot,
} from '../utils/studioProFeatures';
import { formatCountdownTimer } from '../utils/studioV26Features';
import { formatTimecode as formatDuration } from '../utils/studioLogic';

interface MobileRemoteDeckViewProps {
  sessionId: string;
  targetUid: string | null;
  authUser: User | null;
  onExitRemote: () => void;
}

const FALLBACK_SNAPSHOT: RemoteDeckStateSnapshot = {
  isRecording: false,
  isPaused: false,
  micMuted: false,
  privacyShield: false,
  replayBufferActive: false,
  activeSceneId: 'scene-desktop-cam',
  activeSceneName: 'Desktop + Webcam',
  recordDurationSec: 0,
  scenes: [
    { id: 'scene-desktop-cam', name: 'Desktop + Webcam' },
    { id: 'scene-trgvc-starting', name: 'TRGVC · Starting Soon' },
    { id: 'scene-trgvc-chatting', name: 'TRGVC · Just Chatting' },
    { id: 'scene-trgvc-brb', name: 'TRGVC · Be Right Back' },
  ],
  soundPads: [
    { id: 'pad-airhorn', label: 'Airhorn', accent: '#E11D48' },
    { id: 'pad-clutch', label: 'Clutch Fanfare', accent: '#10B981' },
    { id: 'pad-chime', label: 'Victory Bell', accent: '#3B82F6' },
    { id: 'pad-bass', label: 'Bass Drop', accent: '#A855F7' },
    { id: 'pad-glitch', label: 'Glitch Stinger', accent: '#F59E0B' },
    { id: 'pad-cheer', label: 'Crowd Cheer', accent: '#14B8A6' },
  ],
  wins: 0,
  kills: 0,
  deaths: 0,
};

export function MobileRemoteDeckView({
  sessionId,
  onExitRemote,
}: MobileRemoteDeckViewProps) {
  const [snapshot, setSnapshot] = useState<RemoteDeckStateSnapshot>(FALLBACK_SNAPSHOT);
  const [connected, setConnected] = useState(false);
  const [hostOnline, setHostOnline] = useState(false);
  const [transportLabel, setTransportLabel] = useState<'Live Relay' | 'Local Tab' | 'Connecting…'>(
    'Connecting…'
  );
  const [lastActionFeedback, setLastActionFeedback] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'controls' | 'scenes' | 'sfx' | 'stats'>(
    'controls'
  );
  const channelRef = useRef<BroadcastChannel | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const flashAction = useCallback((label: string) => {
    setLastActionFeedback(label);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setLastActionFeedback(null), 2000);
  }, []);

  // 1. Primary Real Cross-Device Server Relay (HTTP + SSE, zero login needed!)
  useEffect(() => {
    let cancelled = false;
    let es: EventSource | null = null;
    let pollTimer: number | null = null;

    const fetchLatestState = async () => {
      try {
        const res = await fetch(`/api/remote/${encodeURIComponent(sessionId)}/state`, {
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          ok?: boolean;
          hostConnected?: boolean;
          snapshot?: RemoteDeckStateSnapshot | null;
        };
        if (data.ok) {
          setConnected(true);
          setTransportLabel('Live Relay');
          setHostOnline(Boolean(data.hostConnected || data.snapshot));
          if (data.snapshot) {
            setSnapshot(data.snapshot);
          }
        }
      } catch {
        // retry via poll / SSE reconnect
      }
    };

    void fetchLatestState();

    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`/api/remote/${encodeURIComponent(sessionId)}/events?role=phone`);
      es.onopen = () => {
        if (cancelled) return;
        setConnected(true);
        setTransportLabel('Live Relay');
      };
      es.addEventListener('state', (ev: MessageEvent) => {
        if (cancelled) return;
        try {
          const parsed = JSON.parse(ev.data) as { snapshot?: RemoteDeckStateSnapshot };
          if (parsed.snapshot) {
            setSnapshot(parsed.snapshot);
            setConnected(true);
            setHostOnline(true);
            setTransportLabel('Live Relay');
          }
        } catch {
          // ignore parse error
        }
      });
      es.addEventListener('clients', (ev: MessageEvent) => {
        if (cancelled) return;
        try {
          const parsed = JSON.parse(ev.data) as { hostConnected?: boolean };
          if (typeof parsed.hostConnected === 'boolean') {
            setHostOnline(parsed.hostConnected);
          }
        } catch {
          // ignore
        }
      });
      es.onerror = () => {
        // Browser auto-reconnects SSE; poll timer guarantees state stays fresh even through proxies
      };
    }

    // Lightweight 2.5s sync fallback if SSE is buffered by a proxy/mobile carrier
    pollTimer = window.setInterval(() => {
      void fetchLatestState();
    }, 2500);

    return () => {
      cancelled = true;
      es?.close();
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [sessionId]);

  // 2. Instant Same-Browser BroadcastChannel Bonus (when testing in 2 tabs on the same PC)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('kexo-remote-deck-v1');
    channelRef.current = ch;
    ch.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as {
        type?: string;
        sessionId?: string;
        snapshot?: RemoteDeckStateSnapshot;
      };
      if (!msg || msg.sessionId !== sessionId) return;
      if (msg.type === 'state' && msg.snapshot) {
        setSnapshot(msg.snapshot);
        setConnected(true);
        setHostOnline(true);
        setTransportLabel((prev) => (prev === 'Live Relay' ? prev : 'Local Tab'));
      }
    };
    ch.postMessage({ type: 'hello', sessionId });
    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, [sessionId]);

  const sendCommand = useCallback(
    async (command: RemoteCommandType, arg = '', feedbackLabel?: string) => {
      const nonce = Date.now() + Math.floor(Math.random() * 1000);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(18);
        } catch {
          // ignore
        }
      }

      // BroadcastChannel for instant same-device testing
      if (channelRef.current) {
        channelRef.current.postMessage({
          type: 'command',
          sessionId,
          command,
          arg,
          nonce,
        });
      }

      // Real server-backed cross-device command delivery
      try {
        const res = await fetch(`/api/remote/${encodeURIComponent(sessionId)}/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command, arg, nonce }),
        });
        if (res.ok) {
          setConnected(true);
          if (feedbackLabel) flashAction(feedbackLabel);
        } else {
          flashAction('Command failed — reconnecting…');
        }
      } catch {
        if (feedbackLabel) flashAction(feedbackLabel);
      }
    },
    [flashAction, sessionId]
  );

  return (
    <div
      data-testid="mobile-remote-deck"
      className="min-h-screen w-full bg-[#09090B] text-[#FAFAFA] flex flex-col select-none"
    >
      {/* Compact Touch Header */}
      <header className="px-4 py-3 border-b border-white/[0.08] bg-[#0D0D10] flex items-center justify-between gap-2 sticky top-0 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#E11D48]/15 border border-[#E11D48]/35 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4 text-[#FB7185]" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-sm font-bold text-[#FAFAFA] truncate">
              Kexo Remote Deck
            </h1>
            <div className="flex items-center gap-1.5 text-[10px] font-mono">
              {connected && hostOnline ? (
                <span data-testid="remote-connected-status" className="text-[#34D399] inline-flex items-center gap-1">
                  <Wifi className="w-3 h-3" /> Connected to PC ({transportLabel})
                </span>
              ) : connected ? (
                <span data-testid="remote-waiting-status" className="text-[#FBBF24] inline-flex items-center gap-1">
                  <Wifi className="w-3 h-3" /> Relay Ready · Waiting for Studio PC
                </span>
              ) : (
                <span className="text-[#A1A1AA] inline-flex items-center gap-1">
                  <WifiOff className="w-3 h-3" /> Connecting to {sessionId}…
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onExitRemote}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.08] text-[11px] font-medium text-[#D4D4D8] shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Studio</span>
        </button>
      </header>

      {/* Live Status Strip */}
      <div className="px-4 py-2.5 bg-[#111114] border-b border-white/[0.06] flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              snapshot.isRecording
                ? snapshot.isPaused
                  ? 'bg-[#F59E0B]'
                  : 'bg-[#E11D48]'
                : 'bg-[#3F3F46]'
            }`}
          />
          <span className="font-semibold text-[#FAFAFA] truncate">
            {snapshot.isRecording
              ? snapshot.isPaused
                ? 'PAUSED'
                : 'RECORDING'
              : 'STANDBY'}
          </span>
          <span className="font-mono text-[#A1A1AA] tabular-nums">
            {formatDuration(snapshot.recordDurationSec)}
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#38BDF8] truncate">
          {snapshot.activeSceneName}
        </span>
      </div>

      {/* Section Tabs */}
      <div className="px-4 pt-3 pb-1 grid grid-cols-4 gap-1.5">
        {(
          [
            { id: 'controls', label: 'Controls', icon: Zap },
            { id: 'scenes', label: 'Scenes', icon: Layers },
            { id: 'sfx', label: 'SFX Pads', icon: Volume2 },
            { id: 'stats', label: 'K/D Stats', icon: Trophy },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 py-2 rounded-xl border text-[11px] font-semibold transition-colors ${
                active
                  ? 'bg-[#FAFAFA] text-[#09090B] border-white'
                  : 'bg-[#121216] text-[#A1A1AA] border-white/[0.07]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Touch Grid */}
      <main className="flex-1 p-4 space-y-3 max-w-xl w-full mx-auto">
        {activeSection === 'controls' && (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              data-testid="remote-btn-record"
              onClick={() =>
                void sendCommand(
                  'toggle_record',
                  '',
                  snapshot.isRecording ? 'Stopped recording' : 'Started recording'
                )
              }
              className={`h-28 rounded-2xl border flex flex-col items-center justify-center gap-2 font-display font-bold text-sm active:scale-95 transition-all ${
                snapshot.isRecording
                  ? 'bg-[#E11D48] border-[#FB7185] text-white shadow-[0_0_24px_rgba(225,29,72,0.45)]'
                  : 'bg-[#16161C] border-white/[0.1] text-[#FAFAFA]'
              }`}
            >
              {snapshot.isRecording ? (
                <Square className="w-7 h-7 fill-current" />
              ) : (
                <Circle className="w-7 h-7 fill-[#E11D48] text-[#E11D48]" />
              )}
              <span>{snapshot.isRecording ? 'Stop Rec' : 'Start Rec'}</span>
            </button>

            <button
              type="button"
              data-testid="remote-btn-pause"
              disabled={!snapshot.isRecording}
              onClick={() =>
                void sendCommand(
                  'toggle_pause',
                  '',
                  snapshot.isPaused ? 'Resumed recording' : 'Paused recording'
                )
              }
              className={`h-28 rounded-2xl border flex flex-col items-center justify-center gap-2 font-display font-bold text-sm active:scale-95 transition-all disabled:opacity-40 ${
                snapshot.isPaused
                  ? 'bg-[#F59E0B]/25 border-[#F59E0B] text-[#FDE68A]'
                  : 'bg-[#16161C] border-white/[0.1] text-[#FAFAFA]'
              }`}
            >
              {snapshot.isPaused ? <Play className="w-7 h-7" /> : <Pause className="w-7 h-7" />}
              <span>{snapshot.isPaused ? 'Resume' : 'Pause Rec'}</span>
            </button>

            <button
              type="button"
              data-testid="remote-btn-mic"
              onClick={() =>
                void sendCommand(
                  'toggle_mic_mute',
                  '',
                  snapshot.micMuted ? 'Microphone unmuted' : 'Microphone muted'
                )
              }
              className={`h-24 rounded-2xl border flex flex-col items-center justify-center gap-2 font-semibold text-xs active:scale-95 transition-all ${
                snapshot.micMuted
                  ? 'bg-[#E11D48]/20 border-[#E11D48]/60 text-[#FDA4AF]'
                  : 'bg-[#16161C] border-white/[0.1] text-[#FAFAFA]'
              }`}
            >
              {snapshot.micMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6 text-[#34D399]" />}
              <span>{snapshot.micMuted ? 'Mic Muted' : 'Mic Live'}</span>
            </button>

            <button
              type="button"
              data-testid="remote-btn-privacy"
              onClick={() =>
                void sendCommand(
                  'toggle_privacy',
                  '',
                  snapshot.privacyShield ? 'Privacy Shield OFF' : 'Privacy Shield ON'
                )
              }
              className={`h-24 rounded-2xl border flex flex-col items-center justify-center gap-2 font-semibold text-xs active:scale-95 transition-all ${
                snapshot.privacyShield
                  ? 'bg-[#E11D48]/25 border-[#E11D48] text-[#FDA4AF]'
                  : 'bg-[#16161C] border-white/[0.1] text-[#FAFAFA]'
              }`}
            >
              {snapshot.privacyShield ? (
                <ShieldOff className="w-6 h-6" />
              ) : (
                <Shield className="w-6 h-6 text-[#38BDF8]" />
              )}
              <span>{snapshot.privacyShield ? 'Shield Active' : 'Privacy Shield'}</span>
            </button>

            <button
              type="button"
              onClick={() => void sendCommand('instant_replay', '', 'Triggered Instant Replay')}
              className="h-24 rounded-2xl bg-[#16161C] border border-white/[0.1] flex flex-col items-center justify-center gap-2 font-semibold text-xs text-[#FAFAFA] active:scale-95 transition-all"
            >
              <History className="w-6 h-6 text-[#FB7185]" />
              <span>Instant Replay</span>
            </button>

            <button
              type="button"
              onClick={() => void sendCommand('screenshot', '', 'Captured Screenshot')}
              className="h-24 rounded-2xl bg-[#16161C] border border-white/[0.1] flex flex-col items-center justify-center gap-2 font-semibold text-xs text-[#FAFAFA] active:scale-95 transition-all"
            >
              <Camera className="w-6 h-6 text-[#A78BFA]" />
              <span>Screenshot</span>
            </button>

            <button
              type="button"
              onClick={() => void sendCommand('save_replay', '', 'Saved Rolling Replay')}
              className="h-20 rounded-2xl bg-[#16161C] border border-white/[0.1] flex flex-col items-center justify-center gap-1.5 font-semibold text-xs text-[#FAFAFA] active:scale-95 transition-all"
            >
              <Zap className="w-5 h-5 text-[#FBBF24]" />
              <span>Save Replay Clip</span>
            </button>

            <button
              type="button"
              onClick={() => void sendCommand('trigger_alert', '', 'Fired Stream Alert')}
              className="h-20 rounded-2xl bg-[#16161C] border border-white/[0.1] flex flex-col items-center justify-center gap-1.5 font-semibold text-xs text-[#FAFAFA] active:scale-95 transition-all"
            >
              <Bell className="w-5 h-5 text-[#34D399]" />
              <span>Fire Alert Banner</span>
            </button>

            <button
              type="button"
              data-testid="remote-btn-timer"
              onClick={() =>
                void sendCommand(
                  'toggle_timer',
                  '',
                  snapshot.timerRunning ? 'Paused Countdown Timer' : 'Started Countdown Timer'
                )
              }
              className={`h-20 rounded-2xl border flex flex-col items-center justify-center gap-1 font-semibold text-xs active:scale-95 transition-all ${
                snapshot.timerRunning
                  ? 'bg-[#E11D48]/20 border-[#E11D48] text-[#FDA4AF]'
                  : 'bg-[#16161C] border-white/[0.1] text-[#FAFAFA]'
              }`}
            >
              <Timer className="w-5 h-5 text-[#FB7185]" />
              <span>
                {snapshot.timerRunning ? 'Pause' : 'Start'}{' '}
                {formatCountdownTimer(snapshot.timerRemainingSec ?? 300)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void sendCommand('reset_timer', '', 'Reset Countdown Timer')}
              className="h-20 rounded-2xl bg-[#16161C] border border-white/[0.1] flex flex-col items-center justify-center gap-1 font-semibold text-xs text-[#FAFAFA] active:scale-95 transition-all"
            >
              <RotateCcw className="w-5 h-5 text-[#A1A1AA]" />
              <span>Reset Timer</span>
            </button>
          </div>
        )}

        {activeSection === 'scenes' && (
          <div className="grid grid-cols-2 gap-3">
            {snapshot.scenes.map((sc) => {
              const active = sc.id === snapshot.activeSceneId;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => void sendCommand('switch_scene', sc.id, `Scene: ${sc.name}`)}
                  className={`h-24 p-3 rounded-2xl border flex flex-col items-start justify-between text-left active:scale-95 transition-all ${
                    active
                      ? 'bg-[#FAFAFA] text-[#09090B] border-white font-bold'
                      : 'bg-[#16161C] text-[#FAFAFA] border-white/[0.1] font-semibold'
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] uppercase tracking-wider ${
                      active ? 'text-[#E11D48]' : 'text-[#71717A]'
                    }`}
                  >
                    {active ? 'ON AIR' : 'SCENE'}
                  </span>
                  <span className="text-xs leading-tight line-clamp-2">{sc.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {activeSection === 'sfx' && (
          <div className="grid grid-cols-2 gap-3">
            {snapshot.soundPads.map((pad) => (
              <button
                key={pad.id}
                type="button"
                onClick={() => void sendCommand('play_sfx', pad.id, `Played ${pad.label}`)}
                className="h-24 p-3 rounded-2xl bg-[#16161C] border border-white/[0.1] flex flex-col items-start justify-between text-left active:scale-95 transition-all"
                style={{ borderTopWidth: 3, borderTopColor: pad.accent || '#E11D48' }}
              >
                <Volume2 className="w-4 h-4 text-[#A1A1AA]" />
                <span className="text-xs font-bold text-[#FAFAFA]">{pad.label}</span>
              </button>
            ))}
          </div>
        )}

        {activeSection === 'stats' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-3 rounded-2xl bg-[#141418] border border-white/[0.08]">
                <div className="text-[10px] uppercase text-[#71717A]">Wins</div>
                <div className="font-mono text-2xl font-bold text-[#34D399] mt-1 tabular-nums">
                  {snapshot.wins}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#141418] border border-white/[0.08]">
                <div className="text-[10px] uppercase text-[#71717A]">Kills</div>
                <div className="font-mono text-2xl font-bold text-[#FAFAFA] mt-1 tabular-nums">
                  {snapshot.kills}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#141418] border border-white/[0.08]">
                <div className="text-[10px] uppercase text-[#71717A]">Deaths</div>
                <div className="font-mono text-2xl font-bold text-[#FB7185] mt-1 tabular-nums">
                  {snapshot.deaths}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => void sendCommand('inc_win', '', '+1 Win')}
                className="h-20 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 text-xs font-bold text-[#6EE7B7] active:scale-95 transition-all"
              >
                +1 Win
              </button>
              <button
                type="button"
                onClick={() => void sendCommand('inc_kill', '', '+1 Kill')}
                className="h-20 rounded-2xl bg-[#16161C] border border-white/[0.15] text-xs font-bold text-[#FAFAFA] active:scale-95 transition-all"
              >
                +1 Kill
              </button>
              <button
                type="button"
                onClick={() => void sendCommand('inc_death', '', '+1 Death')}
                className="h-20 rounded-2xl bg-[#E11D48]/15 border border-[#E11D48]/40 text-xs font-bold text-[#FDA4AF] active:scale-95 transition-all"
              >
                +1 Death
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Action Confirmation Toast */}
      {lastActionFeedback && (
        <div
          role="status"
          data-testid="remote-feedback-toast"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-[#FAFAFA] text-[#09090B] text-xs font-bold shadow-xl flex items-center gap-1.5 z-30"
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
          <span>{lastActionFeedback}</span>
        </div>
      )}
    </div>
  );
}
