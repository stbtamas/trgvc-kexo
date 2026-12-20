# Changelog

All notable changes to **Kexo Studio (TRGVC Broadcast Suite)** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to Semantic Versioning.

---

## [2.7.0] - 2026-12-20

### Fixed
- **True Recording & Streaming Resolution (Removed 720p Cap)**: The program canvas now renders, captures, records, and WHIP-streams at the exact configured resolution (`720p`, `1080p`, `1440p 2K`, `4K UHD`, `8K UHD`, vertical `9:16`, or Custom `W×H`) up to `120 FPS` and `120 Mbps`, and requests matching high-resolution display capture constraints.
- **Working Zero-Login Phone QR Remote Deck**: Replaced browser-only BroadcastChannel / signed-in-only Firestore syncing with a real cross-device HTTP + Server-Sent Events (SSE) relay in both `server.ts` and the standalone Electron app (`desktop/main.cjs` bound to `0.0.0.0` with `/api/network-info` LAN IP auto-detection). Scanning the QR code from any phone on the same Wi-Fi immediately connects and controls Studio.
- **In-Game HUD & Global Shortcuts**: Upgraded the standalone Electron desktop app (`desktop/main.cjs`, `desktop/preload.cjs`, `desktop/hud.html`) to dynamically sync ALL custom hotkeys (`Start/Stop`, `Pause/Resume`, `HUD`, `Privacy Shield`, `Screenshot`, `Save Replay`, `Mic Mute`, `Transition`) via Electron `globalShortcut`, render detailed telemetry (status, timer, FPS, resolution/bitrate/codec, mic mute, game title, hotkey hints) on a capture-excluded (`setContentProtection(true)`), click-through, always-on-top (`screen-saver`) overlay, and stream recordings directly to disk via Node.js `fs.createWriteStream`.

### Added
- **Resolution × Quality Tier Preset Matrix + Custom Options**: Rebuilt Presets with **Performance**, **Balanced**, and **Best Quality** profiles for every resolution (`720p`, `1080p`, `1440p 2K`, `4K UHD`, `8K UHD`, `1080p V`, `2K V`, `4K V` — 24 engineered presets) plus a full **Custom Preset Builder** (`W×H` dimensions, custom FPS, bitrate up to 120 Mbps, codec, rate control, CQ, downscale filter, and hardware encoder).
- **Standalone Native Windows App Clarity**: Desktop Installer now puts the 100% offline standalone Electron app (`Kexo-Studio-Setup-2.7.0.exe` NSIS + portable `.exe`, plus 1-click `Build-Kexo-Native-Windows.ps1`) first and clearly labels the lightweight `setup.exe` as a Web Launcher + Win32 Companion.

---

## [2.6.0] - 2026-12-19

### Added
- **Clean Menu Organization Across the App**:
  - Streamlined the Studio Top Bar into a calm 3-zone header: `Studio`, `Go Live`, `Recordings`, an organized **`More ▾`** menu (`Presets & Hardware`, `Plugins & OBS Bridge`, `Squad & Friends`, `Settings & Cloud Sync`, `Desktop App`, `Check for Updates`, and `Kexo Overview Page`), plus a single primary **Start Recording** CTA.
  - Replaced the cluttered Studio stage toolbar with three purpose-built menus: **`Capture ▾`**, **`Broadcast ▾`**, and **`View ▾`**, and decluttered the bottom floating control dock.
  - Reorganized **Settings** into a sticky 5-category sidebar menu (`Storage & Marathon`, `Video & Capture`, `Audio & Canvas`, `HUD & Hotkeys`, `Sync & Desktop`) with responsive mobile category tabs.
- **Editorial Promo Landing Page (`index.html` & `PromoLandingPage`)**:
  - Added a dedicated dark obsidian product landing page at `/` featuring editorial broadcast studio photography, a 4-column quantified spec strip, asymmetric bento capabilities, vertical-monitor desk workflow showcase, and interactive Windows/macOS/Linux native download cards with live `setup.exe` SHA-256 verification.
  - Installed desktop shortcuts (`?companion=1`) and the native Electron shell bypass the promo page and launch directly into Studio.
- **Native Windows, macOS & Linux Desktop App (`desktop/`)**:
  - Added standalone Electron desktop app packaging for Windows (`.exe` NSIS + portable), macOS (Universal `.dmg`), and Linux (`.AppImage` + `.deb`) with native System Tray, OS-wide global shortcuts, and automated 3-OS GitHub Actions release builds (`.github/workflows/build-native-apps.yml`).
- **Ready-to-Download 1-File Windows `setup.exe`**:
  - Upgraded the pure-TypeScript 64-bit Windows GUI PE32+ executable builder with embedded `RT_MANIFEST` (`asInvoker`, no Admin UAC prompt), valid PE32+ header checksum, direct `GET /setup.exe` endpoint, and live `GET /api/download/setup-info` SHA-256 verification.
- **Creator Production Suite Upgrades**:
  - **Built-In WebRTC Co-Stream Guest Cam** with instant QR/link invite and draggable guest layer.
  - **Pro Facecam Frames** (Circle, Squircle, Hex, animated Neon Ring), **2nd / Hand Camera** capture, and **real-time CbCr Chroma Key** green-screen removal.
  - **Interactive Audio Waveform Timeline**, **Auto-Cut Dead Air** silence-gate export, and **1-Click YouTube Packager** (`0:00` chapters, socials, and hashtags).

### Changed
- Updated `README.md`, `CHANGELOG.md`, and `index.html` SEO/OpenGraph/Schema.org metadata to reflect v2.6.0 features, organized menu navigation, and native 3-OS desktop packaging.

---

## [2.5.0] - 2026-12-18

### Added
- **Phone Stream Deck Remote**: Scan a QR code from any phone or tablet to switch scenes, toggle recording, trigger soundboard pads, and run stream timers.
- **Live Closed Captions & `.SRT` Export**: Speech-to-text live canvas captions with automatic timestamped SubRip (`.srt`) export alongside recordings.
- **Live Broadcast Widgets**: Composite countdown timers, scrolling sponsor/socials tickers, follower goal bars, audience polls, and K/D counters directly onto the program canvas.
- **Cloud Studio Sync & Local JSON Backup**: One-click Firestore cloud profile sync and portable `.json` export/import for settings, hotkeys, audio channels, and widgets.

---

## [2.4.0] - 2026-12-17

### Added
- **Soundboard & Live Stream Alerts**: Built-in audio pads with custom sound upload, hotkey triggers, and animated on-stream follower/subscriber/donation alert banners.
- **On-Stream Instant Replay (`0.5x` Slow-Mo)**: Play back the rolling replay buffer live inside a Picture-in-Picture frame directly on stream.
- **Audio-Spike Auto-Highlights**: Automatically drops highlight chapter markers when microphone audio peaks during clutch moments.
- **Squad Clip Sharing & Montage Stitcher**: Trim clips, generate thumbnails in Thumbnail Studio, stitch highlights into montages, and share with squad friends.

---

## [2.3.0] - 2026-12-16

### Added
- **100GB+ Direct-to-Disk Sequential Writer**: Streams encoded chunks straight to an NVMe/SSD directory via the File System Access API with flat ~0 MB RAM overhead.
- **Marathon Safety & OPFS Crash Recovery**: Real-time disk telemetry, configurable low-disk auto-pause protection, and recovery banner for interrupted sessions.
- **Auto-Updater & Release Pipeline**: Built-in update checker (`/api/updates/check`) and GitHub Release workflow generator.
- **Windows Game Companion & Pop-Out Floating HUD**: Auto game detection, auto-record on game launch, global hotkeys (`F7`–`F10`), and capture-excluded floating HUD.

---

## [2.2.0] - 2026-12-15

### Added
- **Dual-Canvas (16:9 + 9:16) Recording**: Record a vertical Short simultaneously alongside standard landscape gameplay in one pass.
- **Vertical Monitor (`1080×1920`) OBS Workspace**: Auto-detecting stacked vertical layout with live program canvas, command deck, and integrated chat.
- **Real-Time Multi-Platform Live Chat & Viewer Counter**: Unified YouTube embed chat, Twitch IRCv3 WebSocket chat, TRGVC Room chat, and live concurrent viewer tracking (`/api/live-viewers`).

---

## [2.0.0] - 2026-12-14

### Added
- Initial release of **Kexo Studio (TRGVC Broadcast Suite)** with 60fps canvas compositor, animated TRGVC motion scenes (`Starting Soon`, `BRB`, `Stream Ending`, `TRGVC Lobby`), 2K/4K/8K recording presets, audio mixer, OBS Studio `.json` scene collection importer/exporter, OBS WebSocket v5 bridge, Firebase Friends system, and initial single-file Windows installer.
