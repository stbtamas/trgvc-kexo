<div align="center">
  <img src="./public/icon.svg" alt="Kexo Studio Aperture-K Logo" width="84" height="84" />
  <h1>Kexo Studio</h1>
  <p>
    <strong>TRGVC Broadcast Suite · Native 8K Gameplay Recorder, Multi-Platform Live Studio &amp; Cross-Platform Desktop App</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Version-v2.7.0-E11D48?style=flat-square" alt="Version v2.7.0" />
    <img src="https://img.shields.io/badge/Resolution-True_720p_to_8K_+_Custom-10B981?style=flat-square" alt="True 720p to 8K + Custom Resolution" />
    <img src="https://img.shields.io/badge/Native_Desktop-Windows_·_macOS_·_Linux-38BDF8?style=flat-square" alt="Windows macOS Linux Desktop App" />
    <img src="https://img.shields.io/badge/Phone_Deck-Zero--Login_Wi--Fi_QR_Relay-A78BFA?style=flat-square" alt="Zero-Login Wi-Fi Phone QR Remote Deck" />
  </p>
</div>

---

## Overview

**Kexo Studio** is a distraction-free, obsidian-styled gameplay recorder and live broadcast studio built for creators in the **TRGVC** ecosystem. Every tool is organized into clean, predictable menus so your canvas stays front and center — whether you are recording **100GB+ marathon 2K/8K sessions** straight to disk, running a **vertical (`1080×1920`) side monitor**, co-streaming with a teammate over WebRTC, or running Kexo as a **native Windows, macOS, or Linux desktop app**.

---

## Clean Menu Architecture

Kexo Studio keeps the workspace calm by grouping every tool into three clean menu layers:

- **Top Navigation Bar** — Focused strictly on `Studio`, `Go Live`, `Recordings`, an organized `More ▾` menu (`Presets & Hardware`, `Plugins & OBS Bridge`, `Squad & Friends`, `Settings & Cloud Sync`, `Desktop App`, `Check for Updates`, `Kexo Overview Page`), and one primary **Start Recording** action.
- **Studio Stage Menu Bar** — Three purpose-built menus above the live canvas:
  - **Capture ▾** — 100GB+ Direct-to-Disk folder, Dual-Canvas (16:9 + 9:16), 2nd / Hand Camera, Auto-Record on Game Launch, Audio-Spike Auto-Highlights, Privacy Shield (`F7`), and Windows Companion.
  - **Broadcast ▾** — Co-Stream Guest Cam (WebRTC QR invite), Phone Stream Deck Remote (QR), On-Stream Instant Replay + `0.5x` Slow-Mo, and Stream Destination Setup.
  - **View ▾** — Auto-Detect / Widescreen / Vertical Side Monitor layouts, Studio Mode (Preview + Program), 60fps / Eco Preview toggle, Private Canvas HUD (`F8`), and Pop-Out Floating HUD.
- **Categorized Settings Sidebar** — Five clean sections (`Storage & Marathon`, `Video & Capture`, `Audio & Canvas`, `HUD & Hotkeys`, `Sync & Desktop`) instead of a single long scroll page.

---

## Key Features

### 100GB+ Direct-to-Disk & Dual-Canvas Recording
- **Zero-RAM Sequential Disk Streaming** writes chunks straight to your NVMe/SSD folder with live throughput telemetry, automatic low-disk pause protection, and OPFS crash recovery.
- **Dual-Canvas (16:9 + 9:16)** saves a clean vertical Short/TikTok video simultaneously alongside your widescreen recording.
- **2K 1440p60, 4K60 & 8K** capture presets with `AV1`, `H.265/HEVC`, `VP9`, `H.264`, and isolated microphone stem capture.

### Co-Stream Guest Cam & Pro Camera Pipeline
- **Built-In WebRTC Co-Stream Guest Cam** — Share a QR code or link with a teammate so their camera and voice appear directly on your canvas with zero guest signup.
- **Facecam Frames, Dual Hand-Cam & Real-Time Chroma Key** — Circle, Squircle, Hex, and Neon Ring borders, a second controller/keyboard camera layer, and real-time CbCr green-screen removal.

### Waveform Editor, Auto-Cut Dead Air & YouTube Packager
- **Interactive Audio Waveform Timeline** for frame-accurate clip trimming, montage stitching, and thumbnail generation.
- **Auto-Cut Dead Air** automatically detects and strips silent gaps during export.
- **1-Click YouTube Packager** builds ready-to-paste upload descriptions with `0:00` chapters, socials, and tags.

### Live Broadcast, Phone Stream Deck & Widgets
- Safe multi-platform streaming presets (**YouTube 2K60**, **Twitch**, **Kick**, **TikTok Live**, **X**, **WHIP**) with masked stream keys and live concurrent viewer counts (`/api/live-viewers`).
- **Phone Stream Deck Remote** — Scan a QR code from any phone or tablet to switch scenes, trigger soundboard pads, toggle timers, and control recording.
- **Live Widgets, Captions & OBS Migration** — Countdown timers, sponsor tickers, follower goals, audience polls, K/D counters, live `.SRT` captions, and full OBS Studio `.json` scene collection import/export.

### Native Desktop Apps (Windows, macOS & Linux)
- **Ready-to-Download 1-File Windows `setup.exe`** — Genuine 64-bit Windows GUI PE32+ executable (`GET /setup.exe`) with embedded Aperture-K icon, `asInvoker` manifest (no Admin UAC prompt), valid PE checksum, live SHA-256 verification (`/api/download/setup-info`), Start Menu uninstaller, and the Kexo Windows Game Companion.
- **Standalone Offline Electron App (`desktop/`)** — Native desktop packaging for **Windows (`.exe` NSIS + portable)**, **macOS (Universal `.dmg`)**, and **Linux (`.AppImage` & `.deb`)** with native System Tray, OS-wide global shortcuts, and automated 3-OS GitHub Actions builds (`.github/workflows/build-native-apps.yml`).

---

## Quick Start

### Prerequisites
- **Node.js 20+** (Node 22 recommended)
- **npm**

### 1. Install & Run Web + API Server
```bash
npm install
cp .env.example .env   # optional
npm run dev
```
The full-stack Express + Vite server starts on **`http://localhost:3000`** (promo homepage on `/`, studio workspace on `/?studio=1`).

### 2. Build Standalone Native Desktop Apps
```bash
# Windows (.exe NSIS installer + portable)
npm --prefix desktop install && npm --prefix desktop run build:win

# macOS (Universal Apple Silicon + Intel .dmg)
npm --prefix desktop install && npm --prefix desktop run build:mac

# Linux (.AppImage + .deb)
npm --prefix desktop install && npm --prefix desktop run build:linux
```

### 3. Type-Check, Unit Tests & Production Build
```bash
# TypeScript check
npm run lint

# Run all unit tests
npx tsx --test src/utils/*.test.ts

# Production build & start
npm run build
NODE_ENV=production npm start
```

---

## Direct Download & Telemetry Endpoints

| Endpoint | Description |
| :--- | :--- |
| `GET /setup.exe` | Direct download of the single-file 64-bit Windows installer (`setup.exe`) |
| `GET /api/download/setup-info` | Returns exact byte size, PE32+ checksum, and live SHA-256 hash for `setup.exe` |
| `GET /api/download/KexoSetup-v2.6.0.exe` | Versioned alias with optional `?vertical=1&desktop=1&startMenu=1&launch=1` |
| `GET /api/live-viewers` | Real-time YouTube / Twitch / Kick concurrent viewer counter |
| `GET /api/updates/check` | Auto-updater manifest and GitHub Releases version check |

---

## Project Structure

```text
.
├── index.html                           # SEO, OpenGraph, Schema.org JSON-LD & pre-hydrated promo page
├── README.md                            # Documentation & quick start
├── CHANGELOG.md                         # Release history (v2.0.0 → v2.6.0)
├── server.ts                            # Express server (Vite middleware, /setup.exe, telemetry & updates)
├── desktop/                             # Native Electron desktop shell (Windows, macOS, Linux)
│   ├── package.json                     # electron-builder targets (NSIS, DMG, AppImage, DEB)
│   ├── main.cjs                         # Native window, System Tray, global shortcuts & IPC
│   └── preload.cjs                      # Secure contextBridge API (window.kexoDesktop)
├── .github/workflows/
│   └── build-native-apps.yml            # 3-OS automated native release workflow
├── src/
│   ├── App.tsx                          # Promo/Studio router, recording engine & Firebase sync
│   ├── components/
│   │   ├── PromoLandingPage.tsx         # Editorial product showcase & 3-OS download hub
│   │   ├── TopBar.tsx                   # Clean 3-zone header with organized "More" menu
│   │   ├── StudioView.tsx               # 60fps canvas compositor with Capture/Broadcast/View menus
│   │   ├── SettingsView.tsx             # 5-category sidebar settings workspace
│   │   ├── LiveStreamView.tsx           # Multi-platform stream setup & safety checks
│   │   ├── RecordingsView.tsx           # Vault, waveform dead-air trimmer & YouTube packager
│   │   ├── DesktopInstallerModal.tsx    # Windows setup.exe, macOS & Linux installer dialog
│   │   ├── GuestRoomModal.tsx           # WebRTC Co-Stream Guest Cam invite & pairing
│   │   └── RemoteDeckModal.tsx          # Phone Stream Deck QR pairing
│   └── utils/
│       ├── menuConfig.ts                # Pure navigation, stage menu & settings category definitions
│       ├── winPeBuilder.ts              # 64-bit Windows GUI PE32+ builder with RT_MANIFEST & checksum
│       ├── desktopInstaller.ts          # Cross-platform installer generators & KEXO_APP_VERSION
│       ├── studioV26Features.ts         # Waveform, Auto-Cut Dead Air, Chroma Key & YouTube packager
│       ├── studioProFeatures.ts         # Remote deck, live captions (.SRT), widgets & cloud backup
│       ├── diskRecording.ts             # 100GB+ direct-to-disk sequential writer & presets
│       └── obsCompat.ts                 # OBS Studio JSON importer, filter mapper & exporter
└── firestore.rules                      # Hardened Firestore RBAC & user isolation rules
```

---

## Security & Privacy

- **Zero exposed secrets**: Stream keys are held strictly in memory, masked in the UI, and never embedded in generated CLI commands.
- **Verified native installers**: Windows `setup.exe` embeds an `asInvoker` execution manifest (no admin elevation prompt), valid PE32+ checksum, and verifiable SHA-256 hash.
- **Scoped Firestore Rules**: User profiles, cloud studio backups, friend requests, and chat rooms enforce authenticated ownership and strict schema validation.

---

<div align="center">
  Built for creators by <strong>TRGVC</strong> · Kexo Studio v2.6.0
</div>
