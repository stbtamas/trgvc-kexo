<div align="center">
  <img src="./public/icon.svg" alt="Kexo Studio Aperture-K Logo" width="84" height="84" />
  <h1>Kexo Studio</h1>
  <p>
    <strong>TRGVC Native Broadcast Suite · 8K 120 FPS GPU Gameplay Recorder, 2K60 Live Studio &amp; Cross-Platform Desktop App</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Version-v2.17.3-E11D48?style=flat-square" alt="Version v2.17.3" />
    <img src="https://img.shields.io/badge/Engine-Native_GPU_DXGI_%7C_2K60_H.265_MP4_%7C_AudioWorklet_WASAPI-10B981?style=flat-square" alt="Native GPU Capture Engine" />
    <img src="https://img.shields.io/badge/Desktop-Windows_·_macOS_·_Linux-38BDF8?style=flat-square" alt="Windows macOS Linux Desktop App" />
    <img src="https://img.shields.io/badge/Tests-205+_Passing-A78BFA?style=flat-square" alt="205+ Unit Tests Passing" />
  </p>
  <p>
    <a href="./DOCS.md"><strong>Documentation (DOCS.md)</strong></a> ·
    <a href="./CHANGELOG.md"><strong>Changelog</strong></a> ·
    <a href="./.github/workflows/build-native-apps.yml"><strong>3-OS Release Pipeline</strong></a>
  </p>
</div>

---

## Overview

**Kexo Studio** is a native-first, obsidian-styled gameplay recorder, 2K 60 FPS H.265 (`.mp4`) live broadcast studio, studio audio mixer, and instant post-production suite built for creators in the **TRGVC** ecosystem. Capture **locked 2K 60 FPS H.265 / HEVC (`.mp4`) hardware-encoded footage** (with optional opt-in 120 FPS up to 8K) directly from GPU VRAM with zero DX12 swapchain contention, broadcast via **Enhanced RTMP (HEVC / AV1)** or **SRT**, record **bit-perfect zero-setup native WASAPI 3-track audio**, monitor live frame-times on an **in-game-only click-through HUD**, control scenes from a **zero-login Phone QR Stream Deck**, and finish clips with **~1s lossless trimming**, **16:9 / 9:16 thumbnails**, and **Discord `<10 MB` compression**—all from one standalone desktop app for **Windows, macOS, and Linux**.

For complete setup guides, hardware encoder tuning, hotkeys, and troubleshooting, read the **[Official Documentation (`DOCS.md`)](./DOCS.md)** (also served interactively at `/docs.html`).

---

## Core Platform Capabilities (v2.17.3)

### 1. Native-Only Full-Hardware PC Capture & OBS v32 Engine Architecture
- **Zero-Overhead GPU Pipeline**: Bypasses browser canvas and MediaRecorder bottlenecks completely on Desktop, capturing directly via Windows **DXGI (`ddagrab`)**, **NVIDIA NVENC**, **AMD AMF**, **Intel QSV**, **Apple VideoToolbox**, and **VA-API / AV1** up to **8K 120 FPS** with expanded **`-extra_hw_frames 16`** VRAM surface pools.
- **4 OBS NVENC Tuning Profiles**: Select **Safe Gaming (`P1/P2`, zero lookahead/B-frames — zero encoder overload)**, **Balanced (`P3/P4` qres 2-pass + Spatial AQ)**, **Max Quality (`P4/P5` 16-frame lookahead + Spatial/Temporal AQ)**, or **Dual-NVENC Split Encode (RTX 4070 Ti+ / RTX 50)**.
- **Multi-Monitor `output_idx` + Bilinear GPU VRAM Scaling (`scale_cuda`)**: Target any display by index and downscale inside GPU VRAM with lightweight bilinear CUDA interpolation and automatic **Safe Mode (`gdigrab` + `h264-8bit`)** fallback.
- **Crash-Proof MKV Auto-Remux & OBS 30.2+ Hybrid MP4**: Record to resilient `.mkv` (with adaptive marathon lossless remuxing for 50 GB+ files) or **Hybrid MP4** (`frag_keyframe+negative_cts_offsets` → automatic `+faststart` finalization), backed by mid-session DXGI/GPU crash file rescue and `<300 MB` SSD low-space protection.
- **True `0 Hz` Preview Sleep & Zero Background Polling Jitter**: Completely halts `requestAnimationFrame` compositor wakeups, `desktopCapturer` DWM scans, verbose `tasklist` RPC locks, and frequent `nvidia-smi` driver wakeups while recording so in-game frame pacing stays completely flat.

### 2. Direct GPU 2K 60 FPS Live Broadcast Suite
- **Enhanced RTMP (`HEVC` & `AV1`) + SRT Low-Latency (`srt://`)**: Deliver crisp 2K 60 FPS streams to YouTube, Twitch, Kick, TikTok Live, X, and SRT with configurable latency (`120 / 200 / 400 ms`) and RAM-only AES encryption.
- **OBS Dynamic Bitrate (DBR) Hysteresis & 3-Tier `R / E / N` Telemetry**: Automatically steps bitrate down on upload congestion and recovers smoothly once stable, while a live single-line **`R / E / N` stats bar** separates **Rendering Lag**, **Encoding Lag**, and **Network Drops**.
- **1-Click Pre-Stream Upload Bandwidth Test & Dual-Encode**: Measure live upload Mbps and jitter before going live, stream platform CBR while archiving a local CQP master, and protect privacy with **Auto-Freeze on Alt+Tab**.
- **Animated Scenes, OBS `.json` Sync Import & Vertical Side-Monitor Layout**: Import/export OBS Studio collections (including nanosecond audio `sync` offsets and OBS WebSocket v5.5 controls), dock live multi-platform chat vertically, invite squad mates via **WebRTC Guest Cam**, and control scenes via **Zero-Login Phone QR Remote Deck**.

### 3. Drift-Free `AudioWorklet` Native WASAPI Audio & Studio DSP
- **Off-Main-Thread `AudioWorklet` WASAPI Loopback (`0.0 dB`)**: Streams 4-byte-aligned `48 kHz / 320 kbps` stereo PCM from a dedicated real-time WebAudio worklet thread over local TCP with **wallclock timestamp locking (`-use_wallclock_as_timestamps 1`)** and **asynchronous clock drift compensation (`aresample=async=1000`)**—keeping multi-hour recordings 100% stutter-free and lip-synced with zero virtual audio cables.
- **USB Mic Hot-Plug Recovery & 3-Track Per-App MP4 Isolation**: Automatically reconnects unplugged USB headsets mid-session and isolates **Track 1: Game Audio**, **Track 2: Discord & Voice**, and **Track 3: Microphone** inside a single NLE-ready MP4.
- **Real-Time Voice DSP & VOD Exclusion**: Per-channel RNNoise AI suppression, Noise Gate, Voice Compressor, Brickwall Limiter, Auto Voice Ducking, and DMCA-safe Twitch VOD music exclusion.

### 4. Invisible HUD, Macros, Instant Post-Production & Self-Healing Vault
- **Capture-Excluded Click-Through In-Game HUD (`WDA_EXCLUDEFROMCAPTURE`)**: Displays recording state, FPS, CPU/GPU temps, and P99 frame-time sparkline privately on-screen with deduplicated DWM bounds updates while remaining invisible in recordings.
- **Live Input Overlay, Auto-Clipper & Multi-Action Macros**: Render real-time WASD/Mouse/Xbox/PS5 inputs, stamp Kill/Clutch/Victory markers for batch clipping, and chain multi-step macros on global hotkeys (`Ctrl+Alt+1..4`).
- **~1s Lossless Trimmer, Thumbnail Studio & Smart SSD Quota**: Slice recordings in ~1 second via `-c copy`, design `16:9` / `9:16` thumbnails, compress clips under `<10 MB` for Discord, and auto-prune unstarred raw sessions while protecting starred highlights.
- **Permanent Login & Self-Healing `.bak` Disk Settings Vault**: Desktop pins `userData` (`Kexo Studio`) and port `41731` while mirroring all studio state atomically to `kexo-studio-storage.json` + rolling `.bak` fallback—ensuring your account, scenes, audio mixer, and presets survive every restart, crash, and update.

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

# Run all unit test suites (200 tests)
npx tsx --test src/utils/*.test.ts

# Production build & start
npm run build
NODE_ENV=production npm start
```

---

## API & Download Endpoints

| Endpoint | Description |
| :--- | :--- |
| `GET /` | Kexo Studio v2.17.0 Full-App Promo Page |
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
├── index.html                           # Full-app promo landing page (SEO, OpenGraph, Schema.org)
├── DOCS.md                              # Complete user & creator documentation
├── README.md                            # Project overview & developer quick start (v2.17.0)
├── CHANGELOG.md                         # Full version history (v2.0.0 → v2.17.0)
├── public/
│   ├── docs.html                        # Standalone searchable documentation web page
│   ├── promo-hero.jpg                   # Flagship dual-monitor broadcast desk photography
│   ├── promo-audio.jpg                  # Broadcast XLR microphone & audio interface photography
│   ├── promo-deck.jpg                   # Phone QR wireless stream deck photography
│   └── promo-desk.jpg                   # Creator desktop rig photography
├── server.ts                            # Express server (Vite dev, /setup.exe, bandwidth probe, SSE Phone Deck)
├── desktop/                             # Standalone Electron desktop app (Windows, macOS, Linux)
│   ├── package.json                     # v2.17.0 electron-builder scripts (NSIS, Portable, Universal DMG, AppImage, DEB)
│   ├── electron-builder.yml             # Fast normal compression & unsigned UDZO DMG config
│   ├── main.cjs                         # Zero-stutter DXGI GPU capture, wallclock WASAPI pipe, Hybrid MP4/MKV rescue & .bak vault
│   ├── preload.cjs                      # Secure contextBridge (window.kexoDesktop + sync storage vault bridge)
│   └── hud.html                         # Transparent click-through capture-excluded In-Game HUD
├── .github/workflows/
│   └── build-native-apps.yml            # 3-OS GitHub Actions native build & Releases auto-publisher
├── src/
│   ├── main.tsx                         # Native storage vault hydration/mirror bootstrap + React root
│   ├── App.tsx                          # Promo/Studio router, native engine controller, DBR, crash rescue & Firebase sync
│   ├── engine/
│   │   ├── canvasCompositor.ts          # 60–120 FPS compositor, Input Overlay & Frame-Time Benchmark
│   │   └── nativeWasapiAudioPipe.ts     # Off-main-thread AudioWorklet 48 kHz s16le WASAPI PCM pump + mic hot-plug recovery
│   ├── hooks/
│   │   ├── useNativeDesktopBridge.ts    # Desktop IPC bridge (FFmpeg, WASAPI, telemetry, SSD cleanup, HUD)
│   │   └── useLiveInputAndTelemetry.ts  # Zero-rerender KBM/Gamepad listener & visibility-aware frame-time sampler
│   ├── components/
│   │   ├── PromoLandingPage.tsx         # Full-app promo landing page with interactive 4-pillar suite explorer
│   │   ├── StudioView.tsx               # Main studio workspace with 0 Hz preview sleep & organized menus
│   │   ├── StudioStatsBar.tsx           # OBS 3-Tier Rendering / Encoding / Network (R/E/N) live diagnostics strip
│   │   ├── LiveStreamView.tsx           # Direct GPU 2K60 Enhanced RTMP/SRT, Bandwidth Test & Reconnect Guard
│   │   ├── MacrosAndOverlaysDock.tsx    # Multi-Action Macros, Auto-Clipper, Input Overlay & Telemetry
│   │   ├── RecordingsView.tsx           # Vault, Auto-Clipper queue, Discord <10 MB & Star protection
│   │   ├── ThumbnailStudioModal.tsx     # 16:9 YouTube & 9:16 TikTok Thumbnail Studio
│   │   ├── ClipTrimmerModal.tsx         # Interactive waveform trimmer & Auto-Cut Dead Air
│   │   └── SettingsView.tsx             # Categorized settings, OBS NVENC Profiles, Hybrid MP4 & 1-Click FFmpeg Installer
│   └── utils/                           # Pure TypeScript logic modules & node:test unit suites (200 tests)
└── firestore.rules                      # Hardened Firestore RBAC & user isolation rules
```

---

## Security & Privacy

- **Zero Exposed Secrets**: Stream keys and SRT passphrases remain masked in memory and are never written into exported configs, logs, or commands.
- **Allowlisted Binary Downloads**: The Desktop 1-Click FFmpeg installer downloads exclusively from verified, allowlisted HTTPS sources and checks binary executability locally.
- **Scoped Firestore Rules**: User settings, shortcuts, scenes, macros, and squad features enforce authenticated ownership and strict schema validation.

---

<div align="center">
  Built for creators by <strong>TRGVC</strong> · Kexo Studio v2.17.0
</div>
