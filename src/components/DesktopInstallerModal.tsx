import { useState } from 'react';
import {
  Check,
  Download,
  Laptop,
  Monitor,
  ShieldCheck,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  generateNativeExeBuilderScript,
  generateUnixDesktopInstaller,
  generateWindowsGuiInstaller,
  triggerFileDownload,
} from '../utils/desktopInstaller';
import { KexoLogoMark } from './KexoIcons';

interface DesktopInstallerModalProps {
  open: boolean;
  onClose: () => void;
  defaultVerticalMonitor: boolean;
  onNotice?: (message: string) => void;
}

export function DesktopInstallerModal({
  open,
  onClose,
  defaultVerticalMonitor,
  onNotice,
}: DesktopInstallerModalProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [verticalWindow, setVerticalWindow] = useState(defaultVerticalMonitor);
  const [desktopShortcut, setDesktopShortcut] = useState(true);
  const [startMenuPin, setStartMenuPin] = useState(true);
  const [autoLaunch, setAutoLaunch] = useState(true);
  const [downloadedName, setDownloadedName] = useState<string | null>(null);

  if (!open) return null;

  const appUrl =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://kexo.trgvc.club';

  const handleDownloadWindowsSetup = () => {
    const artifact = generateWindowsGuiInstaller({
      appUrl,
      verticalMonitorDefault: verticalWindow,
      createDesktopShortcut: desktopShortcut,
      createStartMenuShortcut: startMenuPin,
      autoLaunchAfterInstall: autoLaunch,
    });
    triggerFileDownload(artifact);
    setDownloadedName(artifact.filename);
    onNotice?.(`Downloaded ${artifact.filename} — double-click on Windows to launch Kexo Setup.`);
  };

  const handleDownloadExeBuilder = () => {
    const artifact = generateNativeExeBuilderScript(appUrl);
    triggerFileDownload(artifact);
    setDownloadedName(artifact.filename);
    onNotice?.(`Downloaded ${artifact.filename} for building a standalone NSIS setup.exe.`);
  };

  const handleDownloadUnix = (platform: 'macos' | 'linux') => {
    const artifact = generateUnixDesktopInstaller(platform, appUrl);
    triggerFileDownload(artifact);
    setDownloadedName(artifact.filename);
    onNotice?.(`Downloaded ${artifact.filename}.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Download Kexo Desktop Installer"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-xl rounded-2xl kexo-panel border border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-white/[0.06]">
          <div className="flex items-start gap-3.5">
            <KexoLogoMark className="w-10 h-10 shrink-0 mt-0.5" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E11D48]">
                TRGVC · Desktop Setup
              </p>
              <h2 className="font-display text-lg font-bold text-[#FAFAFA] mt-0.5">
                Install Kexo on Your PC
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-1">
                Modern obsidian installer for Windows 10 &amp; 11 with Start Menu, Desktop shortcut, and
                vertical monitor window sizing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close installer dialog"
            className="p-1.5 rounded-lg text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Primary: Direct Modern Windows Setup Download */}
          <div className="rounded-xl bg-[#0D0D10] border border-white/[0.08] p-4 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center shrink-0">
                  <Monitor className="w-5 h-5 text-[#FAFAFA]" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#FAFAFA]">
                    Windows 10 / 11 Modern GUI Setup
                  </h3>
                  <p className="text-xs text-[#71717A]">
                    Direct download · Launches native dark-mode Kexo Setup Wizard · No admin prompt
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] text-[#34D399] shrink-0">v2.0 x64</span>
            </div>

            {/* Installer Customization Checkboxes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs text-[#D4D4D8]">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={desktopShortcut}
                  onChange={(e) => setDesktopShortcut(e.target.checked)}
                  className="accent-[#FAFAFA] rounded"
                />
                <span>Desktop shortcut</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={startMenuPin}
                  onChange={(e) => setStartMenuPin(e.target.checked)}
                  className="accent-[#FAFAFA] rounded"
                />
                <span>Start Menu + Uninstaller</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={verticalWindow}
                  onChange={(e) => setVerticalWindow(e.target.checked)}
                  className="accent-[#FAFAFA] rounded"
                />
                <span>Vertical monitor window (1080×1920)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoLaunch}
                  onChange={(e) => setAutoLaunch(e.target.checked)}
                  className="accent-[#FAFAFA] rounded"
                />
                <span>Launch right after install</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleDownloadWindowsSetup}
                data-testid="download-win-setup-btn"
                className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#09090B] transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Kexo Windows Setup</span>
              </button>

              {isInstallable && !isInstalled && (
                <button
                  type="button"
                  onClick={() => {
                    void install();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>1-Click Browser Install</span>
                </button>
              )}

              {isInstalled && (
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 text-xs font-medium text-[#34D399]">
                  <Check className="w-3.5 h-3.5" />
                  <span>App Installed</span>
                </span>
              )}
            </div>

            {downloadedName && (
              <div
                role="status"
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#10B981]/10 border border-[#10B981]/25 text-xs text-[#A7F3D0]"
              >
                <ShieldCheck className="w-4 h-4 shrink-0 text-[#34D399]" />
                <span>
                  Saved <strong className="font-mono text-white">{downloadedName}</strong>. Double-click
                  it to open the Kexo Setup Wizard.
                </span>
              </div>
            )}
          </div>

          {/* Native Standalone .exe (Tauri NSIS) & macOS/Linux Row */}
          <div className="rounded-xl bg-[#111114] border border-white/[0.06] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-[#FAFAFA] flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#A1A1AA]" />
                  <span>Standalone Signed setup.exe Builder &amp; Other OS</span>
                </h3>
                <p className="text-[11px] text-[#71717A] mt-1 leading-relaxed">
                  Cloud web builds cannot compile signed Win32 PE binaries directly in the browser. Use
                  the Windows Setup above for instant native installation, or download the Tauri NSIS
                  script below to compile a standalone <span className="font-mono text-[#D4D4D8]">Kexo-setup.exe</span> locally.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadExeBuilder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>NSIS setup.exe Builder (.ps1)</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadUnix('macos')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] transition-colors"
              >
                <Laptop className="w-3.5 h-3.5" />
                <span>macOS Installer</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadUnix('linux')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] transition-colors"
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>Linux Installer (.sh)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
