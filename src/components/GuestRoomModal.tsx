import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  Plus,
  Radio,
  RefreshCw,
  Users,
  Video,
  X,
} from 'lucide-react';
import { buildGuestInviteUrl } from '../utils/studioV26Features';

interface GuestRoomModalProps {
  open: boolean;
  roomId: string;
  guestConnected: boolean;
  guestLabel: string;
  hasGuestLayerInScene: boolean;
  onClose: () => void;
  onRegenerateRoom: () => void;
  onAddGuestLayer: () => void;
  onDisconnectGuest: () => void;
  onOpenGuestPreview: (url: string) => void;
}

export function GuestRoomModal({
  open,
  roomId,
  guestConnected,
  guestLabel,
  hasGuestLayerInScene,
  onClose,
  onRegenerateRoom,
  onAddGuestLayer,
  onDisconnectGuest,
  onOpenGuestPreview,
}: GuestRoomModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://kexo.trgvc.club';
  const inviteUrl = buildGuestInviteUrl(origin, roomId);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    QRCode.toDataURL(inviteUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#09090B', light: '#FAFAFA' },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, inviteUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-room-modal-title"
      data-testid="guest-room-modal"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#111116] border border-white/[0.1] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E11D48]/15 border border-[#E11D48]/35 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-[#FB7185]" />
            </div>
            <div className="min-w-0">
              <h2
                id="guest-room-modal-title"
                className="font-display text-sm font-bold text-[#FAFAFA] truncate"
              >
                Live Co-Stream Guest Cam
              </h2>
              <p className="text-[11px] text-[#A1A1AA] truncate">
                Built-in VDO.Ninja-style WebRTC camera &amp; voice feed · Zero guest account needed
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close co-stream guest dialog"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Status Banner */}
          <div
            className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-xs ${
              guestConnected
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-[#16161C] border-white/[0.08] text-[#D4D4D8]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Radio
                className={`w-3.5 h-3.5 shrink-0 ${
                  guestConnected ? 'text-emerald-400 animate-pulse' : 'text-[#71717A]'
                }`}
              />
              <span className="truncate font-medium">
                {guestConnected
                  ? `Connected live: ${guestLabel || 'Co-Stream Guest'}`
                  : `Room ${roomId} listening for teammate WebRTC feed`}
              </span>
            </div>
            {guestConnected && (
              <button
                type="button"
                onClick={onDisconnectGuest}
                className="px-2 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-semibold text-[#FAFAFA] shrink-0"
              >
                Disconnect
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-4 items-center">
            <div className="flex flex-col items-center justify-center rounded-xl bg-[#FAFAFA] p-2.5 border border-white/20 mx-auto">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Scan to join Kexo Co-Stream Guest Cam"
                  className="w-40 h-40 object-contain"
                />
              ) : (
                <div className="w-40 h-40 flex items-center justify-center text-xs text-[#09090B]">
                  Generating QR...
                </div>
              )}
              <span className="mt-1 font-mono text-[10px] font-semibold text-[#09090B]">
                Scan on phone or laptop
              </span>
            </div>

            <div className="space-y-3 min-w-0">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-semibold text-[#D4D4D8]">
                    Private Guest Invite Link
                  </span>
                  <button
                    type="button"
                    onClick={onRegenerateRoom}
                    className="inline-flex items-center gap-1 text-[11px] text-[#A1A1AA] hover:text-[#FAFAFA]"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>New Room</span>
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={inviteUrl}
                    data-testid="guest-invite-url-input"
                    aria-label="Co-stream guest invite URL"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.1] font-mono text-[11px] text-[#E4E4E7] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    data-testid="copy-guest-invite-btn"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.12] text-xs font-semibold text-[#FAFAFA] shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
                Send this link to any friend or open it on a second phone/laptop. Their live camera
                and voice stream straight onto your canvas as a draggable layer with Circle, Hex, or
                Neon Ring frames.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!hasGuestLayerInScene ? (
                  <button
                    type="button"
                    onClick={onAddGuestLayer}
                    data-testid="add-guest-layer-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-xs font-semibold text-white transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Guest Layer to Scene</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300">
                    <Video className="w-3.5 h-3.5" />
                    <span>Guest Layer Ready in Scene</span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => onOpenGuestPreview(inviteUrl)}
                  data-testid="open-guest-preview-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#E4E4E7] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Guest View</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
