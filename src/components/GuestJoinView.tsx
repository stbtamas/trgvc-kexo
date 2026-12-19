import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Users,
  Video,
} from 'lucide-react';

interface GuestJoinViewProps {
  roomId: string;
  onExitGuest: () => void;
}

interface GuestSignalMsg {
  seq: number;
  from: 'host' | 'guest';
  type: 'offer' | 'answer' | 'ice' | 'leave';
  payload: unknown;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export function GuestJoinView({ roomId, onExitGuest }: GuestJoinViewProps) {
  const [displayName, setDisplayName] = useState('Duo Teammate');
  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [status, setStatus] = useState<'preview' | 'connecting' | 'live' | 'error'>('preview');
  const [statusNote, setStatusNote] = useState(
    'Preview your camera and mic, then tap Join Co-Stream to send your live feed to the host.'
  );

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const lastSeqRef = useRef<number>(0);

  const stopEverything = useCallback(async () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    try {
      await fetch('/api/guest/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, from: 'guest', type: 'leave', payload: {} }),
      });
    } catch {
      // ignore
    }
  }, [roomId]);

  // Start local camera/mic preview immediately (gracefully handles headless/no-camera browsers)
  useEffect(() => {
    let cancelled = false;
    async function initPreview() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStatusNote('Camera/mic capture requires HTTPS or localhost permission.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio: true,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = stream;
          previewVideoRef.current.play().catch(() => {});
        }
      } catch {
        if (!cancelled) {
          setStatusNote(
            'Camera or microphone permission unavailable — you can still test joining or grant browser access.'
          );
        }
      }
    }
    initPreview();

    return () => {
      cancelled = true;
      stopEverything();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
    };
  }, [stopEverything]);

  const toggleCamera = () => {
    const next = !camEnabled;
    setCamEnabled(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const toggleMic = () => {
    const next = !micEnabled;
    setMicEnabled(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const postSignal = useCallback(
    async (type: 'offer' | 'answer' | 'ice' | 'leave', payload: unknown) => {
      await fetch('/api/guest/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, from: 'guest', type, payload }),
      });
    },
    [roomId]
  );

  const handleJoin = async () => {
    setStatus('connecting');
    setStatusNote('Negotiating WebRTC peer connection with Kexo Studio host...');

    try {
      // Ensure we have at least a synthetic video canvas stream if no hardware webcam exists
      let stream = localStreamRef.current;
      if (!stream) {
        const fallbackCanvas = document.createElement('canvas');
        fallbackCanvas.width = 640;
        fallbackCanvas.height = 360;
        const fctx = fallbackCanvas.getContext('2d');
        if (fctx) {
          fctx.fillStyle = '#18181D';
          fctx.fillRect(0, 0, 640, 360);
          fctx.fillStyle = '#FAFAFA';
          fctx.font = '700 28px sans-serif';
          fctx.textAlign = 'center';
          fctx.fillText(displayName || 'Guest Cam', 320, 188);
        }
        stream = fallbackCanvas.captureStream(15);
        localStreamRef.current = stream;
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream!);
      });

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          postSignal('ice', ev.candidate.toJSON()).catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setStatus('live');
          setStatusNote('Connected live! Your video & voice are streaming into Kexo Studio.');
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
          setStatus('preview');
          setStatusNote('Connection ended. Tap Join Co-Stream to reconnect.');
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await postSignal('offer', {
        sdp: offer,
        guestName: displayName.trim() || 'Duo Teammate',
      });

      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('kexo-guest-cam-v1');
        bc.postMessage({ type: 'guest-joining', roomId, guestName: displayName.trim() || 'Duo Teammate' });
        bc.close();
      }

      // Poll host answer & ICE candidates
      pollTimerRef.current = window.setInterval(async () => {
        try {
          const resp = await fetch(
            `/api/guest/signal?roomId=${encodeURIComponent(roomId)}&for=guest&since=${lastSeqRef.current}`
          );
          if (!resp.ok) return;
          const data = (await resp.json()) as { messages?: GuestSignalMsg[] };
          const msgs = data.messages || [];
          for (const msg of msgs) {
            lastSeqRef.current = Math.max(lastSeqRef.current, msg.seq);
            if (!pcRef.current) continue;
            if (msg.type === 'answer' && msg.payload) {
              await pcRef.current.setRemoteDescription(
                new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit)
              );
              setStatus('live');
              setStatusNote('Connected live! Your feed is composited on the Host Studio canvas.');
            } else if (msg.type === 'ice' && msg.payload) {
              await pcRef.current
                .addIceCandidate(new RTCIceCandidate(msg.payload as RTCIceCandidateInit))
                .catch(() => {});
            } else if (msg.type === 'leave') {
              await stopEverything();
              setStatus('preview');
              setStatusNote('Host disconnected the co-stream session.');
            }
          }
        } catch {
          // keep polling quietly
        }
      }, 650);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect WebRTC peer.';
      setStatus('error');
      setStatusNote(msg);
    }
  };

  const handleLeave = async () => {
    await stopEverything();
    setStatus('preview');
    setStatusNote('You left the co-stream. Tap Join Co-Stream anytime to rejoin.');
  };

  return (
    <div
      data-testid="guest-join-view"
      className="min-h-screen w-full overflow-x-hidden bg-[#09090B] text-[#FAFAFA] flex flex-col"
    >
      <header className="sticky top-0 z-20 bg-[#111116]/95 border-b border-white/[0.08] px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onExitGuest}
            data-testid="exit-guest-view-btn"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#18181D] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] hover:bg-[#222229] shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Studio</span>
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-sm font-bold tracking-tight truncate">
              Kexo Co-Stream Guest Cam
            </h1>
            <p className="font-mono text-[10px] text-[#A1A1AA] truncate">Room · {roomId}</p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono text-[10px] shrink-0 ${
            status === 'live'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : status === 'connecting'
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-[#18181D] border-white/[0.08] text-[#A1A1AA]'
          }`}
        >
          <Radio className={`w-3 h-3 ${status === 'live' ? 'animate-pulse text-emerald-400' : ''}`} />
          <span>{status === 'live' ? 'LIVE ON AIR' : status === 'connecting' ? 'CONNECTING' : 'STANDBY'}</span>
        </span>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-4 py-5 space-y-4">
        {/* Camera Preview Frame */}
        <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-[#121217] border border-white/[0.1] shadow-2xl">
          <video
            ref={previewVideoRef}
            muted
            playsInline
            autoPlay
            className={`w-full h-full object-cover ${camEnabled ? 'opacity-100' : 'opacity-15'}`}
          />
          {!camEnabled && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[#A1A1AA]">
              <CameraOff className="w-8 h-8 text-[#71717A]" />
              <span className="text-xs font-medium">Camera Muted</span>
            </div>
          )}
          <div className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/75 border border-white/10 text-xs font-semibold text-[#FAFAFA]">
            <Users className="w-3.5 h-3.5 text-[#FB7185]" />
            <span>{displayName || 'Guest'}</span>
          </div>
        </div>

        {/* Status Note */}
        <div
          role="status"
          data-testid="guest-status-note"
          className="px-3.5 py-2.5 rounded-xl bg-[#111116] border border-white/[0.08] text-xs text-[#D4D4D8] leading-relaxed"
        >
          {statusNote}
        </div>

        {/* Display Name & Controls */}
        <div className="rounded-2xl bg-[#111116] border border-white/[0.08] p-4 space-y-3.5">
          <div>
            <label htmlFor="guest-name-input" className="block text-xs font-medium text-[#D4D4D8] mb-1.5">
              Your On-Screen Name
            </label>
            <input
              id="guest-name-input"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={32}
              placeholder="e.g. Alex (Duo)"
              className="w-full px-3 py-2 rounded-xl bg-[#09090B] border border-white/[0.1] text-sm text-[#FAFAFA] focus:outline-none focus:border-white/30"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={toggleCamera}
              data-testid="guest-toggle-cam-btn"
              className={`inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                camEnabled
                  ? 'bg-[#18181D] border-white/[0.1] text-[#FAFAFA]'
                  : 'bg-[#E11D48]/15 border-[#E11D48]/40 text-[#FDA4AF]'
              }`}
            >
              {camEnabled ? <Camera className="w-4 h-4 text-[#34D399]" /> : <CameraOff className="w-4 h-4" />}
              <span>{camEnabled ? 'Camera On' : 'Camera Off'}</span>
            </button>

            <button
              type="button"
              onClick={toggleMic}
              data-testid="guest-toggle-mic-btn"
              className={`inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                micEnabled
                  ? 'bg-[#18181D] border-white/[0.1] text-[#FAFAFA]'
                  : 'bg-[#E11D48]/15 border-[#E11D48]/40 text-[#FDA4AF]'
              }`}
            >
              {micEnabled ? <Mic className="w-4 h-4 text-[#34D399]" /> : <MicOff className="w-4 h-4" />}
              <span>{micEnabled ? 'Mic On' : 'Mic Muted'}</span>
            </button>
          </div>

          {status === 'live' || status === 'connecting' ? (
            <button
              type="button"
              onClick={handleLeave}
              data-testid="guest-leave-btn"
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-sm font-bold text-white transition-colors"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Leave Co-Stream</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleJoin}
              data-testid="guest-join-btn"
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#FAFAFA] hover:bg-white text-sm font-bold text-[#09090B] transition-colors"
            >
              <Video className="w-4 h-4" />
              <span>Join Co-Stream</span>
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
