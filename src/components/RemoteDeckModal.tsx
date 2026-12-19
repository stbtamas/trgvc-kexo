import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Cloud,
  Copy,
  RefreshCw,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import { buildRemoteDeckUrl } from '../utils/studioProFeatures';

interface RemoteDeckModalProps {
  open: boolean;
  sessionId: string;
  userUid: string | null;
  cloudSynced: boolean;
  onRegenerateSession: () => void;
  onOpenInlinePreview: () => void;
  onClose: () => void;
}

export function RemoteDeckModal({
  open,
  sessionId,
  userUid,
  cloudSynced,
  onRegenerateSession,
  onOpenInlinePreview,
  onClose,
}: RemoteDeckModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://kexo.trgvc.club';
  const remoteUrl = buildRemoteDeckUrl(origin, sessionId, userUid);

  useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(remoteUrl, {
      width: 224,
      margin: 2,
      color: {
        dark: '#09090B',
        light: '#FAFAFA',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose, open, remoteUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(remoteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="remote-deck-modal-title"
      data-testid="remote-deck-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-[#111116] border border-white/[0.12] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E11D48]/15 border border-[#E11D48]/30 flex items-center justify-center text-[#FB7185]">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="remote-deck-modal-title"
                className="font-display text-sm font-semibold text-[#FAFAFA]"
              >
                Phone &amp; Tablet Stream Deck
              </h2>
              <p className="text-[11px] text-[#A1A1AA]">
                Scan on your phone to trigger scenes, SFX, recording &amp; K/D
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Phone Stream Deck modal"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-[#09090B] border border-white/[0.08] p-5">
            <div className="w-48 h-48 rounded-xl bg-[#FAFAFA] p-2.5 flex items-center justify-center shadow-lg">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Scan QR code to open Kexo Phone Stream Deck"
                  data-testid="remote-deck-qr-image"
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-xs font-mono text-[#09090B]">Generating QR...</span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#16161B] border border-white/[0.08] text-[#D4D4D8] font-mono">
                <Wifi className="w-3 h-3 text-[#34D399]" />
                <span>Session {sessionId}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono ${
                  cloudSynced
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                    : 'bg-amber-500/12 border-amber-500/30 text-amber-200'
                }`}
              >
                <Cloud className="w-3 h-3" />
                <span>{cloudSynced ? 'Cloud + Local Sync' : 'Local Browser Sync'}</span>
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#A1A1AA]">
              Direct Remote Deck Link
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                value={remoteUrl}
                aria-label="Remote deck URL"
                data-testid="remote-deck-url-input"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#09090B] border border-white/[0.1] font-mono text-[11px] text-[#E4E4E7] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopy}
                data-testid="remote-deck-copy-btn"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <p className="text-[11px] text-[#71717A] leading-relaxed">
              {userUid
                ? 'Signed in: scanning on your phone signed into the same Kexo account syncs instantly across devices over Cloud Firestore.'
                : 'Sign in on Friends/Account for cross-device phone sync, or open the link in a second window on this PC for instant local sync.'}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onRegenerateSession}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#16161B] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#D4D4D8] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>New Session Code</span>
            </button>
            <button
              type="button"
              onClick={onOpenInlinePreview}
              data-testid="open-remote-preview-here-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Open Mobile Deck</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
