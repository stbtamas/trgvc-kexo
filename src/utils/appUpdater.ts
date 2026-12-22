import { KEXO_APP_VERSION, KEXO_SETUP_EXE_FILENAME } from './desktopInstaller';

export type UpdateChannel = 'stable' | 'beta';

export type UpdateCheckState =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'update-available'
  | 'applying'
  | 'error';

export interface AppUpdateManifest {
  version: string;
  buildId: string;
  channel: UpdateChannel;
  releasedAt: string;
  installerFilename: string;
  installerUrl: string;
  companionScriptUrl: string;
  highlights: string[];
  source?: 'local' | 'github';
  releaseUrl?: string;
}

export interface UpdaterPreferences {
  autoCheckEnabled: boolean;
  autoApplyWebUpdates: boolean;
  channel: UpdateChannel;
  lastCheckedAt: string | null;
  dismissedVersion: string | null;
}

export const DEFAULT_UPDATER_PREFERENCES: UpdaterPreferences = {
  autoCheckEnabled: true,
  autoApplyWebUpdates: false,
  channel: 'stable',
  lastCheckedAt: null,
  dismissedVersion: null,
};

export const KEXO_RELEASE_HIGHLIGHTS: string[] = [
  '1-Click Built-In FFmpeg GPU Engine Installer: automatically downloads & verifies static FFmpeg into Kexo Desktop with zero manual PATH setup for 60–120 FPS NVENC/AMF/QSV/AV1 Direct Capture, RTMPS Multi-Streaming, and Discord <10 MB compression',
  'Auto-Clipper for Kills, Clutches & Match Events + Multi-Action Macro Sequencer: stamp Kill/Clutch/Victory markers live, auto-merge multi-kill combos into 1-click SSD clips, and chain scene switches, mic mute, SFX, alerts & timers on one hotkey',
  'Live Controller & Mouse/Keyboard Input Overlay + Live Hardware Telemetry & Frame-Time Graph: real-time WASD/mouse/Xbox/PS5 controller visualization plus live CPU/GPU/RAM/temp & P99 frame-time sparkline on your HUD or stream canvas',
  '1-Click YouTube (16:9) & TikTok (9:16) Thumbnail Studio + Smart SSD Quota Auto-Cleanup: scrub any frame to export pro covers and automatically prune old unstarred recordings while protecting starred highlights and clips',
];

export function parseSemverTuple(version: string): [number, number, number] {
  const clean = (version || '').trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const [aMaj, aMin, aPat] = parseSemverTuple(a);
  const [bMaj, bMin, bPat] = parseSemverTuple(b);
  if (aMaj !== bMaj) return aMaj < bMaj ? -1 : 1;
  if (aMin !== bMin) return aMin < bMin ? -1 : 1;
  if (aPat !== bPat) return aPat < bPat ? -1 : 1;
  return 0;
}

export function isNewerVersion(currentVersion: string, candidateVersion: string): boolean {
  return compareSemver(currentVersion, candidateVersion) < 0;
}

export interface UpdateEvaluationInput {
  currentAppVersion: string;
  currentBuildId: string | null;
  companionConnected: boolean;
  companionVersion: string | null;
  serviceWorkerWaiting: boolean;
  manifest: AppUpdateManifest;
}

export interface UpdateEvaluationResult {
  hasAnyUpdate: boolean;
  hasWebUpdate: boolean;
  hasCompanionUpdate: boolean;
  summary: string;
}

export function evaluateUpdateStatus(input: UpdateEvaluationInput): UpdateEvaluationResult {
  const versionNewer = isNewerVersion(input.currentAppVersion, input.manifest.version);
  const buildChanged = Boolean(
    input.currentBuildId &&
      input.manifest.buildId &&
      input.currentBuildId !== input.manifest.buildId
  );
  const hasWebUpdate = versionNewer || buildChanged || input.serviceWorkerWaiting;
  const hasCompanionUpdate = Boolean(
    input.companionConnected &&
      input.companionVersion &&
      isNewerVersion(input.companionVersion, input.manifest.version)
  );
  const hasAnyUpdate = hasWebUpdate || hasCompanionUpdate;

  if (hasWebUpdate && hasCompanionUpdate) {
    return {
      hasAnyUpdate: true,
      hasWebUpdate: true,
      hasCompanionUpdate: true,
      summary: `Kexo Studio v${input.manifest.version} and Windows Companion update ready`,
    };
  }
  if (hasWebUpdate) {
    return {
      hasAnyUpdate: true,
      hasWebUpdate: true,
      hasCompanionUpdate: false,
      summary: versionNewer
        ? `Kexo Studio v${input.manifest.version} is ready to install`
        : `New Kexo Studio v${input.manifest.version} build ready to reload`,
    };
  }
  if (hasCompanionUpdate) {
    return {
      hasAnyUpdate: true,
      hasWebUpdate: false,
      hasCompanionUpdate: true,
      summary: `Windows Companion v${input.manifest.version} update available (installed v${input.companionVersion})`,
    };
  }

  return {
    hasAnyUpdate: false,
    hasWebUpdate: false,
    hasCompanionUpdate: false,
    summary: `Kexo Studio v${input.currentAppVersion} is up to date`,
  };
}

export function buildServerUpdateManifest(
  buildId: string,
  channel: UpdateChannel = 'stable',
  releasedAt = new Date().toISOString()
): AppUpdateManifest {
  return {
    version: KEXO_APP_VERSION,
    buildId,
    channel,
    releasedAt,
    installerFilename: KEXO_SETUP_EXE_FILENAME,
    installerUrl: `/api/download/${KEXO_SETUP_EXE_FILENAME}`,
    companionScriptUrl: '/api/download/KexoCompanion.ps1',
    highlights: KEXO_RELEASE_HIGHLIGHTS,
    source: 'local',
  };
}

export function formatRelativeUpdateTime(isoString: string | null): string {
  if (!isoString) return 'Never checked';
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(ts).toLocaleDateString();
}
