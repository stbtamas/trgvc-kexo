import { Circle, Download, Eye, RefreshCw, Square } from 'lucide-react';
import { AppTab } from '../types/studio';
import { formatViewerCount, LiveViewerSnapshot } from '../utils/liveViewers';
import { formatTimecode } from '../utils/studioLogic';
import { KexoLogoMark, KexoNavIcon } from './KexoIcons';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  isRecording: boolean;
  isPaused: boolean;
  isLive: boolean;
  recordDurationSec: number;
  recordingsCount: number;
  activePluginsCount: number;
  pendingFriendCount: number;
  viewerSnapshot: LiveViewerSnapshot | null;
  appVersion: string;
  hasUpdateAvailable: boolean;
  checkingUpdates: boolean;
  onToggleRecord: () => void;
  onOpenInstaller: () => void;
  onOpenUpdater: () => void;
  onGoHome?: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'studio', label: 'Studio' },
  { id: 'live', label: 'Go Live' },
  { id: 'presets', label: 'Presets' },
  { id: 'friends', label: 'Friends' },
  { id: 'plugins', label: 'Plugins' },
  { id: 'recordings', label: 'Recordings' },
  { id: 'settings', label: 'Settings' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  isRecording,
  isPaused,
  isLive,
  recordDurationSec,
  recordingsCount,
  activePluginsCount,
  pendingFriendCount,
  viewerSnapshot,
  appVersion,
  hasUpdateAvailable,
  checkingUpdates,
  onToggleRecord,
  onOpenInstaller,
  onOpenUpdater,
  onGoHome,
}: TopBarProps) {
  const showLiveViewers = isLive || Boolean(viewerSnapshot?.isLive);
  const viewerDisplay = viewerSnapshot?.isLive
    ? formatViewerCount(viewerSnapshot.viewerCount)
    : '0';

  return (
    <header className="h-14 border-b border-white/[0.06] bg-[#09090B]/95 backdrop-blur-xl px-2.5 lg:px-5 flex items-center justify-between gap-2 lg:gap-4 shrink-0">
      {/* Zone 1: Unique Kexo Aperture-K Emblem + Crisp Wordmark */}
      <button
        type="button"
        onClick={() => (onGoHome ? onGoHome() : onSelectTab('studio'))}
        data-testid="kexo-brand-logo"
        title={onGoHome ? 'Return to Kexo Studio overview' : 'Kexo Studio'}
        className="inline-flex items-center gap-1.5 lg:gap-2 text-[17px] lg:text-[18px] font-bold tracking-tight text-[#FAFAFA] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-lg pr-0.5"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        <KexoLogoMark className="w-6 h-6 shrink-0" />
        <span>Kexo</span>
      </button>

      {/* Zone 2: Custom geometric menu icons + single-line navigation links */}
      <nav
        aria-label="Primary"
        className="flex items-center gap-2 lg:gap-4 xl:gap-5 overflow-x-auto no-scrollbar"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          const suffix =
            item.id === 'recordings' && recordingsCount > 0
              ? ` (${recordingsCount})`
              : item.id === 'plugins' && activePluginsCount > 0
                ? ` (${activePluginsCount})`
                : item.id === 'friends' && pendingFriendCount > 0
                  ? ` (${pendingFriendCount})`
                  : '';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative h-14 px-0.5 text-[12px] lg:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
                active ? 'text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
              }`}
            >
              <span className="inline-flex items-center gap-1 lg:gap-1.5">
                <KexoNavIcon tab={item.id} active={active} className="w-3.5 h-3.5 shrink-0" />
                {item.id === 'live' && isLive && (
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[#E11D48] animate-pulse -ml-0.5"
                  />
                )}
                <span>{item.label}</span>
                {suffix && (
                  <span className="hidden lg:inline font-mono text-[11px] text-[#52525B]">{suffix}</span>
                )}
              </span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#E11D48] via-[#FB7185] to-[#FAFAFA] rounded-full"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Live Viewer Counter (when live) + Desktop Setup Download + Primary Recording Action */}
      <div className="flex items-center gap-2 shrink-0">
        {showLiveViewers && (
          <div
            data-testid="topbar-live-viewers"
            title={
              viewerSnapshot?.statusText
                ? `${viewerSnapshot.statusText} · Peak ${formatViewerCount(viewerSnapshot.peakViewers)}`
                : 'Live concurrent viewers'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#E11D48]/15 border border-[#E11D48]/35 text-xs font-mono font-semibold text-[#FDA4AF] whitespace-nowrap shrink-0"
          >
            <Eye className="w-3.5 h-3.5 text-[#FB7185] shrink-0" aria-hidden="true" />
            <span className="tabular-nums">{viewerDisplay}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenUpdater}
          data-testid="open-updater-btn"
          title={
            hasUpdateAvailable
              ? `Update available — click to open Kexo Auto-Updater (current v${appVersion})`
              : `Kexo Studio v${appVersion} — Check for updates`
          }
          className={`relative inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 ${
            hasUpdateAvailable
              ? 'bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border-[#F59E0B]/40 text-[#FDE68A]'
              : 'bg-[#16161B] hover:bg-[#222229] border-white/[0.09] text-[#A1A1AA] hover:text-[#FAFAFA]'
          }`}
        >
          <RefreshCw
            className={`w-3.5 h-3.5 shrink-0 ${
              hasUpdateAvailable ? 'text-[#FBBF24]' : 'text-[#71717A]'
            } ${checkingUpdates ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span className="hidden md:inline">v{appVersion}</span>
          {hasUpdateAvailable && (
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] animate-pulse shrink-0"
            />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenInstaller}
          data-testid="open-installer-btn"
          title="Download Native Desktop App — Windows setup.exe, macOS & Linux"
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.09] text-xs font-medium text-[#E4E4E7] hover:text-[#FAFAFA] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-[#34D399] shrink-0" aria-hidden="true" />
          <span className="hidden xl:inline">Desktop App</span>
        </button>

        <button
          type="button"
          onClick={onToggleRecord}
          data-testid="primary-record-btn"
          className={`inline-flex items-center gap-2 px-3 lg:px-3.5 py-2 rounded-lg text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B] ${
            isRecording
              ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white shadow-[0_0_20px_rgba(225,29,72,0.35)] focus-visible:ring-[#E11D48]'
              : 'bg-[#FAFAFA] hover:bg-white text-[#09090B] shadow-sm focus-visible:ring-white'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
              <span>{isPaused ? 'Paused' : 'Stop'}</span>
              <span className="font-mono text-xs pl-1.5 border-l border-white/25">
                {formatTimecode(recordDurationSec)}
              </span>
            </>
          ) : (
            <>
              <Circle className="w-3 h-3 fill-[#E11D48] text-[#E11D48] shrink-0" aria-hidden="true" />
              <span className="lg:hidden">Record</span>
              <span className="hidden lg:inline">Start Recording</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
