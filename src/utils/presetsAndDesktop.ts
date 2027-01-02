import {
  AutomationMacro,
  DownscaleFilter,
  HardwareEncoderTarget,
  PresetQualityTier,
  RateControlMode,
  RecordingFormatId,
  RecordingPreset,
  ResolutionId,
  StoragePresetId,
  StudioSettings,
} from '../types/studio';
import { mapFormatToNativeGpuCodec, syncCodecSettingsPatch } from './coreStability';
import { getResolutionSpec, sanitizeCustomDimension } from './gameDetection';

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
    installerFormats: '.exe (NSIS) · Portable .exe',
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
    installerFormats: '.AppImage · .deb',
    captureApi: 'PipeWire XDG Desktop Portal & X11',
    hardwareEncoders: 'VA-API · NVENC · Vulkan Video',
    minOs: 'Ubuntu 22.04+ / Fedora / Arch / SteamOS',
  },
];

export interface PresetResolutionGroup {
  id: Exclude<ResolutionId, 'custom'>;
  shortLabel: string;
  dimensionsLabel: string;
  orientation: 'landscape' | 'vertical';
}

export const PRESET_RESOLUTION_GROUPS: PresetResolutionGroup[] = [
  { id: '1280x720', shortLabel: '720p', dimensionsLabel: '1280 × 720', orientation: 'landscape' },
  { id: '1920x1080', shortLabel: '1080p', dimensionsLabel: '1920 × 1080', orientation: 'landscape' },
  { id: '2560x1440', shortLabel: '1440p 2K', dimensionsLabel: '2560 × 1440', orientation: 'landscape' },
  { id: '3840x2160', shortLabel: '4K UHD', dimensionsLabel: '3840 × 2160', orientation: 'landscape' },
  { id: '7680x4320', shortLabel: '8K UHD', dimensionsLabel: '7680 × 4320', orientation: 'landscape' },
  { id: '1080x1920', shortLabel: '1080p V', dimensionsLabel: '1080 × 1920', orientation: 'vertical' },
  { id: '1440x2560', shortLabel: '2K V', dimensionsLabel: '1440 × 2560', orientation: 'vertical' },
  { id: '2160x3840', shortLabel: '4K V', dimensionsLabel: '2160 × 3840', orientation: 'vertical' },
];

interface ResolutionTierRecipe {
  resId: Exclude<ResolutionId, 'custom'>;
  slug: string;
  label: string;
  category: RecordingPreset['category'];
  performance: {
    fps: number;
    bitrate: number;
    format: RecordingFormatId;
    rateControl: RateControlMode;
    cqLevel: number;
    downscaleFilter: DownscaleFilter;
    storagePreset: StoragePresetId;
    tagline: string;
  };
  balanced: {
    fps: number;
    bitrate: number;
    format: RecordingFormatId;
    rateControl: RateControlMode;
    cqLevel: number;
    downscaleFilter: DownscaleFilter;
    storagePreset: StoragePresetId;
    tagline: string;
  };
  bestQuality: {
    fps: number;
    bitrate: number;
    format: RecordingFormatId;
    rateControl: RateControlMode;
    cqLevel: number;
    downscaleFilter: DownscaleFilter;
    storagePreset: StoragePresetId;
    tagline: string;
  };
}

const RESOLUTION_TIER_RECIPES: ResolutionTierRecipe[] = [
  {
    resId: '1280x720',
    slug: '720p',
    label: '720p HD',
    category: 'gameplay',
    performance: {
      fps: 30,
      bitrate: 3500,
      format: 'h264-mp4',
      rateControl: 'VBR',
      cqLevel: 24,
      downscaleFilter: 'bilinear',
      storagePreset: 'ultra-efficiency',
      tagline: 'Minimal CPU/GPU draw for laptops, handhelds, and low-spec PCs.',
    },
    balanced: {
      fps: 60,
      bitrate: 6000,
      format: 'h264-mp4',
      rateControl: 'CBR',
      cqLevel: 20,
      downscaleFilter: 'bicubic',
      storagePreset: 'balanced',
      tagline: 'Smooth 60fps 720p capture & streaming with modest disk footprint.',
    },
    bestQuality: {
      fps: 60,
      bitrate: 12000,
      format: 'av1-webm',
      rateControl: 'CQP',
      cqLevel: 15,
      downscaleFilter: 'lanczos',
      storagePreset: 'archive-quality',
      tagline: 'Visually lossless 720p60 mastering with Lanczos sharpening and CQP 15.',
    },
  },
  {
    resId: '1920x1080',
    slug: '1080p',
    label: '1080p Full HD',
    category: 'gameplay',
    performance: {
      fps: 60,
      bitrate: 8000,
      format: 'h264-mp4',
      rateControl: 'CBR',
      cqLevel: 22,
      downscaleFilter: 'bilinear',
      storagePreset: 'ultra-efficiency',
      tagline: 'Zero-drop 1080p60 competitive capture & Twitch/Kick-ready pacing.',
    },
    balanced: {
      fps: 60,
      bitrate: 14000,
      format: 'hevc-mp4',
      rateControl: 'CQP',
      cqLevel: 18,
      downscaleFilter: 'bicubic',
      storagePreset: 'balanced',
      tagline: 'Crisp everyday 1080p60 gameplay with efficient HEVC compression.',
    },
    bestQuality: {
      fps: 60,
      bitrate: 22000,
      format: 'hevc-mp4',
      rateControl: 'CQP',
      cqLevel: 17,
      downscaleFilter: 'lanczos',
      storagePreset: 'archive-quality',
      tagline: 'Master-grade 1080p60 H.265 (.mp4) archive with razor-sharp Lanczos detail.',
    },
  },
  {
    resId: '2560x1440',
    slug: '1440p',
    label: '1440p 2K QHD',
    category: '2k',
    performance: {
      fps: 60,
      bitrate: 16000,
      format: 'hevc-mp4',
      rateControl: 'VBR',
      cqLevel: 21,
      downscaleFilter: 'bilinear',
      storagePreset: 'ultra-efficiency',
      tagline: 'Lightweight native 2K60 H.265 (.mp4) recording tuned to protect 1% low game FPS.',
    },
    balanced: {
      fps: 60,
      bitrate: 24000,
      format: 'hevc-mp4',
      rateControl: 'CQP',
      cqLevel: 19,
      downscaleFilter: 'bicubic',
      storagePreset: 'balanced',
      tagline: 'Sharp native 2560×1440 @ 60fps H.265 (.mp4) for gameplay & YouTube 2K uploads.',
    },
    bestQuality: {
      fps: 60,
      bitrate: 34000,
      format: 'hevc-mp4',
      rateControl: 'CQP',
      cqLevel: 17,
      downscaleFilter: 'lanczos',
      storagePreset: 'archive-quality',
      tagline: 'Flagship 2K 60fps H.265 (.mp4) high-bitrate master with crisp CQP 17 detail.',
    },
  },
  {
    resId: '3840x2160',
    slug: '4k',
    label: '4K UHD',
    category: 'gameplay',
    performance: {
      fps: 30,
      bitrate: 24000,
      format: 'hevc-mp4',
      rateControl: 'VBR',
      cqLevel: 22,
      downscaleFilter: 'bicubic',
      storagePreset: 'ultra-efficiency',
      tagline: 'Low-overhead 4K30 capture for tutorials, cinematics, and mid-range GPUs.',
    },
    balanced: {
      fps: 60,
      bitrate: 38000,
      format: 'hevc-mp4',
      rateControl: 'CQP',
      cqLevel: 18,
      downscaleFilter: 'lanczos',
      storagePreset: 'balanced',
      tagline: 'YouTube-ready 4K60 gameplay with balanced HEVC file sizes.',
    },
    bestQuality: {
      fps: 60,
      bitrate: 60000,
      format: 'av1-webm',
      rateControl: 'CQP',
      cqLevel: 15,
      downscaleFilter: 'lanczos',
      storagePreset: 'archive-quality',
      tagline: 'Studio-grade 4K60 archive master at 60 Mbps with zero banding.',
    },
  },
  {
    resId: '7680x4320',
    slug: '8k',
    label: '8K UHD',
    category: 'archive',
    performance: {
      fps: 30,
      bitrate: 55000,
      format: 'hevc-mp4',
      rateControl: 'VBR',
      cqLevel: 21,
      downscaleFilter: 'bicubic',
      storagePreset: 'ultra-efficiency',
      tagline: 'Accessible 8K30 showcase capture with GPU-friendly HEVC compression.',
    },
    balanced: {
      fps: 60,
      bitrate: 80000,
      format: 'av1-webm',
      rateControl: 'CQP',
      cqLevel: 18,
      downscaleFilter: 'lanczos',
      storagePreset: 'balanced',
      tagline: 'True 7680×4320 @ 60fps flagship gameplay capture with AV1.',
    },
    bestQuality: {
      fps: 60,
      bitrate: 110000,
      format: 'av1-webm',
      rateControl: 'CQP',
      cqLevel: 14,
      downscaleFilter: 'lanczos',
      storagePreset: 'archive-quality',
      tagline: 'Uncompromising 8K60 mastering profile at 110 Mbps for pro editing.',
    },
  },
  {
    resId: '1080x1920',
    slug: '1080p-v',
    label: '1080p Vertical',
    category: 'vertical',
    performance: {
      fps: 30,
      bitrate: 6000,
      format: 'h264-mp4',
      rateControl: 'VBR',
      cqLevel: 22,
      downscaleFilter: 'bilinear',
      storagePreset: 'ultra-efficiency',
      tagline: 'Fast 9:16 portrait capture for instant Shorts, Reels, and TikTok uploads.',
    },
    balanced: {
      fps: 60,
      bitrate: 12000,
      format: 'hevc-mp4',
      rateControl: 'CQP',
      cqLevel: 18,
      downscaleFilter: 'bicubic',
      storagePreset: 'balanced',
      tagline: 'Crisp 1080×1920 @ 60fps portrait clips with balanced file size.',
    },
    bestQuality: {
      fps: 60,
      bitrate: 20000,
      format: 'av1-webm',
      rateControl: 'CQP',
      cqLevel: 15,
      downscaleFilter: 'lanczos',
      storagePreset: 'archive-quality',
      tagline: 'Razor-sharp 1080p60 vertical master for high-retention mobile edits.',
    },
  },
  {
    resId: '1440x2560',
    slug: '2k-v',
    label: '2K Vertical',
    category: 'vertical',
    performance: {
      fps: 60,
      bitrate: 15000,
      format: 'h264-mp4',
      rateControl: 'VBR',
      cqLevel: 21,
      downscaleFilter: 'bicubic',
      storagePreset: 'ultra-efficiency',
      tagline: 'Low-overhead 1440×2560 @ 60fps vertical gameplay capture.',
    },
    balanced: {
      fps: 60,
      bitrate: 22000,
      format: 'hevc-mp4',
      rateControl: 'CQP',
      cqLevel: 18,
      downscaleFilter: 'lanczos',
      storagePreset: 'balanced',
      tagline: 'High-clarity 2K 9:16 creator profile tuned for modern mobile feeds.',
    },
    bestQuality: {
      fps: 60,
      bitrate: 34000,
      format: 'av1-webm',
      rateControl: 'CQP',
      cqLevel: 15,
      downscaleFilter: 'lanczos',
      storagePreset: 'archive-quality',
      tagline: 'Maximum-detail 2K vertical master with CQP 15 and Lanczos sharpness.',
    },
  },
  {
    resId: '2160x3840',
    slug: '4k-v',
    label: '4K Vertical',
    category: 'vertical',
    performance: {
      fps: 30,
      bitrate: 24000,
      format: 'hevc-mp4',
      rateControl: 'VBR',
      cqLevel: 22,
      downscaleFilter: 'bicubic',
      storagePreset: 'ultra-efficiency',
      tagline: 'Smooth 4K 9:16 portrait capture that keeps GPU overhead in check.',
    },
    balanced: {
      fps: 60,
      bitrate: 36000,
      format: 'hevc-mp4',
      rateControl: 'CQP',
      cqLevel: 18,
      downscaleFilter: 'lanczos',
      storagePreset: 'balanced',
      tagline: 'Native 2160×3840 @ 60fps portrait clips for flagship Shorts & Reels.',
    },
    bestQuality: {
      fps: 60,
      bitrate: 54000,
      format: 'av1-webm',
      rateControl: 'CQP',
      cqLevel: 15,
      downscaleFilter: 'lanczos',
      storagePreset: 'archive-quality',
      tagline: 'Ultra-crisp 4K60 vertical archive master with zero compression haze.',
    },
  },
];

function buildTierPreset(
  recipe: ResolutionTierRecipe,
  tier: Exclude<PresetQualityTier, 'custom'>
): RecordingPreset {
  const cfg =
    tier === 'performance'
      ? recipe.performance
      : tier === 'balanced'
        ? recipe.balanced
        : recipe.bestQuality;

  const tierTitle =
    tier === 'performance'
      ? 'Performance'
      : tier === 'balanced'
        ? 'Balanced'
        : 'Best Quality';

  return {
    id: `preset-${recipe.slug}-${tier}`,
    name: `${recipe.label} · ${tierTitle}`,
    tagline: cfg.tagline,
    category: recipe.category,
    qualityTier: tier,
    resolutionId: recipe.resId,
    settings: {
      resolution: recipe.resId,
      fps: cfg.fps,
      format: cfg.format,
      nativeGpuCaptureCodec: mapFormatToNativeGpuCodec(cfg.format, 'off'),
      storagePreset: cfg.storagePreset,
      videoBitrateKbps: cfg.bitrate,
      rateControl: cfg.rateControl,
      cqLevel: cfg.cqLevel,
      downscaleFilter: cfg.downscaleFilter,
      gameModePriority: tier === 'performance' || tier === 'balanced',
      zeroCopyCapture: true,
      autoSplitMinutes: 30,
      replayBufferSeconds: recipe.resId === '7680x4320' ? 15 : 30,
    },
  };
}

export const RESOLUTION_PRESET_MATRIX: RecordingPreset[] = RESOLUTION_TIER_RECIPES.flatMap(
  (recipe) => [
    buildTierPreset(recipe, 'performance'),
    buildTierPreset(recipe, 'balanced'),
    buildTierPreset(recipe, 'best-quality'),
  ]
);

export const COMMUNITY_PRESETS: RecordingPreset[] = RESOLUTION_PRESET_MATRIX;

export function getPresetsForResolution(resId: ResolutionId): RecordingPreset[] {
  const target = resId === 'custom' ? '2560x1440' : resId;
  const exact = RESOLUTION_PRESET_MATRIX.filter((p) => p.resolutionId === target);
  if (exact.length === 3) return exact;
  return RESOLUTION_PRESET_MATRIX.filter((p) => p.resolutionId === '2560x1440');
}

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
  const syncedPatch = syncCodecSettingsPatch(current, preset.settings);
  return {
    ...current,
    ...syncedPatch,
    activePresetId: preset.id,
  };
}

export interface CustomPresetInput {
  name: string;
  tagline?: string;
  resolution: ResolutionId;
  customWidth?: number;
  customHeight?: number;
  fps: number;
  videoBitrateKbps: number;
  format: RecordingFormatId;
  storagePreset: StoragePresetId;
  rateControl: RateControlMode;
  cqLevel: number;
  downscaleFilter: DownscaleFilter;
  hardwareEncoder?: HardwareEncoderTarget;
  nvencProfile?: StudioSettings['nvencProfile'];
  replayBufferSeconds?: 15 | 30 | 60 | 120 | 300;
  vodAudioTrackExclusion?: boolean;
}

export function buildCustomPresetFromInput(input: CustomPresetInput): RecordingPreset {
  const cleanName = input.name.trim() || 'Custom Kexo Profile';
  const safeFps = Math.min(240, Math.max(24, Math.round(Number(input.fps) || 60)));
  const safeBitrate = Math.min(
    120000,
    Math.max(2000, Math.round(Number(input.videoBitrateKbps) || 16000))
  );
  const safeCq = Math.min(28, Math.max(14, Math.round(Number(input.cqLevel) || 18)));
  const customWidth =
    input.resolution === 'custom'
      ? sanitizeCustomDimension(input.customWidth, 2560)
      : undefined;
  const customHeight =
    input.resolution === 'custom'
      ? sanitizeCustomDimension(input.customHeight, 1080)
      : undefined;
  const resSpec = getResolutionSpec(input.resolution, customWidth, customHeight);
  const cleanTagline =
    (input.tagline || '').trim() ||
    `${resSpec.width}×${resSpec.height} · ${safeFps} fps · ${(safeBitrate / 1000).toFixed(1)} Mbps · ${input.rateControl}`;

  return {
    id: `custom-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    tagline: cleanTagline,
    category: 'custom',
    qualityTier: 'custom',
    resolutionId: input.resolution,
    isCustom: true,
    settings: {
      resolution: input.resolution,
      customWidth,
      customHeight,
      fps: safeFps,
      format: input.format,
      nativeGpuCaptureCodec: mapFormatToNativeGpuCodec(input.format, 'off'),
      recordingContainerMode:
        input.format === 'hevc-mp4' || input.format === 'h264-mp4'
          ? 'hybrid-mp4'
          : 'mkv-auto-remux',
      storagePreset: input.storagePreset,
      videoBitrateKbps: safeBitrate,
      rateControl: input.rateControl,
      cqLevel: safeCq,
      downscaleFilter: input.downscaleFilter,
      hardwareEncoder: input.hardwareEncoder ?? 'auto',
      ...(input.nvencProfile ? { nvencProfile: input.nvencProfile } : {}),
      replayBufferSeconds: input.replayBufferSeconds ?? 30,
      vodAudioTrackExclusion: input.vodAudioTrackExclusion ?? false,
    },
  };
}

export function createCustomPreset(
  name: string,
  tagline: string,
  settings: StudioSettings
): RecordingPreset {
  return buildCustomPresetFromInput({
    name,
    tagline,
    resolution: settings.resolution,
    customWidth: settings.customWidth,
    customHeight: settings.customHeight,
    fps: settings.fps,
    videoBitrateKbps: settings.videoBitrateKbps,
    format: settings.format,
    storagePreset: settings.storagePreset,
    nvencProfile: settings.nvencProfile,
    rateControl: settings.rateControl,
    cqLevel: settings.cqLevel,
    downscaleFilter: settings.downscaleFilter,
    hardwareEncoder: settings.hardwareEncoder,
    replayBufferSeconds: settings.replayBufferSeconds,
    vodAudioTrackExclusion: settings.vodAudioTrackExclusion,
  });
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

export function generateTauriConfigJson(appVersion = '2.6.0'): string {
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
      content: `# Kexo Studio (TRGVC) — Build Standalone Native Windows App (.exe NSIS + Portable)
# Bundles Native Electron Shell + Static FFmpeg GPU Engine (DXGI ddagrab + NVENC / AMF / QSV + WASAPI)
# Prerequisites: Node.js 20+ on Windows 10/11 (x64) — No Rust or Tauri required!
$ErrorActionPreference = "Stop"

Write-Host "Installing dependencies and building Kexo Studio UI..." -ForegroundColor Cyan
npm install --legacy-peer-deps --no-audit --no-fund
npm run build

Write-Host "Installing Electron native desktop shell dependencies..." -ForegroundColor Cyan
npm --prefix desktop install --legacy-peer-deps --no-audit --no-fund

Write-Host "Staging bundled static FFmpeg GPU engine..." -ForegroundColor Cyan
node desktop/scripts/write-release-config.cjs
node desktop/scripts/stage-ffmpeg.cjs win32

Write-Host "Packaging standalone offline Windows installer (NSIS + Portable .exe)..." -ForegroundColor Green
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
npm --prefix desktop run build:win

Write-Host "Done! Native Windows installers ready in desktop/release/" -ForegroundColor Green
`,
    };
  }

  if (platform === 'macos') {
    return {
      filename: 'build-kexo-macos.sh',
      content: `#!/usr/bin/env bash
# Kexo Studio (TRGVC) — Build Standalone Native macOS Universal App (.dmg / .app)
# Prerequisites: Node.js 20+ on macOS (Apple Silicon / Intel)
set -euo pipefail

echo "Building Kexo Studio frontend..."
npm install --legacy-peer-deps --no-audit --no-fund
npm run build

echo "Installing Electron desktop dependencies..."
npm --prefix desktop install --legacy-peer-deps --no-audit --no-fund

echo "Staging bundled FFmpeg & packaging Universal macOS .dmg installer..."
CSC_IDENTITY_AUTO_DISCOVERY=false npm --prefix desktop run build:mac
echo "Done! Native macOS installer ready in desktop/release/"
`,
    };
  }

  return {
    filename: 'build-kexo-linux.sh',
    content: `#!/usr/bin/env bash
# Kexo Studio (TRGVC) — Build Standalone Native Linux App (.AppImage / .deb)
# Prerequisites: Node.js 20+, PipeWire/X11
set -euo pipefail

echo "Building Kexo Studio frontend..."
npm install --legacy-peer-deps --no-audit --no-fund
npm run build

echo "Installing Electron desktop dependencies..."
npm --prefix desktop install --legacy-peer-deps --no-audit --no-fund

echo "Staging bundled FFmpeg & packaging native Linux AppImage and DEB installers..."
CSC_IDENTITY_AUTO_DISCOVERY=false npm --prefix desktop run build:linux
echo "Done! Native Linux packages ready in desktop/release/"
`,
  };
}
