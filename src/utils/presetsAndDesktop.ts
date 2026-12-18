import {
  AutomationMacro,
  RecordingPreset,
  StudioSettings,
} from '../types/studio';

export type DesktopPlatform = 'windows' | 'macos' | 'linux';

export interface NativePlatformSpec {
  id: DesktopPlatform;
  name: string;
  architectures: string;
  installerFormats: string;
  captureApi: string;
  hardwareEncoders: string;
  minOs: string;
}

export const NATIVE_PLATFORM_SPECS: NativePlatformSpec[] = [
  {
    id: 'windows',
    name: 'Windows',
    architectures: 'x64 · ARM64',
    installerFormats: '.exe (NSIS) · .msi',
    captureApi: 'DXGI Desktop Duplication & WGC',
    hardwareEncoders: 'NVIDIA NVENC · AMD AMF · Intel QSV',
    minOs: 'Windows 10 / 11 (64-bit)',
  },
  {
    id: 'macos',
    name: 'macOS',
    architectures: 'Apple Silicon (M1–M4) · Intel',
    installerFormats: '.dmg · .app Universal',
    captureApi: 'ScreenCaptureKit (Low-Latency)',
    hardwareEncoders: 'Apple VideoToolbox (HEVC / ProRes / H.264)',
    minOs: 'macOS 13 Ventura or later',
  },
  {
    id: 'linux',
    name: 'Linux',
    architectures: 'x86_64 · ARM64',
    installerFormats: '.AppImage · .deb · .rpm · Flatpak',
    captureApi: 'PipeWire XDG Desktop Portal & X11',
    hardwareEncoders: 'VA-API · NVENC · Vulkan Video',
    minOs: 'Ubuntu 22.04+ / Fedora / Arch / SteamOS',
  },
];

export const COMMUNITY_PRESETS: RecordingPreset[] = [
  {
    id: 'preset-2k-master-av1',
    name: '2K 60fps Master Quality (AV1)',
    tagline:
      'Best possible 2560×1440 recording quality: CQP 15 visually lossless detail, Lanczos 36-sample sharpness, and next-gen AV1 efficiency.',
    category: '2k',
    settings: {
      resolution: '2560x1440',
      fps: 60,
      format: 'av1-webm',
      storagePreset: 'archive-quality',
      videoBitrateKbps: 24000,
      rateControl: 'CQP',
      cqLevel: 15,
      downscaleFilter: 'lanczos',
      gameModePriority: true,
      zeroCopyCapture: true,
      autoSplitMinutes: 30,
      replayBufferSeconds: 30,
    },
  },
  {
    id: 'preset-2k-120-esports',
    name: '2K 120fps Ultra-Smooth Esports',
    tagline:
      'Native 2560×1440 at 120 fps with hardware HEVC encoding and CQP 16 for zero-blur competitive highlights.',
    category: '2k',
    settings: {
      resolution: '2560x1440',
      fps: 120,
      format: 'hevc-mp4',
      storagePreset: 'balanced',
      videoBitrateKbps: 32000,
      rateControl: 'CQP',
      cqLevel: 16,
      downscaleFilter: 'lanczos',
      gameModePriority: true,
      zeroCopyCapture: true,
      autoSplitMinutes: 30,
      replayBufferSeconds: 30,
    },
  },
  {
    id: 'preset-2k-live-master',
    name: '2K 60fps Live Stream + Backup',
    tagline:
      '18,000 kbps CBR 2560×1440 60fps tuned for YouTube 2K VP9/AV1 live clarity with VOD DMCA track isolation.',
    category: '2k',
    settings: {
      resolution: '2560x1440',
      fps: 60,
      format: 'h264-mp4',
      storagePreset: 'balanced',
      videoBitrateKbps: 18000,
      rateControl: 'CBR',
      cqLevel: 16,
      downscaleFilter: 'lanczos',
      vodAudioTrackExclusion: true,
      gameModePriority: true,
      zeroCopyCapture: true,
      autoSplitMinutes: 30,
      replayBufferSeconds: 30,
    },
  },
  {
    id: 'preset-2k-vertical-master',
    name: '2K Vertical 9:16 Master (1440×2560)',
    tagline:
      'Crisp native 2K portrait gameplay (1440×2560 @ 60fps) with CQP 16 AV1 for Shorts, Reels, and TikTok.',
    category: '2k',
    settings: {
      resolution: '1440x2560',
      fps: 60,
      format: 'av1-webm',
      storagePreset: 'archive-quality',
      videoBitrateKbps: 20000,
      rateControl: 'CQP',
      cqLevel: 16,
      downscaleFilter: 'lanczos',
      gameModePriority: true,
      zeroCopyCapture: true,
      replayBufferSeconds: 60,
    },
  },
  {
    id: 'preset-yt-4k-av1',
    name: 'YouTube 4K60 Master (AV1)',
    tagline: 'Razor-sharp 4K gameplay with ~42% smaller files using CQP 18 + Lanczos.',
    category: 'gameplay',
    settings: {
      resolution: '3840x2160',
      fps: 60,
      format: 'av1-webm',
      storagePreset: 'ultra-efficiency',
      videoBitrateKbps: 28000,
      rateControl: 'CQP',
      cqLevel: 18,
      downscaleFilter: 'lanczos',
      replayBufferSeconds: 30,
    },
  },
  {
    id: 'preset-esports-120',
    name: 'Esports 120fps Low-Latency',
    tagline: 'Ultra-smooth 1080p120 competitive capture tuned for minimal GPU overhead.',
    category: 'gameplay',
    settings: {
      resolution: '1920x1080',
      fps: 120,
      format: 'h264-mp4',
      storagePreset: 'balanced',
      videoBitrateKbps: 14000,
      rateControl: 'CQP',
      cqLevel: 20,
      downscaleFilter: 'lanczos',
      replayBufferSeconds: 30,
    },
  },
  {
    id: 'preset-vertical-4k',
    name: 'TikTok / Reels / Shorts 4K Vertical',
    tagline: 'Native 9:16 portrait canvas (2160×3840) ready for mobile feeds & clip channels.',
    category: 'vertical',
    settings: {
      resolution: '2160x3840',
      fps: 60,
      format: 'hevc-mp4',
      storagePreset: 'ultra-efficiency',
      videoBitrateKbps: 28000,
      rateControl: 'CQP',
      cqLevel: 18,
      downscaleFilter: 'lanczos',
      replayBufferSeconds: 60,
    },
  },
  {
    id: 'preset-8k-showcase',
    name: '8K60 Flagship Archive (2027)',
    tagline: '7680×4320 UHD mastering preset with AV1 compression for cinematic showcases.',
    category: 'archive',
    settings: {
      resolution: '7680x4320',
      fps: 60,
      format: 'av1-webm',
      storagePreset: 'balanced',
      videoBitrateKbps: 65000,
      rateControl: 'CQP',
      cqLevel: 16,
      downscaleFilter: 'lanczos',
      replayBufferSeconds: 15,
    },
  },
  {
    id: 'preset-crashsafe-mkv',
    name: 'Crash-Safe MKV Long Session',
    tagline: 'Resilient 1440p60 Matroska container that preserves footage even if power drops.',
    category: 'archive',
    settings: {
      resolution: '2560x1440',
      fps: 60,
      format: 'vp9-mkv',
      storagePreset: 'ultra-efficiency',
      videoBitrateKbps: 14000,
      rateControl: 'CQP',
      cqLevel: 19,
      downscaleFilter: 'lanczos',
      replayBufferSeconds: 60,
    },
  },
  {
    id: 'preset-stream-ready',
    name: 'Twitch / Kick Stream-Ready',
    tagline: 'Strict 6,000 kbps CBR 1080p60 broadcast pacing with VOD audio track isolation.',
    category: 'streaming',
    settings: {
      resolution: '1920x1080',
      fps: 60,
      format: 'h264-mp4',
      storagePreset: 'balanced',
      videoBitrateKbps: 6000,
      rateControl: 'CBR',
      cqLevel: 20,
      downscaleFilter: 'lanczos',
      vodAudioTrackExclusion: true,
      replayBufferSeconds: 30,
    },
  },
  {
    id: 'preset-laptop-light',
    name: 'Laptop Battery Saver (Ultra-Light)',
    tagline: 'Lowest CPU & storage footprint for ultrabooks, handhelds, and long tutorials.',
    category: 'gameplay',
    settings: {
      resolution: '1280x720',
      fps: 60,
      format: 'vp8-webm',
      storagePreset: 'ultra-efficiency',
      videoBitrateKbps: 4500,
      rateControl: 'VBR',
      cqLevel: 22,
      downscaleFilter: 'bicubic',
      replayBufferSeconds: 15,
    },
  },
];

export const DEFAULT_MACROS: AutomationMacro[] = [
  {
    id: 'macro-record-gameplay-scene',
    name: 'Switch to Desktop + Webcam when recording starts',
    enabled: true,
    trigger: 'on-record-start',
    action: 'switch-scene',
    targetSceneId: 'scene-desktop-cam',
  },
  {
    id: 'macro-game-replay',
    name: 'Enable Private HUD when a new game window is detected',
    enabled: true,
    trigger: 'on-game-detected',
    action: 'show-hud',
  },
  {
    id: 'macro-mic-chapter',
    name: 'Drop a Chapter Marker when microphone is muted mid-recording',
    enabled: false,
    trigger: 'on-mic-mute',
    action: 'mark-chapter',
  },
];

export function applyRecordingPreset(
  current: StudioSettings,
  preset: RecordingPreset
): StudioSettings {
  return {
    ...current,
    ...preset.settings,
    activePresetId: preset.id,
  };
}

export function createCustomPreset(
  name: string,
  tagline: string,
  settings: StudioSettings
): RecordingPreset {
  const cleanName = name.trim() || 'Custom Kexo Preset';
  const cleanTagline =
    tagline.trim() || `${settings.resolution} · ${settings.fps} fps · ${settings.rateControl}`;
  return {
    id: `custom-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    tagline: cleanTagline,
    category: 'custom',
    isCustom: true,
    settings: {
      resolution: settings.resolution,
      fps: settings.fps,
      format: settings.format,
      storagePreset: settings.storagePreset,
      videoBitrateKbps: settings.videoBitrateKbps,
      rateControl: settings.rateControl,
      cqLevel: settings.cqLevel,
      downscaleFilter: settings.downscaleFilter,
      replayBufferSeconds: settings.replayBufferSeconds,
      vodAudioTrackExclusion: settings.vodAudioTrackExclusion,
    },
  };
}

export function evaluateMacros(
  macros: AutomationMacro[],
  trigger: AutomationMacro['trigger']
): AutomationMacro[] {
  return macros.filter((m) => m.enabled && m.trigger === trigger);
}

export function detectHostPlatform(userAgent?: string): DesktopPlatform {
  const ua = (
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  ).toLowerCase();
  if (ua.includes('mac os') || ua.includes('macintosh')) return 'macos';
  if (ua.includes('linux') || ua.includes('x11') || ua.includes('wayland')) return 'linux';
  return 'windows';
}

export function generateTauriConfigJson(appVersion = '2.0.0'): string {
  return JSON.stringify(
    {
      $schema: 'https://schema.tauri.app/config/2',
      productName: 'Kexo',
      version: appVersion,
      identifier: 'club.trgvc.kexo',
      build: {
        beforeDevCommand: 'npm run dev',
        devUrl: 'http://localhost:3000',
        beforeBuildCommand: 'npm run build',
        frontendDist: '../dist',
      },
      app: {
        windows: [
          {
            title: 'Kexo',
            width: 1440,
            height: 900,
            minWidth: 1024,
            minHeight: 680,
            resizable: true,
            decorations: true,
          },
        ],
        security: {
          csp: null,
        },
      },
      bundle: {
        active: true,
        targets: 'all',
        icon: ['icons/32x32.png', 'icons/128x128.png', 'icons/icon.icns', 'icons/icon.ico'],
        category: 'Video',
        shortDescription: 'Kexo by TRGVC — Lightweight 8K Gameplay & Screen Recorder',
        windows: {
          nsis: {
            installMode: 'currentUser',
          },
        },
        macOS: {
          minimumSystemVersion: '13.0',
        },
        linux: {
          appimage: {
            bundleMediaFramework: true,
          },
          deb: {
            depends: ['libwebkit2gtk-4.1-0', 'pipewire', 'ffmpeg'],
          },
        },
      },
    },
    null,
    2
  );
}

export function generateNativeBuildScript(platform: DesktopPlatform): {
  filename: string;
  content: string;
} {
  if (platform === 'windows') {
    return {
      filename: 'build-kexo-windows.ps1',
      content: `# Kexo (TRGVC) — Native Windows (.exe / .msi) Build Script (Tauri v2)
# Prerequisites: Node.js 20+, Rustup (MSVC toolchain), WebView2 Runtime
$ErrorActionPreference = "Stop"

Write-Host "Building Kexo frontend..." -ForegroundColor Cyan
npm install
npm run build

if (-not (Test-Path "src-tauri")) {
  npx @tauri-apps/cli@latest init --app-name "Kexo" --window-title "Kexo" --frontend-dist "../dist" --dev-url "http://localhost:3000"
}

Write-Host "Compiling native Windows NSIS (.exe) & MSI installers..." -ForegroundColor Green
npx @tauri-apps/cli@latest build --target x86_64-pc-windows-msvc
Write-Host "Installers ready in src-tauri/target/release/bundle/" -ForegroundColor Green
`,
    };
  }

  if (platform === 'macos') {
    return {
      filename: 'build-kexo-macos.sh',
      content: `#!/usr/bin/env bash
# Kexo (TRGVC) — Native macOS Universal (.dmg / .app) Build Script (Tauri v2)
# Prerequisites: Xcode Command Line Tools, Node.js 20+, Rustup (aarch64 + x86_64 targets)
set -euo pipefail

echo "Building Kexo frontend..."
npm install
npm run build

if [ ! -d "src-tauri" ]; then
  npx @tauri-apps/cli@latest init --app-name "Kexo" --window-title "Kexo" --frontend-dist "../dist" --dev-url "http://localhost:3000"
fi

rustup target add aarch64-apple-darwin x86_64-apple-darwin || true
echo "Compiling Universal macOS .dmg installer..."
npx @tauri-apps/cli@latest build --target universal-apple-darwin
echo "Done! Installer available in src-tauri/target/universal-apple-darwin/release/bundle/dmg/"
`,
    };
  }

  return {
    filename: 'build-kexo-linux.sh',
    content: `#!/usr/bin/env bash
# Kexo (TRGVC) — Native Linux (.AppImage / .deb / .rpm) Build Script (Tauri v2)
# Prerequisites: Node.js 20+, Rustup, libwebkit2gtk-4.1-dev, pipewire, ffmpeg
set -euo pipefail

echo "Building Kexo frontend..."
npm install
npm run build

if [ ! -d "src-tauri" ]; then
  npx @tauri-apps/cli@latest init --app-name "Kexo" --window-title "Kexo" --frontend-dist "../dist" --dev-url "http://localhost:3000"
fi

echo "Compiling native Linux AppImage, DEB, and RPM bundles..."
npx @tauri-apps/cli@latest build
echo "Done! Packages available in src-tauri/target/release/bundle/"
`,
  };
}
