# Changelog

All notable changes to **Kexo Studio (TRGVC Broadcast Suite)** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to Semantic Versioning.

---

## [2.22.0] - 2027-01-02

### Added & Upgraded (Zero-Knowledge Creator Experience + 2027 Spatial Obsidian Redesign)
- **1-Click `Simple Mode | Pro Studio` Workspace Switch (`SimpleStudioDeck.tsx`, `StudioView.tsx`, `App.tsx`)**:
  - **Simple Mode (Default)**: Launches directly into an effortless, clutter-free 16:9 widescreen stage with two plain-English sliders (**`My Voice`** and **`Game Sound`**), visual 16:9 scene layout cards, instant Replay/Screenshot/Clip actions, and zero intimidating encoder jargon.
  - **1-Click `Pro Studio` Mode**: Instantly unlocks the full OBS-grade 3-pane broadcast console (multi-layer Scenes & Sources, Crop/PiP Inspector, full DSP Audio Mixer, Macros, and 3-tier `R / E / N` pipeline diagnostics) from the Studio workspace toolbar.
- **Silent First-Launch Auto-Pilot & Plain-English Outcomes (`creatorAutopilot.ts`, `PresetsView.tsx`, `App.tsx`)**:
  - Automatically probes GPU hardware encoders, CPU threads, display resolution/refresh rate, and storage write throughput on first studio launch—configuring optimal 16:9 60 FPS settings silently in the background with a 1-click **`Re-Tune PC`** refresh button and human-friendly outcome summaries.
- **5-Second Guided Sound Check (`SoundCheckModal.tsx`, `creatorAutopilot.ts`, `AudioMixerPanel.tsx`)**:
  - Interactive 5-second voice & room-noise check that measures vocal peak dB and ambient floor dB (with real microphone capture + instant 5s sample playback, or guided fallback calibration), then automatically balances **`My Voice`**, **`Game Sound`**, Noise Gate threshold, RNNoise background cleanup, Broadcast Vocal Chain, and Voice Auto-Ducking (`-9 dB`) in one click.
- **Live Self-Healing FPS Guardrail — `Auto-Protect Game FPS` (`creatorAutopilot.ts`, `StudioView.tsx`, `PresetsView.tsx`, `App.tsx`)**:
  - Enabled by default (`autoProtectFps: true`); continuously monitors live hardware encoder speed, queue depth, and frame drops during gameplay recording and automatically steps background encoder effort down to **`Safe Gaming (P1)` + Eco Preview** if GPU load spikes during heavy combat—protecting in-game FPS without interrupting the recording.
- **Visual 16:9 Scene Layout Cards & Destination-Named 1-Click Exports (`SimpleStudioDeck.tsx`, `RecordingsView.tsx`, `ClipTrimmerModal.tsx`)**:
  - Added miniature 16:9 schematic scene cards (*Game + Facecam*, *Clean Gameplay*, *Side-by-Side 16:9*, *Co-Stream Duo*, *Animated Intro*) and 1-click destination exports (**`YouTube 16:9`**, **`Discord <10 MB`**, and **`Shorts / TikTok 9:16`**) on every recording card and inside the Theater Player.
- **2027 Spatial Obsidian Design System, Rebuilt Promo Landing Page & Docs (`index.css`, `index.html`, `PromoLandingPage.tsx`, `README.md`)**:
  - Upgraded studio and marketing surfaces with refined Spatial Obsidian ambient lighting, specular hairline surfaces, interactive Simple vs. Pro Studio previewing, updated Schema.org structured metadata (`v2.22.0`), and comprehensive documentation.

---

## [2.21.0] - 2027-01-02

### Added & Upgraded
- **Real-Time High-Refresh In-Game FPS Counter Across All HUDs (`captureStability.ts`, `mediaEngine.ts`, `webCodecsRecorder.ts`, `desktop/main.cjs`, `desktop/hud.html`, `PrivateGameHud.tsx`, `StudioStatsBar.tsx`)**:
  - Measures live uncapped In-Game FPS (`gameFps`, up to `360 Hz`, via `requestVideoFrameCallback` + background-safe `getVideoPlaybackQuality` deltas + pre-pacer WebCodecs `sourceFps`) alongside live Hardware Recording Encoder FPS (`recFps`) and frame-time (`ms`) at `2 Hz` (`500 ms` FFmpeg `-stats_period 0.5` & IPC sync).
  - Eliminated fake static target-FPS readouts when idle (`FPS Cap` when no capture stream is active vs live `144 FPS · 6.9 ms` while gaming or `165G / 60R FPS` while recording) and removed artificial `±4%` snap-to-60 clamping in the native desktop engine.
- **16:9 Widescreen Aspect-Ratio Suite (`widescreen16x9.ts`, `canvasCompositor.ts`, `SourceInspector.tsx`, `StudioView.tsx`, `PresetsView.tsx`, `ultimateSuite.ts`, `nativeGpuPipeline.ts`)**:
  - **Distortion-Free 16:9 Scaling**: Automatically letterboxes `21:9` Ultrawide (`3440×1440`) and `16:10` (`2560×1600`, `1920×1200`) game feeds cleanly into `16:9` masters across FFmpeg CPU scale chains, WebCodecs `OffscreenCanvas`, and the Studio Scene Compositor—plus per-source **`16:9 Fit` / `16:9 Fill` / `Stretch`** controls (for 4:3 stretched esports titles like CS2).
  - **Expanded 16:9 Studio Stage, Safe-Zone Grid & 1-Click PiP Snaps**: Expanded the desktop 16:9 Program Canvas (`max-w-[1200px]`), added a private non-recorded **16:9 Rule-of-Thirds & 90% Action-Safe Framing Grid** in the `View` menu, added 1-click **`Full / TL / TR / BL / BR` 16:9 Quick Layout** snaps in Source Inspector, and added instant **`Lock 16:9` / `Reset to 16:9 Widescreen`** controls whenever a non-16:9 output ratio is selected.

---

## [2.20.0] - 2027-01-02

### Added & Upgraded
- **Cinema Theater Player & Instant PNG Frame Grab (`RecordingsView.tsx`)**: Added an expandable full-width Theater Player & Frame Inspector to the Recordings Library featuring live verified decoded resolution proof (`videoWidth × videoHeight`), playback speed controls (`0.5× / 1× / 1.5× / 2×`), frame-by-frame stepping (`-1f / +1f`), quick chapter jumping, and 1-click full-resolution PNG still frame export directly into the library.
- **Direct GPU Encoder Effort Tuning & Pre-Flight Readiness (`PresetsView.tsx`, `presetsAndDesktop.ts`)**: Added a 1-click **GPU Encoder Effort (`Safe Gaming P1` · `OBS Balanced P4` · `Max Detail P5`)** selector and **AV1** format card inside Custom Settings alongside an unboxed Pre-Flight Readiness strip displaying active capture backend, CQP/bitrate mode, and remaining SSD recording hours.
- **60 FPS Consistency Across Gaming Presets & 16:10 Display Matching (`smartPresets.ts`)**: Locked `Max Quality` to `60 FPS` across all hardware tiers and refined 16:10 / scaled display resolution matching so gaming laptops (`1440×900`, `1920×1200`, `2560×1600`) get crisp 1080p/1440p tiers without dropping to 30 FPS.
- **Live SSD Remaining Recording Time Telemetry & Hybrid-MP4 Cleanup (`StudioStatsBar.tsx`, `desktop/hud.html`, `desktop/main.cjs`)**: Added live remaining SSD recording duration (`~Xh Ym left`, honoring the 300 MB marathon safety reserve) across the studio telemetry bar and desktop HUD, plus automatic `.frag.mp4` temp cleanup during `+faststart` Hybrid MP4 finalization.

---

## [2.19.0] - 2027-01-01

### Fixed & Upgraded (OBS-Grade Quality, Zero False Overload & Hardware Playback)
- **Bundled Static FFmpeg Inside Packaged Desktop Installers (`desktop/scripts/stage-ffmpeg.cjs`, `electron-builder.yml`, `.github/workflows/build-native-apps.yml`)**: Native Windows (`.exe`), macOS (`.dmg`), and Linux (`.AppImage` / `.deb`) builds now bundle a verified static `ffmpeg` binary in `resources/ffmpeg` out of the box so packaged desktop installs never silently fall back from Native GPU capture to browser WebCodecs.
- **OBS Studio v31-Grade Hardware Encoder Tuning (`obsArchitecture.ts`, `nativeGpuPipeline.ts`, `ultimateSuite.ts`, `smartPresets.ts`, `webCodecsRecorder.ts`)**:
  - Upgraded `Balanced` and default studio settings to **OBS Balanced (`p4` + `qres` 2-pass + Spatial AQ `-aq-strength 8` + 2 B-frames + `CQP 19` with `>= 60 Mbps` peak burst headroom)** on NVIDIA NVENC, `-quality balanced`/`quality` on AMD AMF, and `-preset medium` + `-bf 2` on Intel QSV.
  - Enabled DXGI `ddagrab` **`dup_frames=1`** constant-FPS VRAM frame pacing when supported and upgraded WebCodecs fallback to probe `latencyMode: 'quality'` VBR first at full native monitor resolution.
- **Eliminated False `"GPU Encoder Overload"` Alerts (`ultimateSuite.ts`, `obsArchitecture.ts`, `nativeWasapiAudioPipe.ts`, `desktop/main.cjs`, `App.tsx`)**: Session health now cross-checks authoritative hardware `encoderSpeed` and `droppedFrames` so 30 FPS game menus, VRR dips, and static desktop VFR frames never trigger false overload warnings when `droppedFrames === 0`, while a fast screen-only WASAPI loopback acquisition skips Win32 window enumeration on recording startup.
- **Butter-Smooth Hardware Video Playback (`desktop/main.cjs`, `RecordingsView.tsx`)**: Removed the 4 MB HTTP Range truncation in `/api/recording-file` for continuous `2 MB` high-water-mark SSD streaming, enabled `D3D11VideoDecoder` + `PlatformHEVCDecoderSupport`, defaulted `Balanced` to universally GPU-decoded **H.264 High MP4**, and updated `RecordingsView` to prevent simultaneous multi-card hardware decoder starvation with a 1-click **Open in System Player** fallback.

---

## [2.18.0] - 2026-12-26

### Changed & Simplified
- **Single Primary `Start Recording` Button**: Consolidated all start/stop recording triggers into a single top-bar CTA across widescreen and vertical workspace layouts, and renamed the top navigation menu to **`Presets & Clips`**.
- **Automatic Game Capture on Game Launch**: Added automatic game window/display capture attachment (`Auto Capture: ON` by default) whenever a game launches—requiring zero manual window selection.
- **Simplified 4-Card Quality Presets + Inline `Run PC Test`**: Replaced multi-tab preset jargon with four clear tiers—**`Low PC`**, **`Balanced`**, **`Max Quality`**, and **`Custom`**—backed by an inline **`Run PC Test`** hardware & SSD benchmark.

### Fixed
- **Eliminated Stale Service Worker & Desktop Localhost Cache Across Updates (`desktop/main.cjs`, `src/main.tsx`, `vite.config.ts`)**: Native desktop startup now purges stale Chromium Service Worker and HTTP cache buckets (`serviceworkers`, `cachestorage`) while preserving Google Sign-In and user settings, serves localhost bundle files with `Cache-Control: no-store`, and enables Workbox `skipWaiting` + `clientsClaim` + `cleanupOutdatedCaches`.

---

## [2.17.3] - 2026-12-25

### Fixed
- **Eliminated All Remaining `120 FPS` Jumps After Hardware Detection, Preset Scans & Cloud Auto-Sync (`autoConfigWizard.ts`, `smartPresets.ts`, `hardwareOptimizer.ts`, `presetsAndDesktop.ts`, `studioProFeatures.ts`, `App.tsx`)**:
  - Locked every hardware-detected Smart Preset, Auto-Config Wizard goal, Hardware Optimizer profile, and 1080p/2K Best Quality built-in preset to **`60 FPS`** by default (`120 FPS` now activates *only* when manually selected by the user).
  - Hardened `applyCloudBackupToState` and `v2.17.3` startup migration so pre-`2.17.3` Firestore Cloud Backups never overwrite `2560×1440` @ `60 FPS` H.265 (`.mp4`) back to `120 FPS` upon Google sign-in or page reload.
- **Zero In-Game Lag (>100 FPS Gameplay) & Butter-Smooth 60 FPS H.265 `.mp4` Playback (`ultimateSuite.ts`, `nativeGpuPipeline.ts`, `desktop/main.cjs`, `webCodecsRecorder.ts`, `mediaEngine.ts`, `recordingPipeline.ts`, `App.tsx`)**:
  - **Fixed Native FFmpeg D3D11 Format Negotiation & Fallback to 5 FPS `gdigrab`**: Removed output `-r` software filter auto-insertion on `ddagrab` D3D11/CUDA VRAM surfaces (`-fps_mode vfr`), added native D3D11 `scale_d3d11` + explicit `cuda=cuda@d3d` device derivation, enabled `forceSafeCpuScale: true` on Tier 2 DXGI Safe Mode, and kept Tier 3 on DXGI `ddagrab` whenever supported so Windows 10/11 PCs never fall through to 5 FPS CPU `gdigrab` BitBlt stalls.
  - **Eliminated Dual DXGI Screen-Capture Contention**: Automatically stops any active Chromium preview `displayStream` before launching Native GPU FFmpeg `ddagrab` and caps browser `getDisplayMedia` `frameRate.max` strictly to `targetFps` (`60 FPS` instead of `120 FPS`).
  - **Continuous `1.0x` Wall-Clock 48 kHz Native WASAPI Audio Pacer (`desktop/main.cjs`)**: Replaced the 950 ms delayed / half-speed silence keepalive with a 20 ms wall-clock-locked 48,000 Hz PCM pacer so silent game moments never stall FFmpeg's MP4 muxer interleave queue.
  - **Real-Time Low-Latency WebCodecs H.265 `.mp4` Recording (`webCodecsRecorder.ts`, `recordingPipeline.ts`)**: Prioritized `latencyMode: 'realtime'` over `'quality'` (eliminating 16–32 frame MediaFoundation B-frame D3D11 surface buffering), added high-refresh (`144Hz/240Hz` → `60 FPS`) frame pacing with immediate `<0.05 ms` texture release, and added native `hvc1.1.6.L150.B0` (2K60) / `L123` (1080p60) hardware HEVC profiles.

---

## [2.17.2] - 2026-12-25

### Added
- **First-Class 2K 60 FPS (`2560×1440` @ `60 FPS`) H.265 / HEVC (`.mp4`) Recording & Live Streaming (`SettingsSimplePanel.tsx`, `AutoConfigWizardModal.tsx`, `autoConfigWizard.ts`, `livestreamEngine.ts`)**:
  - Added a 1-click **`Lock 2K 60 FPS · H.265 (.mp4)`** button and direct **Video Format & Hardware Codec (`H.265 / HEVC (.mp4)` · `H.264 (.mp4)` · `AV1`)** selector in Simple Settings alongside explicit **`60 FPS (Recommended)` / `120 FPS (Opt-In)`** and **`H.265 / HEVC (.mp4)` / `H.264 (.mp4)`** controls in the Hardware Auto-Config Wizard.
  - Enabled native **2K 60 FPS (`2560×1440` @ `60 FPS`) Direct Native GPU Live Streaming** with **HEVC (`H.265`) Enhanced RTMP (`14–18 Mbps`)** out of the box on YouTube Live (2K60), SRT 2K60, and Auto-Config **`2K 60 FPS Record + Stream`**.
  - Added official Apple/ISO `-tag:v hvc1` FourCC tagging across direct crash-safe Hybrid MP4 (`hybrid-mp4`), fMP4, `+faststart` finalization, and lossless MKV→MP4 remuxing (`ultimateSuite.ts`, `desktop/main.cjs`) for universal hardware playback in Windows Media Player, Premiere Pro, DaVinci Resolve, QuickTime, and browsers.

### Fixed
- **Eliminated Forced 120 FPS Overrides & Synchronized Video Format <-> Native GPU Codec (`gameProfiles.ts`, `coreStability.ts`, `smartPresets.ts`, `App.tsx`)**:
  - Changed all built-in Per-Game Profiles (including Valorant, CS2, and Fortnite) to `60 FPS`, disabled background `autoApplyGameProfiles` by default so game detection never silently overwrites user frame-rate settings to `120 FPS`, and defaulted Studio, Smart Presets (`Optimal for Your PC (2K 60 FPS)`), and Auto-Config Wizard to `2560×1440` @ `60 FPS` (`120 FPS` is now strictly opt-in).
  - Added bidirectional `syncCodecSettingsPatch` and `resolveEffectiveNativeCaptureCodec` (`hevc-mp4` ↔ `hevc-8bit`) so selecting H.265 `.mp4` in Simple Settings, Presets, or Custom Builder always drives true hardware `hevc_nvenc` / `hevc_amf` / `hevc_qsv` / `hevc_videotoolbox` `.mp4` output.

---

## [2.17.1] - 2026-12-25

### Fixed
- **5 FPS Recorded Video Regression & False AV1 Hardware Encoder Detection (`desktop/main.cjs`, `nativeGpuPipeline.ts`, `ultimateSuite.ts`, `App.tsx`)**:
  - Added a real 1-frame physical GPU silicon smoke test (`verifyHardwareEncoderWorks`) inside `probeFfmpegCapabilities()` so compiled-in FFmpeg wrappers (e.g., `av1_nvenc` on RTX 20/30-series or AMD/Intel GPUs) are never falsely reported as supported hardware encoders.
  - Defaulted **Optimal for Your PC (Recommended)**, **Max FPS Competitive**, and **Auto-Config Wizard** gameplay profiles to universal Hardware `H.264` (`h264-8bit` / `h264-mp4` with crash-safe MKV → lossless MP4 auto-remux) for minimum GPU latency and 100% smooth hardware playback in Windows Media Player, Discord, Premiere, and DaVinci.
  - Upgraded Native GPU Capture fallback to a **3-tier DXGI-first ladder**: Tier 2 Safe Mode stays on 60–120 FPS DXGI `ddagrab` (`h264-8bit` + SDR) instead of dropping straight into 5 FPS CPU `gdigrab` (`gdigrab` is now Tier 3 last-resort only, capped to 1080p).
  - Rebased `ddagrab` Windows QPC boot-uptime timestamps to `0.000s` via metadata-only `setpts=PTS-STARTPTS` (zero VRAM copy), removed `-use_wallclock_as_timestamps 1` + `+genpts` from raw TCP `s16le` audio, discarded pre-connection TCP PCM chunks on FFmpeg socket attach, and switched to clean `aresample=async=1` without misplaced output `-extra_hw_frames 16`.
- **In-Game HUD Stuck Visible on Windows Desktop Outside Games (`desktop/main.cjs`, `coreStability.ts`, `App.tsx`)**:
  - Restricted the click-through native HUD strictly to live running game processes (`Boolean(detectedGameTitle) && !mainWindow.isFocused()`), removing reliance on persisted `settings.activeGameName` strings, adding instant focus/blur hide hooks when Alt-Tabbing into Kexo Studio, and requiring a `"Minecraft"` window title before matching `javaw.exe` so background Java processes never trigger the HUD.
- **In-Game HUD FPS Meter Stuck at ≤55 FPS (`desktop/main.cjs`, `desktop/hud.html`, `App.tsx`, `StudioView.tsx`)**:
  - Decoupled the HUD FPS readout from the background-throttled Studio preview canvas (`studioLiveFps`) and wired it directly to authoritative FFmpeg hardware encoder progress blocks (`60`–`120 FPS REC`, plus clear `60 / 120 FPS Target` labeling while idle in-game).
- **Auto-Configure / Auto-Tune Wizard End-to-End Reliability (`AutoConfigWizardModal.tsx`, `autoConfigWizard.ts`, `smartPresets.ts`)**:
  - Auto-probes real native GPU telemetry (`getHardwareTelemetry`), physical DPI-unscaled monitor resolution & refresh rate (`listMonitors` — unlocking `120 FPS` automatically on `100Hz+` gaming monitors), hardware-verified GPU encoders, and SSD write throughput upon opening, and live-updates recommendations whenever workflow goals or upload speeds change.

---

## [2.17.0] - 2026-12-25

### Added
- **OBS Studio v30.2–v32 Engine Architecture Upgrades (`obsArchitecture.ts`)**:
  - **4 Hardware NVENC Tuning Profiles**: Choose between **Safe Gaming (`P1/P2`, zero lookahead / zero B-frames / multipass disabled)**, **Balanced (`P3/P4` quarter-res 2-pass + Spatial AQ)**, **Max Quality (`P4/P5` 16-frame lookahead + Spatial/Temporal AQ)**, and **Dual-NVENC Split Encode (`-split_encode_mode forced` for RTX 4070 Ti+ / RTX 50)**.
  - **OBS 30.2+ Hybrid MP4 Container Mode**: Records crash-safe fragmented `moof` segments (`frag_keyframe+empty_moov+default_base_moof+negative_cts_offsets`) and automatically soft-finalizes to edit-ready `+faststart` MP4 on stop.
  - **OBS Dynamic Bitrate (DBR) Hysteresis Controller**: Automatically steps stream bitrate down during upload congestion, holds steady through cooldowns, and recovers smoothly after 12 seconds of clean uplink telemetry.
  - **Single-Line 3-Tier `R / E / N` Pipeline Telemetry Bar (`StudioStatsBar.tsx`)**: Separates **Rendering Lag (`R`)**, **Encoding Lag (`E`)**, and **Network Drops (`N`)** with live bottleneck diagnostics, alongside expanded OBS WebSocket v5.5 request handlers and audio `sync` offset (`ns` ↔ `ms`) collection import/export.
- **Core Stability & Auto-Rescue Engine (`coreStability.ts`)**:
  - **Mid-Session Crash File Rescue & Automatic Continuation**: Classifies unexpected mid-recording DXGI display mode switches (`0x887A0026`), GPU TDR resets (`0x887A0005`), and encoder interrupts—immediately rescuing the recorded footage to Library and auto-spawning a Safe Mode continuation segment.
  - **Preflight & Live `<300 MB` SSD Free-Space Protection**: Estimates remaining recording minutes before start and auto-finalizes recordings cleanly before a drive runs out of space.
  - **Adaptive Marathon Remux Timeouts & Self-Healing `.bak` Settings Vault**: Scales lossless MKV→MP4 / Hybrid MP4 finalization timeouts up to 10 minutes for 50 GB+ marathon files and maintains a rolling `kexo-studio-storage.json.bak` backup with automatic corruption recovery and USB mic hot-plug reconnection.
- **Dedicated Off-Main-Thread `AudioWorklet` WASAPI PCM Engine**: Upgraded `NativeWasapiAudioPipe` from main-thread `ScriptProcessorNode` to a real-time `AudioWorkletNode` (with automatic fallback) so UI renders and V8 garbage collection never delay audio packets during multi-hour sessions.

### Fixed
- **Recorded Video Lagging / Stuttering After the First Few Minutes**:
  - Aligned raw headerless WASAPI TCP `s16le` audio streams to real system arrival timestamps (`-use_wallclock_as_timestamps 1 -fflags +nobuffer+genpts -thread_queue_size 4096`) and added OBS-grade asynchronous clock drift compensation (`-af aresample=async=1000:min_hard_comp=0.100000:first_pts=0`) so soundcard-vs-GPU crystal clock skew never stalls FFmpeg's muxer or drops video frames after 2–5 minutes.
  - Expanded D3D11VA/NVENC VRAM surface headroom (`-extra_hw_frames 16`) and muxer interleave buffers (`-max_muxing_queue_size 4096`), bounded Safe Gaming CQP burst ceilings (`1.35×` maxrate), enforced strict 4-byte stereo `s16le` PCM frame alignment (`384 KB` socket buffer), and raised comfort-silence injection to a disconnect-only `950 ms` threshold so minor DX12 load-screen jitter never injects extra audio samples.
- **Periodic In-Game Lag Spikes While Recording (Even on Recommended Preset)**:
  - Replaced Windows verbose `tasklist /V` polling (which locked Win32 window stations for 400–900 ms every 2.5 s) with lightweight non-verbose `tasklist /FO CSV /NH` (`<12 ms`), throttled background game polling to 12 s while recording/streaming, and disabled `desktopCapturer.getSources` DWM window thumbnail scans during active capture.
  - Cached and throttled `nvidia-smi` GPU telemetry spawns (`12 s` TTL during capture, `4 s` renderer poll) to prevent 1.5 s NVML driver spikes, deduplicated HUD `setBounds` calls to eliminate DWM composition stalls, and switched Studio preview to a true `0 Hz` idle sleep (`750 ms` timer instead of 144–240 Hz `requestAnimationFrame`) while Native GPU capture is active.
  - Re-tuned **Optimal for Your PC (Recommended)**, Auto-Config Wizard, and default Studio settings (`Safe Gaming P1/P2`, `CQ 21–22`, `24 Mbps` balanced ceiling, `bilinear`/`bicubic` scaling, and `autoPausePreviewWhileGaming: true`).
- **Game Crashes & GPU Encoder Overload Errors**: Removed unsafe Chromium GPU flags (`ignore-gpu-blocklist`, `enable-zero-copy`, `AllowWgc*`), removed `PRIORITY_ABOVE_NORMAL` thread starvation on Electron/FFmpeg processes, switched `scale_cuda` from heavy `lanczos` to `bilinear`, enforced 8-bit `nv12` on SDR recordings, and added automatic 1-click Safe Mode (`gdigrab` + `h264-8bit`) fallback.
- **GitHub Actions macOS Universal `.dmg` Packaging Failure**: Added `package:mac:dir` script in `desktop/package.json` with explicit `--publish never` and updated `.github/workflows/build-native-apps.yml` so `electron-builder.yml` resolves cleanly from `desktop/` on macOS runners.

---

## [2.16.0] - 2026-12-25

### Added
- **Native-Only Full-Hardware PC Capture Engine**: Removed sluggish browser-based recording/streaming fallbacks in favor of direct native desktop hardware pipelines utilizing 100% of PC GPU/NVMe performance across Windows, macOS, and Linux.
- **Zero-Setup Native Windows WASAPI Audio Pipe (`0.0 dB`)**: Automatically captures bit-perfect `48 kHz / 320 kbps` native game audio straight from your default Windows playback device without Stereo Mix or virtual audio cables.
- **Direct GPU Live Streaming + Enhanced RTMP (`HEVC` & `AV1`)**: Pipes GPU-encoded frames directly to YouTube, Twitch, Kick, TikTok Live, and SRT at native `2560×1440 @ 60 FPS` with hardware `HEVC`/`AV1` Enhanced RTMP support.
- **Multi-Monitor `output_idx` Selector & GPU VRAM Scaling (`scale_cuda`)**: Pick any display by monitor index and perform resolution downscaling directly inside GPU VRAM to eliminate CPU frame-copy overhead and encoder overload warnings.
- **Crash-Proof MKV Recording + Instant Lossless Auto-Remux to MP4**: Writes long recording sessions into resilient `.mkv` files and automatically remuxes losslessly (`ffmpeg -c copy`) into edit-ready `.mp4` on stop.
- **Automatic Exponential Reconnect & Upload Congestion Guard**: Monitors live upload congestion and automatically recovers from ISP drops using exponential backoff.
- **1-Click Disable Preview (`0% GPU`)**: Added a dedicated 1-click **Preview Off** toggle in Studio so you can shut off live canvas preview completely for maximum in-game FPS.
- **Permanent Login & Atomic Disk Settings Vault**: Pinned Electron `app.setName('Kexo Studio')` + `userData`, bound Desktop's local origin deterministically to port `41731` (`41731–41735`), and added an atomic `%APPDATA%\Kexo Studio\kexo-studio-storage.json` disk mirror with pre-mount hydration and quit flushing so updates and restarts never log you out or erase settings.
- **Ultimate Full-App Promo Landing Page & v2.16.0 Documentation Refresh**: Rebuilt `PromoLandingPage.tsx` and `index.html` with flagship custom photography, an interactive 4-pillar full-suite explorer, architecture comparison, and synchronized `README.md`, `DOCS.md`, and `public/docs.html`.

### Fixed
- **Vite 8 Preview Host Blocking (`403 Forbidden`)**: Added `allowedHosts: true` in `vite.config.ts` and `server.ts` so the dev server starts cleanly behind reverse proxies.
- **Duplicate Prop Declaration in Studio Workspace**: Removed duplicate `onToggleDisablePreview` binding in `StudioView.tsx` and `App.tsx`.

---

## [2.15.0] - 2026-12-24

### Added
- **Native 2K 60fps Streaming + 1-Click Pre-Stream Upload Bandwidth Test**: Added a live upload throughput and jitter test in **Broadcast → Go Live** backed by a local capped `/api/stream/bandwidth-probe` endpoint that verifies **2560×1440 @ 60fps (14–24 Mbps)** readiness and applies recommended settings in one click.
- **SRT Low-Latency Streaming (`srt://`)**: Added the **SRT Low-Latency (2K60)** preset with configurable latency buffers (`120 / 200 / 400 ms`), strict URL validation, memory-only optional AES-128/256 passphrase encryption, and native FFmpeg MPEG-TS SRT output with stderr passphrase scrubbing.
- **Simultaneous Dual-Encode (Stream CBR + Record CQP Master)**: Added dual GPU output support in **Go Live** and native FFmpeg relay so you can broadcast clean 2K60 CBR to viewers while simultaneously recording a high-detail 2K QHD or 4K UHD CQP archive straight to your SSD.
- **Auto-Freeze on Alt+Tab (Zero Private Screen Leaks)**: Added **Freeze Last Game Frame** and **Auto-Switch to BRB** protection in **Settings → Recording & Quality** and the Studio compositor so Discord DMs, desktop windows, and passwords never leak during live streams or recordings.
- **HDR-to-SDR Tone-Mapping & True 10-Bit HDR10 Recording**: Added a 3-mode HDR pipeline (`Standard SDR`, `Auto HDR → SDR`, and `True 10-Bit HDR10 PQ BT.2020`) wired directly into native FFmpeg GPU capture and live studio rendering.
- **3-Track Per-App Audio Isolation (Game / Discord / Mic)**: Upgraded native FFmpeg audio capture and **Settings → Audio & Voice** to separate **Track 1: Game Audio**, **Track 2: Discord & Voice**, and **Track 3: Microphone** inside a single MP4 while keeping browser/music excluded (DMCA-safe).

---

## [2.14.0] - 2026-12-24

### Added
- **Auto-Pause Live Preview While Gaming (0% Background GPU)**: Automatically sleeps the studio canvas draw loop and audio meters whenever Kexo is hidden/minimized or capturing via Native GPU / Direct Game passthrough, with a 1-click **Wake Live Preview** button and toggles in **View** and **Settings → Recording & Quality**.
- **GPU Constant Quality Mode (CQP / ICQ)**: Hardware CQP encoding (`NVENC -rc vbr -cq N -b:v 0`, `AMF -rc cqp`, `QSV -global_quality`, `VideoToolbox -q:v`) saves 30–50% SSD space during menus and calm scenes while boosting bitrate during fast-moving combat.
- **True Multi-Track Native Audio**: Records **Game Audio (Track 1)** and **Microphone (Track 2)** onto separate labeled audio streams inside the same MP4 (`Game Audio` / `Microphone`) for independent editing in Premiere Pro and DaVinci Resolve.
- **Instant Lossless Clip Trimming (`~1s`, No Re-Encoding)**: Native FFmpeg `-c copy` stream-copy trimming in `ClipTrimmerModal` and `Auto-Clipper` slices recordings in ~1 second with 0% quality loss while preserving all audio tracks (with automatic re-encode fallback).
- **Low-RAM Native Rolling Replay Buffer**: Disk-backed rotating FFmpeg segment ring (`-f segment -segment_time 5 -segment_wrap N`) in an isolated temp directory with instant lossless `-f concat -c copy` export straight to SSD on **Save Replay (`F6`)**.
- **2027 Obsidian Glass Redesign, Freely Resizable Window & `Ctrl+K` Command Palette**: Reorganized top-bar menus, `Ctrl+K` / `⌘K` Quick Jump palette, freely resizable Electron window (`minWidth: 420, minHeight: 540`) with persisted bounds, draggable & collapsible split-pane Studio docks, responsive compact/mobile tabbed workspace, 4 hardware-tuned **Smart Presets** (+ Custom), and **Simple / Advanced** Settings modes.

### Changed
- **Code-Split Fast Startup & Modular Vendor Chunks**: Converted secondary views and modals to on-demand `React.lazy` chunks with Rollup `manualChunks` (`vendor-react`, `vendor-firebase`, `vendor-icons`) for faster startup and lower idle RAM.
- **Documentation & Promo Refresh**: Updated `index.html`, `PromoLandingPage.tsx`, `DOCS.md`, `public/docs.html`, and `README.md` to v2.14.0.

---

## [2.13.0] - 2026-12-22

### Added
- **1-Click Built-In FFmpeg GPU Engine Installer (Desktop)**: Downloads, extracts, and verifies static FFmpeg directly into `userData/bin/` over allowlisted HTTPS with live progress feedback and zero manual PATH configuration (`Settings → Desktop App & Builds`).
- **Auto-Clipper for Kills, Clutches & Match Events**: Live 1-click event tagger (`Kill`, `Clutch`, `Victory`, `Death`, `Hype`) in `FX & Alerts → Macros & HUD` that automatically merges rapid combos into clean clip windows in `Recordings` for native FFmpeg batch trimming or pre-targeted waveform editing.
- **Live Controller & Keyboard/Mouse Input Overlay**: Zero-rerender 60 FPS canvas overlay rendering live `WASD / Shift / Space / Mouse LMB & RMB` plus auto-detected Xbox and PS5 gamepad sticks, triggers, and face buttons with corner anchor presets.
- **Live Hardware Telemetry & Frame-Time Graph**: Real Desktop OS CPU/RAM + `nvidia-smi` GPU load, temperature, and VRAM polling paired with a live `avgFrameMs` / `p99FrameMs` sparkline graph rendered in the Private HUD, native Desktop HUD, and optional on-canvas benchmark badge.
- **1-Click YouTube (16:9) & TikTok (9:16) Thumbnail Studio**: Upgraded Thumbnail Studio with `16:9 (1280×720)` and `9:16 (1080×1920)` aspect switching, 4 high-contrast style presets, frame scrubber, PNG export, and **Save to Recordings Gallery**.
- **Smart SSD Quota & Auto-Cleanup Manager**: Configurable SSD recording budget in `Settings → Storage & Marathon`, per-recording Star protection in `Recordings`, and allowlisted native file deletion to automatically prune oldest unstarred raw sessions.
- **Multi-Action Macro Sequencer**: 1-click and global-hotkey (`Ctrl+Alt+1..4`) chained macros (`Clutch Clip`, `BRB Mode`, `Back Live`, `GG Victory`) plus a custom macro builder chaining scene switches, mic toggles, replay saves, highlight tags, soundboard SFX, and stream alerts.
- **Official Documentation (`DOCS.md` & `/docs.html`) & Upgraded Promo Page**: Added full written and searchable web documentation alongside a refreshed v2.13.0 promo landing page (`index.html` & `PromoLandingPage.tsx`).

### Fixed
- **GitHub Actions macOS Universal Build Timeout & Windows Packaging Speed**: Switched `desktop/electron-builder.yml` from `compression: maximum` to `compression: normal`, configured unsigned fast `UDZO` DMG output (`identity: null`, `notarize: false`, `sign: false`, `writeUpdateInfo: false`), dropped the unused macOS `.zip` target, disabled Spotlight indexing on `macos-latest` before packaging to prevent `hdiutil` hangs, excluded `assets/aistudio/**` from desktop bundles, and enabled `workflow_dispatch` to publish GitHub Releases.

---

## [2.12.0] - 2026-12-22

### Added
- **Ultimate Broadcast & Creator Suite**:
  - **1-Click Discord `<10 MB` Compressor**: Automatically computes optimal target bitrates and compresses clips cleanly under Discord's 10 MB upload cap.
  - **Broadcast Audio DSP Chain**: Per-channel Noise Gate, RNNoise AI Noise Suppression, Voice Compressor, Brickwall Limiter, and Auto Voice Ducking.
  - **VOD Audio Track Exclusion**: Separate music routing so background audio streams live while remaining excluded from saved VODs and local recordings.
  - **Native Multi-Stream RTMP/RTMPS Output**: Broadcast simultaneously to multiple platforms (YouTube, Twitch, Kick, TikTok Live) directly via Desktop FFmpeg.
  - **Pro Camera Polish**: Virtual background blur/spotlight/cutout modes and Auto Face-Center framing.

---

## [2.11.0] - 2026-12-21

### Fixed
- **Direct-to-SSD 60–120 FPS Hardware GPU Capture Pipeline**: Eliminated blurry, pixelated, low-FPS browser MediaRecorder fallback artifacts during heavy 100+ FPS gameplay by introducing a true native Desktop FFmpeg Direct GPU Capture pipeline (`NVENC`, `AMD AMF`, `Intel QSV`, `VideoToolbox`, `VA-API`) writing crisp high-bitrate / CQP video directly to your chosen SSD folder.
- **Direct SSD Recording Reliability**: Hardened File System Access API + Desktop Node.js `fs.createWriteStream` folder selection, chunk flushing, and zero-RAM sequential disk writes.

---

## [2.10.0] - 2026-12-21

### Changed
- **Responsive Promo Landing Page (`index.html` & `PromoLandingPage`)**: Rebuilt the entry page with centered 3-column navigation, balanced responsive typography across desktop, tablet, and mobile viewports, and streamlined pure-promo copy.

---

## [2.9.0] - 2026-12-21

### Fixed
- **Invisible Click-Through In-Game-Only HUD**: Fixed the native Desktop HUD staying visible after closing the app or idling on the desktop. The HUD now uses a fully transparent background, full OS-level mouse click-through (`setIgnoreMouseEvents(true, { forward: true })`), capture exclusion (`WDA_EXCLUDEFROMCAPTURE`), displays strictly when in-game or recording/streaming, and shuts down cleanly when Kexo exits.

### Added
- **Full Automatic Cloud Settings Sync**: Syncs all studio settings, custom global shortcuts, presets, HUD preferences, audio mixer levels, and scenes to Firebase Firestore automatically across sessions and reinstalls.

---

## [2.8.0] - 2026-12-20

### Added
- **Built-In Desktop Auto-Updater & GitHub Releases Pipeline**: Added `desktop/scripts/write-release-config.cjs`, native update checking against GitHub Releases, and automated 3-OS GitHub Actions installer publishing (`.github/workflows/build-native-apps.yml`).

---

## [2.7.0] - 2026-12-20

### Fixed
- **True Recording & Streaming Resolution (Removed 720p Cap)**: The program canvas now renders, captures, records, and WHIP-streams at the exact configured resolution (`720p`, `1080p`, `1440p 2K`, `4K UHD`, `8K UHD`, vertical `9:16`, or Custom `W×H`) up to `120 FPS` and `120 Mbps`, and requests matching high-resolution display capture constraints.
- **Working Zero-Login Phone QR Remote Deck**: Replaced browser-only BroadcastChannel / signed-in-only Firestore syncing with a real cross-device HTTP + Server-Sent Events (SSE) relay in both `server.ts` and the standalone Electron app (`desktop/main.cjs` bound to `0.0.0.0` with `/api/network-info` LAN IP auto-detection). Scanning the QR code from any phone on the same Wi-Fi immediately connects and controls Studio.
- **In-Game HUD & Global Shortcuts**: Upgraded the standalone Electron desktop app (`desktop/main.cjs`, `desktop/preload.cjs`, `desktop/hud.html`) to dynamically sync ALL custom hotkeys (`Start/Stop`, `Pause/Resume`, `HUD`, `Privacy Shield`, `Screenshot`, `Save Replay`, `Mic Mute`, `Transition`) via Electron `globalShortcut`, render detailed telemetry (status, timer, FPS, resolution/bitrate/codec, mic mute, game title, hotkey hints) on a capture-excluded (`setContentProtection(true)`), click-through, always-on-top (`screen-saver`) overlay, and stream recordings directly to disk via Node.js `fs.createWriteStream`.

### Added
- **Resolution × Quality Tier Preset Matrix + Custom Options**: Rebuilt Presets with **Performance**, **Balanced**, and **Best Quality** profiles for every resolution (`720p`, `1080p`, `1440p 2K`, `4K UHD`, `8K UHD`, `1080p V`, `2K V`, `4K V` — 24 engineered presets) plus a full **Custom Preset Builder** (`W×H` dimensions, custom FPS, bitrate up to 120 Mbps, codec, rate control, CQ, downscale filter, and hardware encoder).
- **Standalone Native Windows App Clarity**: Desktop Installer now puts the 100% offline standalone Electron app (`Kexo-Studio-Setup-*.exe` NSIS + portable `.exe`, plus 1-click `Build-Kexo-Native-Windows.ps1`) first and clearly labels the lightweight `setup.exe` as a Web Launcher + Win32 Companion.

---

## [2.6.0] - 2026-12-19

### Added
- **Clean Menu Organization Across the App**:
  - Streamlined the Studio Top Bar into a calm 3-zone header with organized submenus and a single primary **Start Recording** CTA.
  - Replaced the cluttered Studio stage toolbar with three purpose-built menus: **`Capture ▾`**, **`Broadcast ▾`**, and **`View ▾`**, and decluttered the bottom floating control dock.
  - Reorganized **Settings** into a sticky categorized sidebar menu with responsive mobile category tabs.
- **Editorial Promo Landing Page (`index.html` & `PromoLandingPage`)**:
  - Added a dedicated dark obsidian product landing page at `/` featuring editorial broadcast studio photography, a 4-column quantified spec strip, capabilities showcase, and interactive Windows/macOS/Linux native download cards.
  - Installed desktop shortcuts (`?companion=1`) and the native Electron shell bypass the promo page and launch directly into Studio.
- **Native Windows, macOS & Linux Desktop App (`desktop/`)**:
  - Added standalone Electron desktop app packaging for Windows (`.exe` NSIS + portable), macOS (Universal `.dmg`), and Linux (`.AppImage` & `.deb`) with native System Tray, OS-wide global shortcuts, and automated 3-OS GitHub Actions release builds.
- **Ready-to-Download 1-File Windows `setup.exe`**:
  - Upgraded the pure-TypeScript 64-bit Windows GUI PE32+ executable builder with embedded `RT_MANIFEST` (`asInvoker`, no Admin UAC prompt), valid PE32+ header checksum, direct `GET /setup.exe` endpoint, and live `GET /api/download/setup-info` SHA-256 verification.
- **Creator Production Suite Upgrades**:
  - **Built-In WebRTC Co-Stream Guest Cam** with instant QR/link invite and draggable guest layer.
  - **Pro Facecam Frames** (Circle, Squircle, Hex, animated Neon Ring), **2nd / Hand Camera** capture, and **real-time CbCr Chroma Key** green-screen removal.
  - **Interactive Audio Waveform Timeline**, **Auto-Cut Dead Air** silence-gate export, and **1-Click YouTube Packager** (`0:00` chapters, socials, and hashtags).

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
