# Kexo Studio Documentation (v2.13.0)

Complete user and creator reference for **Kexo Studio** — native 8K 120 FPS gameplay recorder, multi-platform live broadcast studio, and post-production toolkit for **Windows, macOS, Linux, and Web**.

---

## Table of Contents

1. [Installation & First Launch](#1-installation--first-launch)
2. [1-Click Built-In FFmpeg GPU Engine](#2-1-click-built-in-ffmpeg-gpu-engine)
3. [Direct-to-SSD 60–120 FPS Recording & Quality Guide](#3-direct-to-ssd-60120-fps-recording--quality-guide)
4. [Invisible Click-Through In-Game HUD](#4-invisible-click-through-in-game-hud)
5. [Global Keyboard Shortcuts Reference](#5-global-keyboard-shortcuts-reference)
6. [Multi-Action Macro Sequencer & Auto-Clipper](#6-multi-action-macro-sequencer--auto-clipper)
7. [Live Input Overlay & Hardware Telemetry Graph](#7-live-input-overlay--hardware-telemetry-graph)
8. [Broadcast Audio Mixer, DSP Chain & VOD Exclusion](#8-broadcast-audio-mixer-dsp-chain--vod-exclusion)
9. [Live Streaming, Multi-RTMP, Guest Cam & Phone QR Deck](#9-live-streaming-multi-rtmp-guest-cam--phone-qr-deck)
10. [Post-Production Vault: Thumbnails, Discord <10 MB & Trimmer](#10-post-production-vault-thumbnails-discord-10-mb--trimmer)
11. [Smart SSD Quota & Auto-Cleanup Manager](#11-smart-ssd-quota--auto-cleanup-manager)
12. [Cloud Settings Sync & OBS Studio Migration](#12-cloud-settings-sync--obs-studio-migration)
13. [Troubleshooting & FAQ](#13-troubleshooting--faq)

---

## 1. Installation & First Launch

### Desktop App (Recommended)
Download the latest standalone offline installer from **GitHub Releases** or the **Download** modal on the Kexo Studio promo page:

| Platform | Package | Highlights |
| :--- | :--- | :--- |
| **Windows 10 / 11 (64-bit)** | `Kexo-Studio-Setup-2.13.0.exe` (NSIS) or `Kexo-Studio-Portable-2.13.0.exe` | Direct GPU NVENC/AMF/QSV/AV1 capture, `WDA_EXCLUDEFROMCAPTURE` transparent click-through HUD, OS-wide hotkeys, direct NVMe disk writer, built-in auto-updater |
| **macOS (Apple Silicon + Intel)** | `Kexo-Studio-2.13.0-macOS-universal.dmg` | Universal Apple Silicon (`M1–M4`) + Intel binary, VideoToolbox hardware encoding, ScreenCaptureKit capture, built-in auto-updater |
| **Linux (x64)** | `Kexo-Studio-2.13.0-Linux-x86_64.AppImage` or `.deb` | Ubuntu 22.04+, Fedora, Arch, and SteamOS; PipeWire / X11 capture, VA-API / NVENC encoding, 1-click static FFmpeg installer |

### Web Studio
Click **Open Web Studio** (`/?studio=1`) to run Kexo Studio directly in Chromium-based browsers (Chrome, Edge, Brave) with File System Access API direct-to-SSD folder recording, OPFS crash recovery, and cloud settings sync.

---

## 2. 1-Click Built-In FFmpeg GPU Engine

On the Desktop App, Kexo uses **FFmpeg** for zero-lag 60–120 FPS Direct GPU capture (`NVENC`, `AMF`, `QSV`, `VideoToolbox`, `VA-API`), native Multi-RTMP streaming, 1-Click Discord `<10 MB` compression, and lossless Auto-Clipper batch trimming.

1. Open **Settings → Desktop App & Builds**.
2. Locate the **1-Click Built-In FFmpeg GPU Engine** card.
3. Click **1-Click Install FFmpeg Engine**.
4. Kexo downloads the verified static FFmpeg binary over an allowlisted HTTPS source directly into your local app data folder (`userData/bin/ffmpeg` or `ffmpeg.exe`), verifies the executable, and activates hardware encoding automatically with **zero manual PATH setup**.

---

## 3. Direct-to-SSD 60–120 FPS Recording & Quality Guide

### Picking Your SSD Output Folder
1. Open **Settings → Storage & Marathon** (or **Capture ▾** on the Studio toolbar).
2. Click **Choose SSD Folder** to select a fast NVMe/SSD directory (e.g., `D:\Recordings`).
3. On Desktop, Kexo writes encoded chunks sequentially using Node.js `fs.createWriteStream` or direct FFmpeg muxing — keeping RAM usage flat even during **100 GB+ multi-hour sessions**.
4. In Web Studio, Kexo streams directly to your chosen folder via the File System Access API, or safely buffers into private Origin Private File System (OPFS) disk storage with crash recovery on restart.

### Recommended Recording Presets
Open **Record → Presets & Hardware** to choose from **24 resolution × quality profiles** (`720p`, `1080p`, `1440p 2K`, `4K UHD`, `8K UHD`, plus `1080p / 2K / 4K Vertical`) or build a custom preset:

| Goal | Resolution & FPS | Codec & Rate Control | Bitrate / CQ |
| :--- | :--- | :--- | :--- |
| **Competitive FPS (Zero FPS Loss)** | `1080p @ 60–120 FPS` | `H.264 / NVENC` · `CQP 18–20` | `16–24 Mbps` |
| **Crisp YouTube 2K Master** | `2560×1440 @ 60 FPS` | `HEVC` or `AV1` · `CQP 18` | `24–38 Mbps` |
| **Flagship 4K / 8K Archive** | `4K60` or `8K60` | `AV1` or `HEVC` · `CQP 15–18` | `50–110 Mbps` |
| **Simultaneous Shorts / TikTok** | Enable **Dual-Canvas (16:9 + 9:16)** | Saves both widescreen & vertical files in one pass | Automatic |

> **Tip for Sharp Gameplay:** If recordings ever look soft or pixelated during fast camera pans, switch to the Desktop App with **1-Click FFmpeg GPU Engine** enabled, choose **CQP 18** (or `24–42 Mbps` VBR/CBR at `1440p60`), and make sure **Game Capture** targets your primary monitor or game window at native resolution.

---

## 4. Invisible Click-Through In-Game HUD

Kexo Studio's Desktop HUD is designed to stay completely out of your way:

- **Invisible Background & Click-Through**: Transparent frameless overlay with mouse pass-through (`setIgnoreMouseEvents(true, { forward: true })`) so you can click icons, menus, and buttons right behind the HUD without obstruction.
- **Hidden From Viewers & Recordings**: Protected via Windows `WDA_EXCLUDEFROMCAPTURE` / Electron `setContentProtection(true)` so your audience never sees the HUD on stream or in recordings.
- **Smart Visibility**: Appears **only** when a game is detected in focus or when recording/streaming is active — and automatically closes cleanly when you exit Kexo Studio.
- Configure HUD corner position, compact vs. detailed telemetry, and auto-hide behavior in **Settings → HUD & Hotkeys**.

---

## 5. Global Keyboard Shortcuts Reference

All shortcuts work system-wide inside fullscreen and borderless games on the Desktop App and sync automatically to your Cloud profile. Customize any keybinding in **Settings → HUD & Hotkeys**.

| Default Shortcut | Action |
| :--- | :--- |
| `F9` | Start / Stop Recording |
| `Shift + F9` | Force Stop Recording |
| `F10` | Pause / Resume Recording |
| `F8` | Toggle Private In-Game HUD |
| `F7` | Toggle Privacy Shield (Instant blur + mic mute) |
| `F6` | Save Rolling Replay Buffer Clip |
| `F11` | Capture Instant Lossless Screenshot |
| `F12` | Toggle Microphone Mute |
| `Ctrl + Shift + T` | Studio Mode Transition (Preview → Program) |
| `Ctrl + Alt + 1` | Macro: **Clutch Clip** (Save Replay + Tag Clutch + SFX + Alert) |
| `Ctrl + Alt + 2` | Macro: **BRB Mode** (Switch to Be Right Back + Mute Mic) |
| `Ctrl + Alt + 3` | Macro: **Back Live** (Switch to Gameplay + Unmute Mic) |
| `Ctrl + Alt + 4` | Macro: **GG Victory** (Tag Victory + Victory SFX + Banner) |

---

## 6. Multi-Action Macro Sequencer & Auto-Clipper

Open the right Studio dock and select **FX & Alerts → Macros & HUD**.

### Multi-Action Macro Sequencer
- Fire pre-built multi-step macros (`Clutch Clip`, `BRB Mode`, `Back Live`, `GG Victory`) in one click or via global shortcuts (`Ctrl+Alt+1..4`).
- Click **+ New** to create custom sequences that chain scene switches, mic mute/unmute, replay saves, highlight tags, soundboard SFX, and animated stream alert banners with optional step delays.

### Auto-Clipper for Kills, Clutches & Match Events
- During a match or recording, tap **Kill**, **Clutch**, **Victory**, **Death**, or **Hype** (or trigger via macro) to stamp exact timestamps.
- Rapid back-to-back events automatically merge into clean highlight windows (with pre-roll and post-roll padding).
- Open **Record → Recordings** to see your **Auto-Clipper Queue**, then trim every queued clip in one click using the native FFmpeg batch trimmer or fine-tune in the **Waveform Clip Trimmer**.

---

## 7. Live Input Overlay & Hardware Telemetry Graph

Available inside **FX & Alerts → Macros & HUD**:

- **Live Input Overlay**: Displays real-time **WASD / Shift / Space / Mouse LMB & RMB** and auto-detected **Xbox / PS5 Gamepad** analog sticks, triggers, and face buttons directly on the 60 FPS canvas with zero React re-render overhead. Choose between **KBM + Pad**, **WASD + Mouse**, or **Controller**, and anchor to any corner.
- **Live Hardware Telemetry & Frame-Time Graph**:
  - Desktop App polls real OS CPU/RAM usage plus NVIDIA GPU load, temperature, and VRAM via `nvidia-smi`.
  - Real-time `requestAnimationFrame` frame-time sampler tracks `avgFrameMs`, `p99FrameMs`, and renders a live sparkline graph.
  - Display telemetry privately in your **In-Game HUD** and/or toggle **Benchmark on Canvas** to show viewers your live frame-time stability.

---

## 8. Broadcast Audio Mixer, DSP Chain & VOD Exclusion

Open the **Mixer** tab in the Studio right dock:

- **Per-Channel Studio DSP Filters**: Click the filter button on any audio channel (`Microphone / Aux`, `Desktop Audio`, `Browser & Media`) to configure **Noise Gate**, **RNNoise AI Noise Suppression**, **Voice Compressor**, and **Brickwall Limiter**.
- **Auto Voice Ducking**: Automatically dips game/music volume whenever you speak into your microphone and smoothly releases afterward.
- **VOD Audio Track Exclusion**: Keep background music audible to your live stream while excluding it from your saved recording / VOD track to avoid DMCA mutes.
- **Isolated Mic Stem**: Optionally export a separate clean microphone audio track for pro editing in Premiere Pro or DaVinci Resolve.

---

## 9. Live Streaming, Multi-RTMP, Guest Cam & Phone QR Deck

### Multi-Platform Streaming (`Broadcast → Go Live`)
- Built-in safe presets for **YouTube 2K60**, **Twitch**, **Kick**, **TikTok Live**, **X**, and custom **WHIP / RTMP** endpoints.
- Stream keys remain strictly masked in memory and are never saved in plaintext exports.
- On the Desktop App with FFmpeg installed, broadcast simultaneously to multiple RTMP/RTMPS destinations in parallel.

### WebRTC Co-Stream Guest Cam
- Open **Broadcast ▾ → Co-Stream Guest Cam** to generate an instant QR code or invite link.
- Squad teammates join from any browser with zero account signup; their camera and audio drop straight onto your draggable Studio canvas layer.

### Zero-Login Phone QR Remote Stream Deck
- Open **Broadcast ▾ → Phone Stream Deck** and scan the QR code from any phone or tablet on the same Wi-Fi network.
- Switch scenes, start/stop recording, trigger soundboard pads, fire macros, and control timers over the built-in local LAN HTTP + SSE relay with zero login required.

---

## 10. Post-Production Vault: Thumbnails, Discord <10 MB & Trimmer

Open **Record → Recordings**:

- **1-Click YouTube (16:9) & TikTok (9:16) Thumbnail Studio**: Scrub any recording to the best frame, switch between `16:9 (1280×720)` and `9:16 (1080×1920)`, pick from 4 high-contrast visual presets, add bold headlines/badges, download PNG, or **Save to Recordings Gallery**.
- **1-Click Discord `<10 MB` Compressor**: Automatically calculates the exact two-pass / target bitrate for any clip duration so it fits cleanly under Discord's 10 MB upload limit while keeping audio crisp.
- **Waveform Clip Trimmer & Auto-Cut Dead Air**: Scrub the visual audio waveform, set frame-accurate In/Out handles, automatically strip silent pauses, stitch multiple clips into a montage, and copy timestamped `0:00` YouTube chapters in one click.

---

## 11. Smart SSD Quota & Auto-Cleanup Manager

Never run out of NVMe space mid-tournament:

1. Open **Settings → Storage & Marathon**.
2. Scroll to **Smart SSD Quota & Auto-Cleanup Manager** and enable auto-cleanup.
3. Set your **Max SSD Recording Budget** (e.g., `150 GB` or `500 GB`).
4. Toggle **Protect Starred Recordings** and **Protect Clips, Replays & Thumbnails**.
5. Click the **Star** icon on any important recording in **Record → Recordings** to lock it from cleanup. Kexo automatically prunes only the oldest unstarred raw sessions when your budget fills up (or whenever you click **Run Cleanup Now**).

---

## 12. Cloud Settings Sync & OBS Studio Migration

### Automatic Cloud Settings Sync
- Sign in once under **Settings → Account & Cloud Sync**.
- Your recording presets, global keyboard shortcuts, HUD preferences, audio mixer levels, DSP filters, scenes, widgets, and Multi-Action Macros sync automatically to Firebase Firestore across reinstalls and machines.
- Export or import a full offline `.json` studio backup at any time.

### OBS Studio Import & WebSocket v5 Bridge
- Click **OBS** in the **Scenes** panel (or open **Broadcast → Plugins & OBS Bridge**) to import existing OBS Studio `.json` scene collections with automatic source & filter mapping, or connect directly to OBS WebSocket v5 (`ws://127.0.0.1:4455`).

---

## 13. Troubleshooting & FAQ

**Windows SmartScreen says "Windows protected your PC" when opening the installer**
- Kexo Studio's open-source GitHub Releases installers are unsigned community builds. Click **More info → Run anyway** (only download directly from your verified repository Releases page).

**macOS says "Kexo Studio cannot be opened because the developer cannot be verified"**
- Right-click `Kexo Studio.app` inside `/Applications`, choose **Open**, and confirm **Open**, or allow it once in **System Settings → Privacy & Security**.

**Recording looks blurry or drops below 60 FPS**
- Use the **Desktop App** instead of a browser tab when recording heavy 3D games, click **1-Click Install FFmpeg Engine** in **Settings → Desktop App & Builds**, select your GPU encoder (`NVENC`, `AMF`, or `QSV`), and pick a **Balanced** or **Best Quality** CQP preset.

**Phone QR Remote Deck cannot connect**
- Ensure your phone and PC are on the same local Wi-Fi network and allow port `4468` (Desktop) or `3000` (local dev server) through Windows Defender Firewall for private networks.

**HUD stays visible or blocks mouse clicks**
- Update to **v2.9.0+** (current: **v2.13.0**). The native HUD is transparent, click-through, excluded from capture, and automatically hides when you are neither in-game nor recording.
