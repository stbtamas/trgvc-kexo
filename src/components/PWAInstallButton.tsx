import { Check, Download, Laptop, Share2, X } from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  showFallbackAction?: boolean;
}

export function PWAInstallButton({
  compact = false,
  showFallbackAction = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (!showFallbackAction) return null;
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#16A34A]/15 border border-[#16A34A]/30 text-[#4ADE80] whitespace-nowrap shrink-0">
        <Check className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Installed as Standalone App</span>
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className={`inline-flex items-center gap-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap shrink-0 ${
          compact
            ? 'px-3 py-1.5 text-xs bg-[#FAFAFA] hover:bg-white text-[#09090B]'
            : 'px-4 py-2 text-xs bg-[#FAFAFA] hover:bg-white text-[#09090B]'
        }`}
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{compact ? 'Install Kexo' : 'Install Standalone Desktop App'}</span>
      </button>
    );
  }

  if (isIOS || showFallbackAction) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#FAFAFA] hover:bg-white text-[#09090B] transition-colors whitespace-nowrap shrink-0"
        >
          {isIOS ? (
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Laptop className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{isIOS ? 'Install on iOS' : 'Install Desktop App (PWA)'}</span>
        </button>

        {showGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Kexo"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          >
            <div className="w-full max-w-md rounded-2xl kexo-panel p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#FAFAFA]">
                  Install Kexo on This Device
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="p-1.5 rounded-lg text-[#71717A] hover:text-white hover:bg-white/[0.06]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {isIOS ? (
                <ol className="text-sm text-[#D4D4D8] space-y-2 list-decimal list-inside">
                  <li>
                    Tap the <strong className="text-white">Share</strong> button in Safari.
                  </li>
                  <li>
                    Scroll down and select <strong className="text-white">Add to Home Screen</strong>.
                  </li>
                  <li>Launch Kexo full-screen without browser chrome.</li>
                </ol>
              ) : (
                <ol className="text-sm text-[#D4D4D8] space-y-2 list-decimal list-inside">
                  <li>
                    Open Kexo in Chrome, Edge, or Brave on Windows, macOS, or Linux.
                  </li>
                  <li>
                    Click the <strong className="text-white">Install App</strong> icon in the address bar (or browser menu → <em>Install page as app</em>).
                  </li>
                  <li>
                    Kexo installs as an offline-ready standalone window with its own taskbar or dock icon.
                  </li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 px-3.5 py-2 rounded-xl bg-[#18181B] border border-amber-500/40 text-xs font-medium text-amber-300 shadow-2xl"
    >
      Offline Mode — Local recording and presets remain active.
    </div>
  );
}
