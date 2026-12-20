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
    subtitle:
      'Windows 10 & 11 (64-bit) with built-in auto-updates, global in-game shortcuts, and transparent HUD.',
    packageLabel: 'Installer (.exe) & Portable',
  },
  macos: {
    label: 'macOS',
    cta: 'Download for macOS',
    subtitle:
      'Universal app for Apple Silicon and Intel Macs with native shortcuts and built-in auto-updates.',
    packageLabel: 'Universal (.dmg)',
  },
  linux: {
    label: 'Linux',
    cta: 'Download for Linux',
    subtitle:
      'Ready for Ubuntu, Fedora, Arch, and SteamOS with zero browser dependency and built-in updates.',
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
      className="min-h-screen w-full bg-[#09090B] text-[#FAFAFA] overflow-x-hidden flex flex-col"
    >
      {/* Top Navigation — True Centered 3-Column Grid on md+ */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#09090B]/95 backdrop-blur-md">
        <div className="mx-auto grid h-16 max-w-5xl grid-cols-2 md:grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 sm:px-6">
          <a
            href="#top"
            className="justify-self-start inline-flex items-center gap-2.5 font-display text-base sm:text-lg font-bold tracking-tight text-[#FAFAFA] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
          >
            <KexoLogoMark className="w-6 h-6 shrink-0" />
            <span>Kexo Studio</span>
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center justify-center gap-8 text-sm font-medium text-[#A1A1AA]"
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

          <div className="justify-self-end">
            <button
              type="button"
              onClick={onLaunchStudio}
              data-testid="promo-launch-studio-header"
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-lg bg-[#FAFAFA] hover:bg-white px-3.5 sm:px-4 py-2 text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B]"
            >
              <span>Open Studio</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Centered Hero */}
        <section className="mx-auto max-w-5xl px-4 sm:px-6 pt-12 pb-14 sm:pt-16 sm:pb-20 lg:pt-20">
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <p className="text-xs font-medium tracking-wide text-[#A1A1AA]">
              Kexo Studio {KEXO_APP_VERSION} · Windows, macOS &amp; Linux
            </p>

            <h1
              className="mt-4 font-display font-bold tracking-tight text-[#FAFAFA] leading-[1.06] text-balance"
              style={{ fontSize: 'clamp(2.1rem, 5vw, 4.15rem)' }}
            >
              Capture every frame. Stream like a studio.
            </h1>

            <p className="mt-5 max-w-xl text-sm sm:text-base md:text-lg leading-relaxed text-[#A1A1AA] text-pretty">
              Direct-to-disk 8K gameplay recording, an invisible click-through HUD, and live
              co-streaming — built into one clean native app.
            </p>

            <div className="mt-8 flex w-full sm:w-auto flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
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
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.12] px-6 py-3 text-sm font-semibold text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>Open Web Studio</span>
              </button>
            </div>
          </div>

          {/* Centered Showcase Visual */}
          <figure className="mx-auto mt-10 sm:mt-12 overflow-hidden rounded-xl sm:rounded-2xl border border-white/[0.09] bg-[#111114]">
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

          {/* Centered 4-Column Proof Strip */}
          <div className="mt-10 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-8 border-y border-white/[0.08] py-8 text-center">
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                8K · 120 FPS
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Hardware-accelerated capture</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                100+ GB
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Direct-to-disk recording</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] whitespace-nowrap">
                Invisible HUD
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Click-through, in-game only</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] whitespace-nowrap">
                Cloud Sync
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Settings &amp; shortcuts synced</p>
            </div>
          </div>
        </section>

        {/* Core Features — Centered Header & Balanced 2x2 Grid */}
        <section id="features" className="mx-auto max-w-5xl px-4 sm:px-6 py-14 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium text-[#E11D48]">Built for Creators</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#FAFAFA] text-balance">
              Everything you need. Nothing in your way.
            </h2>
          </div>

          <div className="mt-10 sm:mt-12 grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
            <article className="rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">01</p>
                <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                  Direct-to-Disk &amp; Dual-Canvas Recording
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Record marathon sessions straight to your drive with zero memory buildup, while
                  capturing a ready-to-post 9:16 vertical clip alongside your widescreen master.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#D4D4D8]">
                16:9 + 9:16 simultaneous · Crash-safe disk writer
              </p>
            </article>

            <article className="rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">02</p>
                <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                  Invisible In-Game HUD
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Appears only when you are in-game or recording — transparent, click-through, and
                  completely hidden from viewers.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#D4D4D8]">
                Auto game detect · Global hotkeys
              </p>
            </article>

            <article className="rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">03</p>
                <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                  Live Co-Stream &amp; Pro Camera
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Bring teammates onto your scene with a QR link, frame your facecam cleanly, and
                  remove green screens in real time.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#D4D4D8]">
                Guest Cam · Dual-Cam · Chroma Key
              </p>
            </article>

            <article className="rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">04</p>
                <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                  Cloud Sync &amp; Instant Clip Finishing
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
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

        {/* Native Download Showcase — Centered Across Every Viewport */}
        <section
          id="download"
          className="border-t border-white/[0.08] bg-[#0C0C0F]"
        >
          <div className="mx-auto max-w-5xl px-4 sm:px-6 py-14 sm:py-20 lg:py-24">
            <div className="mx-auto max-w-xl text-center">
              <p className="text-xs font-medium text-[#E11D48]">Native Desktop App</p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#FAFAFA] text-balance">
                Ready on your desktop.
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
              <div className="lg:col-span-7 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111114] aspect-[16/10] lg:aspect-auto lg:min-h-[340px]">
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
                className="lg:col-span-5 flex flex-col items-center justify-between gap-7 rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-7 text-center"
              >
                <div className="flex flex-col items-center w-full">
                  {/* OS Selector */}
                  <div
                    role="tablist"
                    aria-label="Choose Operating System"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#09090B] border border-white/[0.08] p-1 max-w-full"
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
                          className={`inline-flex items-center gap-1.5 rounded-md px-3 sm:px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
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

                  <p className="mt-5 text-sm leading-relaxed text-[#A1A1AA] max-w-sm">
                    {osInfo.subtitle}
                  </p>

                  <p className="mt-4 font-mono text-xs text-[#71717A]">
                    v{KEXO_APP_VERSION} · {osInfo.packageLabel}
                  </p>
                </div>

                <div className="flex w-full flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-stretch justify-center gap-3 border-t border-white/[0.08] pt-6">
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
          </div>
        </section>
      </main>

      {/* Quiet Centered Footer */}
      <footer className="border-t border-white/[0.08] bg-[#09090B]">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left text-xs text-[#71717A]">
          <div className="inline-flex items-center gap-2">
            <KexoLogoMark className="w-5 h-5 shrink-0" />
            <span className="font-display text-sm font-bold text-[#FAFAFA]">Kexo Studio</span>
            <span aria-hidden="true">·</span>
            <span>v{KEXO_APP_VERSION}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6">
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
