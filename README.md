<div align="center">
  <img src="./public/icon.svg" alt="Kexo Studio Aperture-K Logo" width="84" height="84" />
  <h1>Kexo Studio</h1>
  <p>
    <strong>TRGVC Broadcast Suite · Native 8K 120 FPS GPU Gameplay Recorder, Multi-Platform Live Studio &amp; Cross-Platform Desktop App</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Version-v2.15.0-E11D48?style=flat-square" alt="Version v2.15.0" />
    <img src="https://img.shields.io/badge/Capture-8K_120_FPS_CQP_NVENC_%7C_AMF_%7C_QSV_%7C_AV1-10B981?style=flat-square" alt="8K 120 FPS CQP Hardware GPU Capture" />
    <img src="https://img.shields.io/badge/Desktop-Windows_·_macOS_·_Linux-38BDF8?style=flat-square" alt="Windows macOS Linux Desktop App" />
    <img src="https://img.shields.io/badge/Docs-Full_User_Guide-A78BFA?style=flat-square" alt="Full User Documentation" />
  </p>
  <p>
    <a href="./DOCS.md"><strong>Documentation (DOCS.md)</strong></a> ·
    <a href="./CHANGELOG.md"><strong>Changelog</strong></a> ·
    <a href="./.github/workflows/build-native-apps.yml"><strong>3-OS Release Pipeline</strong></a>
  </p>
</div>

---

## Overview

**Kexo Studio** is a distraction-free, obsidian-styled gameplay recorder, live broadcast studio, and clip-finishing suite built for creators in the **TRGVC** ecosystem. Record **60–120 FPS Direct-to-SSD GPU footage** up to 8K, monitor live frame-times on a **transparent click-through in-game HUD**, fire **Multi-Action Macros**, tag clutches with **Auto-Clipper**, broadcast simultaneously across platforms, and export **16:9 / 9:16 thumbnails** or **Discord `<10 MB` clips** from one native app for **Windows, macOS, Linux, and Web**.

For full setup instructions, GPU presets, keyboard shortcuts, and troubleshooting, read the **[Official Documentation (`DOCS.md`)](./DOCS.md)** (also served interactively at `/docs.html`).

---

## What's Inside v2.15.0

### 2K 60fps Pro Live Streaming & Capture Protection Suite
- **Native 2K 60fps Streaming + 1-Click Upload Bandwidth Test** — Built-in pre-stream probe (`/api/stream/bandwidth-probe`) measures real upload Mbps, jitter, and headroom to verify **2560×1440 @ 60fps (14–24 Mbps)** readiness and applies optimal settings in one click.
- **SRT Low-Latency Transport (`srt://`)** — Packet-recovery UDP streaming for 2K60 broadcasts with configurable latency (`120 / 200 / 400 ms`) and optional RAM-only AES-128/256 encryption.
- **Simultaneous Dual-Encode (Stream CBR + Record CQP Master)** — Run two hardware GPU encode outputs in parallel: clean 2K60 CBR to viewers + crisp 2K/4K CQP MP4 archive straight to your SSD.
- **Dynamic Adaptive Bitrate (ABR) & Auto-Reconnect** — Steps bitrate down smoothly on upload congestion and reconnects automatically with exponential backoff.
- **Auto-Freeze on Alt+Tab (Zero Private Screen Leaks)** — Automatically freezes the last clean game frame or swaps to your *Be Right Back* scene whenever you Alt+Tab during a stream or recording.
- **HDR-to-SDR Tone-Mapping & True 10-Bit HDR10 Recording** — Fix washed-out HDR streams with **Auto HDR → SDR** or record native 10-bit PQ BT.2020 (`smpte2084` / `bt2020nc`) HDR10 directly to SSD.
- **3-Track Per-App Audio Isolation (Game / Discord / Mic)** — Records **Track 1: Game Audio**, **Track 2: Discord & Voice**, and **Track 3: Microphone** inside one MP4 while excluding browser/music (DMCA-safe).

### 2027 Obsidian Workspace, Zero-Overhead CQP Capture & Post-Production
- **Freely Resizable Studio, `Ctrl+K` Palette & 4 Hardware Smart Presets** — Resize down to `420×540` with split-pane docks, Simple/Advanced settings, and GPU-specific presets (+ Custom).
- **Auto-Pause Preview (0% GPU), CQP Encoding, ~1s Lossless Cut & Low-RAM Rolling Replay** — Sleeps preview rendering while gaming, cuts SSD files 30–50% via hardware CQP, trims clips losslessly in ~1 second (`-c copy`), and records rolling replays on disk.
- **Invisible Click-Through In-Game HUD, Auto-Clipper, Macros & Thumbnails** — Transparent `WDA_EXCLUDEFROMCAPTURE` HUD, live KBM/Gamepad Input Overlay, CPU/GPU telemetry, `Ctrl+Alt+1..4` Multi-Action Macros, 16:9/9:16 Thumbnail Studio, Discord `<10 MB` compressor, Phone QR Remote Deck, and Cloud Sync.

---

## Quick Start

### Prerequisites
- **Node.js 20+** (Node 22 recommended)
- **npm**

### 1. Run Web Studio & API Server
```bash
npm install
cp .env.example .env   # optional
npm run dev
```
The Express + Vite server runs on **`http://localhost:3000`**:
- `/` — Professional product promo page
- `/docs.html` — Interactive searchable documentation
- `/?studio=1` — Live Kexo Studio workspace

### 2. Build Standalone Native Desktop Installers
```bash
# Windows x64 (.exe NSIS installer + Portable .exe)
npm --prefix desktop install && npm --prefix desktop run build:win

# macOS Universal (Apple Silicon + Intel .dmg)
npm --prefix desktop install && npm --prefix desktop run build:mac

# Linux x64 (.AppImage + .deb)
npm --prefix desktop install && npm --prefix desktop run build:linux
```

### 3. Type-Check, Unit Tests & Production Build
```bash
# TypeScript type-check
npm run lint

# Run all unit test suites (165+ tests)
npx tsx --test src/utils/*.test.ts

# Production build & start
npm run build
NODE_ENV=production npm start
```

---

## API & Download Endpoints

| Endpoint | Description |
| :--- | :--- |
| `GET /` | Kexo Studio v2.15.0 Promo Page |
| `GET /docs.html` | Interactive Kexo Studio Documentation Hub |
| `POST /api/stream/bandwidth-probe` | Local capped upload probe for 2K60 pre-stream bandwidth testing |
| `GET /setup.exe` | Single-file 64-bit Windows PE32+ Web Launcher + Companion |
| `GET /api/download/setup-info` | Exact byte size, PE32+ checksum, and live SHA-256 hash |
| `GET /api/live-viewers` | Real-time YouTube / Twitch / Kick concurrent viewer counter |
| `GET /api/updates/check` | Auto-updater manifest and GitHub Releases version check |
| `GET /api/network-info` | Local LAN IP detection for Zero-Login Phone QR Remote Deck |

---

## Project Structure

```text
.
├── index.html                           # Promo landing page (SEO, OpenGraph, Schema.org v2.15.0)
├── DOCS.md                              # Complete user & creator documentation
├── README.md                            # Project overview & developer quick start
├── CHANGELOG.md                         # Full version history (v2.0.0 → v2.15.0)
├── public/
│   ├── docs.html                        # Standalone interactive documentation web page
│   ├── promo-hero.jpg                   # Promo hero studio showcase photography
│   └── promo-desk.jpg                   # Creator desktop rig photography
├── server.ts                            # Express server (Vite dev, /setup.exe, bandwidth probe, SSE Phone Deck)
├── desktop/                             # Standalone Electron desktop app (Windows, macOS, Linux)
│   ├── package.json                     # v2.15.0 electron-builder scripts (NSIS, Portable, DMG, AppImage, DEB)
│   ├── electron-builder.yml             # Fast normal compression & unsigned UDZO DMG config
│   ├── main.cjs                         # Native HUD, FFmpeg auto-installer, GPU capture, telemetry & IPC
│   ├── preload.cjs                      # Secure contextBridge (window.kexoDesktop)
│   └── hud.html                         # Transparent click-through capture-excluded In-Game HUD
├── .github/workflows/
│   └── build-native-apps.yml            # 3-OS GitHub Actions native build & Releases auto-publisher
├── src/
│   ├── App.tsx                          # Promo/Studio router, recording engine, macros & Firebase sync
│   ├── engine/
│   │   └── canvasCompositor.ts          # 60–120 FPS compositor, Input Overlay & Frame-Time Benchmark
│   ├── hooks/
│   │   ├── useNativeDesktopBridge.ts    # Desktop IPC bridge (FFmpeg, telemetry, SSD cleanup, HUD)
│   │   └── useLiveInputAndTelemetry.ts  # Zero-rerender KBM/Gamepad listener & rAF frame-time sampler
│   ├── components/
│   │   ├── PromoLandingPage.tsx         # Responsive centered promo page & 3-OS download selector
│   │   ├── StudioView.tsx               # Main studio workspace with Capture/Broadcast/View menus
│   │   ├── MacrosAndOverlaysDock.tsx    # Multi-Action Macros, Auto-Clipper, Input Overlay & Telemetry
│   │   ├── RecordingsView.tsx           # Vault, Auto-Clipper queue, Discord <10 MB & Star protection
│   │   ├── ThumbnailStudioModal.tsx     # 16:9 YouTube & 9:16 TikTok Thumbnail Studio
│   │   ├── ClipTrimmerModal.tsx         # Interactive waveform trimmer & Auto-Cut Dead Air
│   │   └── SettingsView.tsx             # Categorized settings, SSD Quota & 1-Click FFmpeg Installer
│   └── utils/                           # Pure TypeScript logic modules & node:test unit suites
└── firestore.rules                      # Hardened Firestore RBAC & user isolation rules
```

---

## Security & Privacy

- **Zero Exposed Secrets**: Stream keys remain masked in memory and are never written into exported configs or commands.
- **Allowlisted Binary Downloads**: The Desktop 1-Click FFmpeg installer downloads only from verified, allowlisted HTTPS sources and checks binary executability locally.
- **Scoped Firestore Rules**: User settings, shortcuts, scenes, macros, and squad features enforce authenticated ownership and strict schema validation.

---

<div align="center">
  Built for creators by <strong>TRGVC</strong> · Kexo Studio v2.15.0
</div>
