import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import { selectPreferredRemoteOrigin } from '../utils/remoteRelay';
import { buildRemoteDeckUrl } from '../utils/studioProFeatures';

interface RemoteDeckModalProps {
  open: boolean;
  sessionId: string;
  userUid: string | null;
  cloudSynced: boolean;
  connectedPhones?: number;
  onRegenerateSession: () => void;
  onOpenInlinePreview: () => void;
  onClose: () => void;
}

export function RemoteDeckModal({
  open,
  sessionId,
  userUid,
  connectedPhones = 0,
  onRegenerateSession,
  onOpenInlinePreview,
  onClose,
}: RemoteDeckModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [customOrigin, setCustomOrigin] = useState<string>('');

  const browserOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://kexo.trgvc.club';

  // Fetch LAN IPv4 addresses when modal opens so local / Native Desktop QR codes point to PC's Wi-Fi IP
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch('/api/network-info', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; lanUrls?: string[] } | null) => {
        if (!cancelled && data?.ok && Array.isArray(data.lanUrls)) {
          setLanUrls(data.lanUrls);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  const effectiveOrigin =
    customOrigin.trim() || selectPreferredRemoteOrigin(browserOrigin, lanUrls);
  const remoteUrl = buildRemoteDeckUrl(effectiveOrigin, sessionId, userUid);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(remoteUrl, {
          width: 240,
          margin: 2,
          color: { dark: '#09090B', light: '#FAFAFA' },
        })
      )
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, remoteUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(remoteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const isLocalhostUrl = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(effectiveOrigin);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Phone Stream Deck Remote"
      data-testid="remote-deck-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl kexo-panel border border-white/[0.1] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.06] bg-[#0B0B0E]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#E11D48]/15 border border-[#E11D48]/30 flex items-center justify-center">
              <Smartphone className="w-4 h-4 text-[#FB7185]" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-[#FAFAFA]">
                Phone &amp; Tablet Stream Deck Remote
              </h2>
              <p className="text-[11px] text-[#A1A1AA]">
                Scan with your phone camera — works instantly with zero login required
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Phone Stream Deck dialog"
            className="p-1.5 rounded-lg text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="w-44 h-44 rounded-2xl bg-[#FAFAFA] p-2.5 flex items-center justify-center shrink-0 shadow-lg">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Scan to open Kexo Phone Stream Deck"
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-[11px] text-[#09090B] font-mono">Generating QR…</span>
              )}
            </div>

            <div className="flex-1 space-y-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Wifi
                  className={`w-3.5 h-3.5 shrink-0 ${
                    connectedPhones > 0 ? 'text-[#34D399]' : 'text-[#38BDF8]'
                  }`}
                />
                <span
                  data-testid="remote-modal-phone-count"
                  className={`font-semibold ${
                    connectedPhones > 0 ? 'text-[#34D399]' : 'text-[#FAFAFA]'
                  }`}
                >
                  {connectedPhones > 0
                    ? `${connectedPhones} Phone${connectedPhones > 1 ? 's' : ''} Connected Live`
                    : 'Live Relay Active · Waiting for Scan'}
                </span>
              </div>

              <p className="text-[#A1A1AA] leading-relaxed">
                Control Start/Stop/Pause Rec, Mic Mute, Privacy Shield, Scenes, Soundboard SFX, Countdown Timer, and K/D counters directly from your phone.
              </p>

              <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#A1A1AA]">
                <span>Session:</span>
                <span className="text-[#FAFAFA]">{sessionId}</span>
                <button
                  type="button"
                  onClick={onRegenerateSession}
                  title="Generate new session code"
                  className="p-1 rounded hover:bg-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Optional LAN IP selector when multiple interfaces exist or localhost fallback */}
          {(lanUrls.length > 0 || isLocalhostUrl) && (
            <div className="p-3 rounded-xl bg-[#0D0D10] border border-white/[0.07] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#D4D4D8]">
                  Phone Reachable Host Address
                </span>
                {lanUrls.length > 0 && (
                  <span className="font-mono text-[10px] text-[#34D399]">
                    Wi-Fi LAN Detected
                  </span>
                )}
              </div>
              {lanUrls.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {lanUrls.map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setCustomOrigin(u)}
                      className={`px-2 py-1 rounded-md font-mono text-[10px] border transition-colors ${
                        effectiveOrigin === u
                          ? 'bg-white/[0.12] border-white/30 text-[#FAFAFA]'
                          : 'bg-[#141418] border-white/[0.06] text-[#A1A1AA] hover:text-[#FAFAFA]'
                      }`}
                    >
                      {u.replace(/^https?:\/\//, '')}
                    </button>
                  ))}
                </div>
              )}
              {isLocalhostUrl && (
                <p className="text-[11px] text-[#FBBF24]">
                  Phones cannot reach <code>localhost</code>. Enter your PC&apos;s Wi-Fi IP (e.g. <code>http://192.168.1.25:3000</code>) below if needed:
                </p>
              )}
              <input
                type="text"
                value={customOrigin}
                onChange={(e) => setCustomOrigin(e.target.value)}
                placeholder={effectiveOrigin}
                aria-label="Custom phone host URL"
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#141418] border border-white/[0.08] font-mono text-[11px] text-[#FAFAFA] placeholder-[#71717A] focus:outline-none focus:border-white/30"
              />
            </div>
          )}

          {/* Direct Link + Copy */}
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#0D0D10] border border-white/[0.08]">
            <input
              type="text"
              readOnly
              value={remoteUrl}
              aria-label="Phone Stream Deck URL"
              data-testid="remote-deck-url-input"
              className="flex-1 bg-transparent font-mono text-[11px] text-[#D4D4D8] focus:outline-none truncate"
            />
            <button
              type="button"
              onClick={() => {
                void handleCopy();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1A1A20] hover:bg-[#24242C] text-[11px] font-medium text-[#FAFAFA] shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenInlinePreview}
              data-testid="open-inline-remote-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.09] text-xs font-medium text-[#FAFAFA]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Preview Touch Deck Here</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B]"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
