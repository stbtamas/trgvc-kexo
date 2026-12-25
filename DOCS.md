# Kexo Studio Documentation (v2.16.0)

Complete user and creator reference for **Kexo Studio** — the native-only full-hardware 8K 120 FPS gameplay recorder, Direct GPU 2K 60 FPS live broadcast studio, zero-setup 3-track WASAPI audio suite, and instant post-production toolkit for **Windows, macOS, and Linux**.

---

## Table of Contents

1. [Installation & First Launch](#1-installation--first-launch)
2. [Resizable 2027 Workspace, Menus & Quick Jump (Ctrl+K)](#2-resizable-2027-workspace-menus--quick-jump-ctrlk)
3. [Native-Only Full-Hardware GPU Engine & 1-Click Preview Off](#3-native-only-full-hardware-gpu-engine--1-click-preview-off)
4. [Multi-Monitor Capture, GPU VRAM Scaling, Smart Presets & Crash-Proof MKV](#4-multi-monitor-capture-gpu-vram-scaling-smart-presets--crash-proof-mkv)
5. [Low-RAM Native Rolling Replay Buffer](#5-low-ram-native-rolling-replay-buffer)
6. [Invisible Click-Through In-Game HUD](#6-invisible-click-through-in-game-hud)
7. [Global Keyboard Shortcuts Reference](#7-global-keyboard-shortcuts-reference)
8. [Multi-Action Macro Sequencer & Auto-Clipper](#8-multi-action-macro-sequencer--auto-clipper)
9. [Live Input Overlay & Hardware Telemetry Graph](#9-live-input-overlay--hardware-telemetry-graph)
10. [Zero-Setup Native WASAPI Audio, 3-Track Isolation & DSP Chain](#10-zero-setup-native-wasapi-audio-3-track-isolation--dsp-chain)
11. [Direct GPU 2K 60 FPS Streaming, Enhanced RTMP, SRT & Reconnect Guard](#11-direct-gpu-2k-60-fps-streaming-enhanced-rtmp-srt--reconnect-guard)
12. [Post-Production Vault: ~1s Lossless Trimmer, Thumbnails & Discord <10 MB](#12-post-production-vault-1s-lossless-trimmer-thumbnails--discord-10-mb)
13. [Smart SSD Quota & Auto-Cleanup Manager](#13-smart-ssd-quota--auto-cleanup-manager)
14. [Permanent Login, Disk Settings Vault, Cloud Sync & OBS Migration](#14-permanent-login-disk-settings-vault-cloud-sync--obs-migration)
15. [Troubleshooting & FAQ](#15-troubleshooting--faq)

---

## 1. Installation & First Launch

### Native Desktop App (Required for Full Hardware Capture)
Kexo Studio v2.16.0 runs in **Native-Only Full-Hardware Mode** so your PC's GPU encoder, Windows WASAPI audio engine, and NVMe SSD work at 100% speed with zero browser recording bottlenecks. Download the standalone installer from **GitHub Releases** or the **Download** section on the Kexo Studio promo page:

| Platform | Package | Highlights |
| :--- | :--- | :--- |
| **Windows 10 / 11 (64-bit)** | `Kexo-Studio-Setup-2.16.0.exe` (NSIS) or `Kexo-Studio-Portable-2.16.0.exe` | Direct DXGI Multi-Monitor + `scale_cuda` GPU VRAM scaling, NVENC/AMF/QSV/AV1 CQP + HDR10, zero-setup WASAPI 3-track audio, crash-proof MKV auto-remux, 2K60 Enhanced RTMP/SRT, `WDA_EXCLUDEFROMCAPTURE` HUD, permanent disk settings vault |
| **macOS (Apple Silicon + Intel)** | `Kexo-Studio-2.16.0-macOS-universal.dmg` | Universal Apple Silicon (`M1–M4`) + Intel binary, VideoToolbox hardware CQP capture, 2K60 Enhanced RTMP/SRT streaming, ScreenCaptureKit, permanent settings vault, auto-updater |
| **Linux (x64)** | `Kexo-Studio-2.16.0-Linux-x86_64.AppImage` or `.deb` | Ubuntu 22.04+, Fedora, Arch, and SteamOS; PipeWire / X11 capture, VA-API / NVENC encoding, 2K60 Enhanced RTMP/SRT, 1-click static FFmpeg installer, permanent settings vault |

> **Note on Browser Access:** Opening Kexo Studio in a standard web browser lets you inspect your Studio workspace, manage scenes/settings, and download the native Desktop App, while all active recording and live streaming require the native Kexo Desktop App so your PC hardware is used directly without browser overhead.

---

## 2. Resizable 2027 Workspace, Menus & Quick Jump (`Ctrl+K`)

Kexo Studio features an uncluttered obsidian glass workspace built to adapt to any monitor setup:

- **Organized Top-Bar Menus**: Everything is grouped into 4 calm menus — **Studio**, **Record** (Smart Presets, Custom Encoder, Auto-Config Wizard, Recordings Library), **Broadcast** (Go Live, Phone QR Deck, Guest Cam, Squad, OBS Bridge), and **Settings** (Recording & Quality, Audio & Voice, Storage & SSD, HUD & Hotkeys, Account & Cloud, Desktop App) — plus a single primary **Start Recording** CTA.
- **`Ctrl+K` / `⌘K` Quick Jump Command Palette**: Press `Ctrl+K` (or `⌘K` on macOS) from anywhere to search and trigger any action, preset, modal, or settings page without leaving the keyboard.
- **Freely Resizable Window & Split-Pane Docks**: Resize the desktop window down to `420×540` for a vertical side monitor or half-screen split; drag dock handles to resize your Scenes and Mixer panels, toggle either dock closed for a full-bleed stage, or snap to compact tabbed controls automatically. Window size and position are saved across restarts.
- **Simple & Advanced Settings Modes**: **Simple Mode** puts the 4 hardware presets, Resolution/FPS, Multi-Monitor selector, 1-Click Preview Off, Smart CQP, Crash-Proof MKV Auto-Remux, Multi-Track Audio, SSD Folder, and Instant Replay front and center. Switch to **Advanced Mode** anytime for full encoder tuning, 3-band EQ, macros, and custom keybindings.

---

## 3. Native-Only Full-Hardware GPU Engine & 1-Click Preview Off

### 1-Click Built-In FFmpeg GPU Engine Installer
On the Desktop App, Kexo uses a verified native **FFmpeg** GPU pipeline for zero-lag 60–120 FPS capture (`NVENC`, `AMF`, `QSV`, `VideoToolbox`, `VA-API`), `scale_cuda` VRAM scaling, zero-setup WASAPI loopback audio, crash-proof MKV auto-remuxing, Enhanced RTMP/SRT streaming, Discord `<10 MB` compression, and `~1s` lossless trimming:

1. Open **Settings → Desktop App & Builds**.
2. Click **1-Click Install FFmpeg Engine**.
3. Kexo downloads the verified static FFmpeg binary over an allowlisted HTTPS source directly into `userData/bin/`, verifies executability, and activates full hardware acceleration automatically with **zero manual PATH setup**.

### 1-Click Disable Preview (`0% GPU`) & Auto-Pause In-Game
- Toggle **Preview Off (0% GPU)** directly from the Studio stage toolbar or **View → Disable Preview** to completely stop live canvas compositing and audio meter redraws whenever you want maximum in-game FPS (just like OBS Studio's "Enable Preview" toggle).
- **Auto-Pause Preview While Gaming** is also enabled by default—automatically sleeping preview rendering whenever Kexo is minimized or behind a fullscreen game.

---

## 4. Multi-Monitor Capture, GPU VRAM Scaling, Smart Presets & Crash-Proof MKV

### Multi-Monitor `output_idx` Selector & GPU VRAM Scaling (`scale_cuda`)
- Pick any connected monitor directly by index (`output_idx`) in **Settings → Recording & Quality** or the **Capture ▾** toolbar menu.
- When downscaling a 4K or 1440p monitor to 1440p or 1080p, Kexo performs scaling directly inside **GPU VRAM (`scale_cuda` / hardware surface scaling)** rather than copying uncompressed frames across the CPU/PCIe bus—eliminating frame drops and encoder overload warnings.

### Crash-Proof MKV Recording + Instant Lossless Auto-Remux to MP4
- Enabled by default on Desktop: Kexo writes live recordings into a resilient **MKV (`.mkv`)** container so an unexpected game crash, BSOD, or power loss never corrupts hours of footage.
- The instant you stop recording, Kexo automatically runs a **lossless stream-copy remux (`ffmpeg -c copy`)** to produce an edit-ready **`.mp4`** in seconds with 0% quality loss.

### 4 Hardware-Specific Smart Presets (+ Custom Option)
Open **Record → Smart Presets** (or **Settings → Recording & Quality**). Kexo probes your actual GPU encoder (`NVENC`, `AMF`, `QSV`, `VideoToolbox`, `VA-API`), CPU cores, and memory to tune **4 clear profiles** — plus a full **Custom** builder:

| Smart Preset | Best For | Rate Control & Benefits |
| :--- | :--- | :--- |
| **Optimal (Recommended for Your PC)** | Everyday 60 FPS gameplay with zero lag | Auto-matched resolution + GPU **CQP** |
| **Competitive Max FPS** | Ranked FPS / esports (`1080p 60–120 FPS`) | Lowest GPU load, zero frame pacing dips |
| **Crisp YouTube Master** | Sharp `1440p / 4K` uploads & montages | High-clarity **CQP 16–18** (`HEVC` / `AV1`) |
| **Compact Disk Saver** | Long marathon sessions on smaller SSDs | Efficient bitrate + **CQP** saves 30–50% space |
| **Custom** | Manual resolution, FPS, codec, bitrate & CQ | Full control up to `8K @ 120 FPS` & `120 Mbps` |

### Smart Constant Quality (CQP / ICQ) & HDR10 Pipeline
- **CQP / ICQ**: Uses native hardware constant quality (`NVENC -rc vbr -cq N -b:v 0`, `AMF -rc cqp`, `QSV -global_quality`, `VideoToolbox -q:v`) to spend minimal disk space on calm menus (**30–50% smaller files**) and burst bitrate instantly during intense combat.
- **HDR10 / SDR Tone-Mapping**: Choose **Standard SDR**, **Auto HDR → SDR** (fixes washed-out HDR monitors for streams), or **True 10-Bit HDR10 (PQ BT.2020)** direct to SSD.

---

## 5. Low-RAM Native Rolling Replay Buffer

Instead of keeping gigabytes of video buffered in system RAM while you play, Kexo Desktop runs a **disk-backed rolling FFmpeg ring buffer**:

- Writes short 5-second hardware-encoded segments in a fixed-size rotating ring inside an isolated OS temp folder (`-f segment -segment_time 5 -segment_wrap N`).
- Uses near-zero RAM even for a **2-minute or 5-minute replay window**.
- Press **Save Replay (`F6`)** to losslessly concatenate the exact requested window (`-f concat -c copy`) directly to your SSD folder in under a second with zero re-encoding.
- Closing Kexo or stopping the replay buffer automatically cleans up all temporary ring segments.

---

## 6. Invisible Click-Through In-Game HUD

Kexo Studio's Desktop HUD stays completely out of your way:

- **Invisible Background & Click-Through**: Transparent frameless overlay with mouse pass-through (`setIgnoreMouseEvents(true, { forward: true })`) so you can click menus and icons right behind the HUD.
- **Hidden From Viewers & Recordings**: Protected via Windows `WDA_EXCLUDEFROMCAPTURE` / Electron `setContentProtection(true)` so your audience never sees the HUD on stream or in saved files.
- **Smart Visibility**: Appears **only** when a game is detected in focus or when recording/streaming is active — and automatically closes cleanly when you exit Kexo Studio.
- Configure HUD corner position, compact vs. detailed telemetry, and auto-hide behavior in **Settings → HUD & Hotkeys**.

---

## 7. Global Keyboard Shortcuts Reference

All shortcuts work system-wide inside fullscreen and borderless games on the Desktop App and persist across restarts and updates. Customize any keybinding in **Settings → HUD & Hotkeys**.

| Default Shortcut | Action |
| :--- | :--- |
| `Ctrl + K` / `⌘ + K` | Open Quick Jump Command Palette (in-app) |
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

## 8. Multi-Action Macro Sequencer & Auto-Clipper

Open the right Studio dock and select **FX & Alerts → Macros & HUD**.

### Multi-Action Macro Sequencer
- Fire pre-built multi-step macros (`Clutch Clip`, `BRB Mode`, `Back Live`, `GG Victory`) in one click or via global shortcuts (`Ctrl+Alt+1..4`).
- Click **+ New** to create custom sequences chaining scene switches, mic mute/unmute, replay saves, highlight tags, soundboard SFX, and animated alert banners with optional step delays.

### Auto-Clipper for Kills, Clutches & Match Events
- During a match, tap **Kill**, **Clutch**, **Victory**, **Death**, or **Hype** (or trigger via macro) to stamp exact timestamps.
- Back-to-back events automatically merge into clean highlight windows (with pre-roll and post-roll padding) inside **Record → Recordings** for ~1-second lossless FFmpeg trimming.

---

## 9. Live Input Overlay & Hardware Telemetry Graph

Available inside **FX & Alerts → Macros & HUD**:

- **Live Input Overlay**: Displays real-time **WASD / Shift / Space / Mouse LMB & RMB** and auto-detected **Xbox / PS5 Gamepad** analog sticks, triggers, and face buttons directly on the compositor canvas with zero React re-render overhead.
- **Live Hardware Telemetry & Frame-Time Graph**:
  - Desktop App polls real OS CPU/RAM usage plus NVIDIA GPU load, temperature, and VRAM via `nvidia-smi`.
  - Real-time frame-time sampler tracks `avgFrameMs` and `p99FrameMs` with a live sparkline graph in your Private HUD and optional on-canvas benchmark badge.

---

## 10. Zero-Setup Native WASAPI Audio, 3-Track Isolation & DSP Chain

Open **Settings → Audio & Voice** or the **Mixer** tab in the Studio right dock:

- **Zero-Setup Native Windows WASAPI System Loopback (`0.0 dB`)**: Kexo automatically captures bit-perfect native game and desktop sound straight from your default Windows playback device at 48 kHz / 320 kbps—eliminating muffled browser audio, Stereo Mix hacks, and third-party virtual audio cables.
- **3-Track Per-App Audio Isolation (Game / Discord / Mic)**: Records **Track 1: Game Audio**, **Track 2: Discord & Voice Chat**, and **Track 3: Microphone** inside a single MP4 while excluding browser/music alerts (DMCA-safe) for independent editing in Premiere Pro or DaVinci Resolve.
- **Per-Channel Studio DSP Filters**: Configure **Noise Gate**, **RNNoise AI Noise Suppression**, **Voice Compressor**, and **Brickwall Limiter** per channel.
- **Auto Voice Ducking & VOD Exclusion**: Automatically dips game volume while you speak and keeps background music off saved VODs.

---

## 11. Direct GPU 2K 60 FPS Streaming, Enhanced RTMP, SRT & Reconnect Guard

### Direct GPU 2K 60 FPS Live Streaming (`Broadcast → Go Live`)
- **Enhanced RTMP (`HEVC` & `AV1`)**: Stream crystal-clear **2560×1440 @ 60 FPS** on YouTube Live using modern hardware `HEVC (H.265)` or `AV1` over Enhanced RTMP for up to 2× the visual clarity per megabit compared to legacy H.264.
- **1-Click Pre-Stream Upload Bandwidth & Stability Check**: Run the built-in probe before going live to measure real upload Mbps, jitter, and headroom, verify **2K 60 FPS Ultra (24 Mbps) / Optimal (18 Mbps) / Balanced (14 Mbps)** readiness, and apply recommended settings in one click.
- **SRT Low-Latency Transport (`srt://`)**: Packet-recovery UDP streaming with configurable latency (`120 / 200 / 400 ms`) and RAM-only AES-128/256 encryption.
- **Simultaneous Dual-Encode (Stream CBR + Record CQP Master)**: Push a clean 2K60 CBR stream to viewers while simultaneously recording a high-detail 2K/4K CQP master straight to SSD.
- **Automatic Exponential Reconnect & Upload Congestion Guard**: Detects network hiccups and dropped frames in real time, protects uptime with dynamic congestion guard, and reconnects automatically using exponential backoff if your ISP briefly drops.
- **Auto-Freeze on Alt+Tab**: Automatically freezes the last clean game frame or switches to *Be Right Back* whenever you Alt+Tab out of a game so private desktop windows never leak.

### WebRTC Co-Stream Guest Cam & Zero-Login Phone QR Remote Deck
- **Guest Cam (`Broadcast → Co-Stream Guest Cam`)**: Generate an instant invite link or QR code so squad teammates join with zero signup directly onto your Studio canvas.
- **Phone QR Stream Deck (`Broadcast → Phone Stream Deck`)**: Scan a local Wi-Fi QR code from any phone or tablet to switch scenes, start/stop recording, fire macros, and control audio over the built-in LAN HTTP + SSE relay.

---

## 12. Post-Production Vault: ~1s Lossless Trimmer, Thumbnails & Discord <10 MB

Open **Record → Recordings**:

- **Instant Lossless Clip Trimming (`-c copy`)**: Slice long recordings in **~1 second** with **0% quality loss** while keeping all 3 audio tracks intact (automatic re-encode fallback when needed).
- **1-Click YouTube (16:9) & TikTok (9:16) Thumbnail Studio**: Scrub any frame, toggle `16:9 (1280×720)` or `9:16 (1080×1920)`, apply 4 high-contrast presets, export PNG, or save directly to your Recordings gallery.
- **1-Click Discord `<10 MB` Compressor**: Automatically computes the exact target bitrate for any clip duration so it stays cleanly under Discord's 10 MB upload cap.
- **Auto-Cut Dead Air & YouTube Chapters**: Strip silent pauses, stitch highlight montages, and copy timestamped `0:00` YouTube chapters in one click.

---

## 13. Smart SSD Quota & Auto-Cleanup Manager

Never run out of NVMe space mid-session:

1. Open **Settings → Storage & SSD**.
2. Enable **Smart SSD Quota & Auto-Cleanup Manager** and set your maximum budget (e.g., `150 GB` or `500 GB`).
3. Toggle **Protect Starred Recordings** and **Protect Clips, Replays & Thumbnails**.
4. Star any important recording in **Record → Recordings** to lock it permanently while Kexo prunes only the oldest unstarred raw sessions when your budget fills up.

---

## 14. Permanent Login, Disk Settings Vault, Cloud Sync & OBS Migration

### Permanent Login & Atomic Disk Settings Vault (Zero Reset Across Updates)
Starting in **v2.16.0**, Kexo Desktop permanently locks your account session and studio configuration across restarts and version upgrades:

- **Pinned App Identity & Local Origin**: Desktop locks `userData` to a stable `Kexo Studio` directory and binds its local UI server deterministically to port **`41731`** (`127.0.0.1:41731`, fallback `41732–41735`), so Chromium `localStorage`, `IndexedDB`, and Firebase Auth tokens never reset when the app updates or restarts.
- **Atomic Disk Vault (`kexo-studio-storage.json`)**: Every settings, scene, audio, hotkey, and session write is mirrored atomically to disk inside `%APPDATA%\Kexo Studio\kexo-studio-storage.json` (macOS: `~/Library/Application Support/Kexo Studio/`, Linux: `~/.config/Kexo Studio/`), hydrated synchronously before React mounts, and flushed cleanly on app quit.

### Automatic Cloud Sync & OBS Studio Migration
- **Cloud Sync**: Sign in once under **Settings → Account & Cloud Sync** to sync presets, shortcuts, HUD settings, mixer levels, DSP filters, scenes, and macros across machines via Firebase Firestore, or export/import a full offline `.json` studio backup anytime.
- **OBS Studio Import & WebSocket v5 Bridge**: Click **OBS** in the **Scenes** panel (or open **Broadcast → Plugins & OBS Bridge**) to import existing OBS `.json` scene collections or connect to OBS WebSocket v5 (`ws://127.0.0.1:4455`).

---

## 15. Troubleshooting & FAQ

**Windows SmartScreen says "Windows protected your PC" when opening the installer**
- Kexo Studio's open-source GitHub Releases installers are unsigned community builds. Click **More info → Run anyway** when installing a binary downloaded directly from your verified repository Releases page.

**macOS says "Kexo Studio cannot be opened because the developer cannot be verified"**
- Right-click `Kexo Studio.app` inside `/Applications`, choose **Open**, and confirm **Open**, or allow it once in **System Settings → Privacy & Security**.

**Recording feels overloaded or game audio sounds muffled**
- Make sure you are running the **Native Desktop App** (v2.16.0+) with the **1-Click FFmpeg GPU Engine** installed, enable **Preview Off (0% GPU)** while gaming, select your exact gaming monitor (`output_idx`) so `scale_cuda` runs in GPU VRAM, and keep **Zero-Setup Native WASAPI Loopback** enabled in **Settings → Audio & Voice**.

**Phone QR Remote Deck cannot connect**
- Ensure your phone and PC share the same local Wi-Fi network and allow private-network access through your firewall for port `41731` (Desktop) or `3000` (local dev server).

**Will updating Kexo Studio log me out or erase my settings?**
- No. Since **v2.16.0**, Kexo Desktop pins its local origin (`41731`) and stores a synchronized atomic disk vault (`kexo-studio-storage.json`) in your OS userData folder so your account, scenes, hotkeys, and hardware presets remain intact across every restart and upgrade.
