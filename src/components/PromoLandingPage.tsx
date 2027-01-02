import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Download,
  Laptop,
  Mic,
  Monitor,
  ShieldCheck,
  Sliders,
  Sparkles,
  Terminal,
} from 'lucide-react';
import heroCommandPhoto from '../assets/images/promo_broadcast_command_1798197902512.jpg';
import audioStudioPhoto from '../assets/images/promo_audio_studio_1798197902457.jpg';
import mobileDeckPhoto from '../assets/images/promo_phone_front_deck_1798886944103.jpg';
import deskRigPhoto from '../assets/images/kexo_promo_desk_rig_1797689205860.jpg';
import { KEXO_APP_VERSION } from '../utils/desktopInstaller';
import { KexoLogoMark } from './KexoIcons';

type PromoOs = 'windows' | 'macos' | 'linux';
type SuitePillarId = 'autopilot' | 'capture' | 'audio' | 'broadcast';
type ExperiencePreviewMode = 'simple' | 'pro';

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
      'Windows 10 & 11 (64-bit) native desktop app shipping with bundled static FFmpeg GPU capture, Simple & Pro Studio modes, 5-Second Sound Check, Auto-Protect FPS, and zero-setup WASAPI audio.',
    packageLabel: 'NSIS Installer (.exe) & Portable',
    hardwareNote: 'DXGI · scale_cuda · NVENC · AMD AMF · Intel QSV · AV1',
  },
  macos: {
    label: 'macOS',
    cta: 'Download for macOS',
    subtitle:
      'Universal native app for Apple Silicon (M1–M4) and Intel Macs with VideoToolbox hardware encoding, Silent Auto-Pilot, global hotkeys, and built-in auto-updates.',
    packageLabel: 'Universal (.dmg)',
    hardwareNote: 'ScreenCaptureKit · Apple VideoToolbox · HEVC / H.264',
  },
  linux: {
    label: 'Linux',
    cta: 'Download for Linux',
    subtitle:
      'Native desktop build for Ubuntu, Fedora, Arch, and SteamOS with bundled static FFmpeg, direct NVMe recording, and atomic disk settings persistence.',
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
    id: 'autopilot',
    tabLabel: '01. Zero-Config Simple Mode',
    eyebrow: 'Built for Day-One Creators',
    headline: 'Open the app, press Record, and get OBS-grade 16:9 quality automatically.',
    summary:
      'Kexo eliminates bitrate calculators, encoder dropdowns, and audio routing headaches. Silent Auto-Pilot tunes your PC in the background while Auto-Protect guards your game FPS live.',
    metrics: [
      { value: '0 Settings', label: 'Silent first-launch GPU & SSD calibration' },
      { value: '5 Seconds', label: 'Guided voice & game audio sound check' },
      { value: '1 Click', label: 'Instant switch between Simple & Pro Studio' },
    ],
    items: [
      {
        title: 'Silent First-Launch Auto-Pilot',
        detail:
          'Automatically probes your GPU hardware encoders, monitor refresh rate, and SSD speed to configure distortion-free 16:9 60 FPS capture with plain-English readiness.',
        spec: 'Auto-Tuned 16:9 · 1-Click Re-Tune PC',
      },
      {
        title: 'Auto-Protect Game FPS Guardrail',
        detail:
          'Watches live encoder speed and frame pacing during intense fights—automatically easing background encoder effort to Safe Gaming (P1) so your game never stutters.',
        spec: 'Self-healing P1 fallback · Zero dropped sessions',
      },
      {
        title: 'Visual 16:9 Scene Layout Cards',
        detail:
          'Switch between Game + Facecam, Clean Gameplay, Co-Stream Duo, and Animated Intro using clear 16:9 miniature layout cards instead of abstract layer trees.',
        spec: '16:9 Fit / Fill · Zero aspect stretch',
      },
      {
        title: 'Destination-Named 1-Click Exports',
        detail:
          'Every finished recording features direct buttons for YouTube 16:9 master export, Discord <10 MB auto-fit compression, and Shorts / TikTok 9:16 vertical framing.',
        spec: 'YouTube 16:9 · Discord <10 MB · Shorts 9:16',
      },
    ],
  },
  {
    id: 'capture',
    tabLabel: '02. Native 8K120 GPU Engine',
    eyebrow: 'Full-Hardware PC Architecture',
    headline: 'Hardware-direct DXGI capture with a real-time 360 Hz in-game FPS HUD.',
    summary:
      'Bundled native FFmpeg pipes frames directly from GPU VRAM through hardware scaling and CQP/ICQ encoding straight to NVMe storage—keeping 100% of your competitive frame rate.',
    metrics: [
      { value: '8K · 120 FPS', label: 'Direct hardware GPU capture ceiling' },
      { value: 'Up to 360 Hz', label: 'Uncapped real-time In-Game FPS HUD' },
      { value: 'MKV → MP4', label: 'Crash-proof recording + instant remux' },
    ],
    items: [
      {
        title: 'Multi-Monitor DXGI & GPU VRAM Scaling',
        detail:
          'Target any display by index with dup_frames=1 constant pacing and downscale inside GPU VRAM via scale_cuda—eliminating CPU copies and false overload alerts.',
        spec: 'ddagrab · output_idx · scale_cuda',
      },
      {
        title: 'Real-Time 360 Hz Capture-Excluded HUD',
        detail:
          'Track true uncapped game FPS, frame-time ms, and encoder health on a transparent click-through Windows overlay that stays completely invisible in your videos.',
        spec: 'WDA_EXCLUDEFROMCAPTURE · 2 Hz live sync',
      },
      {
        title: 'Crash-Proof MKV & OBS Hybrid MP4',
        detail:
          'Record marathon sessions into resilient MKV or fragmented Hybrid MP4 containers that auto-finalize losslessly to universal +faststart MP4 on stop.',
        spec: 'Zero corrupt files · Mid-session crash rescue',
      },
      {
        title: '0% Preview GPU & Distortion-Free 16:9',
        detail:
          'Halt background preview rendering completely while in-game and automatically fit 21:9 Ultrawide or 16:10 laptop screens cleanly into 16:9 widescreen.',
        spec: '0 Hz preview sleep · 16:9 safe-zone grid',
      },
    ],
  },
  {
    id: 'audio',
    tabLabel: '03. 5s Sound Check & WASAPI',
    eyebrow: 'Zero-Setup Broadcast Audio',
    headline: 'Perfectly balanced voice and game sound in 5 seconds—no virtual cables.',
    summary:
      'Speak normally for 5 seconds and let Kexo set microphone gain, room noise cleanup, vocal compression, and automatic game ducking on top of a drift-free 48 kHz WASAPI pipe.',
    metrics: [
      { value: '48 kHz · 320k', label: 'Off-main-thread AudioWorklet WASAPI pipe' },
      { value: '3 Tracks', label: 'Isolated Game, Discord & Mic MP4 streams' },
      { value: '-9 dB Duck', label: 'Automatic game volume dip when you speak' },
    ],
    items: [
      {
        title: '5-Second Guided Sound Check',
        detail:
          'Measures your real vocal peak and room hum, plays back a 5-second test sample, and balances My Voice and Game Sound automatically in a single click.',
        spec: 'Peak & floor analysis · Instant test playback',
      },
      {
        title: 'Zero-Setup Native WASAPI Loopback',
        detail:
          'Captures bit-perfect native Windows game audio straight from your headphones or speakers at 0.0 dB with asynchronous drift compensation and USB hot-plug recovery.',
        spec: 'Direct WASAPI · Zero virtual cables',
      },
      {
        title: '3-Track Isolated MP4 Stems',
        detail:
          'Writes Game Audio (Track 1), Discord Voice (Track 2), and Microphone (Track 3) into one edit-ready MP4 for Premiere Pro or DaVinci Resolve.',
        spec: 'Discrete NLE tracks · Per-app routing',
      },
      {
        title: 'RNNoise AI Cleanup & VOD Music Split',
        detail:
          'Eliminates mechanical keyboard clicks and fan hum with RNNoise + Noise Gate, while excluding background music from saved Twitch VOD archives.',
        spec: 'RNNoise · Compressor · DMCA-safe VOD track',
      },
    ],
  },
  {
    id: 'broadcast',
    tabLabel: '04. 2K60 Live & Instant Ship',
    eyebrow: 'Streaming, Phone Deck & Finishing',
    headline: 'Broadcast 2K 60 FPS live and ship clips without opening another app.',
    summary:
      'Stream to YouTube, Twitch, Kick, and SRT with automatic Dynamic Bitrate protection, control scenes from your phone over Wi-Fi QR, and cut highlights losslessly in ~1 second.',
    metrics: [
      { value: '2K · 60 FPS', label: 'Enhanced RTMP (HEVC / AV1) & SRT live' },
      { value: '~1s Trim', label: 'Lossless FFmpeg stream-copy clipper' },
      { value: '<10 MB', label: '1-click Discord clip auto-compression' },
    ],
    items: [
      {
        title: 'Enhanced RTMP (HEVC / AV1) & Dynamic Bitrate',
        detail:
          'Probe real upload headroom before going live, stream 1440p60 HEVC/AV1 alongside a local CQP master, and ride out ISP congestion without dropped connections.',
        spec: 'DBR hysteresis · R / E / N live stats bar',
      },
      {
        title: 'Phone QR Stream Deck & WebRTC Guest Cam',
        detail:
          'Scan a local Wi-Fi QR code to trigger scenes, markers, and macros from any phone with zero login—or bring co-streamers onto your canvas via peer-to-peer WebRTC.',
        spec: 'Local Wi-Fi QR · P2P WebRTC co-stream',
      },
      {
        title: '~1s Lossless Trimmer & Cinema Theater',
        detail:
          'Step frame-by-frame (-1f / +1f) in the Cinema Theater Player, grab full-res PNG stills, auto-cut dead air, burn Word-Pop captions, and design 16:9 or 9:16 thumbnails.',
        spec: 'Waveform scrub · Auto-Clipper queue',
      },
      {
        title: 'Permanent Login & Self-Healing Disk Vault',
        detail:
          'Pins desktop origin port 41731 and mirrors your scenes, audio calibration, and presets atomically with .bak recovery across every restart and app update.',
        spec: 'Atomic JSON vault · Smart SSD quota',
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
    capability: 'First-Time Setup',
    kexo: 'Silent Auto-Pilot + Simple Mode + 5-Second Sound Check (ready in 1 click)',
    legacy: 'Manual encoder bitrates, canvas scaling math & audio device routing',
  },
  {
    capability: 'In-Game FPS Protection',
    kexo: 'Native DXGI + scale_cuda + Auto-Protect FPS self-healing + 0% Preview GPU',
    legacy: 'Preview GPU contention and unexpected mid-match encoder overload',
  },
  {
    capability: 'In-Game FPS & Telemetry HUD',
    kexo: 'Uncapped 360 Hz live game FPS + encoder FPS on a capture-excluded HUD',
    legacy: 'Requires separate RivaTuner/Afterburner OSD or shows up inside recordings',
  },
  {
    capability: 'Game & Mic Audio',
    kexo: 'Zero-setup WASAPI (0.0 dB), 3 isolated MP4 tracks, RNNoise & Auto-Ducking',
    legacy: 'Virtual audio cables, clipping microphones & manual ducking filters',
  },
  {
    capability: '2K 60 FPS Live Broadcast',
    kexo: 'Built-in Enhanced RTMP (HEVC/AV1), SRT, Upload Speed Test & Dynamic Bitrate',
    legacy: 'Third-party plugins and manual stream bitrate guesswork',
  },
  {
    capability: 'Export & Sharing',
    kexo: '1-click YouTube 16:9, Discord <10 MB, Shorts 9:16, ~1s trim & Thumbnail Studio',
    legacy: 'Separate video editor, vertical crop tool & external file compressor',
  },
];

export function PromoLandingPage({
  onLaunchStudio,
  onOpenInstallerModal,
}: PromoLandingPageProps) {
  const [selectedOs, setSelectedOs] = useState<PromoOs>(detectVisitorOs);
  const [activePillarId, setActivePillarId] = useState<SuitePillarId>('autopilot');
  const [previewMode, setPreviewMode] = useState<ExperiencePreviewMode>('simple');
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
      className="min-h-screen w-full kexo-ambient-stage text-[#FAFAFA] overflow-x-hidden flex flex-col"
    >
      {/* Top Navigation — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#09090B]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 font-display text-base sm:text-lg font-bold tracking-tight text-[#FAFAFA] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
          >
            <KexoLogoMark className="w-6 h-6 shrink-0" />
            <span>Kexo Studio</span>
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#A1A1AA]"
          >
            <a
              href="#experience"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Experience
            </a>
            <a
              href="#suite"
              className="hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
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

          <div className="shrink-0">
            <button
              type="button"
              onClick={onLaunchStudio}
              data-testid="promo-launch-studio-header"
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-lg bg-[#FAFAFA] hover:bg-white px-4 py-2 text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B]"
            >
              <span>Open Studio</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Flagship Hero */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-10 pb-14 sm:pt-14 sm:pb-18">
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <p className="text-xs font-medium text-[#A1A1AA] tabular-nums">
              Kexo Studio v{KEXO_APP_VERSION} · Windows, macOS &amp; Linux · Zero-Config Auto-Pilot
            </p>

            <h1
              className="mt-3.5 font-display font-bold tracking-tight text-[#FAFAFA] leading-[1.05] text-balance"
              style={{ fontSize: 'clamp(2.3rem, 4.8vw, 4.1rem)' }}
            >
              Effortless on day one. Unstoppable at 8K 120 FPS.
            </h1>

            <p className="mt-4 max-w-2xl text-sm sm:text-base md:text-lg leading-relaxed text-[#A1A1AA] text-pretty">
              Open Kexo and press Record—Silent Auto-Pilot tunes your GPU for crisp 16:9 gameplay,
              5-Second Sound Check balances your voice and game audio automatically, and 1-Click Pro
              Studio unlocks 3-track WASAPI, 2K60 Enhanced RTMP, and ~1-second lossless clipping
              whenever you want full broadcast power.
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
              Bundled FFmpeg GPU engine · Free &amp; offline-ready ·{' '}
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
          <figure className="mx-auto mt-8 sm:mt-10 overflow-hidden rounded-2xl kexo-panel">
            <div className="aspect-[16/9] w-full bg-[#111114]">
              {!heroImgFailed ? (
                <img
                  src={heroCommandPhoto}
                  alt="Kexo Studio flagship dual-monitor 16:9 broadcast desk running 2K60 gameplay capture and live mixer"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full bg-gradient-to-br from-[#14161F] to-[#09090B] flex flex-col items-center justify-center gap-2 text-sm text-[#A1A1AA]">
                  <KexoLogoMark className="w-10 h-10" />
                  <span>Kexo Studio 16:9 Broadcast Command Workspace</span>
                </div>
              )}
            </div>
          </figure>

          {/* 4-Column Quantified Proof Strip */}
          <div className="mt-10 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-8 border-y border-white/[0.08] py-8 text-center">
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                0 Settings
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Silent Auto-Pilot &amp; 5-Sec Sound Check</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                8K · 120 FPS
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Direct DXGI, NVENC, AMF, QSV &amp; AV1</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                360 Hz HUD
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">Live in-game FPS &amp; Auto-Protect guard</p>
            </div>
            <div>
              <p className="font-mono text-lg sm:text-2xl font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                1-Click Ship
              </p>
              <p className="mt-1.5 text-xs text-[#A1A1AA]">YouTube 16:9, Discord &lt;10 MB &amp; Shorts 9:16</p>
            </div>
          </div>
        </section>

        {/* Interactive Dual-Experience Showcase: Simple Mode vs. Pro Studio */}
        <section id="experience" className="mx-auto max-w-6xl px-4 sm:px-6 py-12 sm:py-18">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium text-[#E11D48]">Two Workspaces, One Engine</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#FAFAFA] text-balance">
              Simple enough for your first clip. Deep enough for a tournament broadcast.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#A1A1AA]">
              Beginners never see an intimidating encoder tree, while seasoned streamers get every
              OBS-grade control in a single click.
            </p>
          </div>

          <div className="mt-8 flex justify-center">
            <div
              role="tablist"
              aria-label="Preview Studio Experience Mode"
              className="inline-flex items-center gap-1 rounded-xl bg-[#111116] border border-white/[0.09] p-1.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === 'simple'}
                data-testid="promo-mode-preview-simple"
                onClick={() => setPreviewMode('simple')}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  previewMode === 'simple'
                    ? 'bg-[#FAFAFA] text-[#09090B]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Simple Mode (Default)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === 'pro'}
                data-testid="promo-mode-preview-pro"
                onClick={() => setPreviewMode('pro')}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  previewMode === 'pro'
                    ? 'bg-[#FAFAFA] text-[#09090B]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pro Studio (1-Click)</span>
              </button>
            </div>
          </div>

          <div
            data-testid="promo-mode-preview-panel"
            className="mt-7 rounded-2xl kexo-panel p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
          >
            {previewMode === 'simple' ? (
              <>
                <div className="lg:col-span-5 space-y-4">
                  <p className="text-xs font-medium text-emerald-400">
                    Zero-Knowledge Default · Ready Out of the Box
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#FAFAFA] text-balance">
                    No bitrates, no CQP jargon, no audio routing guesswork.
                  </h3>
                  <p className="text-sm leading-relaxed text-[#A1A1AA]">
                    Simple Mode centers your spacious 16:9 widescreen preview above visual scene
                    layout cards, two plain-English audio sliders, a 5-Second Guided Sound Check,
                    and an always-on FPS guardrail.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={onLaunchStudio}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#FAFAFA] hover:bg-white px-4 py-2.5 text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap"
                    >
                      <span>Try Simple Mode Now</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-xl bg-[#0D0E13] border border-white/[0.07] p-4 space-y-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    <h4 className="font-display text-sm font-semibold text-[#FAFAFA]">
                      Auto-Pilot Readiness
                    </h4>
                    <p className="text-xs leading-relaxed text-[#A1A1AA]">
                      Displays plain-English status like &ldquo;Auto-Tuned · 1440p 16:9 · 60 FPS ·
                      Space for 18 hrs&rdquo; with 1-click Re-Tune PC.
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0D0E13] border border-white/[0.07] p-4 space-y-2">
                    <Mic className="w-4 h-4 text-sky-400" aria-hidden="true" />
                    <h4 className="font-display text-sm font-semibold text-[#FAFAFA]">
                      5-Sec Sound Check
                    </h4>
                    <p className="text-xs leading-relaxed text-[#A1A1AA]">
                      Speak for 5 seconds—Kexo sets My Voice, Game Sound, RNNoise cleanup, and
                      auto-ducking so gunfire never drowns you out.
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0D0E13] border border-white/[0.07] p-4 space-y-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    <h4 className="font-display text-sm font-semibold text-[#FAFAFA]">
                      Auto-Protect FPS
                    </h4>
                    <p className="text-xs leading-relaxed text-[#A1A1AA]">
                      Automatically steps background encoder load to Safe Gaming (P1) if a heavy
                      fight ever threatens your in-game frame rate.
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="lg:col-span-5 space-y-4">
                  <p className="text-xs font-medium text-sky-400">
                    Full Broadcast Command · Zero Compromises
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#FAFAFA] text-balance">
                    Every OBS-grade scene, encoder, and multi-track DSP control.
                  </h3>
                  <p className="text-sm leading-relaxed text-[#A1A1AA]">
                    Flip to Pro Studio from the top workspace bar to access multi-layer Scenes &amp;
                    Sources, 16:9 PiP corner snaps, per-channel Noise Gate/Compressor/Limiter chains,
                    Multi-Action Macros, and live R / E / N pipeline telemetry.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={onLaunchStudio}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#FAFAFA] hover:bg-white px-4 py-2.5 text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap"
                    >
                      <span>Explore Pro Studio</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-xl bg-[#0D0E13] border border-white/[0.07] p-4 space-y-2">
                    <Monitor className="w-4 h-4 text-sky-400" aria-hidden="true" />
                    <h4 className="font-display text-sm font-semibold text-[#FAFAFA]">
                      16:9 Compositor &amp; PiP
                    </h4>
                    <p className="text-xs leading-relaxed text-[#A1A1AA]">
                      16:9 Fit/Fill/Stretch framing, rule-of-thirds safe-zone overlay, 1-click
                      corner PiP snaps, chroma key, and OBS .json import.
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0D0E13] border border-white/[0.07] p-4 space-y-2">
                    <Sliders className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    <h4 className="font-display text-sm font-semibold text-[#FAFAFA]">
                      NVENC P1–P5 &amp; AV1
                    </h4>
                    <p className="text-xs leading-relaxed text-[#A1A1AA]">
                      Choose Safe Gaming P1, OBS Balanced P4, Max Detail P5, Dual-NVENC Split, Hybrid
                      MP4, and CQP/CBR up to 8K 120 FPS.
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0D0E13] border border-white/[0.07] p-4 space-y-2">
                    <Mic className="w-4 h-4 text-[#FB7185]" aria-hidden="true" />
                    <h4 className="font-display text-sm font-semibold text-[#FAFAFA]">
                      3-Track NLE Audio
                    </h4>
                    <p className="text-xs leading-relaxed text-[#A1A1AA]">
                      Discrete 48 kHz Game, Discord, and Mic MP4 tracks plus Twitch VOD music
                      exclusion and nanosecond sync offsets.
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Interactive 4-Pillar Full-Suite Explorer */}
        <section
          id="suite"
          className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20 border-t border-white/[0.08]"
        >
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-medium text-[#E11D48]">Complete Creator Platform</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#FAFAFA] text-balance">
              Everything you need to capture, stream, mix, and ship.
            </h2>
          </div>

          {/* Pillar Selector Tabs */}
          <div className="mt-8 sm:mt-10 flex justify-center">
            <div
              role="tablist"
              aria-label="Kexo Studio Platform Capabilities"
              className="inline-flex flex-wrap sm:flex-nowrap items-center justify-center gap-1.5 rounded-xl bg-[#111116] border border-white/[0.08] p-1.5 max-w-full"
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
            <div className="lg:col-span-5 rounded-2xl kexo-panel p-6 sm:p-8 flex flex-col justify-between gap-8">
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
                  <div
                    key={metric.label}
                    className="flex flex-col lg:flex-row lg:items-baseline lg:justify-between gap-1"
                  >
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
                  className="rounded-2xl kexo-panel p-6 flex flex-col justify-between gap-5"
                >
                  <div>
                    <h4 className="font-display text-base font-bold text-[#FAFAFA]">
                      {item.title}
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">{item.detail}</p>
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
              Studio audio, wireless phone control, and 1-click publishing.
            </h2>
          </div>

          <div className="mt-10 sm:mt-12 grid grid-cols-1 md:grid-cols-12 gap-6">
            {/* Large Photography Card 1: Audio Studio */}
            <article className="md:col-span-7 overflow-hidden rounded-2xl kexo-panel flex flex-col">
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
                  <div className="h-full w-full bg-gradient-to-br from-[#14161F] to-[#09090B] flex items-center justify-center text-sm text-[#A1A1AA]">
                    5-Second Sound Check &amp; 3-Track Native WASAPI Audio
                  </div>
                )}
              </div>
              <div className="p-6 sm:p-7 flex flex-col justify-between gap-4 flex-1">
                <div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                    5-Second Sound Check &amp; 3-Track Native WASAPI
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                    Speak for 5 seconds to lock in clean vocal headroom, RNNoise fan/keyboard
                    removal, and automatic game ducking—while capturing bit-perfect 0.0 dB WASAPI
                    system audio and discrete Game, Discord, and Mic MP4 stems.
                  </p>
                </div>
                <p className="border-t border-white/[0.06] pt-3.5 font-mono text-xs text-[#D4D4D8]">
                  5s Guided Calibration · 48 kHz WASAPI · Track 1 Game · Track 2 Discord · Track 3 Mic
                </p>
              </div>
            </article>

            {/* Large Photography Card 2: Phone Remote Stream Deck */}
            <article className="md:col-span-5 overflow-hidden rounded-2xl kexo-panel flex flex-col">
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
                  <div className="h-full w-full bg-gradient-to-br from-[#14161F] to-[#09090B] flex items-center justify-center text-sm text-[#A1A1AA]">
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
                    teammates live onto your 16:9 stage via peer-to-peer WebRTC.
                  </p>
                </div>
                <p className="border-t border-white/[0.06] pt-3.5 font-mono text-xs text-[#D4D4D8]">
                  Local Wi-Fi QR · Zero Login · P2P WebRTC Co-Stream
                </p>
              </div>
            </article>

            {/* Typographic Card 3: Invisible 360 Hz HUD & FPS Guard */}
            <article className="md:col-span-6 rounded-2xl kexo-panel p-6 sm:p-8 flex flex-col justify-between gap-5">
              <div>
                <p className="text-xs font-medium text-[#A1A1AA]">In-Game Telemetry &amp; Protection</p>
                <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                  Capture-Excluded 360 Hz HUD &amp; Auto-Protect FPS
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Monitor uncapped real-time In-Game FPS, Recording Encoder FPS, frame-time graphs,
                  and CPU/GPU temps on a click-through Windows overlay that never appears in your
                  footage—paired with live self-healing protection that keeps gameplay silky smooth.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 font-mono text-xs text-[#D4D4D8]">
                WDA_EXCLUDEFROMCAPTURE · 360 Hz Game FPS · Auto-Protect Guard
              </p>
            </article>

            {/* Typographic Card 4: Destination Exports & Vault */}
            <article className="md:col-span-6 rounded-2xl kexo-panel p-6 sm:p-8 flex flex-col justify-between gap-5">
              <div>
                <p className="text-xs font-medium text-[#A1A1AA]">Destination Finishing &amp; Permanent Vault</p>
                <h3 className="mt-2 font-display text-lg sm:text-xl font-bold text-[#FAFAFA]">
                  YouTube 16:9, Discord &lt;10 MB, Shorts 9:16 &amp; Zero-Reset Updates
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                  Export finished videos by destination instead of file codec: 1-click YouTube 16:9
                  masters, automatic Discord &lt;10 MB compression, and vertical 9:16 Shorts with
                  Word-Pop captions—while every login, scene, and preset persists safely in an
                  atomic disk vault.
                </p>
              </div>
              <p className="border-t border-white/[0.06] pt-4 font-mono text-xs text-[#D4D4D8]">
                ~1s Lossless Cut · Cinema Theater Frame Grab · Atomic .bak Vault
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
              Zero-setup simplicity with native OBS-grade GPU throughput.
            </h2>
          </div>

          <div className="mt-10 overflow-hidden rounded-2xl kexo-panel">
            <div className="hidden md:grid md:grid-cols-12 border-b border-white/[0.08] bg-[#0D0D11] px-6 py-3.5 text-xs font-medium text-[#A1A1AA]">
              <div className="col-span-3">Workflow Stage</div>
              <div className="col-span-5 text-[#FAFAFA] tabular-nums">
                Kexo Studio v{KEXO_APP_VERSION}
              </div>
              <div className="col-span-4">Traditional Multi-App Setup</div>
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
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{row.kexo}</span>
                  </div>
                  <div className="md:col-span-4 text-sm text-[#71717A]">{row.legacy}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Native Download Showcase — Balanced 12-Col Split */}
        <section id="download" className="border-t border-white/[0.08] bg-[#0B0C10]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20 lg:py-24">
            <div className="mx-auto max-w-xl text-center">
              <p className="text-xs font-medium text-[#E11D48]">Native Desktop Suite</p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-[#FAFAFA] text-balance">
                Built for Windows, macOS &amp; Linux.
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
              <div className="lg:col-span-7 overflow-hidden rounded-2xl kexo-panel aspect-[16/10] lg:aspect-auto lg:min-h-[380px]">
                {!rigImgFailed ? (
                  <img
                    src={deskRigPhoto}
                    alt="Creator desk with vertical side monitor, camera, and audio interface"
                    referrerPolicy="no-referrer"
                    onError={() => setRigImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full bg-gradient-to-br from-[#14161F] to-[#09090B] flex items-center justify-center text-sm text-[#A1A1AA]">
                    Creator Dual-Monitor Desk Setup
                  </div>
                )}
              </div>

              <div
                data-testid="promo-download-card"
                className="lg:col-span-5 flex flex-col items-center justify-between gap-7 rounded-2xl kexo-panel p-6 sm:p-8 text-center"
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
            <a href="#experience" className="hover:text-[#FAFAFA] transition-colors">
              Experience
            </a>
            <a href="#suite" className="hover:text-[#FAFAFA] transition-colors">
              Capabilities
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
