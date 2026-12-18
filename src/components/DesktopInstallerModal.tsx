import { useState } from 'react';
import {
  Check,
  Download,
  FileCode2,
  Laptop,
  Loader2,
  ShieldCheck,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  formatBytesCompact,
  generateNativeExeBuilderScript,
  generateUnixDesktopInstaller,
  generateWindowsGuiInstaller,
  generateWindowsSetupExe,
  KEXO_APP_VERSION,
  KEXO_SETUP_EXE_FILENAME,
  triggerBinaryDownload,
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
  const [isDownloadingExe, setIsDownloadingExe] = useState(false);
  const [downloadedInfo, setDownloadedInfo] = useState<{
    filename: string;
    sizeLabel: string;
  } | null>(null);

  if (!open) return null;

  const appUrl =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://kexo.trgvc.club';

  const buildExeDownloadUrl = () => {
    const params = new URLSearchParams({
      vertical: verticalWindow ? '1' : '0',
      desktop: desktopShortcut ? '1' : '0',
      startMenu: startMenuPin ? '1' : '0',
      launch: autoLaunch ? '1' : '0',
      url: appUrl,
    });
    return `/api/download/${KEXO_SETUP_EXE_FILENAME}?${params.toString()}`;
  };

  const handleDownloadSetupExe = async () => {
    if (isDownloadingExe) return;
    setIsDownloadingExe(true);
    try {
      let bytes: Uint8Array | null = null;
      try {
        const res = await fetch(buildExeDownloadUrl(), { cache: 'no-store' });
        if (res.ok) {
          const buf = new Uint8Array(await res.arrayBuffer());
          // Verify genuine MZ DOS/PE32+ header
          if (buf.length >= 1024 && buf[0] === 0x4d && buf[1] === 0x5a) {
            bytes = buf;
          }
        }
      } catch {
        // Fallback to local client-side PE32+ builder below
      }

      if (!bytes) {
        let iconPngBytes: Uint8Array | null = null;
        try {
          const iconRes = await fetch('/pwa-192x192.png');
          if (iconRes.ok) {
            iconPngBytes = new Uint8Array(await iconRes.arrayBuffer());
          }
        } catch {
          iconPngBytes = null;
        }
        const artifact = generateWindowsSetupExe({
          appUrl,
          verticalMonitorDefault: verticalWindow,
          createDesktopShortcut: desktopShortcut,
          createStartMenuShortcut: startMenuPin,
          autoLaunchAfterInstall: autoLaunch,
          version: KEXO_APP_VERSION,
          iconPngBytes,
        });
        bytes = artifact.bytes;
      }

      triggerBinaryDownload({
        filename: KEXO_SETUP_EXE_FILENAME,
        mimeType: 'application/vnd.microsoft.portable-executable',
        bytes,
        sizeBytes: bytes.length,
        version: KEXO_APP_VERSION,
      });

      const sizeLabel = formatBytesCompact(bytes.length);
      setDownloadedInfo({ filename: KEXO_SETUP_EXE_FILENAME, sizeLabel });
      onNotice?.(
        `Downloaded ${KEXO_SETUP_EXE_FILENAME} (${sizeLabel}) — double-click to launch Kexo Setup v${KEXO_APP_VERSION}.`
      );
    } finally {
      setIsDownloadingExe(false);
    }
  };

  const handleDownloadCmdFallback = () => {
    const artifact = generateWindowsGuiInstaller({
      appUrl,
      verticalMonitorDefault: verticalWindow,
      createDesktopShortcut: desktopShortcut,
      createStartMenuShortcut: startMenuPin,
      autoLaunchAfterInstall: autoLaunch,
    });
    triggerFileDownload(artifact);
    setDownloadedInfo({
      filename: artifact.filename,
      sizeLabel: formatBytesCompact(artifact.sizeBytes),
    });
    onNotice?.(`Downloaded ${artifact.filename}.`);
  };

  const handleDownloadExeBuilder = () => {
    const artifact = generateNativeExeBuilderScript(appUrl);
    triggerFileDownload(artifact);
    setDownloadedInfo({
      filename: artifact.filename,
      sizeLabel: formatBytesCompact(artifact.sizeBytes),
    });
    onNotice?.(`Downloaded ${artifact.filename} for local Tauri NSIS builds.`);
  };

  const handleDownloadUnix = (platform: 'macos' | 'linux') => {
    const artifact = generateUnixDesktopInstaller(platform, appUrl);
    triggerFileDownload(artifact);
    setDownloadedInfo({
      filename: artifact.filename,
      sizeLabel: formatBytesCompact(artifact.sizeBytes),
    });
    onNotice?.(`Downloaded ${artifact.filename}.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Download ${KEXO_SETUP_EXE_FILENAME}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="w-full max-w-xl rounded-2xl kexo-panel border border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-white/[0.06] bg-[#0B0B0E]">
          <div className="flex items-start gap-3.5">
            <KexoLogoMark className="w-10 h-10 shrink-0 mt-0.5" />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E11D48]">
                  TRGVC · Official Installer
                </span>
                <span className="font-mono text-[10px] text-[#34D399] px-1.5 py-0.5 rounded bg-[#10B981]/10 border border-[#10B981]/25">
                  v{KEXO_APP_VERSION} · x64
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-[#FAFAFA] mt-1">
                Download Kexo Setup for Windows
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Single-file setup.exe with Kexo Windows Game Companion (auto game detection, click-through In-Game HUD, global F9/F10 hotkeys &amp; sharing-bar hider).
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
          {/* Primary Single-File .exe Card */}
          <div className="rounded-xl bg-[#0D0D10] border border-white/[0.09] overflow-hidden">
            {/* Subtle Native Windows Wizard Preview Bar */}
            <div className="px-4 py-3 bg-[#121217] border-b border-white/[0.06] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <KexoLogoMark className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-[#FAFAFA] truncate">
                    {KEXO_SETUP_EXE_FILENAME}
                  </p>
                  <p className="text-[11px] text-[#71717A] truncate">
                    Windows 10 / 11 (64-bit GUI) · Zero console flash · No admin UAC
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] text-[#A1A1AA] shrink-0">
                Single .exe
              </span>
            </div>

            <div className="p-4 space-y-4">
              {/* Install Path Summary */}
              <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-[#09090B] border border-white/[0.06]">
                <div className="min-w-0">
                  <span className="block text-[10px] uppercase tracking-wider text-[#71717A]">
                    Install Path
                  </span>
                  <span className="font-mono text-xs text-[#E4E4E7] truncate block mt-0.5">
                    %LOCALAPPDATA%\Kexo
                  </span>
                </div>
                <span className="text-[11px] text-[#34D399] font-medium shrink-0">
                  Embedded Kexo Icon
                </span>
              </div>

              {/* Installer Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#D4D4D8]">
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
                  <span>Vertical monitor (1080×1920)</span>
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

              {/* Primary CTA */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    void handleDownloadSetupExe();
                  }}
                  disabled={isDownloadingExe}
                  data-testid="download-win-setup-btn"
                  className="flex-1 min-w-[230px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#FAFAFA] hover:bg-white disabled:opacity-60 text-xs font-bold text-[#09090B] shadow-sm transition-colors"
                >
                  {isDownloadingExe ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {isDownloadingExe
                      ? `Preparing ${KEXO_SETUP_EXE_FILENAME}...`
                      : `Download ${KEXO_SETUP_EXE_FILENAME}`}
                  </span>
                </button>

                {isInstallable && !isInstalled && (
                  <button
                    type="button"
                    onClick={() => {
                      void install();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Browser App</span>
                  </button>
                )}

                {isInstalled && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 text-xs font-medium text-[#34D399]">
                    <Check className="w-3.5 h-3.5" />
                    <span>Installed</span>
                  </span>
                )}
              </div>

              {downloadedInfo && (
                <div
                  role="status"
                  data-testid="installer-download-status"
                  className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#10B981]/10 border border-[#10B981]/25 text-xs text-[#A7F3D0]"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0 text-[#34D399] mt-0.5" />
                  <span>
                    Saved <strong className="font-mono text-white">{downloadedInfo.filename}</strong>{' '}
                    <span className="font-mono text-[#6EE7B7]">({downloadedInfo.sizeLabel})</span>.
                    Double-click to open the Kexo v{KEXO_APP_VERSION} Setup Wizard.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Secondary: Other Platforms & Formats */}
          <div className="rounded-xl bg-[#111114] border border-white/[0.06] px-4 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#D4D4D8]">
                Other Platforms &amp; Script Options
              </h3>
              <span className="font-mono text-[10px] text-[#71717A]">v{KEXO_APP_VERSION}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadCmdFallback}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] transition-colors"
              >
                <FileCode2 className="w-3.5 h-3.5 text-[#A1A1AA]" />
                <span>Windows Script (.cmd)</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadUnix('macos')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] transition-colors"
              >
                <Laptop className="w-3.5 h-3.5 text-[#A1A1AA]" />
                <span>macOS</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadUnix('linux')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#E4E4E7] transition-colors"
              >
                <Terminal className="w-3.5 h-3.5 text-[#A1A1AA]" />
                <span>Linux (.sh)</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadExeBuilder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.08] text-xs font-medium text-[#A1A1AA] hover:text-[#E4E4E7] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tauri NSIS Builder</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
