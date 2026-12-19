import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Circle,
  Download,
  Eye,
  Home,
  RefreshCw,
  Square,
} from 'lucide-react';
import { AppTab } from '../types/studio';
import { formatViewerCount, LiveViewerSnapshot } from '../utils/liveViewers';
import {
  isSecondaryWorkspaceTab,
  PRIMARY_NAV_TABS,
  resolveMoreMenuTriggerLabel,
  SECONDARY_WORKSPACE_ITEMS,
} from '../utils/menuConfig';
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
  const [moreOpen, setMoreOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  const showLiveViewers = isLive || Boolean(viewerSnapshot?.isLive);
  const viewerDisplay = viewerSnapshot?.isLive
    ? formatViewerCount(viewerSnapshot.viewerCount)
    : '0';

  const secondaryActive = isSecondaryWorkspaceTab(activeTab);
  const moreTriggerLabel = resolveMoreMenuTriggerLabel(activeTab);
  const hasMoreAlert = hasUpdateAvailable || pendingFriendCount > 0;
  const productionItems = SECONDARY_WORKSPACE_ITEMS.filter((i) => i.group === 'production');
  const systemItems = SECONDARY_WORKSPACE_ITEMS.filter((i) => i.group === 'system');

  const selectFromMenu = (tab: AppTab) => {
    onSelectTab(tab);
    setMoreOpen(false);
  };

  return (
    <header className="relative z-40 h-14 border-b border-white/[0.06] bg-[#09090B]/95 backdrop-blur-xl px-3 lg:px-5 flex items-center justify-between gap-4 lg:gap-8 shrink-0">
      {/* Zone 1: Brand Emblem + Wordmark */}
      <button
        type="button"
        onClick={() => (onGoHome ? onGoHome() : onSelectTab('studio'))}
        data-testid="kexo-brand-logo"
        title={onGoHome ? 'Return to Kexo Studio overview' : 'Kexo Studio'}
        className="inline-flex items-center gap-2 text-[17px] font-bold tracking-tight text-[#FAFAFA] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-lg pr-0.5"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        <KexoLogoMark className="w-6 h-6 shrink-0" />
        <span>Kexo</span>
      </button>

      {/* Zone 2: Clean 4-Item Primary Navigation + Organized "More" Menu */}
      <nav aria-label="Primary" className="flex items-center gap-3 md:gap-5 lg:gap-6">
        {PRIMARY_NAV_TABS.map((item) => {
          const active = activeTab === item.id;
          const suffix =
            item.id === 'recordings' && recordingsCount > 0 ? ` (${recordingsCount})` : '';
          const mobileVisibility = item.id === 'studio' ? 'inline-flex' : 'hidden sm:inline-flex';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onSelectTab(item.id);
              }}
              aria-current={active ? 'page' : undefined}
              className={`relative h-14 px-0.5 items-center text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${mobileVisibility} ${
                active ? 'text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <KexoNavIcon tab={item.id} active={active} className="w-3.5 h-3.5 shrink-0" />
                {item.id === 'live' && isLive && (
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[#E11D48] animate-pulse -ml-0.5"
                  />
                )}
                <span>{item.label}</span>
                {suffix && (
                  <span className="hidden md:inline font-mono text-[11px] text-[#52525B] tabular-nums">
                    {suffix}
                  </span>
                )}
              </span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#E11D48] rounded-full"
                />
              )}
            </button>
          );
        })}

        {/* Organized Dropdown Menu for Secondary Workspaces & App Utilities */}
        <div ref={moreMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setMoreOpen((open) => !open)}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            data-testid="topbar-more-menu-btn"
            className={`relative h-14 px-0.5 inline-flex items-center gap-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
              secondaryActive || moreOpen ? 'text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
            }`}
          >
            {secondaryActive && (
              <KexoNavIcon tab={activeTab} active className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{moreTriggerLabel}</span>
            {hasMoreAlert && (
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0"
              />
            )}
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${moreOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
            {secondaryActive && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#E11D48] rounded-full"
              />
            )}
          </button>

          {moreOpen && (
            <div
              role="menu"
              data-testid="topbar-more-menu"
              className="fixed left-3 right-3 top-[60px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-1.5 sm:w-72 rounded-xl bg-[#111116] border border-white/[0.1] shadow-2xl p-2 z-50 max-h-[calc(100vh-76px)] overflow-y-auto"
            >
              {/* Mobile-only access to Go Live & Recordings */}
              <div className="sm:hidden pb-2 mb-2 border-b border-white/[0.07]">
                <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                  Core Views
                </div>
                <div className="space-y-0.5">
                  {PRIMARY_NAV_TABS.filter((t) => t.id !== 'studio').map((item) => {
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => selectFromMenu(item.id)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition-colors ${
                          isActive
                            ? 'bg-white/[0.1] text-[#FAFAFA] font-medium'
                            : 'text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <KexoNavIcon tab={item.id} active={isActive} className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {item.id === 'recordings' && recordingsCount > 0 && (
                          <span className="font-mono text-[10px] text-[#71717A] tabular-nums">
                            {recordingsCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#71717A]">
                Workspace
              </div>
              <div className="space-y-0.5">
                {productionItems.map((item) => {
                  const isActive = activeTab === item.id;
                  const meta =
                    item.id === 'plugins' && activePluginsCount > 0
                      ? `${activePluginsCount} active`
                      : item.id === 'friends' && pendingFriendCount > 0
                        ? `${pendingFriendCount} pending`
                        : null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      data-testid={`menu-nav-${item.id}`}
                      onClick={() => selectFromMenu(item.id)}
                      className={`w-full flex items-start justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                        isActive
                          ? 'bg-white/[0.1] text-[#FAFAFA]'
                          : 'text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
                      }`}
                    >
                      <span className="flex items-start gap-2.5 min-w-0">
                        <KexoNavIcon
                          tab={item.id}
                          active={isActive}
                          className="w-4 h-4 mt-0.5 shrink-0"
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-medium leading-tight">
                            {item.label}
                          </span>
                          <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                            {item.description}
                          </span>
                        </span>
                      </span>
                      {meta && (
                        <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums shrink-0 mt-0.5">
                          {meta}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="my-2 border-t border-white/[0.07]" />
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                App &amp; System
              </div>

              <div className="space-y-0.5">
                {systemItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      data-testid={`menu-nav-${item.id}`}
                      onClick={() => selectFromMenu(item.id)}
                      className={`w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                        isActive
                          ? 'bg-white/[0.1] text-[#FAFAFA]'
                          : 'text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
                      }`}
                    >
                      <KexoNavIcon
                        tab={item.id}
                        active={isActive}
                        className="w-4 h-4 mt-0.5 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium leading-tight">
                          {item.label}
                        </span>
                        <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                          {item.description}
                        </span>
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  role="menuitem"
                  data-testid="open-installer-btn"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenInstaller();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Download className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
                    <span className="font-medium">Desktop App</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#71717A]">Win · Mac · Linux</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="open-updater-btn"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenUpdater();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <RefreshCw
                      className={`w-4 h-4 shrink-0 ${
                        hasUpdateAvailable ? 'text-[#FBBF24]' : 'text-[#71717A]'
                      } ${checkingUpdates ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="font-medium">
                      {hasUpdateAvailable ? 'Update Available' : 'Check for Updates'}
                    </span>
                  </span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      hasUpdateAvailable ? 'text-[#FBBF24]' : 'text-[#71717A]'
                    }`}
                  >
                    v{appVersion}
                  </span>
                </button>

                {onGoHome && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menu-go-home-btn"
                    onClick={() => {
                      setMoreOpen(false);
                      onGoHome();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                  >
                    <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="font-medium">Kexo Overview Page</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </nav>

      {/* Zone 3: Optional Live Viewers + Single Primary Recording CTA */}
      <div className="flex items-center gap-2.5 shrink-0">
        {showLiveViewers && (
          <div
            data-testid="topbar-live-viewers"
            title={
              viewerSnapshot?.statusText
                ? `${viewerSnapshot.statusText} · Peak ${formatViewerCount(viewerSnapshot.peakViewers)}`
                : 'Live concurrent viewers'
            }
            className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[#FDA4AF] whitespace-nowrap shrink-0"
          >
            <Eye className="w-3.5 h-3.5 text-[#FB7185] shrink-0" aria-hidden="true" />
            <span className="tabular-nums">{viewerDisplay}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleRecord}
          data-testid="primary-record-btn"
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B] ${
            isRecording
              ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white shadow-[0_0_20px_rgba(225,29,72,0.35)] focus-visible:ring-[#E11D48]'
              : 'bg-[#FAFAFA] hover:bg-white text-[#09090B] shadow-sm focus-visible:ring-white'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
              <span>{isPaused ? 'Paused' : 'Stop'}</span>
              <span className="font-mono text-xs pl-1.5 border-l border-white/25 tabular-nums">
                {formatTimecode(recordDurationSec)}
              </span>
            </>
          ) : (
            <>
              <Circle className="w-3 h-3 fill-[#E11D48] text-[#E11D48] shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Record</span>
              <span className="hidden sm:inline">Start Recording</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
