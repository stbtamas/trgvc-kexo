<div align="center">
  <img src="./public/icon.svg" alt="Kexo Studio Aperture-K Logo" width="84" height="84" />
  <h1>Kexo Studio</h1>
  <p>
    <strong>TRGVC Broadcast Suite · Native 8K 120 FPS GPU Gameplay Recorder, Multi-Platform Live Studio &amp; Cross-Platform Desktop App</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Version-v2.13.0-E11D48?style=flat-square" alt="Version v2.13.0" />
    <img src="https://img.shields.io/badge/Capture-8K_120_FPS_NVENC_%7C_AMF_%7C_QSV_%7C_AV1-10B981?style=flat-square" alt="8K 120 FPS Hardware GPU Capture" />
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

## What's Inside v2.13.0

### Direct-to-SSD GPU Capture & 1-Click FFmpeg Engine
- **1-Click Built-In FFmpeg GPU Engine (Desktop)** — Downloads and verifies static FFmpeg directly into `userData/bin/` over allowlisted HTTPS with zero manual PATH setup.
- **True 720p–8K @ 60–120 FPS Hardware Capture** — Dedicated `NVENC`, `AMD AMF`, `Intel QSV`, `VideoToolbox`, `VA-API`, `AV1`, `HEVC`, and `H.264` encoding with `CQP / CBR / VBR` control and 24 resolution × quality presets plus a Custom Preset Builder.
- **100GB+ Direct-to-Disk Sequential Streaming & Crash Recovery** — Streams chunks straight to your NVMe/SSD with flat memory usage, low-disk auto-pause protection, and OPFS recovery.
- **Smart SSD Quota & Auto-Cleanup Manager** — Set a maximum SSD recording budget, star important clips to protect them permanently, and auto-prune oldest unstarred raw sessions.
- **Dual-Canvas (16:9 + 9:16)** — Capture a ready-to-post vertical Short/TikTok video simultaneously alongside your widescreen master.

### Invisible In-Game HUD, Live Input Overlay & Hardware Telemetry
- **Invisible Click-Through In-Game HUD** — Frameless, transparent, click-through, capture-excluded (`WDA_EXCLUDEFROMCAPTURE` / `setContentProtection`), automatically visible only while in-game or recording, and cleanly dismissed on app exit.
- **Live Hardware Telemetry & Frame-Time Graph** — Real Desktop CPU/RAM + `nvidia-smi` GPU load, temperature, and VRAM telemetry paired with a live `avgFrameMs` / `p99FrameMs` sparkline graph in your private HUD and optional on-canvas benchmark card.
- **Live Controller & Keyboard/Mouse Input Overlay** — Zero-rerender 60 FPS canvas overlay rendering live `WASD / Shift / Space / Mouse LMB & RMB` plus auto-detected **Xbox / PS5 Gamepad** sticks, triggers, and face buttons.

### Auto-Clipper, Multi-Action Macros & Post-Production Vault
- **Auto-Clipper for Kills, Clutches & Match Events** — Stamp `Kill`, `Clutch`, `Victory`, `Death`, or `Hype` mid-match; rapid combos auto-merge into clip windows in **Recordings** for 1-click native FFmpeg batch trimming.
- **Multi-Action Macro Sequencer** — Chain scene transitions, mic mute/unmute, replay buffer saves, highlight tags, soundboard SFX, and animated alerts on `Ctrl+Alt+1..4` or custom macros.
- **1-Click YouTube (16:9) & TikTok (9:16) Thumbnail Studio** — Scrub to any frame, toggle `1280×720` or `1080×1920`, apply pro style presets, download PNG, or save directly to your Recordings gallery.
- **1-Click Discord `<10 MB` Compressor, Waveform Trimmer & Auto-Cut Dead Air** — Fit clips under 10 MB for Discord automatically, strip silent pauses, stitch montages, and generate timestamped `0:00` YouTube chapters.

### Broadcast Audio DSP, Multi-Stream RTMP & Phone QR Deck
- **Broadcast Audio DSP & VOD Exclusion** — Per-channel Noise Gate, RNNoise Suppression, Voice Compressor, Brickwall Limiter, Auto Voice Ducking, isolated mic stem export, and VOD music track exclusion.
- **Multi-Platform Native RTMP & WebRTC Co-Stream Guest Cam** — Stream to **YouTube**, **Twitch**, **Kick**, **TikTok Live**, **X**, or custom **WHIP/RTMP** endpoints while inviting squad mates onto your canvas via a zero-signup QR/link.
- **Zero-Login Phone QR Remote Stream Deck** — Control scenes, recording, macros, timers, and soundboard pads from any phone on the same Wi-Fi via the embedded local HTTP + SSE relay.
- **Automatic Cloud Settings Sync & OBS Migration** — Sync settings, shortcuts, presets, audio channels, and macros via Firebase Firestore, and import/export OBS Studio `.json` scene collections or connect to OBS WebSocket v5.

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

# Run all unit test suites (129+ tests)
npx tsx --test src/utils/*.test.ts

# Production build & start
npm run build
NODE_ENV=production npm start
```

---

## API & Download Endpoints

| Endpoint | Description |
| :--- | :--- |
| `GET /` | Kexo Studio v2.13.0 Promo Page |
| `GET /docs.html` | Interactive Kexo Studio Documentation Hub |
| `GET /setup.exe` | Single-file 64-bit Windows PE32+ Web Launcher + Companion |
| `GET /api/download/setup-info` | Exact byte size, PE32+ checksum, and live SHA-256 hash |
| `GET /api/live-viewers` | Real-time YouTube / Twitch / Kick concurrent viewer counter |
| `GET /api/updates/check` | Auto-updater manifest and GitHub Releases version check |
| `GET /api/network-info` | Local LAN IP detection for Zero-Login Phone QR Remote Deck |

---

## Project Structure

```text
.
├── index.html                           # Promo landing page (SEO, OpenGraph, Schema.org v2.13.0)
├── DOCS.md                              # Complete user & creator documentation
├── README.md                            # Project overview & developer quick start
├── CHANGELOG.md                         # Full version history (v2.0.0 → v2.13.0)
├── public/
│   ├── docs.html                        # Standalone interactive documentation web page
│   ├── promo-hero.jpg                   # Promo hero studio showcase photography
│   └── promo-desk.jpg                   # Creator desktop rig photography
├── server.ts                            # Express server (Vite dev, /setup.exe, SSE Phone Deck, telemetry)
├── desktop/                             # Standalone Electron desktop app (Windows, macOS, Linux)
│   ├── package.json                     # v2.13.0 electron-builder scripts (NSIS, Portable, DMG, AppImage, DEB)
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
  Built for creators by <strong>TRGVC</strong> · Kexo Studio v2.13.0
</div>
