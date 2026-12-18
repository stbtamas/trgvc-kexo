<div align="center">
  <img src="./public/icon.svg" alt="Kexo Studio Aperture-K Logo" width="84" height="84" />
  <h1>Kexo Studio</h1>
  <p>
    <strong>TRGVC Broadcast Suite · 2K/8K Gameplay Recorder, Multi-Platform Live Studio &amp; OBS Scene Importer</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Version-v2.0.0-E11D48?style=flat-square" alt="Version v2.0.0" />
    <img src="https://img.shields.io/badge/Windows-KexoSetup--v2.0.0.exe-10B981?style=flat-square" alt="Windows Installer" />
    <img src="https://img.shields.io/badge/OBS_Compat-JSON_Scene_Import-A78BFA?style=flat-square" alt="OBS JSON Scene Import" />
    <img src="https://img.shields.io/badge/Stack-React_19_+_TypeScript_+_Express-38BDF8?style=flat-square" alt="React 19 TypeScript Express" />
  </p>
</div>

---

## Overview

**Kexo Studio** is a modern, obsidian-styled gameplay recorder and live broadcast studio built for creators in the **TRGVC** ecosystem. Designed from the ground up to shine on both standard widescreen displays and **vertical (`1080×1920`) secondary monitors**, Kexo combines high-bitrate **2K 1440p60 / 8K** recording presets, animated TRGVC broadcast scenes, real-time multi-platform live chat, live concurrent viewer counts, full **OBS Studio `.json` scene collection import/export**, and a single-file native Windows installer (`KexoSetup-v2.0.0.exe`).

---

## Key Features

### 🎥 2K / 8K Gameplay Recording & Hardware Optimization
- **2K 1440p60 Best-Quality Presets** alongside 1080p60, 4K60, and 8K archival profiles (`AV1`, `H.265/HEVC`, `VP9`, `Opus`).
- **Auto Hardware Profiler** that tunes canvas resolution, frame pacing, and encoder bitrate based on detected hardware cores and memory.
- **Replay Buffer & Private Game HUD** (on-screen performance telemetry excluded from the recorded output).
- **Audio Mixer** with real-time dB sliders, mute/monitor toggles, noise suppression, compressor, and gain filters.

### 📡 Safe Multi-Platform Livestreaming & Live Viewer Count
- Built-in safe presets for **YouTube (2K60)**, **Twitch**, **Kick**, **TikTok Live**, **Facebook Gaming**, **X**, **Trovo**, and **WHIP (WebRTC)**.
- Strict **RTMPS / SRT / HTTPS transport validation**, masked stream keys (only last 4 characters visible), and safe desktop FFmpeg relay commands that never embed raw secrets.
- **Live Concurrent Viewer Counter** polling real-time broadcast telemetry (`/api/live-viewers`) with session peak tracking directly in the Top Bar and Live Control Deck.

### ✨ Animated TRGVC Broadcast Scenes
- Built-in animated 60fps canvas scenes matching the TRGVC obsidian & crimson aesthetic:
  - **Starting Soon** (with live configurable countdown timer)
  - **Be Right Back (BRB)**
  - **Stream Ending**
  - **TRGVC Lobby**
- Interactive drag, resize, corner-snapping, z-order layering, and real-time video filters (Chroma Key, Brightness, Contrast, Saturation, Gaussian Blur, Corner Radius).

### 💬 Vertical Monitor Studio & Integrated Real-Time Chat
- Automatic **Vertical Monitor (`1080×1920`)** OBS-inspired stacked layout (can also be toggled between `Auto`, `Vertical`, and `Wide`).
- Integrated **Live Chat Dock** supporting YouTube Live Chat embeds, real-time Twitch IRCv3 WebSocket streams, and synced **Kexo / TRGVC Room Chat**.

### 🔄 OBS Studio `.json` Scene Collection Importer & Exporter
- Import standard OBS Studio Scene Collection `.json` files directly from **Scenes → OBS** or **Settings**.
- Reconstructs **scenes, nested groups, source transforms, audio mixer volumes, and video filters** (Chroma Key, Color Correction, Sharpness/Blur, Crop/Pad, Border/Radius) with strict URL sanitization and cycle protection.
- Built-in **OBS WebSocket v5** local dispatcher compatibility and export back to OBS `.json`.

### 💻 Single-File Windows Installer (`KexoSetup-v2.0.0.exe`)
- Click **Install PC** in the top bar—or request `/api/download/KexoSetup-v2.0.0.exe`—to download a **genuine, single-file 64-bit Windows GUI PE32+ executable**.
- Launches a modern, borderless dark-mode **Kexo Setup v2.0.0** wizard with zero black console flash and no Admin UAC prompt:
  - Installs cleanly into `%LOCALAPPDATA%\Kexo`
  - Embeds the Kexo Aperture-K icon (`kexo.ico`) for Desktop & Start Menu shortcuts
  - Optional `1080×1920` vertical monitor window sizing
  - Registers a clean Windows Apps & Features uninstaller
- Also includes macOS (`.command`), Linux (`.sh`), PWA 1-click browser install, and a Tauri v2 NSIS builder script.

### 👥 Friends & Squad Sync
- Real-time friend requests, presence status, and cloud studio profile sync backed by **Firebase Authentication** and **Cloud Firestore** with hardened security rules.

---

## Quick Start

### Prerequisites
- **Node.js 20+** (Node 22 recommended)
- **npm** (or **bun**)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional)
Copy `.env.example` to `.env` if you want to customize runtime variables:
```bash
cp .env.example .env
```

### 3. Start Development Server
```bash
npm run dev
```
The full-stack Express + Vite server starts on **`http://localhost:3000`**.

### 4. Build, Lint & Run Unit Tests
```bash
# Type-check with TypeScript
npm run lint

# Run all unit tests (PE32+ builder, OBS importer, presets, live chat, viewer counts, Firestore rules)
npx tsx --test src/utils/*.test.ts firestore.rules.test.ts

# Production build
npm run build

# Start production server
NODE_ENV=production npm start
```

---

## Direct Windows Installer Endpoint

When the server is running, `KexoSetup-v2.0.0.exe` can be downloaded directly via HTTP:

```text
GET /api/download/KexoSetup-v2.0.0.exe
```

Optional query parameters:
| Parameter | Default | Description |
| :--- | :---: | :--- |
| `vertical` | `1` | Pre-select vertical monitor (`1080×1920`) launch geometry (`1` or `0`) |
| `desktop` | `1` | Pre-select Desktop shortcut creation (`1` or `0`) |
| `startMenu` | `1` | Pre-select Start Menu shortcut & uninstaller (`1` or `0`) |
| `launch` | `1` | Launch Kexo immediately after setup completes (`1` or `0`) |

Aliases `/api/download/KexoSetup.exe` and `/api/download/setup.exe` also serve `KexoSetup-v2.0.0.exe`.

---

## Project Structure

```text
.
├── index.html                        # SEO, OpenGraph, Twitter Cards & Schema.org JSON-LD entry
├── server.ts                         # Express server (Vite middleware, /api/live-viewers, /api/download/KexoSetup-v2.0.0.exe)
├── public/
│   ├── favicon.svg                   # Aperture-K SVG favicon
│   ├── icon.svg                      # Aperture-K brand emblem
│   ├── pwa-192x192.png               # PWA & embedded Windows PE32+ RT_ICON asset
│   ├── pwa-512x512.png               # High-res PWA & social preview icon
│   └── apple-touch-icon.png          # iOS/macOS home screen icon
├── src/
│   ├── App.tsx                       # Main studio shell, navigation & Firebase sync
│   ├── components/
│   │   ├── KexoIcons.tsx             # Custom Aperture-K logo & duotone studio navigation icons
│   │   ├── TopBar.tsx                # Single-line studio navigation, live viewers & Install PC button
│   │   ├── StudioView.tsx            # Real-time 60fps canvas compositor, scenes, sources & docks
│   │   ├── LiveStreamView.tsx        # Multi-platform stream setup, 2K60 presets & safety checks
│   │   ├── LiveChatDock.tsx          # YouTube, Twitch IRCv3 & Kexo live chat dock
│   │   ├── DesktopInstallerModal.tsx # KexoSetup-v2.0.0.exe download & customization dialog
│   │   ├── ObsImportModal.tsx        # OBS Studio JSON scene collection importer UI
│   │   ├── SourceInspector.tsx       # Source transforms & real-time video filter controls
│   │   ├── PresetsView.tsx           # 2K/8K recording presets & hardware optimizer
│   │   ├── FriendsView.tsx           # Squad & friends system
│   │   ├── PluginsView.tsx           # OBS community plugins & WebSocket v5 manager
│   │   ├── RecordingsView.tsx        # Local recordings vault & playback
│   │   └── SettingsView.tsx          # Studio configuration & OBS export
│   └── utils/
│       ├── winPeBuilder.ts           # Pure TypeScript 64-bit Windows GUI PE32+ executable builder
│       ├── desktopInstaller.ts       # Borderless obsidian WPF setup wizard & cross-platform scripts
│       ├── obsCompat.ts              # OBS Studio JSON parser, filter mapper & exporter
│       ├── trgvcScenes.ts            # Animated TRGVC motion scene renderers
│       ├── liveStreaming.ts          # Platform presets, stream key masking & URL safety
│       ├── liveViewers.ts            # YouTube / Twitch / Kick viewer telemetry parsers
│       └── liveChat.ts               # YouTube embed & Twitch IRCv3 message parser
├── firestore.rules                   # Hardened Firestore RBAC & user isolation rules
└── firestore.rules.test.ts           # Security rules verification tests
```

---

## Security & Privacy

- **Zero exposed secrets**: Stream keys are masked in the UI and never embedded in generated CLI commands; server-side telemetry routes enforce strict SSRF allowlists.
- **Sanitized installers & OBS imports**: Target URLs and imported OBS browser sources reject unsafe schemes (`javascript:`, `file:`, shell injection tokens).
- **Scoped Firestore Rules**: User profiles, presets, friend requests, and chat rooms enforce authenticated ownership and strict schema validation.

---

<div align="center">
  Built for creators by <strong>TRGVC</strong> · Kexo Studio v2.0.0
</div>
