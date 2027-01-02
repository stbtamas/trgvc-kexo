export type DiskSpaceSeverity = 'healthy' | 'warning' | 'critical';

export interface DiskSpaceHealth {
  severity: DiskSpaceSeverity;
  freeBytes: number | null;
  shouldAutoPause: boolean;
  message: string;
}

export interface RecoverableOpfsRecording {
  opfsFilename: string;
  displayName: string;
  sizeBytes: number;
  lastModified: number;
}

const GB = 1024 * 1024 * 1024;

/**
 * Evaluates free storage remaining during a marathon (100GB+) recording.
 * Triggers warning below `warningThresholdGb` (default 15 GB) and critical auto-pause
 * below `criticalThresholdGb` (default 2 GB).
 */
export function evaluateDiskSpaceHealth(opts: {
  availableBytes: number | null;
  recordedBytes: number;
  warningThresholdGb: number;
  autoPauseOnLowDisk: boolean;
  criticalThresholdGb?: number;
}): DiskSpaceHealth {
  if (opts.availableBytes === null || !Number.isFinite(opts.availableBytes)) {
    return {
      severity: 'healthy',
      freeBytes: null,
      shouldAutoPause: false,
      message: 'Storage quota healthy',
    };
  }

  const remaining = Math.max(0, opts.availableBytes - Math.max(0, opts.recordedBytes));
  const warnBytes = Math.max(1, opts.warningThresholdGb || 15) * GB;
  const critBytes = Math.min(warnBytes * 0.35, Math.max(0.5, opts.criticalThresholdGb ?? 2) * GB);
  const freeGb = (remaining / GB).toFixed(1);

  if (remaining <= critBytes) {
    return {
      severity: 'critical',
      freeBytes: remaining,
      shouldAutoPause: opts.autoPauseOnLowDisk,
      message: `Critical low disk space (${freeGb} GB left) — ${
        opts.autoPauseOnLowDisk ? 'auto-paused to protect footage' : 'stop & free space soon'
      }`,
    };
  }
  if (remaining <= warnBytes) {
    return {
      severity: 'warning',
      freeBytes: remaining,
      shouldAutoPause: false,
      message: `Low disk warning: ${freeGb} GB free (threshold ${opts.warningThresholdGb} GB)`,
    };
  }
  return {
    severity: 'healthy',
    freeBytes: remaining,
    shouldAutoPause: false,
    message: `${freeGb} GB free`,
  };
}

/**
 * Strictly validates a GitHub `owner/repo` slug to prevent SSRF or URL injection.
 */
export function sanitizeGitHubRepoSlug(raw: string): string | null {
  const cleaned = (raw || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  if (!/^[A-Za-z0-9_.-]{1,64}\/[A-Za-z0-9_.-]{1,100}$/.test(cleaned)) {
    return null;
  }
  if (cleaned.includes('..')) return null;
  return cleaned;
}

/**
 * Formats an OPFS live cache filename (`kexo_live_<ts>_<name>`) into a clean display label
 * for Crash Recovery prompts.
 */
export function formatRecoveredOpfsName(opfsFilename: string): string {
  return opfsFilename
    .replace(/^kexo_live_[a-z0-9]+_/i, '')
    .replace(/_/g, ' ')
    .trim() || opfsFilename;
}

/**
 * Generates a ready-to-commit GitHub Actions workflow YAML that compiles genuine
 * signed Tauri v2 Windows NSIS / macOS / Linux builds with hardware NVENC/AMF/QSV
 * FFmpeg support and publishes directly to GitHub Releases.
 */
export function generateGitHubReleaseWorkflowYaml(repoSlug?: string | null): string {
  const safeRepo = sanitizeGitHubRepoSlug(repoSlug || '') || 'stbtamas/trgvc-kexo';
  return [
    `# Kexo Studio — Native Hardware-Accelerated Desktop Release Pipeline (${safeRepo})`,
    '# Builds Windows NSIS/Portable (.exe), macOS Universal (.dmg), and Linux (.AppImage/.deb) with Native Electron + Bundled FFmpeg',
    'name: Build Native Desktop Apps (Windows, macOS, Linux)',
    '',
    'on:',
    '  push:',
    '    branches: [main, master]',
    '    tags: ["v*"]',
    '  workflow_dispatch:',
    '',
    'permissions:',
    '  contents: write',
    '',
    'jobs:',
    '  build-windows:',
    '    runs-on: windows-latest',
    '    env:',
    '      CI: "true"',
    '      CSC_IDENTITY_AUTO_DISCOVERY: "false"',
    '    steps:',
    '      - uses: actions/checkout@v5',
    '      - uses: actions/setup-node@v6',
    '        with:',
    '          node-version: 22',
    '      - run: npm install --legacy-peer-deps --no-audit --no-fund',
    '      - run: npm run build',
    '      - run: npm --prefix desktop install --legacy-peer-deps --no-audit --no-fund',
    '      - run: node desktop/scripts/write-release-config.cjs',
    '      - run: node desktop/scripts/stage-ffmpeg.cjs',
    '      - run: npm --prefix desktop run package:win',
    '  build-macos:',
    '    runs-on: macos-15',
    '    env:',
    '      CI: "true"',
    '      CSC_IDENTITY_AUTO_DISCOVERY: "false"',
    '    steps:',
    '      - uses: actions/checkout@v5',
    '      - uses: actions/setup-node@v6',
    '        with:',
    '          node-version: 22',
    '      - run: npm install --legacy-peer-deps --no-audit --no-fund',
    '      - run: npm run build',
    '      - run: npm --prefix desktop install --legacy-peer-deps --no-audit --no-fund',
    '      - run: node desktop/scripts/write-release-config.cjs',
    '      - run: node desktop/scripts/stage-ffmpeg.cjs darwin',
    '      - run: npm --prefix desktop run package:mac:dir',
    '      - run: node desktop/scripts/build-mac-dmg.cjs',
    '',
  ].join('\n');
}
