# Kexo Studio Documentation (v2.15.0)

Complete user and creator reference for **Kexo Studio** — zero-overhead native 8K 120 FPS gameplay recorder, native 2K 60 FPS multi-platform live broadcast studio, and post-production toolkit for **Windows, macOS, Linux, and Web**.

---

## Table of Contents

1. [Installation & First Launch](#1-installation--first-launch)
2. [2027 Resizable Workspace, Menus & Quick Jump (Ctrl+K)](#2-2027-resizable-workspace-menus--quick-jump-ctrlk)
3. [1-Click Built-In FFmpeg GPU Engine & Performance Suite](#3-1-click-built-in-ffmpeg-gpu-engine--performance-suite)
4. [4 Hardware Smart Presets, CQP & Direct-to-SSD 120 FPS](#4-4-hardware-smart-presets-cqp--direct-to-ssd-120-fps)
5. [Low-RAM Native Rolling Replay Buffer](#5-low-ram-native-rolling-replay-buffer)
6. [Invisible Click-Through In-Game HUD](#6-invisible-click-through-in-game-hud)
7. [Global Keyboard Shortcuts Reference](#7-global-keyboard-shortcuts-reference)
8. [Multi-Action Macro Sequencer & Auto-Clipper](#8-multi-action-macro-sequencer--auto-clipper)
9. [Live Input Overlay & Hardware Telemetry Graph](#9-live-input-overlay--hardware-telemetry-graph)
10. [Multi-Track Native Audio, DSP Chain & VOD Exclusion](#10-multi-track-native-audio-dsp-chain--vod-exclusion)
11. [Live Streaming, Multi-RTMP, Guest Cam & Phone QR Deck](#11-live-streaming-multi-rtmp-guest-cam--phone-qr-deck)
12. [Post-Production Vault: ~1s Lossless Trimmer, Thumbnails & Discord <10 MB](#12-post-production-vault-1s-lossless-trimmer-thumbnails--discord-10-mb)
13. [Smart SSD Quota & Auto-Cleanup Manager](#13-smart-ssd-quota--auto-cleanup-manager)
14. [Cloud Settings Sync & OBS Studio Migration](#14-cloud-settings-sync--obs-studio-migration)
15. [Troubleshooting & FAQ](#15-troubleshooting--faq)

---

## 1. Installation & First Launch

### Desktop App (Recommended)
Download the latest standalone offline installer from **GitHub Releases** or the **Download** modal on the Kexo Studio promo page:

| Platform | Package | Highlights |
| :--- | :--- | :--- |
| **Windows 10 / 11 (64-bit)** | `Kexo-Studio-Setup-2.15.0.exe` (NSIS) or `Kexo-Studio-Portable-2.15.0.exe` | Direct GPU NVENC/AMF/QSV/AV1 CQP + HDR10 capture, 2K60 SRT/RTMPS & Dual-Encode, 3-Track MP4, Auto-Freeze Alt+Tab, `WDA_EXCLUDEFROMCAPTURE` HUD, auto-updater |
| **macOS (Apple Silicon + Intel)** | `Kexo-Studio-2.15.0-macOS-universal.dmg` | Universal Apple Silicon (`M1–M4`) + Intel binary, VideoToolbox hardware CQP capture, 2K60 SRT/RTMPS streaming, ScreenCaptureKit, auto-updater |
| **Linux (x64)** | `Kexo-Studio-2.15.0-Linux-x86_64.AppImage` or `.deb` | Ubuntu 22.04+, Fedora, Arch, and SteamOS; PipeWire / X11 capture, VA-API / NVENC encoding, 2K60 SRT/RTMPS, 1-click static FFmpeg installer |

### Web Studio
Click **Open Web Studio** (`/?studio=1`) to run Kexo Studio directly in Chromium-based browsers (Chrome, Edge, Brave) with code-split instant startup, File System Access API direct-to-SSD folder recording, OPFS crash recovery, and cloud settings sync.

---

## 2. 2027 Resizable Workspace, Menus & Quick Jump (`Ctrl+K`)

Kexo Studio v2.15.0 features an uncluttered obsidian glass workspace built to adapt to any monitor setup:

- **Organized Top-Bar Menus**: Everything is grouped into 4 calm menus — **Studio**, **Record** (Smart Presets, Custom Encoder, Auto-Config Wizard, Recordings Library), **Broadcast** (Go Live, Phone QR Deck, Guest Cam, Squad, OBS Bridge), and **Settings** (Recording & Quality, Audio & Voice, Storage & SSD, HUD & Hotkeys, Account & Cloud, Desktop App) — plus a single primary **Start Recording** CTA.
- **`Ctrl+K` / `⌘K` Quick Jump Command Palette**: Press `Ctrl+K` (or `⌘K` on macOS) from anywhere to search and trigger any action, preset, modal, or settings page without leaving the keyboard.
- **Freely Resizable Window & Split-Pane Docks**: Resize the desktop window down to `420×540` for a vertical side monitor or half-screen split; drag dock handles to resize your Scenes and Mixer panels, toggle either dock closed for a full-bleed stage, or snap to compact/mobile tabbed controls automatically. Window size and position are saved across restarts.
- **Simple & Advanced Settings Modes**: **Simple Mode** puts the 4 hardware presets, Resolution/FPS, Capture Mode, Auto-Pause Preview, Smart CQP, Multi-Track Audio, SSD Folder, and Instant Replay front and center. Switch to **Advanced Mode** anytime for full encoder tuning, 3-band EQ, macros, and custom keybindings.

---

## 3. 1-Click Built-In FFmpeg GPU Engine & Performance Suite

On the Desktop App, Kexo uses **FFmpeg** for zero-lag 60–120 FPS Direct GPU capture (`NVENC`, `AMF`, `QSV`, `VideoToolbox`, `VA-API`), CQP Constant Quality, Multi-Track audio muxing, low-RAM rolling replay, Multi-RTMP streaming, Discord `<10 MB` compression, and `~1s` lossless clip trimming.

1. Open **Settings → Desktop App & Builds**.
2. Locate the **1-Click Built-In FFmpeg GPU Engine** card and click **1-Click Install FFmpeg Engine**.
3. Kexo downloads the verified static FFmpeg binary over an allowlisted HTTPS source directly into `userData/bin/`, verifies executability, and activates hardware encoding automatically with **zero manual PATH setup**.

### Auto-Pause Live Preview While Gaming (0% Background GPU)
- Enabled by default under **View → Auto-Pause Preview in Games** and **Settings → Recording & Quality (Simple)**.
- Whenever you minimize Kexo, Alt+Tab into a fullscreen game, or record via Native GPU / Direct Game passthrough, Kexo automatically sleeps the canvas preview loop and audio meters so your GPU delivers **100% of its frames to your game**.
- Click **Wake Live Preview** on the stage overlay anytime if you want to monitor visually while recording.

### Code-Split Fast Startup
- All secondary workspaces, modals, and tool panels load lazily on demand with dedicated vendor chunks, keeping initial startup snappy and reducing idle RAM footprint.

---

## 4. 4 Hardware Smart Presets, CQP & Direct-to-SSD 120 FPS

### Picking Your SSD Output Folder
1. Open **Settings → Storage & SSD** (or **Capture ▾** on the Studio toolbar).
2. Click **Choose SSD Folder** to select a fast NVMe/SSD directory (e.g., `D:\Recordings`).
3. On Desktop, Kexo writes encoded video sequentially straight to your NVMe/SSD — keeping RAM usage flat even during **100 GB+ multi-hour sessions**.

### 4 Hardware-Specific Smart Presets (+ Custom Option)
Open **Record → Smart Presets** (or **Settings → Recording & Quality**). Kexo probes your actual GPU encoder (`NVENC`, `AMF`, `QSV`, `VideoToolbox`, `VA-API`), CPU cores, and memory to tune **4 clear profiles** — plus a full **Custom** builder when you want manual overrides:

| Smart Preset | Best For | Rate Control & Benefits |
| :--- | :--- | :--- |
| **Optimal (Recommended for Your PC)** | Everyday 60 FPS gameplay with zero lag | Auto-matched resolution + GPU **CQP** |
| **Competitive Max FPS** | Ranked FPS / esports (`1080p 60–120 FPS`) | Lowest GPU load, zero frame pacing dips |
| **Crisp YouTube Master** | Sharp `1440p / 4K` uploads & montages | High-clarity **CQP 16–18** (`HEVC` / `AV1`) |
| **Compact Disk Saver** | Long marathon sessions on smaller SSDs | Efficient bitrate + **CQP** saves 30–50% space |
| **Custom** | Manual resolution, FPS, codec, bitrate & CQ | Full control up to `8K @ 120 FPS` & `120 Mbps` |

### Smart Constant Quality (CQP / ICQ)
- Toggle **Smart Constant Quality (CQP)** in Simple Settings (or choose `CQP` in Advanced/Custom).
- Uses native hardware constant quality (`NVENC -rc vbr -cq N -b:v 0`, `AMF -rc cqp`, `QSV -global_quality`, `VideoToolbox -q:v`) to spend minimal bits on menus/loading screens (**saving 30–50% SSD space**) and burst higher bitrate instantly during explosive action so footage never turns blocky.

---

## 5. Low-RAM Native Rolling Replay Buffer

Instead of keeping gigabytes of video buffered in system RAM while you play, Kexo Desktop runs a **disk-backed rolling FFmpeg ring buffer**:

- Writes short 5-second hardware-encoded segments in a fixed-size rotating ring inside an isolated OS temp folder (`-f segment -segment_time 5 -segment_wrap N`).
- Uses near-zero RAM even for a **2-minute or 5-minute replay window**.
- When you hit **Save Replay (`F6`)**, Kexo losslessly concatenates the exact requested window (`-f concat -c copy`) directly to your SSD folder in under a second with zero re-encoding.
- Closing Kexo or stopping the replay buffer automatically cleans up all temporary ring segments.

---

## 6. Invisible Click-Through In-Game HUD

Kexo Studio's Desktop HUD is designed to stay completely out of your way:

- **Invisible Background & Click-Through**: Transparent frameless overlay with mouse pass-through (`setIgnoreMouseEvents(true, { forward: true })`) so you can click icons, menus, and buttons right behind the HUD without obstruction.
- **Hidden From Viewers & Recordings**: Protected via Windows `WDA_EXCLUDEFROMCAPTURE` / Electron `setContentProtection(true)` so your audience never sees the HUD on stream or in recordings.
- **Smart Visibility**: Appears **only** when a game is detected in focus or when recording/streaming is active — and automatically closes cleanly when you exit Kexo Studio.
- Configure HUD corner position, compact vs. detailed telemetry, and auto-hide behavior in **Settings → HUD & Hotkeys**.

---

## 7. Global Keyboard Shortcuts Reference

All shortcuts work system-wide inside fullscreen and borderless games on the Desktop App and sync automatically to your Cloud profile. Customize any keybinding in **Settings → HUD & Hotkeys**.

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
- Click **+ New** to create custom sequences that chain scene switches, mic mute/unmute, replay saves, highlight tags, soundboard SFX, and animated stream alert banners with optional step delays.

### Auto-Clipper for Kills, Clutches & Match Events
- During a match or recording, tap **Kill**, **Clutch**, **Victory**, **Death**, or **Hype** (or trigger via macro) to stamp exact timestamps.
- Rapid back-to-back events automatically merge into clean highlight windows (with pre-roll and post-roll padding).
- Open **Record → Recordings** to see your **Auto-Clipper Queue**, then trim every queued clip in ~1 second using native lossless FFmpeg stream-copy trimming or fine-tune in the **Waveform Clip Trimmer**.

---

## 9. Live Input Overlay & Hardware Telemetry Graph

Available inside **FX & Alerts → Macros & HUD**:

- **Live Input Overlay**: Displays real-time **WASD / Shift / Space / Mouse LMB & RMB** and auto-detected **Xbox / PS5 Gamepad** analog sticks, triggers, and face buttons directly on the 60 FPS canvas with zero React re-render overhead. Choose between **KBM + Pad**, **WASD + Mouse**, or **Controller**, and anchor to any corner.
- **Live Hardware Telemetry & Frame-Time Graph**:
  - Desktop App polls real OS CPU/RAM usage plus NVIDIA GPU load, temperature, and VRAM via `nvidia-smi`.
  - Real-time `requestAnimationFrame` frame-time sampler tracks `avgFrameMs`, `p99FrameMs`, and renders a live sparkline graph.
  - Display telemetry privately in your **In-Game HUD** and/or toggle **Benchmark on Canvas** to show viewers your live frame-time stability.

---

## 10. Multi-Track Native Audio, DSP Chain & VOD Exclusion

Open **Settings → Audio & Voice** or the **Mixer** tab in the Studio right dock:

- **3-Track Per-App Audio Isolation (Game / Discord / Mic)**: Toggle **3-Track Per-App Audio Isolation** in **Settings → Audio & Voice** so Kexo records **Track 1: Game Audio**, **Track 2: Discord & Voice Chat**, and **Track 3: Microphone** inside a single MP4 while excluding browser/music alerts (DMCA-safe). Drop the MP4 straight into Premiere Pro or DaVinci Resolve to remix voice chat vs. gameplay independently.
- **Per-Channel Studio DSP Filters**: Click the filter button on any audio channel (`Microphone / Aux`, `Desktop Audio`, `Browser & Media`) to configure **Noise Gate**, **RNNoise AI Noise Suppression**, **Voice Compressor**, and **Brickwall Limiter**.
- **Auto Voice Ducking**: Automatically dips game/music volume whenever you speak into your microphone and smoothly releases afterward.
- **VOD Audio Track Exclusion**: Keep background music audible to your live stream while excluding it from your saved recording / VOD track to avoid DMCA mutes.

---

## 11. Live Streaming (2K 60fps, SRT, Dual-Encode, ABR & Bandwidth Test)

### 2K 60fps Streaming, SRT Low-Latency & Pre-Stream Bandwidth Check (`Broadcast → Go Live`)
- **1-Click 2K 60fps Upload Bandwidth & Stability Check**: Run the built-in pre-stream probe to measure real upload Mbps, jitter, and headroom before going live. Kexo verifies whether your link supports **2K 60fps Ultra (24 Mbps)**, **2K 60fps Optimal (18 Mbps)**, **2K 60fps Balanced (14 Mbps)**, or **1080p60** and lets you apply the optimal settings in one click.
- **Native 2K60 & SRT Low-Latency Transport**: Built-in presets for **YouTube Live (2K60 · 18 Mbps)**, **SRT Low-Latency (2K60 · `srt://`)** with configurable latency buffer (`120 / 200 / 400 ms`) and optional RAM-only AES-128/256 passphrase, plus **Twitch**, **Kick**, **TikTok Live**, **X**, and **WHIP**.
- **Simultaneous Dual-Encode (Stream CBR + Record CQP Master)**: Enable **Simultaneous Dual-Encode** to run two hardware GPU encodes in parallel — pushing a clean 2K60 CBR stream to viewers while recording a crisp 2K QHD or 4K UHD CQP archive straight to your SSD.
- **Dynamic Adaptive Bitrate (ABR) & Auto-Reconnect**: Automatically steps bitrate down on packet loss or RTT spikes to prevent stream disconnects, smoothly ramps back to 2K60 once stable, and reconnects with exponential backoff.
- **Auto-Freeze on Alt+Tab & HDR10 / SDR Tone-Mapping (`Settings → Recording & Quality`)**: Freeze the last clean game frame (or auto-swap to *Be Right Back*) the instant you Alt+Tab out of a game so Discord DMs and passwords never leak, and choose between **Auto HDR → SDR** tone-mapping or **True 10-Bit HDR10 (PQ BT.2020)** recording for OLED/HDR displays.
- Stream keys and SRT passphrases remain strictly in memory and are never persisted or written to logs.

### WebRTC Co-Stream Guest Cam
- Open **Broadcast → Co-Stream Guest Cam** to generate an instant QR code or invite link.
- Squad teammates join from any browser with zero account signup; their camera and audio drop straight onto your draggable Studio canvas layer.

### Zero-Login Phone QR Remote Stream Deck
- Open **Broadcast → Phone Stream Deck** and scan the QR code from any phone or tablet on the same Wi-Fi network.
- Switch scenes, start/stop recording, trigger soundboard pads, fire macros, and control timers over the built-in local LAN HTTP + SSE relay with zero login required.

---

## 12. Post-Production Vault: ~1s Lossless Trimmer, Thumbnails & Discord <10 MB

Open **Record → Recordings**:

- **Instant Lossless Clip Trimming (No Re-Encoding)**: Inside the **Waveform Clip Trimmer**, keep **Instant Lossless Cut (`-c copy`)** enabled to slice long native recordings in **~1 second** with **0% quality loss** while preserving all multi-track audio streams (falls back to re-encoding automatically when needed).
- **1-Click YouTube (16:9) & TikTok (9:16) Thumbnail Studio**: Scrub any recording to the best frame, switch between `16:9 (1280×720)` and `9:16 (1080×1920)`, pick from 4 high-contrast visual presets, add bold headlines/badges, download PNG, or **Save to Recordings Gallery**.
- **1-Click Discord `<10 MB` Compressor**: Automatically calculates the exact target bitrate for any clip duration so it fits cleanly under Discord's 10 MB upload limit while keeping audio crisp.
- **Auto-Cut Dead Air & YouTube Packager**: Automatically strip silent pauses, stitch multiple clips into a montage, and copy timestamped `0:00` YouTube chapters in one click.

---

## 13. Smart SSD Quota & Auto-Cleanup Manager

Never run out of NVMe space mid-tournament:

1. Open **Settings → Storage & SSD**.
2. Scroll to **Smart SSD Quota & Auto-Cleanup Manager** and enable auto-cleanup.
3. Set your **Max SSD Recording Budget** (e.g., `150 GB` or `500 GB`).
4. Toggle **Protect Starred Recordings** and **Protect Clips, Replays & Thumbnails**.
5. Click the **Star** icon on any important recording in **Record → Recordings** to lock it from cleanup. Kexo automatically prunes only the oldest unstarred raw sessions when your budget fills up (or whenever you click **Run Cleanup Now**).

---

## 14. Cloud Settings Sync & OBS Studio Migration

### Automatic Cloud Settings Sync
- Sign in once under **Settings → Account & Cloud Sync**.
- Your recording presets, global keyboard shortcuts, HUD preferences, audio mixer levels, DSP filters, scenes, widgets, and Multi-Action Macros sync automatically to Firebase Firestore across reinstalls and machines.
- Export or import a full offline `.json` studio backup at any time.

### OBS Studio Import & WebSocket v5 Bridge
- Click **OBS** in the **Scenes** panel (or open **Broadcast → Plugins & OBS Bridge**) to import existing OBS Studio `.json` scene collections with automatic source & filter mapping, or connect directly to OBS WebSocket v5 (`ws://127.0.0.1:4455`).

---

## 15. Troubleshooting & FAQ

**Windows SmartScreen says "Windows protected your PC" when opening the installer**
- Kexo Studio's open-source GitHub Releases installers are unsigned community builds. Click **More info → Run anyway** (only download directly from your verified repository Releases page).

**macOS says "Kexo Studio cannot be opened because the developer cannot be verified"**
- Right-click `Kexo Studio.app` inside `/Applications`, choose **Open**, and confirm **Open**, or allow it once in **System Settings → Privacy & Security**.

**Recording looks blurry or drops below 60 FPS**
- Use the **Desktop App** with **1-Click FFmpeg GPU Engine** installed, enable **Auto-Pause Preview While Gaming (0% GPU)**, turn on **Smart Constant Quality (CQP)**, and pick the **Optimal** or **Competitive Max FPS** smart preset tuned for your GPU.

**Phone QR Remote Deck cannot connect**
- Ensure your phone and PC are on the same local Wi-Fi network and allow port `4468` (Desktop) or `3000` (local dev server) through Windows Defender Firewall for private networks.

**HUD stays visible or blocks mouse clicks**
- Update to **v2.15.0**. The native HUD is transparent, click-through, excluded from capture, and automatically hides when you are neither in-game nor recording.
