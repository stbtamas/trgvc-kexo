import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Download,
  Laptop,
  Monitor,
  Terminal,
} from 'lucide-react';
import heroCommandPhoto from '../assets/images/promo_broadcast_command_1798197902512.jpg';
import audioStudioPhoto from '../assets/images/promo_audio_studio_1798197902457.jpg';
import mobileDeckPhoto from '../assets/images/promo_mobile_deck_1798197903810.jpg';
import deskRigPhoto from '../assets/images/kexo_promo_desk_rig_1797689205860.jpg';
import { KEXO_APP_VERSION } from '../utils/desktopInstaller';
import { KexoLogoMark } from './KexoIcons';

type PromoOs = 'windows' | 'macos' | 'linux';
type SuitePillarId = 'capture' | 'broadcast' | 'audio' | 'studio';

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
      'Windows 10 & 11 (64-bit) native desktop app with 1-click built-in FFmpeg GPU engine, zero-setup WASAPI audio, capture-excluded HUD, and permanent settings vault.',
    packageLabel: 'NSIS Installer (.exe) & Portable',
    hardwareNote: 'DXGI · scale_cuda · NVENC · AMD AMF · Intel QSV · AV1',
  },
  macos: {
    label: 'macOS',
    cta: 'Download for macOS',
    subtitle:
      'Universal native app for Apple Silicon (M1–M4) and Intel Macs with VideoToolbox hardware encoding, global hotkeys, and built-in auto-updates.',
    packageLabel: 'Universal (.dmg)',
    hardwareNote: 'ScreenCaptureKit · Apple VideoToolbox · HEVC / H.264',
  },
  linux: {
    label: 'Linux',
    cta: 'Download for Linux',
    subtitle:
      'Native desktop build for Ubuntu, Fedora, Arch, and SteamOS with 1-click static FFmpeg setup, direct NVMe streaming, and persistent local config vault.',
    packageLabel: 'AppImage & .deb (x64)',
    hardwareNote: 'PipeWire / X11 · VA-API · NVENC · Vulkan Video',
  },
};

interface SuiteFeatureItem {
  title: string;
  detail: string;
  spec: string;
}

interface SuitePillar {
  id: SuitePillarId;
  tabLabel: string;
  eyebrow: string;
  headline: string;
  summary: string;
  metrics: { value: string; label: string }[];
  items: SuiteFeatureItem[];
}

const SUITE_PILLARS: SuitePillar[] = [
  {
    id: 'capture',
    tabLabel: '01 · Native Capture',
    eyebrow: 'Full-Hardware PC Engine',
    headline: 'Hardware-direct capture engineered to keep 100% of your in-game FPS.',
    summary:
      'Bypass browser bottlenecks completely. Kexo pipes frames directly from your GPU display surface through hardware scaling and CQP/ICQ encoding straight to NVMe storage.',
    metrics: [
      { value: '8K · 120 FPS', label: 'Direct hardware capture ceiling' },
      { value: '0% Preview GPU', label: '1-click preview kill & auto-pause' },
      { value: 'MKV → MP4', label: 'Crash-proof write + instant remux' },
    ],
    items: [
      {
        title: 'Multi-Monitor DXGI & GPU VRAM Scaling',
        detail:
          'Pick any display by index and downscale 4K or 1440p gameplay inside GPU VRAM via scale_cuda—eliminating CPU frame copies and encoder overload warnings.',
        spec: 'ddagrab · output_idx · scale_cuda',
      },
      {
        title: 'Crash-Proof MKV + Auto-Remux to MP4',
        detail:
          'Write long sessions safely into resilient MKV containers, then automatically remux losslessly to edit-ready MP4 the moment recording stops.',
        spec: 'Zero corrupt files · FFmpeg -c copy',
      },
      {
        title: 'CQP / ICQ Quality & HDR10 Tone-Mapping',
        detail:
          'Constant-quality NVENC, AMF, QSV, VideoToolbox, and AV1 encoding shrinks SSD files by 30–50% while automatically preserving contrast on HDR monitors.',
        spec: '4 Smart Presets · Hable / Mobius HDR',
      },
      {
        title: 'Low-RAM Replay Ring & Per-Game Profiles',
        detail:
          'Auto-detect running games to switch bitrate, FPS, and scenes on launch, while rolling replay buffers stream directly to SSD instead of eating system RAM.',
        spec: '100 GB+ NVMe · Auto Game Detect',
      },
    ],
  },
  {
    id: 'broadcast',
    tabLabel: '02 · 2K60 Broadcast',
    eyebrow: 'Direct GPU Live Streaming',
    headline: 'Razor-sharp 2K 60 FPS streams with built-in network protection.',
    summary:
      'Go live on YouTube, Twitch, Kick, and TikTok Live simultaneously from one GPU pipeline—with automatic upload testing, congestion recovery, and privacy safeguards.',
    metrics: [
      { value: '2K · 60 FPS', label: 'Enhanced RTMP HEVC & AV1 ingest' },
      { value: 'Dual-Encode', label: 'Stream bitrate + clean CQP local master' },
      { value: 'Auto-Guard', label: 'Exponential reconnect + congestion guard' },
    ],
    items: [
      {
        title: 'Enhanced RTMP (HEVC / AV1) & SRT',
        detail:
          'Deliver twice the visual detail per megabit on YouTube 1440p60 with hardware HEVC or AV1, or broadcast over ultra-low-latency SRT links.',
        spec: 'YouTube · Twitch · Kick · SRT',
      },
      {
        title: '1-Click Bandwidth Test & Congestion Guard',
        detail:
          'Measure real upload stability before going live, automatically lock safe headroom, and recover cleanly from ISP drops with exponential backoff reconnect.',
        spec: 'Live RTT monitor · Auto-reconnect',
      },
      {
        title: 'Simultaneous Dual-Encode & Alt+Tab Guard',
        detail:
          'Stream at platform-safe CBR while recording a high-bitrate CQP master locally—and automatically freeze or blur the feed the instant you Alt+Tab.',
        spec: 'Dual output · Alt+Tab privacy',
      },
      {
        title: 'Animated Scenes, OBS Import & Vertical Chat',
        detail:
          'Import existing OBS Studio scene collections in seconds, run animated TRGVC broadcast overlays, and dock live multi-platform chat on a vertical side monitor.',
        spec: 'OBS .json import · 1080×1920 layout',
      },
    ],
  },
  {
    id: 'audio',
    tabLabel: '03 · Audio & Mixing',
    eyebrow: 'Zero-Setup Broadcast Audio',
    headline: 'Native game sound at 0.0 dB—with isolated tracks for editing.',
    summary:
      'No virtual cables, no Stereo Mix hacks, and no muffled browser capture. Kexo grabs pristine 48 kHz Windows WASAPI system audio automatically and isolates every voice.',
    metrics: [
      { value: '48 kHz · 320k', label: 'Bit-perfect native WASAPI pipe' },
      { value: '3 Tracks', label: 'Isolated Game, Discord & Mic streams' },
      { value: 'RNNoise DSP', label: 'Real-time voice gate, comp & ducking' },
    ],
    items: [
      {
        title: 'Zero-Setup Native WASAPI Loopback',
        detail:
          'Capture the exact native audio stream leaving your speakers or gaming headset automatically at 0.0 dB gain with sub-10 ms sync.',
        spec: 'Direct WASAPI · Zero virtual cables',
      },
      {
        title: '3-Track Multi-Stream MP4 Recording',
        detail:
          'Write Game Audio (Track 1), Discord/Chat (Track 2), and Microphone (Track 3) into a single MP4 ready for Premiere Pro or DaVinci Resolve.',
        spec: 'Discrete tracks · NLE-ready timeline',
      },
      {
        title: 'Real-Time Voice Chain & Auto-Ducking',
        detail:
          'Clean keyboard and fan noise with RNNoise suppression, tighten vocals with Noise Gate and Compressor, and duck gameplay automatically when you speak.',
        spec: 'RNNoise · Gate · Compressor · Ducking',
      },
      {
        title: 'Twitch VOD Music Exclusion',
        detail:
          'Route background music exclusively to your live broadcast mix while stripping it cleanly from saved VOD and archive tracks.',
        spec: 'DMCA-safe VOD split · Live VU meters',
      },
    ],
  },
  {
    id: 'studio',
    tabLabel: '04 · Studio, HUD & Vault',
    eyebrow: 'Control, Overlays & Post-Production',
    headline: 'Every overlay, macro, and publishing tool inside one workspace.',
    summary:
      'From click-through in-game telemetry and phone QR deck control to ~1-second lossless clipping and permanent disk settings persistence across every update.',
    metrics: [
      { value: '~1s Trim', label: 'Native FFmpeg lossless stream-copy' },
      { value: '<10 MB', label: '1-click Discord clip compression' },
      { value: 'Port 41731', label: 'Pinned origin + atomic disk vault' },
    ],
    items: [
      {
        title: 'Resizable Workspace & Capture-Excluded HUD',
        detail:
          'Snap collapsible docks onto narrow side monitors, jump anywhere with Ctrl+K, and monitor FPS, timer, and P99 frame-time on a click-through WDA HUD invisible to viewers.',
        spec: 'Ctrl+K Palette · WDA HUD · Input Overlay',
      },
      {
        title: 'Auto-Clipper & Multi-Action Macro Sequencer',
        detail:
          'Stamp Kill, Clutch, or Victory markers live, batch-merge multi-kill windows into SSD clips, and chain scene switches, mic mute, SFX, and alerts on one hotkey.',
        spec: 'Global F-keys · Multi-step macros',
      },
      {
        title: 'Thumbnail Studio, Chapters & Discord <10 MB',
        detail:
          'Scrub any frame to export 16:9 YouTube or 9:16 TikTok covers, compress highlights under 10 MB for Discord, and auto-prune unstarred footage with Smart SSD Quota.',
        spec: '16:9 / 9:16 Covers · Smart SSD Quota',
      },
      {
        title: 'Permanent Login & Disk Settings Vault',
        detail:
          'Your account session, scenes, audio routing, and hardware presets persist atomically in your OS userData vault and never reset after restarts or app updates.',
        spec: 'Atomic JSON Vault · Optional Cloud Sync',
      },
    ],
  },
];

const COMPARISON_ROWS: {
  capability: string;
  kexo: string;
  legacy: string;
}[] = [
  {
    capability: 'GPU Capture & Scaling',
    kexo: 'Native DXGI + scale_cuda VRAM scaling + 1-click Preview Kill (0% GPU)',
    legacy: 'CPU frame copies, manual canvas scaling & preview overhead',
  },
  {
    capability: 'Native Game Audio',
    kexo: 'Zero-setup WASAPI loopback (0.0 dB) + 3 isolated Game/Discord/Mic tracks',
    legacy: 'Virtual audio cables, Stereo Mix routing & sync drift',
  },
  {
    capability: '2K 60 FPS Live Streaming',
    kexo: 'Built-in Enhanced RTMP (HEVC/AV1), SRT, Bandwidth Test & Auto-Reconnect',
    legacy: 'Third-party plugins & manual bitrate trial-and-error',
  },
  {
    capability: 'Crash Protection',
    kexo: 'Automatic MKV recording with instant lossless MP4 auto-remux on stop',
    legacy: 'Manual remux step or unplayable MP4 after crashes',
  },
  {
    capability: 'Clips, Covers & Discord',
    kexo: 'Built-in ~1s lossless trim, Auto-Clipper, Thumbnail Studio & <10 MB export',
    legacy: 'Export to separate editor, cover designer & file compressor',
  },
  {
    capability: 'Updates & Settings Vault',
    kexo: 'Pinned desktop origin + atomic disk vault keeps login & presets intact',
    legacy: 'Manual profile backups and frequent re-authentication',
  },
];

export function PromoLandingPage({
  onLaunchStudio,
  onOpenInstallerModal,
}: PromoLandingPageProps) {
  const [selectedOs, setSelectedOs] = useState<PromoOs>(detectVisitorOs);
  const [activePillarId, setActivePillarId] = useState<SuitePillarId>('capture');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [audioImgFailed, setAudioImgFailed] = useState(false);
  const [deckImgFailed, setDeckImgFailed] = useState(false);
  const [rigImgFailed, setRigImgFailed] = useState(false);

  const osInfo = OS_META[selectedOs];
  const activePillar =
    SUITE_PILLARS.find((pillar) => pillar.id === activePillarId) ?? SUITE_PILLARS[0];

  return (
    <div
      data-testid="promo-landing-page"
      className="min-h-screen w-full bg-[#09090B] text-[#FAFAFA] overflow-x-hidden flex flex-col"
    >
      {/* Top Navigation — Strict 3-Zone Centered Contract */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#09090B]/95 backdrop-blur-md">
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-2 md:grid-cols-[1fr_auto_1fr] items-center gap-6 px-4 sm:px-6">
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
              href="#suite"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Suite
            </a>
            <a
              href="#studio"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Audio &amp; Deck
            </a>
            <a
              href="#compare"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Compare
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
        {/* Flagship Full-App Hero */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-10 pb-14 sm:pt-14 sm:pb-18">
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <p className="text-xs font-medium tracking-wide text-[#A1A1AA]">
              Kexo Studio v{KEXO_APP_VERSION} · Native Broadcast Suite for Windows, macOS &amp; Linux
            </p>

            <h1
              className="mt-3.5 font-display font-bold tracking-tight text-[#FAFAFA] leading-[1.04] text-balance"
              style={{ fontSize: 'clamp(2.25rem, 4.9vw, 4.15rem)' }}
            >
              The native studio built for{' '}
              <span className="whitespace-nowrap">full-speed</span> PC gaming.
            </h1>

            <p className="mt-4 max-w-2xl text-sm sm:text-base md:text-lg leading-relaxed text-[#A1A1AA] text-pretty">
              Capture up to 8K 120 FPS straight from GPU VRAM, broadcast razor-sharp 2K 60 FPS via
              Enhanced RTMP or SRT, mix zero-setup 3-track WASAPI audio, and trim clips losslessly
              in ~1 second—all inside one lightweight desktop app.
            </p>

            <div className="mt-7 flex w-full sm:w-auto flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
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
                <span>Open Studio Workspace</span>
              </button>
            </div>

            <p className="mt-4 text-xs text-[#A1A1AA]">
              Free &amp; offline-ready · 1-click FFmpeg GPU installer ·{' '}
              <a
                href="/docs.html"
                data-testid="promo-hero-docs-link"
                className="text-[#FAFAFA] underline-offset-4 hover:underline"
              >
                Read Documentation
              </a>
            </p>
          </div>

          {/* Dominant 16:9 Flagship Visual */}
          <figure className="mx-auto mt-8 sm:mt-10 overflow-hidden rounded-xl sm:rounded-2xl border border-white/[0.09] bg-[#111114]">
            <div className="aspect-[16/9] w-full bg-[#111114]">
              {!heroImgFailed ? (
                <img
                  src={heroCommandPhoto}
                  alt="Kexo Studio flagship dual-monitor broadcast desk running 2K60 gameplay capture and live mixer"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full bg-[#111114] flex items-center justify-center text-sm text-[#A1A1AA]">
                  Kexo Studio Broadcast Command Desk
                </div>
              )}
            </div>
          </figure>

          {/* 4-Column Quantified Full-App Proof Strip */}
          <div className="mt-10 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-8 border-y border-white/[0.08] py-8 text-center">
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                8K · 120 FPS
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Direct NVENC, AMF, QSV &amp; AV1 capture</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                2K · 60 FPS Live
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Enhanced RTMP HEVC/AV1, SRT &amp; Dual-Encode</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                0% Preview GPU
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">1-click preview kill &amp; in-game auto-pause</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                3-Track · 48 kHz
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Native WASAPI Game, Discord &amp; Mic tracks</p>
            </div>
          </div>
        </section>

        {/* Interactive 4-Pillar Full-Suite Explorer */}
        <section id="suite" className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium text-[#E11D48]">Complete Broadcast Suite</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#FAFAFA] text-balance">
              Everything you need to capture, stream, mix, and ship.
            </h2>
          </div>

          {/* Pillar Selector Tabs */}
          <div className="mt-8 sm:mt-10 flex justify-center">
            <div
              role="tablist"
              aria-label="Kexo Studio Platform Pillars"
              className="inline-flex flex-wrap sm:flex-nowrap items-center justify-center gap-1.5 rounded-xl bg-[#111114] border border-white/[0.08] p-1.5 max-w-full"
            >
              {SUITE_PILLARS.map((pillar) => {
                const active = pillar.id === activePillar.id;
                return (
                  <button
                    key={pillar.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`promo-suite-tab-${pillar.id}`}
                    onClick={() => setActivePillarId(pillar.id)}
                    className={`rounded-lg px-3.5 sm:px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                      active
                        ? 'bg-[#FAFAFA] text-[#09090B]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {pillar.tabLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Pillar Asymmetric 12-Col Showcase */}
          <div
            role="tabpanel"
            data-testid={`promo-suite-panel-${activePillar.id}`}
            className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
          >
            <div className="lg:col-span-5 rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-8 flex flex-col justify-between gap-8">
              <div>
                <p className="text-xs font-medium text-[#E11D48]">{activePillar.eyebrow}</p>
                <h3 className="mt-2.5 font-display text-xl sm:text-2xl font-bold tracking-tight text-[#FAFAFA] text-balance">
                  {activePillar.headline}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">
                  {activePillar.summary}
                </p>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-4 border-t border-white/[0.08] pt-6">
                {activePillar.metrics.map((metric) => (
                  <div key={metric.label} className="flex flex-col lg:flex-row lg:items-baseline lg:justify-between gap-1">
                    <dt className="text-xs text-[#71717A]">{metric.label}</dt>
                    <dd className="font-mono text-sm font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                      {metric.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
              {activePillar.items.map((item) => (
                <article
                  key={item.title}
                  className="rounded-2xl bg-[#111114] border border-white/[0.08] p-6 flex flex-col justify-between gap-5"
                >
                  <div>
                    <h4 className="font-display text-base font-bold text-[#FAFAFA]">
                      {item.title}
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                      {item.detail}
                    </p>
                  </div>
                  <p className="border-t border-white/[0.06] pt-3.5 font-mono text-[11px] text-[#D4D4D8]">
                    {item.spec}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Visual Editorial Deep-Dive Bento — Audio, Phone Deck, HUD & Vault */}
        <section
          id="studio"
          className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20 border-t border-white/[0.08]"
        >
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium text-[#E11D48]">Hardware-First Craft</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#FAFAFA] text-balance">
              Studio audio, wireless phone control, and instant post-production.
            </h2>
          </div>

          <div className="mt-10 sm:mt-12 grid grid-cols-1 md:grid-cols-12 gap-6">
            {/* Large Photography Card 1: Audio Studio */}
            <article className="md:col-span-7 overflow-hidden rounded-2xl bg-[#111114] border border-white/[0.08] flex flex-col">
              <div className="aspect-[16/9] md:aspect-auto md:h-[340px] w-full bg-[#0D0D10] overflow-hidden border-b border-white/[0.06]">
                {!audioImgFailed ? (
                  <img
                    src={audioStudioPhoto}
                    alt="Broadcast XLR microphone, anodized audio interface, and studio headphones"
                    referrerPolicy="no-referrer"
                    onError={() => setAudioImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full flex items-center justify-center text-sm text-[#A1A1AA]">
                    Studio 3-Track Native Audio
                  </div>
                )}
              </div>
              <div className="p-6 sm:p-7 flex flex-col justify-between gap-4 flex-1">
                <div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                    Zero-Setup Native WASAPI &amp; 3-Track Isolation
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                    Capture bit-perfect native game audio directly from your playback device at
                    0.0 dB—no Stereo Mix or virtual audio cables. Separate Game, Discord, and
                    Microphone onto discrete MP4 tracks with real-time RNNoise, gate, compressor,
                    auto-ducking, and Twitch VOD music exclusion.
                  </p>
                </div>
                <p className="border-t border-white/[0.06] pt-3.5 font-mono text-xs text-[#D4D4D8]">
                  48 kHz WASAPI · Track 1 Game · Track 2 Discord · Track 3 Mic
                </p>
              </div>
            </article>

            {/* Large Photography Card 2: Phone Remote Stream Deck */}
            <article className="md:col-span-5 overflow-hidden rounded-2xl bg-[#111114] border border-white/[0.08] flex flex-col">
              <div className="aspect-[4/3] md:aspect-auto md:h-[340px] w-full bg-[#0D0D10] overflow-hidden border-b border-white/[0.06]">
                {!deckImgFailed ? (
                  <img
                    src={mobileDeckPhoto}
                    alt="Smartphone running Kexo Studio tactile wireless QR remote stream deck next to mechanical keyboard"
                    referrerPolicy="no-referrer"
                    onError={() => setDeckImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full flex items-center justify-center text-sm text-[#A1A1AA]">
                    Phone QR Wireless Stream Deck
                  </div>
                )}
              </div>
              <div className="p-6 sm:p-7 flex flex-col justify-between gap-4 flex-1">
                <div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                    Phone QR Stream Deck &amp; WebRTC Guest Cam
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                    Scan a local Wi-Fi QR code to turn any iPhone or Android into a tactile
                    zero-login control deck for scenes, recording, markers, and macros—or drop
                    teammates live onto your canvas via peer-to-peer WebRTC.
                  </p>
                </div>
                <p className="border-t border-white/[0.06] pt-3.5 font-mono text-xs text-[#D4D4D8]">
                  Local Wi-Fi QR · Zero Login · P2P WebRTC Co-Stream
                </p>
              </div>
            </article>

            {/* Typographic Card 3: Invisible HUD & Macros */}
            <article className="md:col-span-6 rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-8 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">IN-GAME OVERLAYS &amp; AUTOMATION</p>
                <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                  Capture-Excluded HUD, Input Overlay &amp; Multi-Action Macros
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  See live recording status, FPS, CPU/GPU temperatures, and P99 frame-time graphs
                  on a transparent click-through Windows overlay that stays completely invisible to
                  viewers. Show real-time WASD, mouse, or Xbox/PS5 controller inputs on stream, and
                  fire multi-step macros with a single global hotkey.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 font-mono text-xs text-[#D4D4D8]">
                WDA_EXCLUDEFROMCAPTURE · WASD/Gamepad Overlay · Global Hotkeys
              </p>
            </article>

            {/* Typographic Card 4: Post-Production & Persistence */}
            <article className="md:col-span-6 rounded-2xl bg-[#111114] border border-white/[0.08] p-6 sm:p-8 flex flex-col justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-[#71717A]">FINISHING &amp; PERMANENT VAULT</p>
                <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                  ~1s Lossless Clipping, Thumbnail Studio &amp; Zero-Reset Updates
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Auto-merge tagged kills and clutches, trim gigabyte recordings in ~1 second via
                  native stream-copy, design 16:9 YouTube or 9:16 TikTok covers, and shrink clips
                  under 10 MB for Discord. Every account session, scene, and preset stays locked in
                  an atomic disk vault across restarts and updates.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 font-mono text-xs text-[#D4D4D8]">
                Auto-Clipper · Discord &lt;10 MB · Atomic Disk Vault + Cloud Sync
              </p>
            </article>
          </div>
        </section>

        {/* Clean Factual Architecture Comparison */}
        <section
          id="compare"
          className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20 border-t border-white/[0.08]"
        >
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium text-[#E11D48]">Why Creators Switch</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#FAFAFA] text-balance">
              One native GPU pipeline instead of five fragile tools.
            </h2>
          </div>

          <div className="mt-10 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111114]">
            <div className="hidden md:grid md:grid-cols-12 border-b border-white/[0.08] bg-[#0D0D10] px-6 py-3.5 text-xs font-mono uppercase tracking-wider text-[#71717A]">
              <div className="col-span-3">Capability</div>
              <div className="col-span-5 text-[#FAFAFA]">Kexo Studio v{KEXO_APP_VERSION}</div>
              <div className="col-span-4">Multi-App Setup</div>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {COMPARISON_ROWS.map((row) => (
                <div
                  key={row.capability}
                  className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 px-5 sm:px-6 py-5 items-start"
                >
                  <div className="md:col-span-3 font-display text-sm font-semibold text-[#FAFAFA]">
                    {row.capability}
                  </div>
                  <div className="md:col-span-5 flex items-start gap-2.5 text-sm text-[#E4E4E7]">
                    <Check
                      className="w-4 h-4 text-[#E11D48] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{row.kexo}</span>
                  </div>
                  <div className="md:col-span-4 text-sm text-[#71717A]">{row.legacy}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3-Step End-to-End Creator Workflow */}
        <section
          id="workflow"
          className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20 border-t border-white/[0.08]"
        >
          <div className="mx-auto max-w-2xl text-center mb-10 sm:mb-12">
            <p className="text-xs font-medium text-[#E11D48]">End-to-End Pipeline</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#FAFAFA] text-balance">
              From first frame to published clip without leaving Kexo.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
            <div className="text-center md:text-left">
              <p className="font-mono text-xs text-[#E11D48]">01 · Capture</p>
              <h3 className="mt-2 font-display text-lg font-bold text-[#FAFAFA]">
                Launch any game at full FPS
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                Kexo detects your game, applies your per-game profile, kills preview GPU load, and
                streams hardware-encoded MKV footage with 3-track WASAPI audio straight to SSD.
              </p>
            </div>

            <div className="text-center md:text-left">
              <p className="font-mono text-xs text-[#E11D48]">02 · Broadcast</p>
              <h3 className="mt-2 font-display text-lg font-bold text-[#FAFAFA]">
                Stream 2K 60 FPS with confidence
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                Verify upload headroom with a 1-click speed test, go live via Enhanced RTMP or SRT
                with automatic reconnect, and control scenes or macros from your phone QR deck.
              </p>
            </div>

            <div className="text-center md:text-left">
              <p className="font-mono text-xs text-[#E11D48]">03 · Ship</p>
              <h3 className="mt-2 font-display text-lg font-bold text-[#FAFAFA]">
                Clip, cover, and share in seconds
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                Auto-remux to MP4 on stop, trim clutches losslessly in ~1 second, render 16:9 or
                9:16 thumbnails, compress clips under 10 MB for Discord, and export chapters.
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
                Built for Windows, macOS &amp; Linux.
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
              <div className="lg:col-span-7 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111114] aspect-[16/10] lg:aspect-auto lg:min-h-[380px]">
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

                  <p className="mt-4 font-mono text-xs text-[#D4D4D8] tabular-nums">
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
                      <span>Open Studio</span>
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
            <span className="tabular-nums">v{KEXO_APP_VERSION}</span>
            <span aria-hidden="true">·</span>
            <span>TRGVC</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6">
            <a href="#suite" className="hover:text-[#FAFAFA] transition-colors">
              Suite
            </a>
            <a href="#studio" className="hover:text-[#FAFAFA] transition-colors">
              Audio &amp; Deck
            </a>
            <a href="#compare" className="hover:text-[#FAFAFA] transition-colors">
              Compare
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
