<div align="center">
  <img src="./public/icon.svg" alt="Kexo Studio Aperture-K Logo" width="84" height="84" />
  <h1>Kexo Studio</h1>
  <p>
    <strong>TRGVC Native Broadcast Suite · 8K 120 FPS GPU Gameplay Recorder, 2K60 Live Studio &amp; Cross-Platform Desktop App</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Version-v2.16.0-E11D48?style=flat-square" alt="Version v2.16.0" />
    <img src="https://img.shields.io/badge/Engine-Native_GPU_DXGI_%7C_scale__cuda_%7C_WASAPI-10B981?style=flat-square" alt="Native GPU Capture Engine" />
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

**Kexo Studio** is a native-first, obsidian-styled gameplay recorder, 2K 60 FPS live broadcast studio, studio audio mixer, and instant post-production suite built for creators in the **TRGVC** ecosystem. Capture **60–120 FPS hardware-encoded footage up to 8K** directly from GPU VRAM, broadcast via **Enhanced RTMP (HEVC / AV1)** or **SRT**, record **bit-perfect zero-setup native WASAPI 3-track audio**, monitor live frame-times on an **invisible click-through in-game HUD**, control scenes from a **zero-login Phone QR Stream Deck**, and finish clips with **~1s lossless trimming**, **16:9 / 9:16 thumbnails**, and **Discord `<10 MB` compression**—all from one standalone desktop app for **Windows, macOS, and Linux**.

For complete setup guides, hardware encoder tuning, hotkeys, and troubleshooting, read the **[Official Documentation (`DOCS.md`)](./DOCS.md)** (also served interactively at `/docs.html`).

---

## Core Platform Capabilities (v2.16.0)

### 1. Native-Only Full-Hardware PC Capture Engine
- **Zero-Overhead GPU Pipeline**: Bypasses browser canvas and MediaRecorder bottlenecks completely on Desktop, capturing directly via Windows **DXGI (`ddagrab`)**, **NVIDIA NVENC**, **AMD AMF**, **Intel QSV**, **Apple VideoToolbox**, and **VA-API / AV1** up to **8K 120 FPS**.
- **Multi-Monitor `output_idx` + GPU VRAM Scaling (`scale_cuda`)**: Select any connected monitor by index and downscale high-resolution gameplay inside GPU VRAM—preventing CPU frame copies and encoder overload warnings.
- **Crash-Proof MKV + Instant Lossless Auto-Remux to MP4**: Writes long recordings safely to resilient `.mkv` containers and automatically remuxes losslessly (`-c copy`) into edit-ready `.mp4` the moment recording stops.
- **1-Click Disable Preview (`0% GPU`) & Auto-Pause in Games**: Kill live canvas preview in one click (or let Kexo sleep preview rendering automatically in-game) so 100% of GPU headroom stays on your game.
- **Smart CQP/ICQ, HDR10 Tone-Mapping & Low-RAM Rolling Replay**: 4 hardware-tuned Smart Presets (+ Custom), True 10-Bit HDR10 or Auto HDR→SDR tone-mapping, per-game auto-detection profiles, and disk-backed rolling replay rings.

### 2. Direct GPU 2K 60 FPS Live Broadcast Suite
- **Enhanced RTMP (`HEVC` & `AV1`) + SRT Low-Latency (`srt://`)**: Deliver crisp 2K 60 FPS streams to YouTube, Twitch, Kick, TikTok Live, X, and SRT with configurable latency (`120 / 200 / 400 ms`) and RAM-only AES encryption.
- **1-Click Pre-Stream Upload Bandwidth Test**: Built-in probe (`/api/stream/bandwidth-probe`) measures live upload Mbps and jitter before going live and applies optimal 2K60 bitrates in one click.
- **Simultaneous Dual-Encode & Auto-Reconnect + Congestion Guard**: Stream clean platform CBR while archiving a high-detail local CQP master, with automatic exponential-backoff reconnect, congestion protection, and **Auto-Freeze on Alt+Tab** privacy protection.
- **Animated Scenes, OBS `.json` Import & Vertical Side-Monitor Layout**: Import existing OBS Studio collections, dock live multi-platform chat vertically, invite squad mates via **WebRTC Guest Cam**, and trigger scenes from any smartphone via **Zero-Login Phone QR Remote Deck**.

### 3. Zero-Setup Native WASAPI Audio & Studio DSP
- **Bit-Perfect Native System Audio (`0.0 dB`)**: Automatically pipes native Windows WASAPI loopback audio straight from your playback device with zero Stereo Mix or virtual audio cable setup.
- **3-Track Per-App MP4 Isolation**: Records **Track 1: Game Audio**, **Track 2: Discord & Voice**, and **Track 3: Microphone** inside a single NLE-ready MP4 for Premiere Pro and DaVinci Resolve.
- **Real-Time Voice DSP & VOD Exclusion**: Per-channel RNNoise AI suppression, Noise Gate, Voice Compressor, Brickwall Limiter, Auto Voice Ducking, and DMCA-safe Twitch VOD music exclusion.

### 4. Invisible HUD, Macros, Instant Post-Production & Permanent Vault
- **Capture-Excluded Click-Through In-Game HUD (`WDA_EXCLUDEFROMCAPTURE`)**: Displays recording state, FPS, CPU/GPU temps, and P99 frame-time sparkline privately on-screen while remaining completely invisible to viewers.
- **Live Input Overlay, Auto-Clipper & Multi-Action Macros**: Render real-time WASD/Mouse/Xbox/PS5 inputs, stamp Kill/Clutch/Victory markers for batch clipping, and chain multi-step macros on global hotkeys (`Ctrl+Alt+1..4`).
- **~1s Lossless Trimmer, Thumbnail Studio & Smart SSD Quota**: Slice recordings in ~1 second via `-c copy`, design `16:9` / `9:16` thumbnails, compress clips under `<10 MB` for Discord, and auto-prune unstarred raw sessions while protecting starred highlights.
- **Permanent Login & Atomic Disk Settings Vault**: Desktop pins `userData` (`Kexo Studio`) and a deterministic local origin (`127.0.0.1:41731`) while mirroring all studio state atomically to `kexo-studio-storage.json`—ensuring your account, scenes, audio mixer, and presets survive every restart and update.

---

## Quick Start

### Prerequisites
- **Node.js 20+** (Node 22 recommended)
- **npm**

### 1. Run Local Server & Promo / Studio Workspace
```bash
npm install
cp .env.example .env   # optional
npm run dev
```
The Express + Vite server runs on **`http://localhost:3000`**:
- `/` — Full-app Kexo Studio promo page
- `/docs.html` — Interactive searchable documentation hub
- `/?studio=1` — Kexo Studio workspace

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

# Run all unit test suites (188 tests)
npx tsx --test src/utils/*.test.ts

# Production build & start
npm run build
NODE_ENV=production npm start
```

---

## API & Download Endpoints

| Endpoint | Description |
| :--- | :--- |
| `GET /` | Kexo Studio v2.16.0 Full-App Promo Page |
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
├── index.html                           # Full-app promo landing page (SEO, OpenGraph, Schema.org v2.16.0)
├── DOCS.md                              # Complete user & creator documentation (v2.16.0)
├── README.md                            # Project overview & developer quick start
├── CHANGELOG.md                         # Full version history (v2.0.0 → v2.16.0)
├── public/
│   ├── docs.html                        # Standalone searchable documentation web page
│   ├── promo-hero.jpg                   # Flagship dual-monitor broadcast desk photography
│   ├── promo-audio.jpg                  # Broadcast XLR microphone & audio interface photography
│   ├── promo-deck.jpg                   # Phone QR wireless stream deck photography
│   └── promo-desk.jpg                   # Creator desktop rig photography
├── server.ts                            # Express server (Vite dev, /setup.exe, bandwidth probe, SSE Phone Deck)
├── desktop/                             # Standalone Electron desktop app (Windows, macOS, Linux)
│   ├── package.json                     # v2.16.0 electron-builder scripts (NSIS, Portable, DMG, AppImage, DEB)
│   ├── electron-builder.yml             # Fast normal compression & unsigned UDZO DMG config
│   ├── main.cjs                         # Native-only GPU capture, WASAPI loopback, MKV auto-remux, port 41731 & atomic disk vault
│   ├── preload.cjs                      # Secure contextBridge (window.kexoDesktop + sync storage vault bridge)
│   └── hud.html                         # Transparent click-through capture-excluded In-Game HUD
├── .github/workflows/
│   └── build-native-apps.yml            # 3-OS GitHub Actions native build & Releases auto-publisher
├── src/
│   ├── main.tsx                         # Native storage vault hydration/mirror bootstrap + React root
│   ├── App.tsx                          # Promo/Studio router, native engine controller, macros & Firebase sync
│   ├── engine/
│   │   └── canvasCompositor.ts          # 60–120 FPS compositor, Input Overlay & Frame-Time Benchmark
│   ├── hooks/
│   │   ├── useNativeDesktopBridge.ts    # Desktop IPC bridge (FFmpeg, WASAPI, telemetry, SSD cleanup, HUD)
│   │   └── useLiveInputAndTelemetry.ts  # Zero-rerender KBM/Gamepad listener & rAF frame-time sampler
│   ├── components/
│   │   ├── PromoLandingPage.tsx         # Full-app promo landing page with interactive 4-pillar suite explorer
│   │   ├── StudioView.tsx               # Main studio workspace with 1-click Preview Off & organized menus
│   │   ├── LiveStreamView.tsx           # Direct GPU 2K60 Enhanced RTMP/SRT, Bandwidth Test & Reconnect Guard
│   │   ├── MacrosAndOverlaysDock.tsx    # Multi-Action Macros, Auto-Clipper, Input Overlay & Telemetry
│   │   ├── RecordingsView.tsx           # Vault, Auto-Clipper queue, Discord <10 MB & Star protection
│   │   ├── ThumbnailStudioModal.tsx     # 16:9 YouTube & 9:16 TikTok Thumbnail Studio
│   │   ├── ClipTrimmerModal.tsx         # Interactive waveform trimmer & Auto-Cut Dead Air
│   │   └── SettingsView.tsx             # Categorized settings, Multi-Monitor, SSD Quota & 1-Click FFmpeg Installer
│   └── utils/                           # Pure TypeScript logic modules & node:test unit suites (188 tests)
└── firestore.rules                      # Hardened Firestore RBAC & user isolation rules
```

---

## Security & Privacy

- **Zero Exposed Secrets**: Stream keys and SRT passphrases remain masked in memory and are never written into exported configs, logs, or commands.
- **Allowlisted Binary Downloads**: The Desktop 1-Click FFmpeg installer downloads exclusively from verified, allowlisted HTTPS sources and checks binary executability locally.
- **Scoped Firestore Rules**: User settings, shortcuts, scenes, macros, and squad features enforce authenticated ownership and strict schema validation.

---

<div align="center">
  Built for creators by <strong>TRGVC</strong> · Kexo Studio v2.16.0
</div>
