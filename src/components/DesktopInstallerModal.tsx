import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  Laptop,
  Loader2,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import {
  formatBytesCompact,
  KEXO_APP_VERSION,
  triggerFileDownload,
} from '../utils/desktopInstaller';
import { sanitizeGitHubRepoSlug } from '../utils/marathonSafety';
import { KexoLogoMark } from './KexoIcons';

type DesktopOsTab = 'windows' | 'macos' | 'linux';

const GITHUB_REPO_STORAGE_KEY = 'kexo_native_github_repo_v1';

interface NativeReleaseAsset {
  name: string;
  sizeBytes: number;
  downloadUrl: string;
  platform: DesktopOsTab;
  isPortable: boolean;
}

interface NativeReleaseResponse {
  ok: boolean;
  repo: string;
  tag?: string;
  releaseName?: string;
  releaseUrl?: string;
  releasesUrl: string;
  actionsUrl: string;
  publishedAt?: string | null;
  error?: string;
  assets: NativeReleaseAsset[];
}

interface DesktopInstallerModalProps {
  open: boolean;
  onClose: () => void;
  defaultVerticalMonitor?: boolean;
  initialGithubRepo?: string;
  onNotice?: (message: string) => void;
}

function detectInitialOsTab(): DesktopOsTab {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  if (ua.includes('mac') || ua.includes('darwin')) return 'macos';
  if (ua.includes('linux') && !ua.includes('android')) return 'linux';
  return 'windows';
}

function readStoredGithubRepo(fallback?: string): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(GITHUB_REPO_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // Ignore storage errors
    }
  }
  return (fallback || '').trim();
}

export function DesktopInstallerModal({
  open,
  onClose,
  initialGithubRepo,
  onNotice,
}: DesktopInstallerModalProps) {
  const [osTab, setOsTab] = useState<DesktopOsTab>(detectInitialOsTab);
  const [repoInput, setRepoInput] = useState<string>(() => readStoredGithubRepo(initialGithubRepo));
  const [loadingRelease, setLoadingRelease] = useState(false);
  const [releaseData, setReleaseData] = useState<NativeReleaseResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadedInfo, setDownloadedInfo] = useState<{
    filename: string;
    sizeLabel: string;
  } | null>(null);

  const fetchNativeRelease = useCallback(
    async (slugRaw: string, silent = false) => {
      const clean = sanitizeGitHubRepoSlug(slugRaw);
      if (!clean) {
        if (!silent) {
          onNotice?.('Enter your GitHub repository in owner/repo format (e.g. stbtamas/kexo-studio).');
        }
        return;
      }
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(GITHUB_REPO_STORAGE_KEY, clean);
        } catch {
          // Ignore storage errors
        }
      }
      setLoadingRelease(true);
      try {
        const res = await fetch(
          `/api/download/native-release?repo=${encodeURIComponent(clean)}`,
          { cache: 'no-store' }
        );
        const data = (await res.json()) as NativeReleaseResponse;
        setReleaseData(data);
        if (!silent) {
          if (data.ok && data.assets.length > 0) {
            onNotice?.(`Loaded ${data.assets.length} native installers from ${clean}.`);
          } else {
            onNotice?.(data.error || `No published release binaries found yet on ${clean}.`);
          }
        }
      } catch {
        if (!silent) {
          onNotice?.('Could not reach GitHub Releases right now.');
        }
      } finally {
        setLoadingRelease(false);
      }
    },
    [onNotice]
  );

  useEffect(() => {
    if (!open) return;
    const saved = readStoredGithubRepo(initialGithubRepo);
    if (saved && !repoInput) {
      setRepoInput(saved);
    }
    const target = saved || repoInput;
    if (sanitizeGitHubRepoSlug(target)) {
      void fetchNativeRelease(target, true);
    }
  }, [open, initialGithubRepo, fetchNativeRelease]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const cleanRepo = sanitizeGitHubRepoSlug(repoInput);
  const osAssets = (releaseData?.assets || []).filter((a) => a.platform === osTab);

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

  const nativeBuildCmd =
    osTab === 'windows'
      ? 'npm install && npm --prefix desktop install && npm --prefix desktop run build:win'
      : osTab === 'macos'
        ? 'npm install && npm --prefix desktop install && npm --prefix desktop run build:mac'
        : 'npm install && npm --prefix desktop install && npm --prefix desktop run build:linux';

  const nativeOutputName =
    osTab === 'windows'
      ? `Kexo-Studio-Setup-${KEXO_APP_VERSION}.exe + Portable .exe`
      : osTab === 'macos'
        ? `Kexo-Studio-${KEXO_APP_VERSION}-macOS-universal.dmg`
        : `Kexo-Studio-${KEXO_APP_VERSION}-Linux-x86_64.AppImage + .deb`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Download Standalone Native Desktop App"
      data-testid="desktop-installer-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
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
                  TRGVC · 100% Standalone Native App
                </span>
                <span className="font-mono text-[10px] text-[#34D399] px-1.5 py-0.5 rounded bg-[#10B981]/10 border border-[#10B981]/25">
                  v{KEXO_APP_VERSION} · Offline Electron Binary
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-[#FAFAFA] mt-1">
                Download Native Kexo Studio — Windows, macOS &amp; Linux
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                True offline desktop executable — bundles the entire Studio locally with zero browser, zero external website URL, real OS hotkeys, and native In-Game HUD.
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
              { id: 'windows', label: 'Windows', sub: '.exe', Icon: Monitor },
              { id: 'macos', label: 'macOS', sub: '.dmg', Icon: Laptop },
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
                className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#E11D48] text-[#FAFAFA]'
                    : 'border-transparent text-[#71717A] hover:text-[#D4D4D8]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
                <span className="font-mono text-[10px] text-[#71717A] hidden sm:inline">{sub}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* SECTION 1: Download Prebuilt Native Binary from GitHub Releases */}
          <div
            data-testid="native-github-download-panel"
            className="rounded-xl bg-[#0D0D10] border border-[#E11D48]/35 overflow-hidden"
          >
            <div className="px-4 py-3 bg-[#141116] border-b border-white/[0.06] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <GitBranch className="w-4 h-4 text-[#E11D48] shrink-0" />
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold text-[#FAFAFA] truncate">
                    {nativeOutputName}
                  </p>
                  <p className="text-[11px] text-[#A1A1AA] truncate">
                    Direct download compiled by GitHub Actions (Windows, macOS &amp; Linux runners)
                  </p>
                </div>
              </div>
              <span className="font-mono text-[10px] font-semibold text-[#34D399] px-2 py-0.5 rounded bg-[#10B981]/10 border border-[#10B981]/25 shrink-0">
                100% Native
              </span>
            </div>

            <div className="p-4 space-y-3.5">
              {/* Connect GitHub repo to pull direct installer links */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void fetchNativeRelease(repoInput, false);
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  value={repoInput}
                  onChange={(e) => setRepoInput(e.target.value)}
                  data-testid="native-github-repo-input"
                  placeholder="Enter your GitHub repo (e.g. stbtamas/kexo-studio)"
                  aria-label="GitHub repository slug"
                  className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs font-mono text-[#FAFAFA] placeholder:text-[#52525B] focus:outline-none focus:border-white/30"
                />
                <button
                  type="submit"
                  disabled={loadingRelease}
                  data-testid="fetch-native-releases-btn"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white disabled:opacity-50 text-xs font-semibold text-[#09090B] transition-colors shrink-0"
                >
                  {loadingRelease ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Load Installers</span>
                </button>
              </form>

              {/* Direct downloaded release assets when available */}
              {osAssets.length > 0 ? (
                <div className="space-y-2" data-testid="native-release-assets-list">
                  {osAssets.map((asset) => (
                    <a
                      key={asset.name}
                      href={asset.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Download className="w-4 h-4 shrink-0" />
                        <div className="min-w-0">
                          <span className="block font-mono text-xs font-bold truncate">
                            {asset.name}
                          </span>
                          <span className="block text-[11px] text-white/80">
                            {asset.isPortable
                              ? 'Portable standalone executable — no install needed'
                              : 'Full offline native desktop installer'}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold shrink-0">
                        {asset.sizeBytes > 0 ? formatBytesCompact(asset.sizeBytes) : 'Download'}
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg bg-[#09090B] border border-white/[0.07] p-3.5 space-y-2 text-xs text-[#A1A1AA]">
                  <p className="text-[#E4E4E7] font-medium">
                    Where to download your real native <code className="font-mono text-[#FAFAFA]">{osTab === 'windows' ? `Kexo-Studio-Setup-${KEXO_APP_VERSION}.exe` : osTab === 'macos' ? '.dmg' : '.AppImage / .deb'}</code>:
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-[11px] text-[#A1A1AA]">
                    <li>
                      Sync this project to GitHub — the <strong className="text-[#E4E4E7]">Build Native Desktop Apps</strong> workflow compiles Windows, macOS, and Linux automatically.
                    </li>
                    <li>
                      Open your repository&apos;s <strong className="text-[#FAFAFA]">Releases</strong> page (or <strong className="text-[#FAFAFA]">Actions → Artifacts</strong>) and download{' '}
                      <code className="font-mono text-[#34D399]">
                        {osTab === 'windows'
                          ? `Kexo-Studio-Setup-${KEXO_APP_VERSION}.exe`
                          : osTab === 'macos'
                            ? `Kexo-Studio-${KEXO_APP_VERSION}-macOS-universal.dmg`
                            : `Kexo-Studio-${KEXO_APP_VERSION}-Linux-x86_64.AppImage`}
                      </code>{' '}
                      (~90 MB).
                    </li>
                    <li>
                      Enter your <code className="font-mono text-[#D4D4D8]">owner/repo</code> above to pull direct 1-click download buttons right inside Kexo.
                    </li>
                  </ol>
                  {releaseData?.error && (
                    <p className="text-[11px] text-[#FBBF24] pt-1">{releaseData.error}</p>
                  )}
                </div>
              )}

              {cleanRepo && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={`https://github.com/${cleanRepo}/releases`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#34D399]" />
                    <span>Open GitHub Releases</span>
                  </a>
                  <a
                    href={`https://github.com/${cleanRepo}/actions`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#D4D4D8] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#A1A1AA]" />
                    <span>Open GitHub Actions Artifacts</span>
                  </a>
                </div>
              )}

              {/* Included Native Capabilities */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#D4D4D8] pt-1">
                <div className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06]">
                  <span className="font-semibold text-[#FAFAFA] block">Zero Browser / Offline Bundle</span>
                  <span className="text-[#A1A1AA]">Runs 100% locally inside Electron — never opens Edge or external URLs</span>
                </div>
                <div className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06]">
                  <span className="font-semibold text-[#FAFAFA] block">OS-Level In-Game Hotkeys</span>
                  <span className="text-[#A1A1AA]">Start, Stop, Pause, HUD &amp; Mute shortcuts work while playing full-screen</span>
                </div>
                <div className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06]">
                  <span className="font-semibold text-[#FAFAFA] block">Capture-Excluded In-Game HUD</span>
                  <span className="text-[#A1A1AA]">Always-on-top private overlay hidden from recordings via WDA_EXCLUDEFROMCAPTURE</span>
                </div>
                <div className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.06]">
                  <span className="font-semibold text-[#FAFAFA] block">Direct Disk + Offline QR Deck</span>
                  <span className="text-[#A1A1AA]">100GB+ local disk writer + embedded Wi-Fi LAN server for Phone Remote</span>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: Build Locally on This PC */}
          <div
            data-testid="native-local-build-panel"
            className="rounded-xl bg-[#0D0D10] border border-white/[0.08] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[#FAFAFA]">
                Build Standalone Native Binary Locally ({osTab.toUpperCase()})
              </span>
              <span className="font-mono text-[#71717A]">Requires Node.js 20+</span>
            </div>

            <div className="px-3 py-2.5 rounded-lg bg-[#09090B] border border-white/[0.06] flex items-center justify-between gap-2">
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

            {osTab === 'windows' && (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  data-testid="download-native-win-builder-btn"
                  onClick={() => {
                    const ps1 = [
                      `# Kexo Studio v${KEXO_APP_VERSION} — Standalone Native Windows App Builder (NSIS + Portable .exe)`,
                      '$ErrorActionPreference = "Stop"',
                      'Write-Host "Building Kexo Studio Standalone Native Windows App..." -ForegroundColor Cyan',
                      'if (-not (Get-Command node -ErrorAction SilentlyContinue)) {',
                      '  Write-Error "Node.js 20+ is required. Install from https://nodejs.org and re-run."',
                      '}',
                      'npm install --legacy-peer-deps',
                      'npm --prefix desktop install --legacy-peer-deps',
                      'npm --prefix desktop run build:win',
                      `Write-Host "Done! Open desktop\\release\\ to run Kexo-Studio-Setup-${KEXO_APP_VERSION}.exe or portable .exe." -ForegroundColor Green`,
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
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-semibold text-[#FAFAFA] transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#E11D48]" />
                  <span>Download 1-Click Local Windows Builder (.ps1)</span>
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
  );
}
