<div align="center">
  <img src="./public/icon.svg" alt="Kexo Studio Aperture-K Logo" width="84" height="84" />
  <h1>Kexo Studio</h1>
  <p>
    <strong>Effortless on Day One. Unstoppable at 8K 120 FPS.</strong><br />
    <span>Zero-Config Simple Mode &amp; 1-Click Pro Broadcast Studio for Windows, macOS &amp; Linux</span>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Version-v2.22.0-E11D48?style=flat-square" alt="Version v2.22.0" />
    <img src="https://img.shields.io/badge/Experience-Simple_Mode_%7C_1--Click_Pro_Studio-10B981?style=flat-square" alt="Simple Mode and Pro Studio" />
    <img src="https://img.shields.io/badge/Engine-Native_DXGI_8K120_%7C_360Hz_HUD_%7C_WASAPI-38BDF8?style=flat-square" alt="Native GPU Capture Engine" />
    <img src="https://img.shields.io/badge/Desktop-Windows_·_macOS_·_Linux-A78BFA?style=flat-square" alt="Windows macOS Linux Desktop App" />
  </p>
  <p>
    <a href="./DOCS.md"><strong>Documentation (DOCS.md)</strong></a> ·
    <a href="./CHANGELOG.md"><strong>Changelog (v2.22.0)</strong></a> ·
    <a href="./.github/workflows/build-native-apps.yml"><strong>3-OS Native Release Pipeline</strong></a>
  </p>
</div>

---

## Why Kexo Studio?

Most recording and streaming apps force creators into an impossible trade-off: **simple clip tools** choke on bitrate, stretch ultrawide monitors, or lack multi-track audio and live streaming—while **broadcast suites** bury newcomers under encoder presets, CQP math, virtual audio cables, and scene layer trees before their first match.

**Kexo Studio v2.22.0** solves both in one native desktop application:
- **Zero-Knowledge Simple Mode (Default)**: Open Kexo and press **Start Recording**. Silent First-Launch Auto-Pilot benchmarks your GPU, display, and SSD automatically, **5-Second Guided Sound Check** balances your voice and game sound in one click, **Visual 16:9 Scene Cards** let you pick layouts visually, and **Auto-Protect Game FPS** self-heals background encoder load if a heavy fight ever spikes GPU usage.
- **1-Click Pro Studio Mode**: Flip the workspace switch anytime to reveal the full OBS-grade 3-pane broadcast console—multi-layer 16:9 scene compositing, **8K 120 FPS** native DXGI (`ddagrab`) + NVENC/AMF/QSV/AV1 capture, **uncapped 360 Hz capture-excluded In-Game FPS HUD**, **3-track isolated WASAPI MP4 audio**, **2K 60 FPS Enhanced RTMP/SRT** live streaming, **Phone QR Stream Deck**, and **~1-second lossless FFmpeg clipping**.

For detailed setup guides, hardware encoder profiles, hotkeys, and troubleshooting, read **[`DOCS.md`](./DOCS.md)** (also served interactively at `/docs.html`).

---

## What's New in v2.22.0

1. **1-Click `Simple | Pro Studio` Workspace Switch**: Launches into a clean, spacious 16:9 widescreen Simple Mode deck (`My Voice`, `Game Sound`, Visual 16:9 Scene Cards, Quick Capture Actions) while keeping the full 3-pane Pro Studio console one click away in the workspace toolbar.
2. **Silent First-Launch Auto-Pilot & Plain-English Outcomes**: Automatically probes GPU silicon encoders, CPU threads, display resolution/refresh rate, and SSD throughput on first launch—translating technical parameters into calm plain-English readiness (`Auto-Tuned for Your PC · 1440p 16:9 · 60 FPS`) with 1-click **`Re-Tune PC`**.
3. **5-Second Guided Sound Check**: Measures your real vocal peak dB and room noise floor dB over 5 seconds (with instant 5s sample playback when a microphone is connected), then calibrates **`My Voice`**, **`Game Sound`**, Noise Gate threshold, RNNoise background cleanup, Vocal Compressor, and `-9 dB` Voice Auto-Ducking in one click.
4. **Live Self-Healing `Auto-Protect Game FPS` Guardrail**: Continuously monitors hardware encoder speed, queue depth, and frame pacing during active gameplay recording and automatically steps background encoder effort down to **`Safe Gaming (P1)` + Eco Preview** if GPU load spikes—keeping your game silky smooth without interrupting the recording.
5. **Visual 16:9 Scene Layout Cards & Destination-Named 1-Click Exports**: Miniature 16:9 schematic scene cards (*Game + Facecam*, *Clean Gameplay*, *Side-by-Side 16:9*, *Co-Stream Duo*, *Animated Intro*) plus 1-click destination exports (**`YouTube 16:9`**, **`Discord <10 MB`**, and **`Shorts / TikTok 9:16`**) across the Recordings Library and Cinema Theater Player.
6. **2027 Spatial Obsidian Redesign**: Specular hairline panels, subtle ambient depth lighting, tabular-numeral telemetry, and a rebuilt interactive Promo Landing Page.

---

## Core Architecture & Platform Capabilities

### 1. Native Full-Hardware GPU Capture & 16:9 Widescreen Engine
- **Bundled Static FFmpeg + Direct DXGI (`ddagrab`)**: Ships with a verified static `ffmpeg` binary inside Windows (`.exe`), macOS (`.dmg`), and Linux (`.AppImage` / `.deb`) installers—capturing directly from GPU VRAM via **NVIDIA NVENC**, **AMD AMF**, **Intel QSV**, **Apple VideoToolbox**, and **VA-API / AV1** up to **8K 120 FPS**.
- **4 OBS NVENC Tuning Profiles**: **Safe Gaming (`P1/P2`, zero lookahead/B-frames)**, **OBS Balanced (`P3/P4` qres 2-pass + Spatial AQ)**, **Max Detail (`P4/P5` 16-frame lookahead + Psychovisual AQ)**, and **Dual-NVENC Split Encode (RTX 4070 Ti+ / RTX 50)**.
- **Distortion-Free 16:9 Widescreen Suite**: Automatically fits `21:9` Ultrawide (`3440×1440`) and `16:10` (`2560×1600`, `1920×1200`) displays cleanly into `16:9` masters without stretching—plus per-source **`16:9 Fit` / `16:9 Fill` / `Stretch`** modes, a non-recorded **16:9 Rule-of-Thirds & 90% Safe-Zone Grid**, and 1-click **`Full / TL / TR / BL / BR`** PiP corner snaps.
- **Crash-Proof MKV Auto-Remux & OBS Hybrid MP4**: Writes resilient `.mkv` or fragmented **Hybrid MP4** (`frag_keyframe+negative_cts_offsets` → `+faststart` auto-finalization) with mid-session DXGI/TDR crash file rescue and `<300 MB` SSD safety reserve.
- **Real-Time 360 Hz Capture-Excluded In-Game HUD (`WDA_EXCLUDEFROMCAPTURE`)**: Displays uncapped live In-Game FPS (up to `360 Hz`), Recording Encoder FPS, frame-time (`ms`), and P99 sparklines on a click-through Windows overlay that never appears in recordings.

### 2. 5-Second Sound Check & Drift-Free 3-Track WASAPI Audio
- **Off-Main-Thread `AudioWorklet` WASAPI Loopback (`0.0 dB`)**: Streams 4-byte-aligned `48 kHz / 320 kbps` stereo PCM with asynchronous clock drift compensation (`aresample=async=1`) and automatic mid-session USB headset hot-plug recovery—zero virtual audio cables required.
- **3-Track Isolated MP4 Stems**: Writes **Track 1: Game Audio**, **Track 2: Discord & Voice**, and **Track 3: Microphone** into a single NLE-ready MP4 for Premiere Pro and DaVinci Resolve.
- **Real-Time Vocal DSP & DMCA-Safe VOD Split**: Guided 5-Second Sound Check, RNNoise AI noise suppression, Noise Gate, Compressor, Brickwall Limiter, Voice Auto-Ducking, and Twitch VOD music exclusion.

### 3. Direct GPU 2K 60 FPS Live Broadcast & Wireless Control
- **Enhanced RTMP (`HEVC` & `AV1`) + SRT (`srt://`)**: Stream razor-sharp 2K 60 FPS to YouTube, Twitch, Kick, TikTok Live, X, and SRT links with a **1-Click Upload Bandwidth Test**, **Simultaneous Dual-Encode** (CBR live stream + CQP local master), and **Auto-Freeze on Alt+Tab**.
- **OBS Dynamic Bitrate (DBR) & 3-Tier `R / E / N` Diagnostics**: Smoothly lowers and recovers live bitrate during ISP upload drops while separating **Rendering Lag (`R`)**, **Encoding Lag (`E`)**, and **Network Drops (`N`)**.
- **Zero-Login Phone QR Stream Deck & WebRTC Guest Cam**: Scan a local Wi-Fi QR code to trigger scenes, markers, and multi-step macros from any phone, dock multi-platform chat on a vertical side monitor, and invite squad mates onto your canvas via peer-to-peer WebRTC.

### 4. Destination Exports, ~1s Lossless Clipping & Self-Healing Vault
- **Destination-Named 1-Click Exports**: Export every capture directly to **`YouTube 16:9`**, **`Discord <10 MB`**, or **`Shorts / TikTok 9:16`** (with Split-Cam framing, Auto-Cut Dead Air, and burned-in Word-Pop captions).
- **Cinema Theater Player, ~1s Lossless Cut & Thumbnail Studio**: Scrub frame-by-frame (`-1f / +1f`), grab full-resolution PNG stills, slice gigabyte files in ~1 second via FFmpeg `-c copy`, design `16:9` / `9:16` covers, and auto-manage disk space with **Smart SSD Quota** (protecting starred clips).
- **Permanent Login & Atomic `.bak` Disk Vault**: Pins desktop `userData` (`Kexo Studio`) and localhost port `41731` while mirroring all settings atomically to `kexo-studio-storage.json` + `.bak` recovery across restarts and updates.

---

## Quick Start

### Prerequisites
- **Node.js 20+** (Node 22 recommended)
- **npm**

### 1. Run Local Server, Landing Page & Studio Workspace
```bash
npm install
cp .env.example .env   # optional
npm run dev
```
Open **`http://localhost:3000`**:
- `/` — Kexo Studio v2.22.0 Interactive Landing Page
- `/docs.html` — Searchable Creator & Developer Documentation Hub
- `/?studio=1` — Kexo Studio Workspace (launches in Simple Mode; click `Pro Studio` anytime)

### 2. Build Standalone Native Desktop Installers
```bash
# Windows 10/11 x64 (One-command PowerShell build on Windows)
.\build-kexo-windows.ps1

# Or cross-platform via npm scripts:
npm --prefix desktop install && npm --prefix desktop run build:win     # Windows .exe Setup + Portable
npm --prefix desktop install && npm --prefix desktop run build:mac     # macOS Universal .dmg
npm --prefix desktop install && npm --prefix desktop run build:linux   # Linux .AppImage + .deb
```

### 3. Type-Check, Unit Tests & Production Build
```bash
# TypeScript strict type-check
npm run lint

# Run all unit test suites (230+ tests)
npx --yes tsx --test src/utils/*.test.ts

# Production web bundle & server start
npm run build
NODE_ENV=production npm start
```

---

## API & Local Companion Endpoints

| Endpoint | Description |
| :--- | :--- |
| `GET /` | Kexo Studio v2.22.0 Interactive Promo Landing Page |
| `GET /docs.html` | Searchable Kexo Studio Documentation Hub |
| `POST /api/stream/bandwidth-probe` | Capped upload probe for 2K60 pre-stream bandwidth testing |
| `GET /setup.exe` | Single-file 64-bit Windows PE32+ Web Launcher + Companion |
| `GET /api/download/setup-info` | Exact byte size, PE32+ checksum, and live SHA-256 hash |
| `GET /api/live-viewers` | Real-time YouTube / Twitch / Kick concurrent viewer counter |
| `GET /api/updates/check` | Auto-updater manifest and GitHub Releases (`v2.22.0`) check |
| `GET /api/network-info` | Local LAN IP detection for Zero-Login Phone QR Stream Deck |

---

## Project Structure

```text
.
├── index.html                           # v2.22.0 Spatial Obsidian landing page (SEO, OpenGraph, Schema.org)
├── DOCS.md                              # Complete creator & broadcast reference manual
├── README.md                            # Project overview, architecture & quick start (v2.22.0)
├── CHANGELOG.md                         # Full release history (v2.0.0 → v2.22.0)
├── build-kexo-windows.ps1               # 1-command Windows native NSIS + Portable .exe builder
├── public/
│   ├── docs.html                        # Standalone searchable documentation web page
│   └── promo-*.jpg                      # Verified flagship studio, audio, phone deck & desk assets
├── server.ts                            # Express server (Vite dev, /setup.exe, bandwidth probe, SSE Phone Deck)
├── desktop/                             # Standalone Electron desktop app (Windows, macOS, Linux)
│   ├── package.json                     # v2.22.0 electron-builder scripts + bundled FFmpeg staging
│   ├── electron-builder.yml             # NSIS, Portable, Universal UDZO DMG, AppImage & DEB config
│   ├── main.cjs                         # DXGI ddagrab GPU engine, 360 Hz HUD sync, WASAPI pipe & .bak vault
│   ├── preload.cjs                      # Secure contextBridge (window.kexoDesktop + sync storage bridge)
│   └── hud.html                         # Capture-excluded click-through 360 Hz In-Game FPS & Telemetry HUD
├── .github/workflows/
│   └── build-native-apps.yml            # 3-OS GitHub Actions native build & Releases auto-publisher
├── src/
│   ├── main.tsx                         # Native storage vault hydration/mirror bootstrap + React root
│   ├── App.tsx                          # Auto-Pilot, Auto-Protect FPS, Sound Check, native engine & cloud sync
│   ├── index.css                        # 2027 Spatial Obsidian theme tokens, specular panels & ambient stage
│   ├── engine/
│   │   ├── canvasCompositor.ts          # 16:9 Fit/Fill compositor, Safe-Zone Grid & Input Overlay
│   │   └── nativeWasapiAudioPipe.ts     # Off-main-thread AudioWorklet 48 kHz WASAPI PCM pump + hot-plug recovery
│   ├── components/
│   │   ├── PromoLandingPage.tsx         # Interactive v2.22.0 landing page (Simple vs. Pro preview & 4-pillar suite)
│   │   ├── StudioView.tsx               # 1-Click Simple | Pro Studio workspace + FPS Guard toggle
│   │   ├── SimpleStudioDeck.tsx         # Zero-config Simple Mode deck & Visual 16:9 Scene Layout Cards
│   │   ├── SoundCheckModal.tsx          # 5-Second Guided Sound Check & 1-click vocal/game auto-balance
│   │   ├── PresetsView.tsx              # Plain-English presets, Auto-Protect FPS toggle & 2s PC Test
│   │   ├── RecordingsView.tsx           # Cinema Theater Player & 1-click YouTube / Discord / Shorts exports
│   │   ├── ClipTrimmerModal.tsx         # ~1s Lossless Cut, 9:16 Split-Cam, Dead-Air Cut & Word-Pop Captions
│   │   ├── LiveStreamView.tsx           # Direct GPU 2K60 Enhanced RTMP/SRT, Speed Test & Dynamic Bitrate
│   │   └── SettingsView.tsx             # Categorized Pro Settings, NVENC P1–P5, Hybrid MP4 & FFmpeg Manager
│   └── utils/
│       ├── creatorAutopilot.ts          # Silent Auto-Pilot, Sound Check math, Auto-Protect FPS & Visual Scene cards
│       └── *.test.ts                    # Pure TypeScript logic modules & node:test suites (230+ tests)
└── firestore.rules                      # Hardened Firestore RBAC & user isolation rules
```

---

## Security & Privacy

- **Zero Exposed Secrets**: Stream keys and SRT passphrases remain masked in memory and are never written into exported configs, logs, or CLI strings.
- **Allowlisted Binary Verification**: Bundled and 1-Click FFmpeg downloads strictly enforce HTTPS host allowlists and local executable verification.
- **Scoped Firestore Isolation**: Cloud sync enforces authenticated user ownership and strict document schema validation.

---

<div align="center">
  Built for creators by <strong>TRGVC</strong> · Kexo Studio v2.22.0
</div>
