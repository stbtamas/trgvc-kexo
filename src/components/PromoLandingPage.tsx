import { useState } from 'react';
import {
  ArrowRight,
  Download,
  Laptop,
  Monitor,
  Terminal,
} from 'lucide-react';
import heroStudioPhoto from '../assets/images/kexo_promo_hero_1797689204244.jpg';
import deskRigPhoto from '../assets/images/kexo_promo_desk_rig_1797689205860.jpg';
import { KEXO_APP_VERSION } from '../utils/desktopInstaller';
import { KexoLogoMark } from './KexoIcons';

type PromoOs = 'windows' | 'macos' | 'linux';

interface PromoLandingPageProps {
  onLaunchStudio: () => void;
  onOpenInstallerModal: () => void;
}

function detectVisitorOs(): PromoOs {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  if (ua.includes('mac') || ua.includes('darwin')) return 'macos';
  if (ua.includes('linux') && !ua.includes('android')) return 'linux';
  return 'windows';
}

const OS_META: Record<
  PromoOs,
  {
    label: string;
    cta: string;
    subtitle: string;
    packageLabel: string;
  }
> = {
  windows: {
    label: 'Windows',
    cta: 'Download for Windows',
    subtitle: 'Windows 10 & 11 (64-bit) with built-in auto-updates, global in-game shortcuts, and transparent HUD.',
    packageLabel: 'Installer (.exe) & Portable',
  },
  macos: {
    label: 'macOS',
    cta: 'Download for macOS',
    subtitle: 'Universal app for Apple Silicon and Intel Macs with native shortcuts and built-in auto-updates.',
    packageLabel: 'Universal (.dmg)',
  },
  linux: {
    label: 'Linux',
    cta: 'Download for Linux',
    subtitle: 'Ready for Ubuntu, Fedora, Arch, and SteamOS with zero browser dependency and built-in updates.',
    packageLabel: 'AppImage & .deb',
  },
};

export function PromoLandingPage({
  onLaunchStudio,
  onOpenInstallerModal,
}: PromoLandingPageProps) {
  const [selectedOs, setSelectedOs] = useState<PromoOs>(detectVisitorOs);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [rigImgFailed, setRigImgFailed] = useState(false);

  const osInfo = OS_META[selectedOs];

  return (
    <div
      data-testid="promo-landing-page"
      className="min-h-screen w-full bg-[#09090B] text-[#FAFAFA] overflow-x-hidden"
    >
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#09090B]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#FAFAFA] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
          >
            <KexoLogoMark className="w-6 h-6 shrink-0" />
            <span>Kexo Studio</span>
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-[#A1A1AA]"
          >
            <a
              href="#features"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#download"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Download
            </a>
          </nav>

          <button
            type="button"
            onClick={onLaunchStudio}
            data-testid="promo-launch-studio-header"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FAFAFA] hover:bg-white px-4 py-2 text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B]"
          >
            <span>Open Studio</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="max-w-3xl">
            <p className="text-xs font-medium tracking-wide text-[#A1A1AA]">
              Kexo Studio {KEXO_APP_VERSION} · Windows, macOS &amp; Linux
            </p>

            <h1
              className="mt-4 font-display font-bold tracking-tight text-[#FAFAFA] leading-[1.04]"
              style={{ fontSize: 'clamp(2.4rem, 4.8vw, 4.1rem)' }}
            >
              Capture every frame. Stream like a studio.
            </h1>

            <p className="mt-5 max-w-xl text-base sm:text-lg leading-relaxed text-[#A1A1AA]">
              Direct-to-disk 8K gameplay recording, an invisible click-through HUD, and live
              co-streaming — built into one clean native app.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={onOpenInstallerModal}
                data-testid="promo-hero-download-btn"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] px-6 py-3 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B]"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{osInfo.cta}</span>
              </button>

              <button
                type="button"
                onClick={onLaunchStudio}
                data-testid="promo-hero-open-studio-btn"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.12] px-5 py-3 text-sm font-semibold text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>Open Web Studio</span>
              </button>
            </div>
          </div>

          {/* Primary Showcase Visual */}
          <figure className="mt-10 overflow-hidden rounded-2xl border border-white/[0.09] bg-[#111114]">
            <div className="aspect-[16/9] w-full bg-[#111114]">
              {!heroImgFailed ? (
                <img
                  src={heroStudioPhoto}
                  alt="Kexo Studio dual-monitor broadcast and recording workspace"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full bg-[#111114] flex items-center justify-center text-sm text-[#A1A1AA]">
                  Kexo Studio
                </div>
              )}
            </div>
          </figure>

          {/* 4-Column Proof Strip */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-8 border-y border-white/[0.08] py-8">
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#FAFAFA] tabular-nums">
                8K · 120 FPS
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Hardware-accelerated capture</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#FAFAFA] tabular-nums">
                100+ GB
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Direct-to-disk recording</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#FAFAFA]">
                Invisible HUD
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Click-through, in-game only</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#FAFAFA]">
                Cloud Sync
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Settings &amp; shortcuts synced</p>
            </div>
          </div>
        </section>

        {/* Core Features */}
        <section id="features" className="mx-auto max-w-6xl px-6 py-16 lg:py-20">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-[#E11D48]">Built for Creators</p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#FAFAFA]">
              Everything you need. Nothing in your way.
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-6">
            <article className="lg:col-span-2 rounded-2xl bg-[#111114] border border-white/[0.08] p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">01</p>
                <h3 className="mt-2 font-display text-xl font-bold text-[#FAFAFA]">
                  Direct-to-Disk &amp; Dual-Canvas Recording
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA] max-w-xl">
                  Record marathon sessions straight to your drive with zero memory buildup, while
                  capturing a ready-to-post 9:16 vertical clip alongside your widescreen master.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#D4D4D8]">
                16:9 + 9:16 simultaneous · Crash-safe disk writer
              </p>
            </article>

            <article className="rounded-2xl bg-[#111114] border border-white/[0.08] p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">02</p>
                <h3 className="mt-2 font-display text-xl font-bold text-[#FAFAFA]">
                  Invisible In-Game HUD
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Appears only when you are in-game or recording — transparent, click-through, and
                  completely hidden from viewers.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#A1A1AA]">
                Auto game detect · Global hotkeys
              </p>
            </article>

            <article className="rounded-2xl bg-[#111114] border border-white/[0.08] p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">03</p>
                <h3 className="mt-2 font-display text-xl font-bold text-[#FAFAFA]">
                  Live Co-Stream &amp; Pro Camera
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Bring teammates onto your scene with a QR link, frame your facecam cleanly, and
                  remove green screens in real time.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#A1A1AA]">
                Guest Cam · Dual-Cam · Chroma Key
              </p>
            </article>

            <article className="lg:col-span-2 rounded-2xl bg-[#111114] border border-white/[0.08] p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">04</p>
                <h3 className="mt-2 font-display text-xl font-bold text-[#FAFAFA]">
                  Cloud Sync &amp; Instant Clip Finishing
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA] max-w-xl">
                  Sign in once to sync your shortcuts, presets, scenes, and audio mixer across
                  reinstalls, then cut dead air and package chapters in one click.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#D4D4D8]">
                Auto Cloud Sync · Built-in Auto-Updates · Waveform Trimmer
              </p>
            </article>
          </div>
        </section>

        {/* Native Download Showcase */}
        <section
          id="download"
          className="border-t border-white/[0.08] bg-[#0C0C0F]"
        >
          <div className="mx-auto max-w-6xl px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111114] min-h-[280px]">
              {!rigImgFailed ? (
                <img
                  src={deskRigPhoto}
                  alt="Creator desk with vertical side monitor, camera, and audio interface"
                  referrerPolicy="no-referrer"
                  onError={() => setRigImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center text-sm text-[#A1A1AA]">
                  Creator Desk Setup
                </div>
              )}
            </div>

            <div
              data-testid="promo-download-card"
              className="lg:col-span-5 flex flex-col justify-between gap-8 rounded-2xl bg-[#111114] border border-white/[0.08] p-7"
            >
              <div>
                <p className="text-xs font-medium text-[#E11D48]">Native Desktop App</p>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#FAFAFA]">
                  Ready on your desktop.
                </h2>

                {/* OS Selector */}
                <div
                  role="tablist"
                  aria-label="Choose Operating System"
                  className="mt-6 inline-flex items-center gap-1 rounded-lg bg-[#09090B] border border-white/[0.08] p-1"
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

                <p className="mt-5 text-sm leading-relaxed text-[#A1A1AA]">
                  {osInfo.subtitle}
                </p>

                <p className="mt-4 font-mono text-xs text-[#71717A]">
                  v{KEXO_APP_VERSION} · {osInfo.packageLabel}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.08] pt-6">
                <button
                  type="button"
                  onClick={onOpenInstallerModal}
                  data-testid="promo-section-download-btn"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] px-5 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>{osInfo.cta}</span>
                </button>
                <button
                  type="button"
                  onClick={onLaunchStudio}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] px-4 py-2.5 text-sm font-medium text-[#E4E4E7] transition-colors whitespace-nowrap"
                >
                  <span>Open Web Studio</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/[0.08] bg-[#09090B]">
        <div className="mx-auto max-w-6xl px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#71717A]">
          <div className="inline-flex items-center gap-2">
            <KexoLogoMark className="w-5 h-5 shrink-0" />
            <span className="font-display text-sm font-bold text-[#FAFAFA]">Kexo Studio</span>
            <span aria-hidden="true">·</span>
            <span>v{KEXO_APP_VERSION}</span>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <a href="#features" className="hover:text-[#FAFAFA] transition-colors">
              Features
            </a>
            <a href="#download" className="hover:text-[#FAFAFA] transition-colors">
              Download
            </a>
            <button
              type="button"
              onClick={onLaunchStudio}
              className="text-[#FAFAFA] font-medium hover:underline"
            >
              Open Studio
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
