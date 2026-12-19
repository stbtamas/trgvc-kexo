import { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AppUpdateManifest,
  formatRelativeUpdateTime,
  KEXO_RELEASE_HIGHLIGHTS,
  UpdateChannel,
  UpdateCheckState,
  UpdaterPreferences,
} from '../utils/appUpdater';
import { KEXO_SETUP_EXE_FILENAME } from '../utils/desktopInstaller';

interface AutoUpdaterModalProps {
  open: boolean;
  onClose: () => void;
  currentVersion: string;
  prefs: UpdaterPreferences;
  status: UpdateCheckState;
  manifest: AppUpdateManifest | null;
  summary: string;
  errorMsg: string | null;
  hasWebUpdate: boolean;
  hasCompanionUpdate: boolean;
  companionConnected: boolean;
  companionVersion: string | null;
  isRecording: boolean;
  isLive: boolean;
  onCheckNow: (channelOverride?: UpdateChannel) => void;
  onApplyWebUpdate: () => void;
  onUpdatePrefs: (patch: Partial<UpdaterPreferences>) => void;
  onOpenInstaller: () => void;
}

export function AutoUpdaterModal({
  open,
  onClose,
  currentVersion,
  prefs,
  status,
  manifest,
  summary,
  errorMsg,
  hasWebUpdate,
  hasCompanionUpdate,
  companionConnected,
  companionVersion,
  isRecording,
  isLive,
  onCheckNow,
  onApplyWebUpdate,
  onUpdatePrefs,
  onOpenInstaller,
}: AutoUpdaterModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isChecking = status === 'checking';
  const isApplying = status === 'applying';
  const latestVersion = manifest?.version ?? currentVersion;
  const highlights = manifest?.highlights?.length ? manifest.highlights : KEXO_RELEASE_HIGHLIGHTS;
  const installerFilename = manifest?.installerFilename ?? KEXO_SETUP_EXE_FILENAME;
  const companionScriptUrl = manifest?.companionScriptUrl ?? '/api/download/KexoCompanion.ps1';
  const busyRecordingOrLive = isRecording || isLive;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Kexo Studio Auto-Updater"
      data-testid="auto-updater-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#0E0E12] border border-white/[0.1] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#18181F] border border-white/[0.09] flex items-center justify-center shrink-0">
              <RefreshCw
                className={`w-4 h-4 ${
                  hasWebUpdate || hasCompanionUpdate ? 'text-[#F59E0B]' : 'text-[#34D399]'
                } ${isChecking || isApplying ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <h2
                className="text-[15px] font-bold text-[#FAFAFA] tracking-tight truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Kexo Auto-Updater
              </h2>
              <p className="text-xs text-[#A1A1AA] truncate">
                Keep Web Studio &amp; Windows Game Companion up to date automatically
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Auto-Updater"
            data-testid="close-updater-btn"
            className="p-1.5 rounded-lg text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Status Summary Card */}
          <div
            data-testid="updater-status-card"
            className={`p-4 rounded-xl border ${
              status === 'error'
                ? 'bg-[#E11D48]/10 border-[#E11D48]/30'
                : hasWebUpdate || hasCompanionUpdate
                  ? 'bg-[#F59E0B]/10 border-[#F59E0B]/30'
                  : 'bg-[#131318] border-white/[0.08]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                {status === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-[#FB7185] mt-0.5 shrink-0" />
                ) : hasWebUpdate || hasCompanionUpdate ? (
                  <Sparkles className="w-4 h-4 text-[#FBBF24] mt-0.5 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#34D399] mt-0.5 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#FAFAFA]" data-testid="updater-summary">
                    {isChecking
                      ? 'Checking Kexo update server…'
                      : isApplying
                        ? 'Applying update and reloading Kexo…'
                        : status === 'error'
                          ? 'Could not reach update feed'
                          : summary}
                  </p>
                  <p className="text-xs text-[#A1A1AA] mt-1">
                    {status === 'error' && errorMsg
                      ? errorMsg
                      : `Installed v${currentVersion} · Latest v${latestVersion} (${prefs.channel}) · Checked ${formatRelativeUpdateTime(prefs.lastCheckedAt)}`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onCheckNow()}
                disabled={isChecking || isApplying}
                data-testid="check-updates-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C1C24] hover:bg-[#272732] disabled:opacity-50 border border-white/[0.1] text-xs font-medium text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isChecking ? 'Checking…' : 'Check Now'}</span>
              </button>
            </div>

            {hasWebUpdate && (
              <div className="mt-3 pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[#FDE68A]">
                  {busyRecordingOrLive
                    ? 'Update staged — stop recording or live stream before reloading.'
                    : 'A newer Kexo Studio web build is ready to activate.'}
                </span>
                <button
                  type="button"
                  onClick={onApplyWebUpdate}
                  disabled={busyRecordingOrLive || isApplying}
                  data-testid="apply-web-update-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-45 text-xs font-semibold text-[#09090B] transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Apply Update &amp; Reload</span>
                </button>
              </div>
            )}
          </div>

          {/* Windows Companion Version Row */}
          <div className="p-3.5 rounded-xl bg-[#131318] border border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Cpu
                className={`w-4 h-4 shrink-0 ${
                  companionConnected ? 'text-[#34D399]' : 'text-[#71717A]'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#FAFAFA] flex items-center gap-2">
                  <span>Windows Game Companion</span>
                  <span
                    className={`font-mono text-[11px] ${
                      hasCompanionUpdate
                        ? 'text-[#FBBF24]'
                        : companionConnected
                          ? 'text-[#34D399]'
                          : 'text-[#71717A]'
                    }`}
                  >
                    {companionConnected
                      ? `v${companionVersion || currentVersion}${hasCompanionUpdate ? ` → v${latestVersion}` : ' · Active'}`
                      : 'Not running'}
                  </span>
                </div>
                <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                  Auto game detection, capture-excluded In-Game HUD, global F9/F10 hotkeys &amp; bottom bar hider
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={companionScriptUrl}
                download="KexoCompanion.ps1"
                className="px-2.5 py-1.5 rounded-lg bg-[#1A1A22] hover:bg-[#24242F] border border-white/[0.08] text-[11px] font-medium text-[#D4D4D8] hover:text-[#FAFAFA] transition-colors whitespace-nowrap"
              >
                Companion Script
              </a>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenInstaller();
                }}
                data-testid="updater-download-exe-btn"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/35 text-[11px] font-semibold text-[#34D399] transition-colors whitespace-nowrap"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                <span>{installerFilename}</span>
              </button>
            </div>
          </div>

          {/* Release Channel & Automatic Update Settings */}
          <div className="p-4 rounded-xl bg-[#131318] border border-white/[0.07] space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#FAFAFA]">Release Channel</div>
                <p className="text-[11px] text-[#A1A1AA]">
                  Choose between verified Stable releases or early Beta builds
                </p>
              </div>
              <div
                role="group"
                aria-label="Update release channel"
                className="inline-flex items-center p-0.5 rounded-lg bg-[#0B0B0E] border border-white/[0.08]"
              >
                {(['stable', 'beta'] as UpdateChannel[]).map((ch) => {
                  const selected = prefs.channel === ch;
                  return (
                    <button
                      key={ch}
                      type="button"
                      aria-pressed={selected}
                      data-testid={`channel-${ch}-btn`}
                      onClick={() => {
                        onUpdatePrefs({ channel: ch });
                        onCheckNow(ch);
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                        selected
                          ? 'bg-white/[0.14] text-[#FAFAFA]'
                          : 'text-[#71717A] hover:text-[#D4D4D8]'
                      }`}
                    >
                      {ch}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-[#E4E4E7]">
                    Automatically check for updates on launch
                  </div>
                  <div className="text-[11px] text-[#71717A]">
                    Checks silently at startup and every 30 minutes in the background
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.autoCheckEnabled}
                  onChange={(e) => onUpdatePrefs({ autoCheckEnabled: e.target.checked })}
                  data-testid="toggle-auto-check"
                  className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#09090B] accent-[#34D399]"
                />
              </label>

              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-[#E4E4E7]">
                    Auto-apply web updates when idle
                  </div>
                  <div className="text-[11px] text-[#71717A]">
                    Safe guard enabled: never reloads while recording or live streaming
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.autoApplyWebUpdates}
                  onChange={(e) => onUpdatePrefs({ autoApplyWebUpdates: e.target.checked })}
                  data-testid="toggle-auto-apply"
                  className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#09090B] accent-[#34D399]"
                />
              </label>
            </div>
          </div>

          {/* What's New in This Release */}
          <div className="p-4 rounded-xl bg-[#131318] border border-white/[0.07]">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="text-xs font-semibold text-[#FAFAFA]">
                What&apos;s New in v{latestVersion}
              </div>
              <div className="flex items-center gap-2">
                {manifest?.releaseUrl && (
                  <a
                    href={manifest.releaseUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-medium text-[#93C5FD] hover:underline"
                  >
                    GitHub Release ↗
                  </a>
                )}
                <span className="inline-flex items-center gap-1 text-[11px] text-[#34D399]">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{manifest?.source === 'github' ? 'GitHub Feed' : 'Verified Feed'}</span>
                </span>
              </div>
            </div>
            <ul className="space-y-1.5 text-xs text-[#D4D4D8]">
              {highlights.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-[#34D399] mt-0.5" aria-hidden="true">
                    •
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
