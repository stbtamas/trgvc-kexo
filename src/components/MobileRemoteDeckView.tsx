import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Bell,
  Camera,
  Circle,
  Cloud,
  History,
  Mic,
  MicOff,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Shield,
  ShieldAlert,
  Square,
  Timer,
  Trophy,
  Wifi,
} from 'lucide-react';
import { db } from '../lib/firebase';
import {
  RemoteCommandType,
  RemoteDeckCommandMessage,
  RemoteDeckStateSnapshot,
} from '../utils/studioProFeatures';
import { formatTimecode } from '../utils/studioLogic';
import { formatCountdownTimer } from '../utils/studioV26Features';

interface MobileRemoteDeckViewProps {
  sessionId: string;
  targetUid: string | null;
  authUser: User | null;
  onExitRemote: () => void;
}

const DEFAULT_SNAPSHOT: RemoteDeckStateSnapshot = {
  isRecording: false,
  isPaused: false,
  micMuted: false,
  privacyShield: false,
  replayBufferActive: false,
  activeSceneId: 'scene-desktop',
  activeSceneName: 'Desktop + Webcam',
  recordDurationSec: 0,
  scenes: [
    { id: 'scene-desktop', name: 'Desktop + Webcam' },
    { id: 'scene-gameplay', name: 'Full-Screen Gameplay' },
    { id: 'scene-brb', name: 'Be Right Back' },
  ],
  soundPads: [
    { id: 'sfx-airhorn', label: 'Airhorn', accent: '#E11D48' },
    { id: 'sfx-applause', label: 'GG Cheer', accent: '#10B981' },
    { id: 'sfx-clutch', label: 'Clutch Drop', accent: '#F59E0B' },
    { id: 'sfx-whoosh', label: 'Whoosh', accent: '#3B82F6' },
  ],
  wins: 0,
  kills: 0,
  deaths: 0,
};

export function MobileRemoteDeckView({
  sessionId,
  targetUid,
  authUser,
  onExitRemote,
}: MobileRemoteDeckViewProps) {
  const [snapshot, setSnapshot] = useState<RemoteDeckStateSnapshot>(DEFAULT_SNAPSHOT);
  const [connectedMode, setConnectedMode] = useState<'cloud' | 'local' | 'standby'>('standby');
  const [lastFeedback, setLastFeedback] = useState<string>('Ready — tap any pad to control Kexo Studio');
  const channelRef = useRef<BroadcastChannel | null>(null);

  const canUseCloud = Boolean(authUser && targetUid && authUser.uid === targetUid);

  // Local BroadcastChannel sync (instant dual-window / same-origin fallback)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('kexo-remote-deck-v1');
    channelRef.current = ch;

    ch.onmessage = (event: MessageEvent) => {
      const data = event.data as
        | { type: 'state'; sessionId: string; snapshot: RemoteDeckStateSnapshot }
        | undefined;
      if (data && data.type === 'state' && data.sessionId === sessionId && data.snapshot) {
        setSnapshot(data.snapshot);
        setConnectedMode((prev) => (prev === 'cloud' ? 'cloud' : 'local'));
      }
    };

    ch.postMessage({ type: 'hello', sessionId });
    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, [sessionId]);

  // Firestore real-time sync when signed into the same Kexo owner account
  useEffect(() => {
    if (!canUseCloud || !targetUid) return;
    const ref = doc(db, 'users', targetUid, 'remoteDecks', sessionId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data() as {
          isRecording?: boolean;
          isPaused?: boolean;
          micMuted?: boolean;
          privacyShield?: boolean;
          activeSceneName?: string;
          wins?: number;
          kills?: number;
          deaths?: number;
        };
        setConnectedMode('cloud');
        setSnapshot((prev) => ({
          ...prev,
          isRecording: typeof d.isRecording === 'boolean' ? d.isRecording : prev.isRecording,
          isPaused: typeof d.isPaused === 'boolean' ? d.isPaused : prev.isPaused,
          micMuted: typeof d.micMuted === 'boolean' ? d.micMuted : prev.micMuted,
          privacyShield:
            typeof d.privacyShield === 'boolean' ? d.privacyShield : prev.privacyShield,
          activeSceneName: d.activeSceneName || prev.activeSceneName,
          wins: typeof d.wins === 'number' ? d.wins : prev.wins,
          kills: typeof d.kills === 'number' ? d.kills : prev.kills,
          deaths: typeof d.deaths === 'number' ? d.deaths : prev.deaths,
        }));
      },
      () => {
        // Keep local channel fallback working if Firestore rules or network block
      }
    );
    return () => unsub();
  }, [canUseCloud, sessionId, targetUid]);

  const sendCommand = useCallback(
    async (command: RemoteCommandType, arg = '', feedbackLabel?: string) => {
      const nonce = Date.now();
      const msg: RemoteDeckCommandMessage = {
        type: 'command',
        sessionId,
        command,
        arg,
        nonce,
      };
      channelRef.current?.postMessage(msg);
      setLastFeedback(feedbackLabel || `Sent ${command.replace(/_/g, ' ')}`);

      // Optimistic local feedback for responsive tactile feel
      setSnapshot((prev) => {
        if (command === 'toggle_record') return { ...prev, isRecording: !prev.isRecording, isPaused: false };
        if (command === 'toggle_pause') return { ...prev, isPaused: !prev.isPaused };
        if (command === 'toggle_mic_mute') return { ...prev, micMuted: !prev.micMuted };
        if (command === 'toggle_privacy') return { ...prev, privacyShield: !prev.privacyShield };
        if (command === 'inc_win') return { ...prev, wins: prev.wins + 1 };
        if (command === 'inc_kill') return { ...prev, kills: prev.kills + 1 };
        if (command === 'inc_death') return { ...prev, deaths: prev.deaths + 1 };
        if (command === 'switch_scene') {
          const found = prev.scenes.find((s) => s.id === arg);
          return found ? { ...prev, activeSceneId: found.id, activeSceneName: found.name } : prev;
        }
        return prev;
      });

      if (canUseCloud && targetUid) {
        try {
          const ref = doc(db, 'users', targetUid, 'remoteDecks', sessionId);
          await setDoc(
            ref,
            {
              ownerUid: targetUid,
              sessionId,
              lastCommand: command,
              lastCommandArg: arg.slice(0, 64),
              commandNonce: nonce,
              isRecording: snapshot.isRecording,
              isPaused: snapshot.isPaused,
              micMuted: snapshot.micMuted,
              privacyShield: snapshot.privacyShield,
              activeSceneName: snapshot.activeSceneName.slice(0, 64),
              wins: snapshot.wins,
              kills: snapshot.kills,
              deaths: snapshot.deaths,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch {
          // Local BroadcastChannel already delivered
        }
      }
    },
    [canUseCloud, sessionId, snapshot, targetUid]
  );

  return (
    <div
      data-testid="mobile-remote-deck"
      className="min-h-screen w-full overflow-x-hidden bg-[#09090B] text-[#FAFAFA] flex flex-col"
    >
      {/* Top Compact Status Bar */}
      <header className="sticky top-0 z-20 bg-[#111116]/95 border-b border-white/[0.08] px-3.5 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onExitRemote}
            data-testid="exit-mobile-remote-btn"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#18181D] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] hover:bg-[#222229] shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Studio</span>
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-sm font-bold tracking-tight truncate">
              Kexo Remote Deck
            </h1>
            <p className="font-mono text-[10px] text-[#A1A1AA] truncate">
              {snapshot.activeSceneName} · {sessionId}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {snapshot.isRecording && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E11D48]/20 border border-[#E11D48]/40 font-mono text-[11px] font-semibold text-[#FDA4AF]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FB7185] animate-pulse" />
              {formatTimecode(snapshot.recordDurationSec)}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border font-mono text-[10px] ${
              connectedMode === 'cloud'
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                : connectedMode === 'local'
                  ? 'bg-sky-500/12 border-sky-500/35 text-sky-300'
                  : 'bg-[#18181D] border-white/[0.08] text-[#A1A1AA]'
            }`}
          >
            {connectedMode === 'cloud' ? (
              <Cloud className="w-3 h-3" />
            ) : (
              <Wifi className="w-3 h-3" />
            )}
            <span>{connectedMode === 'cloud' ? 'Cloud' : connectedMode === 'local' ? 'Linked' : 'Ready'}</span>
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg mx-auto px-3.5 py-4 space-y-4">
        {/* Live Feedback Strip */}
        <div
          role="status"
          data-testid="remote-feedback-banner"
          className="px-3 py-2 rounded-xl bg-[#111116] border border-white/[0.08] text-xs text-[#D4D4D8] truncate"
        >
          {lastFeedback}
        </div>

        {/* Core Broadcast Pads (2x3 Tactile Grid) */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
            Transport &amp; Safety
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="remote-pad-record"
              onClick={() =>
                sendCommand(
                  'toggle_record',
                  '',
                  snapshot.isRecording ? 'Stopped recording' : 'Started recording'
                )
              }
              className={`h-20 rounded-2xl border flex flex-col items-center justify-center gap-1.5 font-display text-sm font-semibold active:scale-[0.98] transition-all ${
                snapshot.isRecording
                  ? 'bg-[#E11D48] border-[#FB7185] text-white shadow-lg shadow-[#E11D48]/25'
                  : 'bg-[#16161B] border-white/[0.1] text-[#FAFAFA] hover:bg-[#1E1E26]'
              }`}
            >
              {snapshot.isRecording ? (
                <Square className="w-5 h-5 fill-current" />
              ) : (
                <Circle className="w-5 h-5 fill-[#E11D48] text-[#E11D48]" />
              )}
              <span>{snapshot.isRecording ? 'Stop Rec' : 'Start Rec'}</span>
            </button>

            <button
              type="button"
              data-testid="remote-pad-pause"
              onClick={() =>
                sendCommand(
                  'toggle_pause',
                  '',
                  snapshot.isPaused ? 'Resumed recording' : 'Paused recording'
                )
              }
              className={`h-20 rounded-2xl border flex flex-col items-center justify-center gap-1.5 font-display text-sm font-semibold active:scale-[0.98] transition-all ${
                snapshot.isPaused
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-[#16161B] border-white/[0.1] text-[#FAFAFA] hover:bg-[#1E1E26]'
              }`}
            >
              {snapshot.isPaused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
              <span>{snapshot.isPaused ? 'Resume' : 'Pause Rec'}</span>
            </button>

            <button
              type="button"
              data-testid="remote-pad-replay"
              onClick={() => sendCommand('instant_replay', '', 'Triggered Instant Replay')}
              className="h-20 rounded-2xl bg-[#16161B] hover:bg-[#1E1E26] border border-white/[0.1] flex flex-col items-center justify-center gap-1.5 font-display text-sm font-semibold text-[#FAFAFA] active:scale-[0.98] transition-all"
            >
              <History className="w-5 h-5 text-[#38BDF8]" />
              <span>Instant Replay</span>
            </button>

            <button
              type="button"
              data-testid="remote-pad-mic"
              onClick={() =>
                sendCommand(
                  'toggle_mic_mute',
                  '',
                  snapshot.micMuted ? 'Unmuted Microphone' : 'Muted Microphone'
                )
              }
              className={`h-20 rounded-2xl border flex flex-col items-center justify-center gap-1.5 font-display text-sm font-semibold active:scale-[0.98] transition-all ${
                snapshot.micMuted
                  ? 'bg-[#E11D48]/20 border-[#E11D48]/50 text-[#FDA4AF]'
                  : 'bg-[#16161B] border-white/[0.1] text-[#FAFAFA] hover:bg-[#1E1E26]'
              }`}
            >
              {snapshot.micMuted ? (
                <MicOff className="w-5 h-5 text-[#FB7185]" />
              ) : (
                <Mic className="w-5 h-5 text-[#34D399]" />
              )}
              <span>{snapshot.micMuted ? 'Mic Muted' : 'Mic Live'}</span>
            </button>

            <button
              type="button"
              data-testid="remote-pad-privacy"
              onClick={() =>
                sendCommand(
                  'toggle_privacy',
                  '',
                  snapshot.privacyShield ? 'Privacy Shield OFF' : 'Privacy Shield ON'
                )
              }
              className={`h-20 rounded-2xl border flex flex-col items-center justify-center gap-1.5 font-display text-sm font-semibold active:scale-[0.98] transition-all ${
                snapshot.privacyShield
                  ? 'bg-[#E11D48]/20 border-[#E11D48]/50 text-[#FDA4AF]'
                  : 'bg-[#16161B] border-white/[0.1] text-[#FAFAFA] hover:bg-[#1E1E26]'
              }`}
            >
              {snapshot.privacyShield ? (
                <ShieldAlert className="w-5 h-5 text-[#FB7185]" />
              ) : (
                <Shield className="w-5 h-5 text-[#A1A1AA]" />
              )}
              <span>{snapshot.privacyShield ? 'Shield Active' : 'Privacy Shield'}</span>
            </button>

            <button
              type="button"
              data-testid="remote-pad-screenshot"
              onClick={() => sendCommand('screenshot', '', 'Captured PNG Screenshot')}
              className="h-20 rounded-2xl bg-[#16161B] hover:bg-[#1E1E26] border border-white/[0.1] flex flex-col items-center justify-center gap-1.5 font-display text-sm font-semibold text-[#FAFAFA] active:scale-[0.98] transition-all"
            >
              <Camera className="w-5 h-5 text-[#FBBF24]" />
              <span>Screenshot</span>
            </button>
          </div>
        </section>

        {/* Scene Switcher */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
            Scenes
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {snapshot.scenes.slice(0, 6).map((sc) => {
              const active = sc.id === snapshot.activeSceneId;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => sendCommand('switch_scene', sc.id, `Switched to ${sc.name}`)}
                  className={`px-3 py-3 rounded-xl border text-left text-xs font-semibold truncate active:scale-[0.98] transition-all ${
                    active
                      ? 'bg-[#FAFAFA] text-[#09090B] border-white'
                      : 'bg-[#16161B] text-[#E4E4E7] border-white/[0.09] hover:bg-[#1F1F27]'
                  }`}
                >
                  {sc.name}
                </button>
              );
            })}
          </div>
        </section>

        {/* Soundboard & Quick Alert */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
              Soundboard &amp; Alerts
            </h2>
            <button
              type="button"
              onClick={() => sendCommand('trigger_alert', 'follow', 'Triggered Follower Alert')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E11D48]/15 border border-[#E11D48]/35 text-[11px] font-semibold text-[#FDA4AF]"
            >
              <Bell className="w-3 h-3" />
              <span>Pop Alert</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {snapshot.soundPads.slice(0, 6).map((pad) => (
              <button
                key={pad.id}
                type="button"
                onClick={() => sendCommand('play_sfx', pad.id, `Played ${pad.label}`)}
                className="flex items-center gap-2 px-3 py-3 rounded-xl bg-[#16161B] hover:bg-[#222229] border border-white/[0.09] text-xs font-semibold text-[#FAFAFA] active:scale-[0.98] transition-all"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: pad.accent }}
                />
                <Music2 className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />
                <span className="truncate">{pad.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Countdown Timer Remote Controls */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Timer className="w-3.5 h-3.5 text-[#38BDF8]" />
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                Countdown Timer
              </h2>
            </div>
            <span className="font-mono text-xs font-bold text-[#FAFAFA]">
              {formatCountdownTimer(snapshot.timerRemainingSec ?? 300)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="remote-toggle-timer"
              onClick={() =>
                sendCommand(
                  'toggle_timer',
                  '',
                  snapshot.timerRunning ? 'Paused Countdown Timer' : 'Started Countdown Timer'
                )
              }
              className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-semibold active:scale-[0.98] ${
                snapshot.timerRunning
                  ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                  : 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#7DD3FC]'
              }`}
            >
              {snapshot.timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{snapshot.timerRunning ? 'Pause Timer' : 'Start Timer'}</span>
            </button>
            <button
              type="button"
              data-testid="remote-reset-timer"
              onClick={() => sendCommand('reset_timer', '', 'Reset Countdown Timer')}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#16161B] border border-white/[0.1] text-xs font-semibold text-[#E4E4E7] active:scale-[0.98]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Timer</span>
            </button>
          </div>
        </section>

        {/* Win / Kill / Death Counter Pads */}
        <section className="space-y-2 pb-4">
          <div className="flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-[#34D399]" />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
              On-Stream K/D Counter
            </h2>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              data-testid="remote-inc-win"
              onClick={() => sendCommand('inc_win', '', 'Added +1 Win')}
              className="py-3 rounded-xl bg-[#10B981]/15 border border-[#10B981]/35 text-center active:scale-[0.98]"
            >
              <div className="font-mono text-base font-bold text-[#34D399]">{snapshot.wins}</div>
              <div className="text-[11px] font-semibold text-[#D4D4D8]">+1 Win</div>
            </button>
            <button
              type="button"
              data-testid="remote-inc-kill"
              onClick={() => sendCommand('inc_kill', '', 'Added +1 Kill')}
              className="py-3 rounded-xl bg-[#16161B] border border-white/[0.1] text-center active:scale-[0.98]"
            >
              <div className="font-mono text-base font-bold text-[#FAFAFA]">{snapshot.kills}</div>
              <div className="text-[11px] font-semibold text-[#D4D4D8]">+1 Kill</div>
            </button>
            <button
              type="button"
              data-testid="remote-inc-death"
              onClick={() => sendCommand('inc_death', '', 'Added +1 Death')}
              className="py-3 rounded-xl bg-[#16161B] border border-white/[0.1] text-center active:scale-[0.98]"
            >
              <div className="font-mono text-base font-bold text-[#FB7185]">{snapshot.deaths}</div>
              <div className="text-[11px] font-semibold text-[#D4D4D8]">+1 Death</div>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
