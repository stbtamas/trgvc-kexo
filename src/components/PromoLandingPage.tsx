import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Laptop,
  Loader2,
  Monitor,
  SlidersHorizontal,
  Terminal,
} from 'lucide-react';
import heroStudioPhoto from '../assets/images/kexo_promo_hero_1797689204244.jpg';
import deskRigPhoto from '../assets/images/kexo_promo_desk_rig_1797689205860.jpg';
import {
  formatBytesCompact,
  generateUnixDesktopInstaller,
  generateWindowsSetupExe,
  KEXO_APP_VERSION,
  KEXO_DIRECT_SETUP_FILENAME,
  triggerBinaryDownload,
  triggerFileDownload,
} from '../utils/desktopInstaller';
import { KexoLogoMark } from './KexoIcons';

type PromoOs = 'windows' | 'macos' | 'linux';

interface PromoLandingPageProps {
  onLaunchStudio: () => void;
  onOpenInstallerModal: () => void;
}

interface SetupMeta {
  sizeBytes: number;
  sha256: string;
  peChecksum: string;
}

function detectVisitorOs(): PromoOs {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  if (ua.includes('mac') || ua.includes('darwin')) return 'macos';
  if (ua.includes('linux') && !ua.includes('android')) return 'linux';
  return 'windows';
}

export function PromoLandingPage({
  onLaunchStudio,
  onOpenInstallerModal,
}: PromoLandingPageProps) {
  const [selectedOs, setSelectedOs] = useState<PromoOs>(detectVisitorOs);
  const [downloading, setDownloading] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);
  const [setupMeta, setSetupMeta] = useState<SetupMeta | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [rigImgFailed, setRigImgFailed] = useState(false);

  const appUrl =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://kexo.trgvc.club';

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/download/setup-info?url=${encodeURIComponent(appUrl)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.ok) {
          setSetupMeta({
            sizeBytes: Number(data.sizeBytes) || 0,
            sha256: String(data.sha256 || ''),
            peChecksum: String(data.peChecksum || ''),
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [appUrl]);

  const handleDownloadWindowsExe = async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadMessage(null);
    try {
      let bytes: Uint8Array | null = null;
      try {
        const res = await fetch(`/setup.exe?url=${encodeURIComponent(appUrl)}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const buf = new Uint8Array(await res.arrayBuffer());
          if (buf.length >= 1024 && buf[0] === 0x4d && buf[1] === 0x5a) {
            bytes = buf;
          }
        }
      } catch {
        // Fallback to in-browser PE32+ builder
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
        const built = generateWindowsSetupExe({
          appUrl,
          verticalMonitorDefault: true,
          createDesktopShortcut: true,
          createStartMenuShortcut: true,
          autoLaunchAfterInstall: true,
          version: KEXO_APP_VERSION,
          iconPngBytes,
          outputFilename: KEXO_DIRECT_SETUP_FILENAME,
        });
        bytes = built.bytes;
      }

      triggerBinaryDownload({
        filename: KEXO_DIRECT_SETUP_FILENAME,
        mimeType: 'application/vnd.microsoft.portable-executable',
        bytes,
        sizeBytes: bytes.length,
        version: KEXO_APP_VERSION,
      });
      setDownloadMessage(
        `Saved setup.exe (${formatBytesCompact(bytes.length)}) — double-click on Windows 10/11 to install.`
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadUnix = (platform: 'macos' | 'linux') => {
    const artifact = generateUnixDesktopInstaller(platform, appUrl);
    triggerFileDownload(artifact);
    setDownloadMessage(
      `Saved ${artifact.filename} (${formatBytesCompact(artifact.sizeBytes)}).`
    );
  };

  const handlePrimaryDownload = () => {
    if (selectedOs === 'windows') {
      void handleDownloadWindowsExe();
    } else {
      handleDownloadUnix(selectedOs);
    }
  };

  const handleCopy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const primaryDownloadLabel =
    selectedOs === 'windows'
      ? 'Download setup.exe'
      : selectedOs === 'macos'
        ? 'Download for macOS'
        : 'Download for Linux';

  const offlineBuildCommand =
    selectedOs === 'windows'
      ? 'npm --prefix desktop install && npm --prefix desktop run build:win'
      : selectedOs === 'macos'
        ? 'npm --prefix desktop install && npm --prefix desktop run build:mac'
        : 'npm --prefix desktop install && npm --prefix desktop run build:linux';

  return (
    <div
      data-testid="promo-landing-page"
      className="min-h-screen w-full bg-[#09090B] text-[#FAFAFA] overflow-x-hidden"
    >
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#09090B]/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <a
            href="#top"
            className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-[#FAFAFA] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
          >
            <KexoLogoMark className="w-6 h-6 shrink-0" />
            <span>Kexo Studio</span>
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#A1A1AA]"
          >
            <a
              href="#features"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#workflow"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Desk Workflow
            </a>
            <a
              href="#downloads"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Native Apps
            </a>
            <a
              href="#specs"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Specs
            </a>
          </nav>

          <button
            type="button"
            onClick={onLaunchStudio}
            data-testid="promo-launch-studio-header"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FAFAFA] hover:bg-white px-4 py-2 text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B]"
          >
            <span>Launch Web Studio</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-6 pt-10 pb-14 lg:pt-14 lg:pb-16">
          <div className="max-w-3xl">
            <p className="text-xs font-medium text-[#A1A1AA] tracking-wide">
              <span>Kexo Studio {KEXO_APP_VERSION}</span>
              <span className="mx-2 text-[#52525B]" aria-hidden="true">·</span>
              <span>Windows, macOS &amp; Linux</span>
              <span className="mx-2 text-[#52525B]" aria-hidden="true">·</span>
              <span>Free &amp; Local-First</span>
            </p>

            <h1
              className="mt-4 font-display font-bold tracking-tight text-[#FAFAFA] leading-[1.06]"
              style={{ fontSize: 'clamp(2.25rem, 4.4vw, 3.85rem)' }}
            >
              Record 8K gameplay and stream live without taxing your PC.
            </h1>

            <p className="mt-5 max-w-2xl text-base sm:text-lg leading-relaxed text-[#A1A1AA]">
              Write 100GB+ recordings straight to disk with zero RAM buildup, bring co-stream
              guests onto your canvas from a QR link, and export tight vertical clips with
              automatic dead-air removal.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={handlePrimaryDownload}
                disabled={downloading}
                data-testid="promo-hero-download-btn"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-60 px-6 py-3 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B]"
              >
                {downloading ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{downloading ? 'Preparing download...' : primaryDownloadLabel}</span>
              </button>

              <button
                type="button"
                onClick={onLaunchStudio}
                data-testid="promo-hero-open-studio-btn"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.12] px-5 py-3 text-sm font-semibold text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>Open Web Studio</span>
              </button>

              <button
                type="button"
                onClick={onOpenInstallerModal}
                data-testid="promo-hero-customize-btn"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-3 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Installer Options</span>
              </button>
            </div>

            {downloadMessage && (
              <p
                role="status"
                data-testid="promo-download-feedback"
                className="mt-4 text-xs font-medium text-[#34D399]"
              >
                {downloadMessage}
              </p>
            )}
          </div>

          {/* Dominant 16:9 Focal Visual */}
          <figure className="mt-9 overflow-hidden rounded-2xl border border-white/[0.09] bg-[#111114]">
            <div className="aspect-[16/9] w-full bg-[#111114]">
              {!heroImgFailed ? (
                <img
                  src={heroStudioPhoto}
                  alt="Kexo Studio dual-monitor broadcast and recording desk setup"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full bg-[#111114] flex items-center justify-center text-sm text-[#A1A1AA]">
                  Kexo Studio Broadcast Desk
                </div>
              )}
            </div>
            <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-white/[0.07] bg-[#101013] px-5 py-3.5 text-xs">
              <span className="font-medium text-[#E4E4E7]">
                Multi-scene compositor, live audio mixer, and dual 16:9 + 9:16 recording
              </span>
              <span className="font-mono text-[#A1A1AA] tabular-nums">
                {setupMeta ? `setup.exe · ${formatBytesCompact(setupMeta.sizeBytes)}` : `v${KEXO_APP_VERSION} · x64`}
              </span>
            </figcaption>
          </figure>

          {/* Full-Width 4-Column Quantified Spec Strip */}
          <div
            id="specs"
            className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-6 border-y border-white/[0.08] py-8"
          >
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#FAFAFA] tabular-nums">
                100+ GB
              </p>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                Direct-to-disk marathon recording with crash-safe recovery
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#FAFAFA] tabular-nums">
                0 MB
              </p>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                RAM video buffering when streaming chunks directly to folder
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#FAFAFA] tabular-nums">
                8K · 120 FPS
              </p>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                Hardware-tuned AV1, HEVC, and H.264 capture presets
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#FAFAFA] tabular-nums">
                3 Platforms
              </p>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                Native Windows setup.exe, macOS, and Linux desktop apps
              </p>
            </div>
          </div>
        </section>

        {/* Capabilities Asymmetric Bento Section */}
        <section id="features" className="mx-auto max-w-6xl px-6 py-16 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#E11D48]">Core Capabilities</p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#FAFAFA]">
              Built for marathon recordings, live co-streams, and instant Shorts.
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* 01 Wide Marquee */}
            <article className="lg:col-span-2 rounded-2xl bg-[#111114] border border-white/[0.08] p-7 flex flex-col justify-between gap-6">
              <div>
                <p className="font-mono text-xs text-[#71717A]">01. Storage &amp; Capture</p>
                <h3 className="mt-2 font-display text-xl font-bold text-[#FAFAFA]">
                  100GB+ Direct-to-Disk &amp; Dual-Canvas 9:16 Recording
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA] max-w-xl">
                  Record multi-hour sessions past 100GB straight to an NVMe folder with real-time
                  disk telemetry and automatic pause protection if free space gets low. Enable
                  Dual-Canvas to save a clean 9:16 vertical Short alongside your 16:9 widescreen
                  recording in one pass.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/[0.06] pt-4 text-xs text-[#D4D4D8] font-mono tabular-nums">
                <span>AV1 / HEVC / H.264</span>
                <span className="text-[#52525B]" aria-hidden="true">/</span>
                <span>Isolated Mic Stem</span>
                <span className="text-[#52525B]" aria-hidden="true">/</span>
                <span>OPFS Crash Recovery</span>
              </div>
            </article>

            {/* 02 Single */}
            <article className="rounded-2xl bg-[#111114] border border-white/[0.08] p-7 flex flex-col justify-between gap-6">
              <div>
                <p className="font-mono text-xs text-[#71717A]">02. Live Co-Stream</p>
                <h3 className="mt-2 font-display text-xl font-bold text-[#FAFAFA]">
                  Built-In Guest Cam over WebRTC
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Share a private QR code or link with your duo teammate. Their camera and voice
                  stream directly onto your canvas as a draggable layer — no guest account or third-party
                  browser source required.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#A1A1AA]">
                Peer-to-peer video · Zero guest signup
              </p>
            </article>

            {/* 03 Single */}
            <article className="rounded-2xl bg-[#111114] border border-white/[0.08] p-7 flex flex-col justify-between gap-6">
              <div>
                <p className="font-mono text-xs text-[#71717A]">03. Camera Pipeline</p>
                <h3 className="mt-2 font-display text-xl font-bold text-[#FAFAFA]">
                  Facecam Frames, Hand Cam &amp; Chroma Key
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Frame your camera in Circle, Squircle, Hex, or animated Neon Ring borders,
                  connect a second controller or keyboard camera, and remove green screens in real
                  time with pixel-level CbCr chroma keying.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#A1A1AA]">
                Primary + 2nd Cam · Real-time alpha key
              </p>
            </article>

            {/* 04 Wide Marquee */}
            <article className="lg:col-span-2 rounded-2xl bg-[#111114] border border-white/[0.08] p-7 flex flex-col justify-between gap-6">
              <div>
                <p className="font-mono text-xs text-[#71717A]">04. Post-Recording Workflow</p>
                <h3 className="mt-2 font-display text-xl font-bold text-[#FAFAFA]">
                  Waveform Timeline, Auto-Cut Dead Air &amp; YouTube Packager
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA] max-w-xl">
                  Scrub recordings on a live audio waveform, toggle Auto-Cut Dead Air to strip out
                  quiet gaps automatically on export, and copy a ready-to-paste YouTube upload
                  description complete with 0:00 chapters, socials, and tags in one click.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/[0.06] pt-4 text-xs text-[#D4D4D8] font-mono tabular-nums">
                <span>Silence Gate Trimmer</span>
                <span className="text-[#52525B]" aria-hidden="true">/</span>
                <span>Auto .SRT Captions</span>
                <span className="text-[#52525B]" aria-hidden="true">/</span>
                <span>0:00 YouTube Chapters</span>
              </div>
            </article>
          </div>

          {/* 05 Editorial Strip */}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-white/[0.08] pt-8">
            <div>
              <h3 className="font-display text-base font-semibold text-[#FAFAFA]">
                Phone Stream Deck Remote
              </h3>
              <p className="mt-1.5 text-sm text-[#A1A1AA] leading-relaxed">
                Scan a QR code from any phone or tablet to switch scenes, fire soundboard pads,
                toggle timers, and control recording without alt-tabbing.
              </p>
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-[#FAFAFA]">
                Live Widgets &amp; Socials Ticker
              </h3>
              <p className="mt-1.5 text-sm text-[#A1A1AA] leading-relaxed">
                Composite countdown timers, scrolling sponsor bars, follower goals, audience polls,
                and K/D counters directly onto your stream output.
              </p>
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-[#FAFAFA]">
                OBS Studio JSON Migration
              </h3>
              <p className="mt-1.5 text-sm text-[#A1A1AA] leading-relaxed">
                Import existing OBS Studio scene collections with source geometry, color filters,
                and audio mixer levels intact in seconds.
              </p>
            </div>
          </div>
        </section>

        {/* Creator Desk Editorial Split */}
        <section
          id="workflow"
          className="border-y border-white/[0.08] bg-[#0C0C0F]"
        >
          <div className="mx-auto max-w-6xl px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111114] min-h-[280px]">
              {!rigImgFailed ? (
                <img
                  src={deskRigPhoto}
                  alt="Creator streaming desk with vertical chat monitor, studio facecam, and audio interface"
                  referrerPolicy="no-referrer"
                  onError={() => setRigImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center text-sm text-[#A1A1AA]">
                  Vertical &amp; Dual Monitor Creator Setup
                </div>
              )}
            </div>

            <div className="lg:col-span-5 flex flex-col justify-between gap-8">
              <div>
                <p className="text-xs font-medium text-[#E11D48]">Desk Ergonomics</p>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#FAFAFA]">
                  Designed for vertical side monitors and fullscreen games.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[#A1A1AA]">
                  Switch between widescreen control and a stacked 1080×1920 vertical monitor layout
                  with integrated YouTube, Twitch, and Kick chat plus live viewer counts.
                </p>

                <dl className="mt-7 space-y-5 border-t border-white/[0.08] pt-6">
                  <div>
                    <dt className="text-sm font-semibold text-[#FAFAFA]">
                      Capture-Excluded In-Game HUD
                    </dt>
                    <dd className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                      Keep recording time, FPS, and mic mute state visible on top of your game
                      while staying invisible to recordings and streams.
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-semibold text-[#FAFAFA]">
                      Global Hotkeys That Work In-Game
                    </dt>
                    <dd className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                      Start recording (F9), pause (F10), toggle the HUD (F8), or engage the instant
                      Privacy Shield (F7) without leaving fullscreen play.
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-semibold text-[#FAFAFA]">
                      Cloud Studio Sync &amp; Local JSON Backup
                    </dt>
                    <dd className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                      Carry your hotkeys, audio gains, widgets, and recording presets across any
                      machine in one click.
                    </dd>
                  </div>
                </dl>
              </div>

              <div>
                <button
                  type="button"
                  onClick={onLaunchStudio}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FAFAFA] hover:bg-white px-5 py-2.5 text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap"
                >
                  <span>Try Studio Right Now</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Native Desktop Downloads Section */}
        <section id="downloads" className="mx-auto max-w-6xl px-6 py-16 lg:py-24">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-xl">
              <p className="text-xs font-medium text-[#E11D48]">Native Desktop App</p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#FAFAFA]">
                Download for Windows, macOS, or Linux.
              </h2>
              <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed">
                Grab a single-file installer right now or compile the bundled offline Electron
                package directly from the repository.
              </p>
            </div>

            {/* Interactive OS Switcher */}
            <div
              role="tablist"
              aria-label="Choose Operating System"
              className="inline-flex items-center gap-1 rounded-lg bg-[#111114] border border-white/[0.08] p-1 self-start md:self-auto"
            >
              {(
                [
                  { id: 'windows', label: 'Windows', Icon: Monitor },
                  { id: 'macos', label: 'macOS', Icon: Laptop },
                  { id: 'linux', label: 'Linux', Icon: Terminal },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = selectedOs === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`promo-os-tab-${id}`}
                    onClick={() => setSelectedOs(id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#FAFAFA] text-[#09090B]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Primary 1-File Ready-to-Download Card */}
            <div
              data-testid="promo-download-card"
              className="lg:col-span-7 rounded-2xl bg-[#111114] border border-white/[0.08] p-7 flex flex-col justify-between gap-6"
            >
              <div>
                <div className="flex items-center justify-between gap-4">
                  <h3 className="font-display text-xl font-bold text-[#FAFAFA]">
                    {selectedOs === 'windows'
                      ? 'Windows 10 / 11 · setup.exe'
                      : selectedOs === 'macos'
                        ? 'macOS 12+ · Universal App Installer'
                        : 'Linux x64 · Desktop App Installer'}
                  </h3>
                  <span className="font-mono text-xs text-[#34D399] tabular-nums whitespace-nowrap">
                    {selectedOs === 'windows' && setupMeta
                      ? formatBytesCompact(setupMeta.sizeBytes)
                      : `v${KEXO_APP_VERSION}`}
                  </span>
                </div>

                <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">
                  {selectedOs === 'windows'
                    ? 'Single 64-bit Windows GUI executable with embedded Kexo icon, asInvoker manifest (no admin UAC prompt), Start Menu uninstaller, and the Kexo Windows Game Companion.'
                    : selectedOs === 'macos'
                      ? 'Installs Kexo.app into ~/Applications for Apple Silicon (M1–M4) and Intel Macs with native full-window launch.'
                      : 'Installs a native XDG desktop launcher entry for Ubuntu, Fedora, Arch, and SteamOS desktop mode.'}
                </p>

                {selectedOs === 'windows' && setupMeta && (
                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-4 text-xs">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-[#71717A] shrink-0">SHA-256</span>
                      <span className="font-mono text-[#D4D4D8] truncate">
                        {setupMeta.sha256}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(setupMeta.sha256, 'sha')}
                      className="inline-flex items-center gap-1 text-[#A1A1AA] hover:text-[#FAFAFA] shrink-0"
                    >
                      {copiedKey === 'sha' ? (
                        <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedKey === 'sha' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handlePrimaryDownload}
                  disabled={downloading}
                  data-testid="promo-section-download-btn"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-60 px-5 py-2.5 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>{primaryDownloadLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenInstallerModal}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] px-4 py-2.5 text-xs font-medium text-[#E4E4E7] transition-colors whitespace-nowrap"
                >
                  <span>Customize Options</span>
                </button>
              </div>
            </div>

            {/* Standalone Offline Electron Build Card */}
            <div className="lg:col-span-5 rounded-2xl bg-[#111114] border border-white/[0.08] p-7 flex flex-col justify-between gap-6">
              <div>
                <p className="font-mono text-xs text-[#71717A]">Standalone Offline Package</p>
                <h3 className="mt-2 font-display text-lg font-bold text-[#FAFAFA]">
                  {selectedOs === 'windows'
                    ? `Kexo-Studio-Setup-${KEXO_APP_VERSION}.exe`
                    : selectedOs === 'macos'
                      ? `Kexo-Studio-${KEXO_APP_VERSION}-macOS.dmg`
                      : `Kexo-Studio-${KEXO_APP_VERSION}-Linux.AppImage`}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
                  Full offline Electron shell with native System Tray, OS global shortcuts, and
                  automated 3-OS GitHub Actions release packaging.
                </p>
              </div>

              <div className="border-t border-white/[0.06] pt-4">
                <div className="flex items-center justify-between gap-3 rounded-lg bg-[#09090B] border border-white/[0.07] px-3 py-2.5 text-[11px]">
                  <code className="font-mono text-[#34D399] overflow-x-auto no-scrollbar whitespace-nowrap">
                    {offlineBuildCommand}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopy(offlineBuildCommand, 'build')}
                    className="inline-flex items-center gap-1 text-[#A1A1AA] hover:text-[#FAFAFA] shrink-0"
                  >
                    {copiedKey === 'build' ? (
                      <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedKey === 'build' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/[0.08] bg-[#09090B]">
        <div className="mx-auto max-w-6xl px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-[#71717A]">
          <div className="inline-flex items-center gap-2">
            <KexoLogoMark className="w-5 h-5 shrink-0" />
            <span className="font-display text-sm font-bold text-[#FAFAFA]">Kexo Studio</span>
            <span aria-hidden="true">·</span>
            <span>TRGVC Broadcast Suite {KEXO_APP_VERSION}</span>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <a href="#features" className="hover:text-[#FAFAFA] transition-colors">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-[#FAFAFA] transition-colors">
              Desk Workflow
            </a>
            <a href="#downloads" className="hover:text-[#FAFAFA] transition-colors">
              Native Apps
            </a>
            <button
              type="button"
              onClick={onLaunchStudio}
              className="text-[#FAFAFA] font-medium hover:underline"
            >
              Launch Web Studio
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
