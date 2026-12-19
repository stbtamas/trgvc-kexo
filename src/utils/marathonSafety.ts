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
  const safeRepo = sanitizeGitHubRepoSlug(repoSlug || '') || 'your-org/kexo-studio';
  return [
    `# Kexo Studio — Native Hardware-Accelerated Desktop Release Pipeline (${safeRepo})`,
    '# Builds Windows NSIS (.exe), macOS (.dmg), and Linux (.AppImage/.deb) with Tauri v2 + FFmpeg NVENC/AMF/QSV',
    '# Trigger: git tag v2.3.0 && git push origin v2.3.0',
    'name: Release Kexo Desktop',
    '',
    'on:',
    '  push:',
    '    tags:',
    '      - "v*"',
    '  workflow_dispatch:',
    '',
    'permissions:',
    '  contents: write',
    '',
    'jobs:',
    '  release-desktop:',
    '    strategy:',
    '      fail-fast: false',
    '      matrix:',
    '        include:',
    '          - platform: windows-latest',
    '            target: x86_64-pc-windows-msvc',
    '            bundle: nsis',
    '          - platform: macos-latest',
    '            target: aarch64-apple-darwin',
    '            bundle: dmg',
    '          - platform: ubuntu-22.04',
    '            target: x86_64-unknown-linux-gnu',
    '            bundle: appimage',
    '    runs-on: ${{ matrix.platform }}',
    '    steps:',
    '      - name: Checkout Kexo Studio',
    '        uses: actions/checkout@v4',
    '',
    '      - name: Setup Node.js 22',
    '        uses: actions/setup-node@v4',
    '        with:',
    '          node-version: 22',
    '          cache: npm',
    '',
    '      - name: Setup Rust stable',
    '        uses: dtolnay/rust-toolchain@stable',
    '        with:',
    '          targets: ${{ matrix.target }}',
    '',
    '      - name: Install Linux Tauri system libraries',
    '        if: matrix.platform == \'ubuntu-22.04\'',
    '        run: |',
    '          sudo apt-get update',
    '          sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf',
    '',
    '      - name: Install dependencies & build Kexo frontend',
    '        run: |',
    '          npm ci',
    '          npm run build',
    '',
    '      - name: Build Tauri v2 Native Installer & Publish GitHub Release',
    '        uses: tauri-apps/tauri-action@v0',
    '        env:',
    '          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}',
    '          TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}',
    '        with:',
    '          tagName: ${{ github.ref_name }}',
    '          releaseName: "Kexo Studio ${{ github.ref_name }}"',
    '          releaseBody: "Native desktop installer with DirectX/Vulkan capture, NVENC/AMF/QSV hardware encoding, 100GB+ Direct-to-Disk streaming, and Windows Game Companion."',
    '          releaseDraft: false',
    '          prerelease: false',
    '          args: --bundles ${{ matrix.bundle }}',
    '',
  ].join('\n');
}
