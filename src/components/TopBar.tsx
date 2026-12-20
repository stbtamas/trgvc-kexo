import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Circle,
  Cloud,
  CloudUpload,
  Cpu,
  Download,
  Eye,
  Film,
  HardDrive,
  Home,
  Keyboard,
  LogIn,
  Plug,
  Radio,
  RefreshCw,
  Sliders,
  Smartphone,
  Square,
  UserCheck,
  Users,
  Video,
  Volume2,
  Wand2,
} from 'lucide-react';
import { AppTab } from '../types/studio';
import { formatViewerCount, LiveViewerSnapshot } from '../utils/liveViewers';
import {
  PresetsSubTabId,
  resolveActiveTopBarMenu,
  SettingsCategoryId,
  toggleMenuSelection,
  TopBarMenuId,
} from '../utils/menuConfig';
import { formatTimecode } from '../utils/studioLogic';
import { KexoLogoMark } from './KexoIcons';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenPresetsSubTab: (subTab: PresetsSubTabId, focusCustomBuilder?: boolean) => void;
  onOpenSettingsCategory: (category: SettingsCategoryId) => void;
  onOpenRemoteDeck: () => void;
  onOpenGuestRoom: () => void;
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
  authUserEmail?: string | null;
  authUserName?: string | null;
  cloudSyncBusy?: boolean;
  lastCloudSyncLabel?: string | null;
  onSignInGoogle?: () => void;
  onSaveCloudBackup?: () => void;
  onToggleRecord: () => void;
  onOpenInstaller: () => void;
  onOpenUpdater: () => void;
  onGoHome?: () => void;
}

export function TopBar({
  activeTab,
  onSelectTab,
  onOpenPresetsSubTab,
  onOpenSettingsCategory,
  onOpenRemoteDeck,
  onOpenGuestRoom,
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
  authUserEmail,
  authUserName,
  cloudSyncBusy,
  lastCloudSyncLabel,
  onSignInGoogle,
  onSaveCloudBackup,
  onToggleRecord,
  onOpenInstaller,
  onOpenUpdater,
  onGoHome,
}: TopBarProps) {
  const [openMenu, setOpenMenu] = useState<TopBarMenuId | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const showLiveViewers = isLive || Boolean(viewerSnapshot?.isLive);
  const viewerDisplay = viewerSnapshot?.isLive
    ? formatViewerCount(viewerSnapshot.viewerCount)
    : '0';

  const activeGroup = resolveActiveTopBarMenu(activeTab);

  const runAndClose = (fn: () => void) => {
    setOpenMenu(null);
    fn();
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

      {/* Zone 2: Clean 4-Menu Navigation Bar with Organized Submenus */}
      <nav
        ref={navRef}
        aria-label="Primary"
        className="flex items-center gap-4 md:gap-6 lg:gap-7"
      >
        {/* 1. Studio (Direct Tab) */}
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onSelectTab('studio');
          }}
          aria-current={activeTab === 'studio' ? 'page' : undefined}
          data-testid="topbar-nav-studio"
          className={`relative h-14 px-0.5 inline-flex items-center text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
            activeGroup === 'studio' ? 'text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
          }`}
        >
          <span>Studio</span>
          {activeGroup === 'studio' && (
            <span
              aria-hidden="true"
              className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#E11D48] rounded-full"
            />
          )}
        </button>

        {/* 2. Record Submenu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((cur) => toggleMenuSelection(cur, 'record'))}
            aria-expanded={openMenu === 'record'}
            aria-haspopup="menu"
            data-testid="topbar-menu-record-btn"
            className={`relative h-14 px-0.5 inline-flex items-center gap-1 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
              activeGroup === 'record' || openMenu === 'record'
                ? 'text-[#FAFAFA]'
                : 'text-[#71717A] hover:text-[#D4D4D8]'
            }`}
          >
            <span>Record</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                openMenu === 'record' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
            {activeGroup === 'record' && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#E11D48] rounded-full"
              />
            )}
          </button>

          {openMenu === 'record' && (
            <div
              role="menu"
              data-testid="topbar-menu-record"
              className="fixed left-3 right-3 top-[60px] sm:absolute sm:left-0 sm:right-auto sm:top-auto sm:mt-1.5 sm:w-72 rounded-xl bg-[#111116] border border-white/[0.1] shadow-2xl p-2 z-50"
            >
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Quality &amp; Presets
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-record-presets"
                  onClick={() => runAndClose(() => onOpenPresetsSubTab('presets', false))}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                >
                  <Sliders className="w-4 h-4 mt-0.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Resolution Presets
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      Performance, Balanced &amp; Best Quality tiers
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-record-custom"
                  onClick={() => runAndClose(() => onOpenPresetsSubTab('presets', true))}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                >
                  <Video className="w-4 h-4 mt-0.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Custom Encoder Builder
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      Custom W×H, FPS, bitrate &amp; codec profiles
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-record-optimizer"
                  onClick={() => runAndClose(() => onOpenPresetsSubTab('optimizer', false))}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                >
                  <Cpu className="w-4 h-4 mt-0.5 text-[#34D399] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Hardware Auto-Optimizer
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      1-click GPU/CPU tuning for your rig
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-record-macros"
                  onClick={() => runAndClose(() => onOpenPresetsSubTab('macros', false))}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                >
                  <Wand2 className="w-4 h-4 mt-0.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Automation Macros
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      Auto-switch scenes &amp; HUD on record
                    </span>
                  </span>
                </button>
              </div>

              <div className="my-2 border-t border-white/[0.07]" />
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">Library</div>
              <button
                type="button"
                role="menuitem"
                data-testid="submenu-record-library"
                onClick={() => runAndClose(() => onSelectTab('recordings'))}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                  activeTab === 'recordings'
                    ? 'bg-white/[0.1] text-[#FAFAFA]'
                    : 'text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
                }`}
              >
                <span className="flex items-start gap-2.5 min-w-0">
                  <Film className="w-4 h-4 mt-0.5 text-[#FB7185] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Recordings Library
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      Clip trimmer, thumbnails &amp; exports
                    </span>
                  </span>
                </span>
                {recordingsCount > 0 && (
                  <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums shrink-0">
                    {recordingsCount}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>

        {/* 3. Broadcast Submenu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((cur) => toggleMenuSelection(cur, 'broadcast'))}
            aria-expanded={openMenu === 'broadcast'}
            aria-haspopup="menu"
            data-testid="topbar-menu-broadcast-btn"
            className={`relative h-14 px-0.5 inline-flex items-center gap-1 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
              activeGroup === 'broadcast' || openMenu === 'broadcast'
                ? 'text-[#FAFAFA]'
                : 'text-[#71717A] hover:text-[#D4D4D8]'
            }`}
          >
            <span>{isLive ? 'Live' : 'Broadcast'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                openMenu === 'broadcast' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
            {activeGroup === 'broadcast' && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#E11D48] rounded-full"
              />
            )}
          </button>

          {openMenu === 'broadcast' && (
            <div
              role="menu"
              data-testid="topbar-menu-broadcast"
              className="fixed left-3 right-3 top-[60px] sm:absolute sm:left-0 sm:right-auto sm:top-auto sm:mt-1.5 sm:w-72 rounded-xl bg-[#111116] border border-white/[0.1] shadow-2xl p-2 z-50"
            >
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Streaming &amp; Devices
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-broadcast-live"
                  onClick={() => runAndClose(() => onSelectTab('live'))}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                    activeTab === 'live'
                      ? 'bg-white/[0.1] text-[#FAFAFA]'
                      : 'text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
                  }`}
                >
                  <span className="flex items-start gap-2.5 min-w-0">
                    <Radio className="w-4 h-4 mt-0.5 text-[#FB7185] shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium leading-tight">
                        Go Live &amp; Destinations
                      </span>
                      <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                        YouTube, Twitch, Kick &amp; WHIP stream setup
                      </span>
                    </span>
                  </span>
                  {isLive && (
                    <span className="font-mono text-[10px] font-semibold text-[#FB7185] shrink-0">
                      LIVE
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-broadcast-remote"
                  onClick={() => runAndClose(onOpenRemoteDeck)}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                >
                  <Smartphone className="w-4 h-4 mt-0.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Phone QR Remote Deck
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      Scan QR on phone to control studio over Wi-Fi
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-broadcast-guest"
                  onClick={() => runAndClose(onOpenGuestRoom)}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                >
                  <Users className="w-4 h-4 mt-0.5 text-[#34D399] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Co-Stream Guest Cam
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      Invite a duo teammate with 1 WebRTC link
                    </span>
                  </span>
                </button>
              </div>

              <div className="my-2 border-t border-white/[0.07]" />
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Social &amp; Extensions
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-broadcast-friends"
                  onClick={() => runAndClose(() => onSelectTab('friends'))}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                    activeTab === 'friends'
                      ? 'bg-white/[0.1] text-[#FAFAFA]'
                      : 'text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
                  }`}
                >
                  <span className="flex items-start gap-2.5 min-w-0">
                    <Users className="w-4 h-4 mt-0.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium leading-tight">
                        Squad &amp; Friends
                      </span>
                      <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                        Presence, squad invites &amp; clip vault
                      </span>
                    </span>
                  </span>
                  {pendingFriendCount > 0 && (
                    <span className="font-mono text-[10px] text-[#FBBF24] tabular-nums shrink-0">
                      {pendingFriendCount} pending
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-broadcast-plugins"
                  onClick={() => runAndClose(() => onSelectTab('plugins'))}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                    activeTab === 'plugins'
                      ? 'bg-white/[0.1] text-[#FAFAFA]'
                      : 'text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
                  }`}
                >
                  <span className="flex items-start gap-2.5 min-w-0">
                    <Plug className="w-4 h-4 mt-0.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium leading-tight">
                        Plugins &amp; OBS Bridge
                      </span>
                      <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                        OBS WebSocket v5 &amp; collection import
                      </span>
                    </span>
                  </span>
                  {activePluginsCount > 0 && (
                    <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums shrink-0">
                      {activePluginsCount} active
                    </span>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 4. Settings & Account Submenu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((cur) => toggleMenuSelection(cur, 'settings'))}
            aria-expanded={openMenu === 'settings'}
            aria-haspopup="menu"
            data-testid="topbar-menu-settings-btn"
            className={`relative h-14 px-0.5 inline-flex items-center gap-1 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
              activeGroup === 'settings' || openMenu === 'settings'
                ? 'text-[#FAFAFA]'
                : 'text-[#71717A] hover:text-[#D4D4D8]'
            }`}
          >
            <span>Settings</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                openMenu === 'settings' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
            {activeGroup === 'settings' && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#E11D48] rounded-full"
              />
            )}
          </button>

          {openMenu === 'settings' && (
            <div
              role="menu"
              data-testid="topbar-menu-settings"
              className="fixed left-3 right-3 top-[60px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-1.5 sm:w-80 rounded-xl bg-[#111116] border border-white/[0.1] shadow-2xl p-2 z-50 max-h-[calc(100vh-76px)] overflow-y-auto"
            >
              {/* Account & Cloud Sync Quick Card */}
              <div className="p-2.5 rounded-lg bg-[#0B0B0F] border border-white/[0.07] mb-2 space-y-2">
                {authUserEmail ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#FAFAFA] truncate">
                            {authUserName || 'Signed In'}
                          </div>
                          <div className="text-[10px] font-mono text-[#71717A] truncate">
                            {authUserEmail}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[10px] text-[#34D399] shrink-0">
                        {cloudSyncBusy ? 'Syncing…' : 'Cloud On'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                      <span className="text-[10px] text-[#71717A] truncate">
                        {lastCloudSyncLabel || 'Auto-syncs across reinstalls'}
                      </span>
                      <button
                        type="button"
                        disabled={cloudSyncBusy}
                        data-testid="topbar-quick-cloud-save-btn"
                        onClick={() => runAndClose(() => onSaveCloudBackup?.())}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FAFAFA] hover:bg-white text-[11px] font-semibold text-[#09090B] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        <CloudUpload className="w-3 h-3" aria-hidden="true" />
                        <span>Save Settings</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#FAFAFA]">
                        Cloud Settings Sync
                      </div>
                      <div className="text-[11px] text-[#71717A] truncate">
                        Auto-restore settings after reinstall
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="topbar-signin-google-btn"
                      onClick={() => runAndClose(() => onSignInGoogle?.())}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-[11px] font-semibold text-[#09090B] transition-colors whitespace-nowrap shrink-0"
                    >
                      <LogIn className="w-3 h-3" aria-hidden="true" />
                      <span>Sign In</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Configuration
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-settings-account-sync"
                  onClick={() => runAndClose(() => onOpenSettingsCategory('account-sync'))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <Cloud className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span className="font-medium">Account &amp; Cloud Sync</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-settings-video"
                  onClick={() => runAndClose(() => onOpenSettingsCategory('video'))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <Video className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="font-medium">Video &amp; Encoder</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-settings-audio"
                  onClick={() => runAndClose(() => onOpenSettingsCategory('audio'))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <Volume2 className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="font-medium">Audio &amp; Canvas</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-settings-hud-hotkeys"
                  onClick={() => runAndClose(() => onOpenSettingsCategory('hud-hotkeys'))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <Keyboard className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="font-medium">In-Game HUD &amp; Hotkeys</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-settings-storage"
                  onClick={() => runAndClose(() => onOpenSettingsCategory('storage'))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-[#D4D4D8] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <HardDrive className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
                  <span className="font-medium">Storage &amp; 100GB+ Marathon</span>
                </button>
              </div>

              <div className="my-2 border-t border-white/[0.07]" />
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Application
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="open-installer-btn"
                  onClick={() => runAndClose(onOpenInstaller)}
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
                  onClick={() => runAndClose(onOpenUpdater)}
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
                    onClick={() => runAndClose(onGoHome)}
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
