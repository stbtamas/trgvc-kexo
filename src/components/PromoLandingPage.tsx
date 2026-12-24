import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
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
    hardwareNote: string;
  }
> = {
  windows: {
    label: 'Windows',
    cta: 'Download for Windows',
    subtitle:
      'Windows 10 & 11 (64-bit) with 1-click built-in FFmpeg NVENC/AMF/QSV capture, capture-excluded click-through HUD, and built-in auto-updates.',
    packageLabel: 'NSIS Installer (.exe) & Portable',
    hardwareNote: 'DXGI · NVENC · AMD AMF · Intel QSV · AV1',
  },
  macos: {
    label: 'macOS',
    cta: 'Download for macOS',
    subtitle:
      'Universal app for Apple Silicon (M1–M4) and Intel Macs with VideoToolbox hardware capture, global hotkeys, and built-in auto-updates.',
    packageLabel: 'Universal (.dmg)',
    hardwareNote: 'ScreenCaptureKit · Apple VideoToolbox · HEVC / H.264',
  },
  linux: {
    label: 'Linux',
    cta: 'Download for Linux',
    subtitle:
      'Ready for Ubuntu, Fedora, Arch, and SteamOS with 1-click static FFmpeg setup, direct NVMe disk streaming, and zero browser dependency.',
    packageLabel: 'AppImage & .deb (x64)',
    hardwareNote: 'PipeWire / X11 · VA-API · NVENC · Vulkan Video',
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
      {/* Top Navigation — Strict 3-Zone Centered Contract */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#09090B]/95 backdrop-blur-md">
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-2 md:grid-cols-[1fr_auto_1fr] items-center gap-8 px-4 sm:px-6">
          <a
            href="#top"
            className="justify-self-start inline-flex items-center gap-2.5 font-display text-base sm:text-lg font-bold tracking-tight text-[#FAFAFA] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
          >
            <KexoLogoMark className="w-6 h-6 shrink-0" />
            <span>Kexo Studio</span>
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center justify-center gap-7 text-sm font-medium text-[#A1A1AA]"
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
              Workflow
            </a>
            <a
              href="/docs.html"
              data-testid="promo-nav-docs"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Docs
            </a>
            <a
              href="#download"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Download
            </a>
          </nav>

          <div className="justify-self-end shrink-0">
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
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-12 pb-16 sm:pt-18 sm:pb-22 lg:pt-20">
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <p className="text-xs font-medium tracking-wide text-[#A1A1AA]">
              Kexo Studio {KEXO_APP_VERSION} · Windows, macOS &amp; Linux
            </p>

            <h1
              className="mt-4 font-display font-bold tracking-tight text-[#FAFAFA] leading-[1.05] text-balance"
              style={{ fontSize: 'clamp(2.25rem, 5vw, 4.25rem)' }}
            >
              Record at 120 FPS. Stream in native 2K 60 FPS.
            </h1>

            <p className="mt-5 max-w-xl text-sm sm:text-base md:text-lg leading-relaxed text-[#A1A1AA] text-pretty">
              Zero-overhead CQP GPU recording, 2K 60fps YouTube &amp; SRT streaming with Simultaneous
              Dual-Encode, Auto-Freeze on Alt+Tab, HDR10 tone-mapping, and 3-track Game/Discord/Mic
              audio in one native desktop app.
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

            <p className="mt-4 text-xs text-[#A1A1AA]">
              Free &amp; offline-ready ·{' '}
              <a
                href="/docs.html"
                data-testid="promo-hero-docs-link"
                className="text-[#FAFAFA] underline-offset-4 hover:underline"
              >
                Read Documentation
              </a>
            </p>
          </div>

          {/* Dominant 16:9 Showcase Visual */}
          <figure className="mx-auto mt-10 sm:mt-14 overflow-hidden rounded-xl sm:rounded-2xl border border-white/[0.09] bg-[#111114]">
            <div className="aspect-[16/9] w-full bg-[#111114]">
              {!heroImgFailed ? (
                <img
                  src={heroStudioPhoto}
                  alt="Kexo Studio dual-monitor gameplay recording and broadcast workspace"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full bg-[#111114] flex items-center justify-center text-sm text-[#A1A1AA]">
                  Kexo Studio Broadcast Workspace
                </div>
              )}
            </div>
          </figure>

          {/* 4-Column Quantified Proof Strip */}
          <div className="mt-10 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-8 border-y border-white/[0.08] py-8 text-center">
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                2K · 60 FPS Live
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">YouTube, SRT &amp; Dual-Encode CQP</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                Alt+Tab Guard
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Auto-freeze &amp; HDR10 tone-mapping</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] whitespace-nowrap">
                3-Track Audio
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Game, Discord &amp; Mic · ~1s lossless cut</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] whitespace-nowrap">
                0% Preview GPU
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Auto-pause preview &amp; 4 Smart Presets</p>
            </div>
          </div>
        </section>

        {/* Core Capabilities — Asymmetric Editorial Bento Grid */}
        <section id="features" className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium text-[#E11D48]">Engineered for Gameplay</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#FAFAFA] text-balance">
              Every tool built in. Nothing slowing your frames.
            </h2>
          </div>

          <div className="mt-10 sm:mt-12 grid grid-cols-1 md:grid-cols-12 gap-5 sm:gap-6">
            <article className="md:col-span-7 rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <p className="font-mono text-xs text-[#71717A]">01</p>
                <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                  Zero-Overhead CQP GPU Capture &amp; Auto-Pause Preview
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Hardware CQP/ICQ encoding (NVENC, AMF, QSV, VideoToolbox, AV1) cuts SSD file sizes
                  by 30–50% while boosting fast-action clarity, and Auto-Pause Preview sleeps
                  background rendering so your game keeps 100% GPU FPS.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#D4D4D8]">
                4 Hardware Smart Presets · Low-RAM Disk Replay Ring · Smart SSD Quota
              </p>
            </article>

            <article className="md:col-span-5 rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <p className="font-mono text-xs text-[#71717A]">02</p>
                <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                  Resizable 2027 Workspace &amp; Invisible HUD
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Resize smoothly down to side-monitor or split-screen widths with draggable
                  collapsible docks, clean menus, Ctrl+K Quick Jump, Simple/Advanced settings, and
                  a capture-excluded click-through in-game HUD.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#D4D4D8]">
                Ctrl+K Command Palette · Code-Split Fast Boot · WDA HUD
              </p>
            </article>

            <article className="md:col-span-4 rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">03</p>
                <h3 className="mt-2 font-display text-lg font-bold text-[#FAFAFA]">
                  Instant Lossless Trimming &amp; Auto-Clipper
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Trim clips in ~1 second using native FFmpeg stream-copy with 0% quality loss,
                  auto-merge tagged kills and clutches, and trigger Multi-Action Macros in one key.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#D4D4D8]">
                FFmpeg -c copy · Ctrl+Alt+1–4 · Batch Auto-Clipper
              </p>
            </article>

            <article className="md:col-span-4 rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">04</p>
                <h3 className="mt-2 font-display text-lg font-bold text-[#FAFAFA]">
                  Multi-Track Game + Mic Audio &amp; DSP
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Record Game Audio (Track 1) and Microphone (Track 2) onto separate streams inside
                  one MP4 for Premiere or DaVinci Resolve, with RNNoise, ducking, and VOD exclusion.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#D4D4D8]">
                Track 1 Game · Track 2 Mic · RNNoise + Ducking
              </p>
            </article>

            <article className="md:col-span-4 rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">05</p>
                <h3 className="mt-2 font-display text-lg font-bold text-[#FAFAFA]">
                  Multi-Stream, Thumbnails &amp; Discord &lt;10 MB
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Broadcast to YouTube, Twitch, Kick, and TikTok Live with Phone QR Deck and WebRTC
                  guest cam, then build 16:9 / 9:16 thumbnails or compress clips under 10 MB.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 text-xs font-mono text-[#D4D4D8]">
                Multi-RTMP · Thumbnail Studio · Cloud Sync
              </p>
            </article>
          </div>
        </section>

        {/* Clean 3-Step Creator Workflow Strip */}
        <section
          id="workflow"
          className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20 border-t border-white/[0.08]"
        >
          <div className="mx-auto max-w-2xl text-center mb-10 sm:mb-12">
            <p className="text-xs font-medium text-[#E11D48]">End-to-End Pipeline</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#FAFAFA] text-balance">
              From first frame to published clip without switching apps.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
            <div className="text-center md:text-left">
              <p className="font-mono text-xs text-[#E11D48]">01 · Capture</p>
              <h3 className="mt-2 font-display text-lg font-bold text-[#FAFAFA]">
                Launch any game
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                Kexo detects your running game, reveals the transparent click-through HUD, and
                streams hardware-encoded 2K/4K/8K footage directly to your SSD.
              </p>
            </div>

            <div className="text-center md:text-left">
              <p className="font-mono text-xs text-[#E11D48]">02 · Broadcast</p>
              <h3 className="mt-2 font-display text-lg font-bold text-[#FAFAFA]">
                Control live from anywhere
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                Trigger Multi-Action Macros or switch scenes from your phone via zero-login Wi-Fi
                QR, add WebRTC teammates, and multi-stream across platforms.
              </p>
            </div>

            <div className="text-center md:text-left">
              <p className="font-mono text-xs text-[#E11D48]">03 · Publish</p>
              <h3 className="mt-2 font-display text-lg font-bold text-[#FAFAFA]">
                Finish clips in seconds
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                Auto-trim tagged clutches, build 16:9 or 9:16 thumbnails, compress clips under
                10 MB for Discord, and export timestamped YouTube chapters in one click.
              </p>
            </div>
          </div>
        </section>

        {/* Native Download Showcase — Balanced 12-Col Split */}
        <section id="download" className="border-t border-white/[0.08] bg-[#0C0C0F]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20 lg:py-24">
            <div className="mx-auto max-w-xl text-center">
              <p className="text-xs font-medium text-[#E11D48]">Native Desktop App</p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#FAFAFA] text-balance">
                Ready on Windows, macOS &amp; Linux.
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
              <div className="lg:col-span-7 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111114] aspect-[16/10] lg:aspect-auto lg:min-h-[360px]">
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
                className="lg:col-span-5 flex flex-col items-center justify-between gap-7 rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-8 text-center"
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

                  <p className="mt-4 font-mono text-xs text-[#D4D4D8]">
                    v{KEXO_APP_VERSION} · {osInfo.packageLabel}
                  </p>
                  <p className="mt-1.5 font-mono text-[11px] text-[#71717A]">
                    {osInfo.hardwareNote}
                  </p>
                </div>

                <div className="flex w-full flex-col gap-3 border-t border-white/[0.08] pt-6">
                  <button
                    type="button"
                    onClick={onOpenInstallerModal}
                    data-testid="promo-section-download-btn"
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] px-5 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>{osInfo.cta}</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={onLaunchStudio}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] px-3 py-2.5 text-xs font-medium text-[#E4E4E7] transition-colors whitespace-nowrap"
                    >
                      <span>Web Studio</span>
                    </button>
                    <a
                      href="/docs.html"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.1] px-3 py-2.5 text-xs font-medium text-[#E4E4E7] transition-colors whitespace-nowrap"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Docs</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Centered Footer */}
      <footer className="border-t border-white/[0.08] bg-[#09090B]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left text-xs text-[#71717A]">
          <div className="inline-flex items-center gap-2">
            <KexoLogoMark className="w-5 h-5 shrink-0" />
            <span className="font-display text-sm font-bold text-[#FAFAFA]">Kexo Studio</span>
            <span aria-hidden="true">·</span>
            <span>v{KEXO_APP_VERSION}</span>
            <span aria-hidden="true">·</span>
            <span>TRGVC</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6">
            <a href="#features" className="hover:text-[#FAFAFA] transition-colors">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-[#FAFAFA] transition-colors">
              Workflow
            </a>
            <a href="/docs.html" className="hover:text-[#FAFAFA] transition-colors">
              Documentation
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
