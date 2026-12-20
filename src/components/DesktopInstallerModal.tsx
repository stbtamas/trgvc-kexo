import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  Laptop,
  Loader2,
  Monitor,
  ShieldCheck,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  formatBytesCompact,
  generateUnixDesktopInstaller,
  generateWindowsGuiInstaller,
  generateWindowsSetupExe,
  KEXO_APP_VERSION,
  KEXO_DIRECT_SETUP_FILENAME,
  triggerBinaryDownload,
  triggerFileDownload,
} from '../utils/desktopInstaller';
import { KexoLogoMark } from './KexoIcons';

type DesktopOsTab = 'windows' | 'macos' | 'linux';

interface DesktopInstallerModalProps {
  open: boolean;
  onClose: () => void;
  defaultVerticalMonitor: boolean;
  onNotice?: (message: string) => void;
}

interface SetupBinaryInfo {
  filename: string;
  version: string;
  sizeBytes: number;
  sha256: string;
  peChecksum: string;
  architecture: string;
  subsystem: string;
  manifestLevel: string;
  directPath: string;
}

function detectInitialOsTab(): DesktopOsTab {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  if (ua.includes('mac') || ua.includes('darwin')) return 'macos';
  if (ua.includes('linux') && !ua.includes('android')) return 'linux';
  return 'windows';
}

export function DesktopInstallerModal({
  open,
  onClose,
  defaultVerticalMonitor,
  onNotice,
}: DesktopInstallerModalProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [osTab, setOsTab] = useState<DesktopOsTab>(detectInitialOsTab);
  const [verticalWindow, setVerticalWindow] = useState(defaultVerticalMonitor);
  const [desktopShortcut, setDesktopShortcut] = useState(true);
  const [startMenuPin, setStartMenuPin] = useState(true);
  const [autoLaunch, setAutoLaunch] = useState(true);
  const [isDownloadingExe, setIsDownloadingExe] = useState(false);
  const [setupInfo, setSetupInfo] = useState<SetupBinaryInfo | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadedInfo, setDownloadedInfo] = useState<{
    filename: string;
    sizeLabel: string;
  } | null>(null);

  const appUrl =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://kexo.trgvc.club';

  const buildQueryParams = () =>
    new URLSearchParams({
      vertical: verticalWindow ? '1' : '0',
      desktop: desktopShortcut ? '1' : '0',
      startMenu: startMenuPin ? '1' : '0',
      launch: autoLaunch ? '1' : '0',
      url: appUrl,
    });

  const buildExeDownloadUrl = () => `/setup.exe?${buildQueryParams().toString()}`;
  const directShareUrl =
    osTab === 'windows'
      ? `${appUrl}/setup.exe`
      : osTab === 'macos'
        ? `${appUrl}/KexoSetup-macOS.command`
        : `${appUrl}/KexoSetup-Linux.sh`;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const params = new URLSearchParams({
      vertical: verticalWindow ? '1' : '0',
      desktop: desktopShortcut ? '1' : '0',
      startMenu: startMenuPin ? '1' : '0',
      launch: autoLaunch ? '1' : '0',
      url: appUrl,
    });
    fetch(`/api/download/setup-info?${params.toString()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.ok) {
          setSetupInfo(data as SetupBinaryInfo);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, verticalWindow, desktopShortcut, startMenuPin, autoLaunch, appUrl]);

  if (!open) return null;

  const handleCopyText = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      onNotice?.(`Copied ${label}.`);
    } catch {
      onNotice?.('Clipboard access blocked — select and copy manually.');
    }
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
          outputFilename: KEXO_DIRECT_SETUP_FILENAME,
        });
        bytes = artifact.bytes;
      }

      triggerBinaryDownload({
        filename: KEXO_DIRECT_SETUP_FILENAME,
        mimeType: 'application/vnd.microsoft.portable-executable',
        bytes,
        sizeBytes: bytes.length,
        version: KEXO_APP_VERSION,
      });

      const sizeLabel = formatBytesCompact(bytes.length);
      setDownloadedInfo({ filename: KEXO_DIRECT_SETUP_FILENAME, sizeLabel });
      onNotice?.(
        `Downloaded ${KEXO_DIRECT_SETUP_FILENAME} (${sizeLabel}) — double-click on Windows 10/11 to launch Kexo Setup v${KEXO_APP_VERSION}.`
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

  const handleDownloadUnix = (platform: 'macos' | 'linux') => {
    const artifact = generateUnixDesktopInstaller(platform, appUrl);
    triggerFileDownload(artifact);
    setDownloadedInfo({
      filename: artifact.filename,
      sizeLabel: formatBytesCompact(artifact.sizeBytes),
    });
    onNotice?.(`Downloaded ${artifact.filename}.`);
  };

  const nativeBuildCmd =
    osTab === 'windows'
      ? 'npm --prefix desktop install && npm --prefix desktop run build:win'
      : osTab === 'macos'
        ? 'npm --prefix desktop install && npm --prefix desktop run build:mac'
        : 'npm --prefix desktop install && npm --prefix desktop run build:linux';

  const nativeOutputName =
    osTab === 'windows'
      ? `Kexo-Studio-Setup-${KEXO_APP_VERSION}.exe (NSIS x64)`
      : osTab === 'macos'
        ? `Kexo-Studio-${KEXO_APP_VERSION}-macOS-universal.dmg (Apple Silicon + Intel)`
        : `Kexo-Studio-${KEXO_APP_VERSION}-Linux-x64.AppImage + .deb`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Download Native Desktop App"
      data-testid="desktop-installer-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="w-full max-w-2xl rounded-2xl kexo-panel border border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-white/[0.06] bg-[#0B0B0E]">
          <div className="flex items-start gap-3.5">
            <KexoLogoMark className="w-10 h-10 shrink-0 mt-0.5" />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E11D48]">
                  TRGVC · Native Desktop Suite
                </span>
                <span className="font-mono text-[10px] text-[#34D399] px-1.5 py-0.5 rounded bg-[#10B981]/10 border border-[#10B981]/25">
                  v{KEXO_APP_VERSION} · Win / macOS / Linux
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-[#FAFAFA] mt-1">
                Kexo Native App — Windows, macOS &amp; Linux
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Download a ready-to-run 1-file installer immediately or build standalone offline Electron binaries (.exe, .dmg, .AppImage &amp; .deb).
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

        {/* OS Switcher Tabs */}
        <div
          role="tablist"
          aria-label="Target Operating System"
          className="px-6 pt-4 pb-0 bg-[#0D0D10] border-b border-white/[0.06] flex items-center gap-2"
        >
          {(
            [
              { id: 'windows', label: 'Windows', sub: 'setup.exe', Icon: Monitor },
              { id: 'macos', label: 'macOS', sub: '.dmg / .app', Icon: Laptop },
              { id: 'linux', label: 'Linux', sub: '.AppImage / .deb', Icon: Terminal },
            ] as const
          ).map(({ id, label, sub, Icon }) => {
            const active = osTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`os-tab-${id}`}
                onClick={() => setOsTab(id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                  active
                    ? 'border-[#E11D48] text-[#FAFAFA]'
                    : 'border-transparent text-[#71717A] hover:text-[#D4D4D8]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
                <span className="font-mono text-[10px] text-[#71717A]">{sub}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* PRIMARY: Standalone Offline Native Electron App */}
          <div
            data-testid="native-electron-panel"
            className="rounded-xl bg-[#0D0D10] border border-[#E11D48]/35 overflow-hidden"
          >
            <div className="px-4 py-3 bg-[#141116] border-b border-white/[0.06] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <KexoLogoMark className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold text-[#FAFAFA] truncate">
                    {osTab === 'windows'
                      ? 'Kexo-Studio-Setup-2.7.0.exe (Standalone Native Electron App)'
                      : osTab === 'macos'
                        ? 'Kexo-Studio-2.7.0-macOS-universal.dmg (Standalone Native App)'
                        : 'Kexo-Studio-2.7.0-Linux-x64.AppImage + .deb (Standalone Native App)'}
                  </p>
                  <p className="text-[11px] text-[#A1A1AA] truncate">
                    100% offline desktop binary — zero browser dependency, real OS hotkeys, capture-excluded HUD, direct disk writer &amp; Wi-Fi Phone QR server
                  </p>
                </div>
              </div>
              <span className="font-mono text-[10px] font-semibold text-[#34D399] px-2 py-0.5 rounded bg-[#10B981]/10 border border-[#10B981]/25 shrink-0">
                100% Native
              </span>
            </div>

            <div className="p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#D4D4D8]">
                <div className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06]">
                  <span className="font-semibold text-[#FAFAFA] block">In-Game Global Hotkeys</span>
                  <span className="text-[#A1A1AA]">All custom hotkeys (Start/Stop/Pause/HUD/Mute) registered directly at OS level</span>
                </div>
                <div className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06]">
                  <span className="font-semibold text-[#FAFAFA] block">Capture-Excluded In-Game HUD</span>
                  <span className="text-[#A1A1AA]">Always-on-top screen-saver overlay hidden from recordings via WDA_EXCLUDEFROMCAPTURE</span>
                </div>
                <div className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06]">
                  <span className="font-semibold text-[#FAFAFA] block">Native Direct-to-Disk Capture</span>
                  <span className="text-[#A1A1AA]">Streams 1080p / 2K / 4K / 8K / Custom directly to local disk via Node.js fs</span>
                </div>
                <div className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06]">
                  <span className="font-semibold text-[#FAFAFA] block">Offline Wi-Fi Phone QR Deck</span>
                  <span className="text-[#A1A1AA]">Embedded LAN server (0.0.0.0) lets any phone scan &amp; control Studio with zero login</span>
                </div>
              </div>

              <div className="px-3 py-2.5 rounded-lg bg-[#09090B] border border-white/[0.06] space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10px] text-[#71717A]">
                  <span>BUILD STANDALONE NATIVE BINARY ({osTab.toUpperCase()})</span>
                  <span className="font-mono text-[#D4D4D8]">{nativeOutputName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-[11px] text-[#34D399] truncate">
                    {nativeBuildCmd}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyText(nativeBuildCmd, 'cmd', 'native build command');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#16161B] hover:bg-[#222229] text-[10px] font-medium text-[#D4D4D8] shrink-0"
                  >
                    {copiedKey === 'cmd' ? (
                      <Check className="w-3 h-3 text-[#34D399]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === 'cmd' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {osTab === 'windows' && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="download-native-win-builder-btn"
                    onClick={() => {
                      const ps1 = [
                        '# Kexo Studio v2.7.0 — Standalone Native Windows App Builder (NSIS + Portable .exe)',
                        '$ErrorActionPreference = "Stop"',
                        'Write-Host "Building Kexo Studio Standalone Native Windows App..." -ForegroundColor Cyan',
                        'if (-not (Get-Command node -ErrorAction SilentlyContinue)) {',
                        '  Write-Error "Node.js 20+ is required. Install from https://nodejs.org and re-run."',
                        '}',
                        'npm install',
                        'npm --prefix desktop install',
                        'npm --prefix desktop run build:win',
                        'Write-Host "Done! Open desktop\\release\\ to run Kexo-Studio-Setup-2.7.0.exe or portable .exe." -ForegroundColor Green',
                        'Start-Process explorer.exe "$PSScriptRoot\\desktop\\release"',
                      ].join('\r\n');
                      triggerFileDownload({
                        filename: 'Build-Kexo-Native-Windows.ps1',
                        mimeType: 'text/plain;charset=utf-8',
                        content: ps1,
                        sizeBytes: ps1.length,
                      });
                      setDownloadedInfo({
                        filename: 'Build-Kexo-Native-Windows.ps1',
                        sizeLabel: formatBytesCompact(ps1.length),
                      });
                      onNotice?.(
                        'Downloaded Build-Kexo-Native-Windows.ps1 — place in repo root and right-click → Run with PowerShell to compile the standalone offline .exe.'
                      );
                    }}
                    className="flex-1 min-w-[240px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#E11D48] hover:bg-[#F43F5E] text-xs font-bold text-white transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download 1-Click Native Windows Builder (.ps1)</span>
                  </button>
                  <span className="text-[11px] text-[#71717A]">
                    Or push a Git tag <code className="font-mono text-[#D4D4D8]">v2.7.0</code> to auto-build via GitHub Actions.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* SECONDARY: Quick Web App Launcher + Companion */}
          <div className="rounded-xl bg-[#0D0D10] border border-white/[0.08] overflow-hidden">
            <div className="px-4 py-3 bg-[#121217] border-b border-white/[0.06] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Monitor className="w-4 h-4 text-[#A1A1AA] shrink-0" />
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-[#FAFAFA] truncate">
                    {osTab === 'windows'
                      ? `Quick Web Launcher + Win32 Companion (${KEXO_DIRECT_SETUP_FILENAME})`
                      : osTab === 'macos'
                        ? `Quick macOS App Shortcut (KexoSetup-v${KEXO_APP_VERSION}-macOS.command)`
                        : `Quick Linux App Shortcut (KexoSetup-v${KEXO_APP_VERSION}-Linux.sh)`}
                  </p>
                  <p className="text-[11px] text-[#71717A] truncate">
                    {osTab === 'windows'
                      ? 'Lightweight launcher using Edge/Chrome --app window + PowerShell Win32 HUD & Hotkey Companion (requires this URL)'
                      : osTab === 'macos'
                        ? 'Creates ~/Applications/Kexo.app launcher pointed at this Studio URL'
                        : 'Creates ~/.local/share/applications/kexo.desktop launcher pointed at this Studio URL'}
                  </p>
                </div>
              </div>
              <span
                data-testid="setup-exe-size-badge"
                className="font-mono text-[11px] font-semibold text-[#A1A1AA] shrink-0"
              >
                {osTab === 'windows' && setupInfo
                  ? formatBytesCompact(setupInfo.sizeBytes)
                  : 'Web Launcher'}
              </span>
            </div>

            <div className="p-4 space-y-3.5">
              {/* Install Path & Direct URL */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06] min-w-0">
                  <span className="block text-[10px] uppercase tracking-wider text-[#71717A]">
                    Install Path
                  </span>
                  <span className="font-mono text-xs text-[#E4E4E7] truncate block mt-0.5">
                    {osTab === 'windows'
                      ? '%LOCALAPPDATA%\\Kexo'
                      : osTab === 'macos'
                        ? '~/Applications/Kexo.app'
                        : '~/.local/share/applications'}
                  </span>
                </div>
                <div className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06] min-w-0 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-[10px] uppercase tracking-wider text-[#71717A]">
                      Direct Download URL
                    </span>
                    <span
                      data-testid="direct-setup-url"
                      className="font-mono text-xs text-[#34D399] truncate block mt-0.5"
                    >
                      {osTab === 'windows'
                        ? '/setup.exe'
                        : osTab === 'macos'
                          ? '/KexoSetup-macOS.command'
                          : '/KexoSetup-Linux.sh'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyText(directShareUrl, 'link', 'direct download URL');
                    }}
                    title="Copy direct download URL"
                    className="p-1.5 rounded-md bg-[#16161B] hover:bg-[#222229] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] shrink-0"
                  >
                    {copiedKey === 'link' ? (
                      <Check className="w-3.5 h-3.5 text-[#34D399]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Windows-specific setup.exe options */}
              {osTab === 'windows' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#D4D4D8]">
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
              )}

              {/* Secondary CTA */}
              <div className="flex flex-wrap items-center gap-2.5">
                {osTab === 'windows' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void handleDownloadSetupExe();
                      }}
                      disabled={isDownloadingExe}
                      data-testid="download-win-setup-btn"
                      className="flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAFAFA] hover:bg-white disabled:opacity-60 text-xs font-bold text-[#09090B] shadow-sm transition-colors"
                    >
                      {isDownloadingExe ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>
                        {isDownloadingExe
                          ? 'Preparing setup.exe...'
                          : 'Download Web Launcher + Companion (setup.exe)'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCmdFallback}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#E4E4E7] transition-colors"
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-[#A1A1AA]" />
                      <span>.cmd</span>
                    </button>
                  </>
                )}

                {osTab === 'macos' && (
                  <button
                    type="button"
                    onClick={() => handleDownloadUnix('macos')}
                    data-testid="download-macos-btn"
                    className="flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-bold text-[#09090B] shadow-sm transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download macOS Launcher (.command)</span>
                  </button>
                )}

                {osTab === 'linux' && (
                  <button
                    type="button"
                    onClick={() => handleDownloadUnix('linux')}
                    data-testid="download-linux-btn"
                    className="flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAFAFA] hover:bg-white text-xs font-bold text-[#09090B] shadow-sm transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Linux Launcher (.sh)</span>
                  </button>
                )}

                {isInstallable && !isInstalled && (
                  <button
                    type="button"
                    onClick={() => {
                      void install();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Install PWA</span>
                  </button>
                )}

                {isInstalled && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 text-xs font-medium text-[#34D399]">
                    <Check className="w-3.5 h-3.5" />
                    <span>Installed</span>
                  </span>
                )}
              </div>

              {/* Windows SHA-256 Bar */}
              {osTab === 'windows' && setupInfo && (
                <div
                  data-testid="setup-exe-checksum-bar"
                  className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06] flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#34D399] shrink-0" />
                    <span className="text-[#71717A] shrink-0">SHA-256</span>
                    <span className="font-mono text-[#D4D4D8] truncate">{setupInfo.sha256}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyText(setupInfo.sha256, 'sha', 'SHA-256 checksum');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#16161B] hover:bg-[#222229] text-[10px] font-medium text-[#D4D4D8] shrink-0"
                  >
                    {copiedKey === 'sha' ? (
                      <Check className="w-3 h-3 text-[#34D399]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === 'sha' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              )}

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
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
