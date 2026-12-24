<div align="center">
  <img src="./public/icon.svg" alt="Kexo Studio Aperture-K Logo" width="84" height="84" />
  <h1>Kexo Studio</h1>
  <p>
    <strong>TRGVC Broadcast Suite · Native 8K 120 FPS GPU Gameplay Recorder, Multi-Platform Live Studio &amp; Cross-Platform Desktop App</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Version-v2.14.0-E11D48?style=flat-square" alt="Version v2.14.0" />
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

## What's Inside v2.14.0

### 2027 Obsidian Workspace, Menus & Hardware Smart Presets
- **Freely Resizable & Responsive Studio** — Resize the desktop window down to `420×540` with persisted window bounds, draggable & collapsible split-pane docks, compact/mobile tabbed controls, and calm 4-menu navigation.
- **`Ctrl+K` / `⌘K` Quick Jump Command Palette** — Instantly search and trigger any action, preset, modal, or settings screen from the keyboard.
- **4 Hardware-Specific Smart Presets + Simple / Advanced Settings** — Auto-tunes **Optimal**, **Competitive Max FPS**, **Crisp YouTube Master**, and **Compact Disk Saver** to your exact GPU & CPU, while keeping a full **Custom** encoder builder and **Advanced Mode** one click away.

### Zero-Overhead Performance Suite & Direct-to-SSD GPU Capture
- **Auto-Pause Live Preview While Gaming (0% Background GPU)** — Automatically sleeps canvas drawing and audio meters while hidden, minimized, or recording via Native GPU / Direct Game passthrough, with 1-click **Wake Live Preview**.
- **GPU Constant Quality Mode (CQP / ICQ)** — Native hardware CQP (`NVENC`, `AMF`, `QSV`, `VideoToolbox`) saves **30–50% SSD space** on calm scenes while boosting bitrate during high-action gameplay.
- **True Multi-Track Native Audio** — Records **Game Audio (Track 1)** and **Microphone (Track 2)** onto separate labeled streams inside a single MP4 for effortless editing in Premiere Pro and DaVinci Resolve.
- **Instant Lossless Clip Trimming (`~1s`, No Re-Encoding)** — Native FFmpeg `-c copy` stream-copy trimming preserves 100% quality and all audio tracks with automatic re-encode fallback.
- **Low-RAM Native Rolling Replay Buffer** — Disk-backed rotating FFmpeg segment ring (`-f segment -segment_wrap`) + lossless `-f concat -c copy` export straight to SSD.
- **Code-Split Fast Startup** — Lazy-loaded secondary views and modals plus split vendor chunks (`vendor-react`, `vendor-firebase`, `vendor-icons`) for faster boot and lower idle RAM.
- **1-Click Built-In FFmpeg GPU Engine & Smart SSD Quota** — Downloads and verifies static FFmpeg into `userData/bin/` over allowlisted HTTPS, streams 100 GB+ directly to NVMe/SSD, and protects starred clips while auto-cleaning old unstarred sessions.

### Invisible In-Game HUD, Auto-Clipper, Live Broadcast & Post-Production
- **Invisible Click-Through In-Game HUD & Live Telemetry** — Transparent, click-through, capture-excluded (`WDA_EXCLUDEFROMCAPTURE`) overlay visible only while in-game or recording, paired with real CPU/RAM/GPU telemetry and live KBM + Xbox/PS5 Input Overlay.
- **Auto-Clipper & Multi-Action Macros** — Stamp `Kill`, `Clutch`, `Victory`, `Death`, or `Hype` mid-match and chain scenes, replays, alerts, and SFX on `Ctrl+Alt+1..4`.
- **Thumbnails, Discord `<10 MB` & Multi-Stream** — 16:9 / 9:16 Thumbnail Studio, 1-click Discord `<10 MB` compressor, Multi-RTMP streaming, WebRTC Co-Stream Guest Cam, Zero-Login Phone QR Remote Deck, Cloud Sync, and OBS Studio migration.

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
| `GET /` | Kexo Studio v2.14.0 Promo Page |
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
├── index.html                           # Promo landing page (SEO, OpenGraph, Schema.org v2.14.0)
├── DOCS.md                              # Complete user & creator documentation
├── README.md                            # Project overview & developer quick start
├── CHANGELOG.md                         # Full version history (v2.0.0 → v2.14.0)
├── public/
│   ├── docs.html                        # Standalone interactive documentation web page
│   ├── promo-hero.jpg                   # Promo hero studio showcase photography
│   └── promo-desk.jpg                   # Creator desktop rig photography
├── server.ts                            # Express server (Vite dev, /setup.exe, SSE Phone Deck, telemetry)
├── desktop/                             # Standalone Electron desktop app (Windows, macOS, Linux)
│   ├── package.json                     # v2.14.0 electron-builder scripts (NSIS, Portable, DMG, AppImage, DEB)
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
  Built for creators by <strong>TRGVC</strong> · Kexo Studio v2.14.0
</div>
