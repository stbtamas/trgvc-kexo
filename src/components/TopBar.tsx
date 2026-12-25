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
  Gamepad2,
  HardDrive,
  Home,
  Keyboard,
  LogIn,
  Plug,
  Radio,
  RefreshCw,
  Sliders,
  Smartphone,
  Sparkles,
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
  onOpenAutoConfig?: () => void;
  onOpenRecordingSetup?: () => void;
  onOpenGameProfiles?: () => void;
  isRecording: boolean;
  isStartingRecord?: boolean;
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
  onOpenAutoConfig,
  onOpenRecordingSetup,
  onOpenGameProfiles,
  isRecording,
  isStartingRecord = false,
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
    <header className="relative z-40 h-13 sm:h-14 border-b border-white/[0.07] bg-[#070709]/92 backdrop-blur-2xl px-2.5 sm:px-5 flex items-center justify-between gap-2 sm:gap-8 shrink-0">
      {/* Zone 1: Single-line Brand Emblem + Wordmark */}
      <button
        type="button"
        onClick={() => (onGoHome ? onGoHome() : onSelectTab('studio'))}
        data-testid="kexo-brand-logo"
        aria-label="Kexo Studio"
        title={onGoHome ? 'Return to Kexo Studio overview' : 'Kexo Studio'}
        className="inline-flex items-center gap-2 text-[16px] sm:text-[17px] font-bold tracking-tight text-[#FAFAFA] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-lg pr-0.5"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        <KexoLogoMark className="w-6 h-6 shrink-0" />
        <span className="hidden sm:inline">Kexo</span>
      </button>

      {/* Zone 2: Organized 4-Menu Primary Navigation */}
      <nav
        ref={navRef}
        aria-label="Primary"
        className="flex items-center gap-2 sm:gap-6 lg:gap-7 min-w-0"
      >
        {/* 1. Studio */}
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onSelectTab('studio');
          }}
          aria-current={activeTab === 'studio' ? 'page' : undefined}
          data-testid="topbar-nav-studio"
          className={`relative h-13 sm:h-14 px-0.5 inline-flex items-center text-[12px] sm:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
            activeGroup === 'studio' ? 'text-[#FAFAFA]' : 'text-[#8E8E98] hover:text-[#E4E4E7]'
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

        {/* 2. Record Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((cur) => toggleMenuSelection(cur, 'record'))}
            aria-expanded={openMenu === 'record'}
            aria-haspopup="menu"
            data-testid="topbar-menu-record-btn"
            className={`relative h-13 sm:h-14 px-0.5 inline-flex items-center gap-0.5 sm:gap-1 text-[12px] sm:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
              activeGroup === 'record' || openMenu === 'record'
                ? 'text-[#FAFAFA]'
                : 'text-[#8E8E98] hover:text-[#E4E4E7]'
            }`}
          >
            <span>Record</span>
            <ChevronDown
              className={`w-3 h-3 sm:w-3.5 sm:h-3.5 transition-transform duration-150 ${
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
              className="fixed left-3 right-3 top-[58px] sm:absolute sm:left-0 sm:right-auto sm:top-auto sm:mt-1.5 sm:w-80 rounded-2xl kexo-menu-popover p-2 z-50 max-h-[calc(100vh-76px)] overflow-y-auto"
            >
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Smart Presets &amp; Setup
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-record-presets"
                  onClick={() => runAndClose(() => onOpenPresetsSubTab('presets', false))}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                >
                  <Sparkles className="w-4 h-4 mt-0.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Smart Hardware Presets
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      4 one-click profiles tuned to your GPU &amp; CPU
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-record-custom"
                  onClick={() => runAndClose(() => onOpenPresetsSubTab('presets', true))}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                >
                  <Sliders className="w-4 h-4 mt-0.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Custom Encoder
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      Manual resolution, FPS, bitrate &amp; codec control
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-record-optimizer"
                  onClick={() =>
                    runAndClose(() => {
                      if (onOpenAutoConfig) onOpenAutoConfig();
                      else onOpenPresetsSubTab('optimizer', false);
                    })
                  }
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                >
                  <Cpu className="w-4 h-4 mt-0.5 text-[#34D399] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Auto-Config PC Wizard
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      Scan GPU, CPU &amp; SSD speed for optimal FPS
                    </span>
                  </span>
                </button>

                {onOpenRecordingSetup && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="submenu-record-setup"
                    onClick={() => runAndClose(onOpenRecordingSetup)}
                    className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                  >
                    <Video className="w-4 h-4 mt-0.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium leading-tight">
                        Recording Setup &amp; Pre-Flight
                      </span>
                      <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                        Capture source, game audio &amp; SSD check
                      </span>
                    </span>
                  </button>
                )}

                {onOpenGameProfiles && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="submenu-record-game-profiles"
                    onClick={() => runAndClose(onOpenGameProfiles)}
                    className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                  >
                    <Gamepad2 className="w-4 h-4 mt-0.5 text-[#818CF8] shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium leading-tight">
                        Per-Game Auto-Profiles
                      </span>
                      <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                        Auto-switch FPS &amp; bitrate per game launch
                      </span>
                    </span>
                  </button>
                )}
              </div>

              <div className="my-2 border-t border-white/[0.07]" />
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#71717A]">
                Library &amp; Automation
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-record-library"
                  onClick={() => runAndClose(() => onSelectTab('recordings'))}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                    activeTab === 'recordings'
                      ? 'bg-white/[0.1] text-[#FAFAFA]'
                      : 'text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
                  }`}
                >
                  <span className="flex items-start gap-2.5 min-w-0">
                    <Film className="w-4 h-4 mt-0.5 text-[#FB7185] shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium leading-tight">
                        Recordings Library
                      </span>
                      <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                        Clip trimmer, thumbnails &amp; Discord export
                      </span>
                    </span>
                  </span>
                  {recordingsCount > 0 && (
                    <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums shrink-0">
                      {recordingsCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-record-macros"
                  onClick={() => runAndClose(() => onOpenPresetsSubTab('macros', false))}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
                >
                  <Wand2 className="w-4 h-4 mt-0.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium leading-tight">
                      Automation Triggers
                    </span>
                    <span className="block text-[11px] text-[#71717A] mt-0.5 truncate">
                      Auto-switch scenes &amp; HUD on game or record
                    </span>
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 3. Broadcast Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((cur) => toggleMenuSelection(cur, 'broadcast'))}
            aria-expanded={openMenu === 'broadcast'}
            aria-haspopup="menu"
            data-testid="topbar-menu-broadcast-btn"
            className={`relative h-13 sm:h-14 px-0.5 inline-flex items-center gap-0.5 sm:gap-1 text-[12px] sm:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
              activeGroup === 'broadcast' || openMenu === 'broadcast'
                ? 'text-[#FAFAFA]'
                : 'text-[#8E8E98] hover:text-[#E4E4E7]'
            }`}
          >
            <span>{isLive ? 'Live' : 'Broadcast'}</span>
            <ChevronDown
              className={`w-3 h-3 sm:w-3.5 sm:h-3.5 transition-transform duration-150 ${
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
              className="fixed left-3 right-3 top-[58px] sm:absolute sm:left-0 sm:right-auto sm:top-auto sm:mt-1.5 sm:w-76 rounded-2xl kexo-menu-popover p-2 z-50 max-h-[calc(100vh-76px)] overflow-y-auto"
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
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                    activeTab === 'live'
                      ? 'bg-white/[0.1] text-[#FAFAFA]'
                      : 'text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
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
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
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
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors"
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
                Community &amp; Extensions
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-broadcast-friends"
                  onClick={() => runAndClose(() => onSelectTab('friends'))}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                    activeTab === 'friends'
                      ? 'bg-white/[0.1] text-[#FAFAFA]'
                      : 'text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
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
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                    activeTab === 'plugins'
                      ? 'bg-white/[0.1] text-[#FAFAFA]'
                      : 'text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA]'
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

        {/* 4. Settings Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((cur) => toggleMenuSelection(cur, 'settings'))}
            aria-expanded={openMenu === 'settings'}
            aria-haspopup="menu"
            data-testid="topbar-menu-settings-btn"
            className={`relative h-13 sm:h-14 px-0.5 inline-flex items-center gap-0.5 sm:gap-1 text-[12px] sm:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-white ${
              activeGroup === 'settings' || openMenu === 'settings'
                ? 'text-[#FAFAFA]'
                : 'text-[#8E8E98] hover:text-[#E4E4E7]'
            }`}
          >
            <span>Settings</span>
            <ChevronDown
              className={`w-3 h-3 sm:w-3.5 sm:h-3.5 transition-transform duration-150 ${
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
              className="fixed left-3 right-3 top-[58px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-1.5 sm:w-80 rounded-2xl kexo-menu-popover p-2 z-50 max-h-[calc(100vh-76px)] overflow-y-auto"
            >
              {/* Cloud Sync Compact Row */}
              <div className="p-2.5 rounded-xl bg-[#0A0A0E] border border-white/[0.07] mb-2 space-y-2">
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
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06]">
                      <span className="text-[10px] text-[#71717A] truncate">
                        {lastCloudSyncLabel || 'Auto-syncs across installs'}
                      </span>
                      <button
                        type="button"
                        disabled={cloudSyncBusy}
                        data-testid="topbar-quick-cloud-save-btn"
                        onClick={() => runAndClose(() => onSaveCloudBackup?.())}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAFAFA] hover:bg-white text-[11px] font-semibold text-[#09090B] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        <CloudUpload className="w-3 h-3" aria-hidden="true" />
                        <span>Save</span>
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
                        Keep presets synced across PCs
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
                Preferences (Simple &amp; Advanced)
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-settings-video"
                  onClick={() => runAndClose(() => onOpenSettingsCategory('video'))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <Video className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span className="font-medium">Recording &amp; Quality</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-settings-audio"
                  onClick={() => runAndClose(() => onOpenSettingsCategory('audio'))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <Volume2 className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="font-medium">Audio &amp; Voice</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-settings-storage"
                  onClick={() => runAndClose(() => onOpenSettingsCategory('storage'))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <HardDrive className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
                  <span className="font-medium">Storage &amp; SSD Folder</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-settings-hud-hotkeys"
                  onClick={() => runAndClose(() => onOpenSettingsCategory('hud-hotkeys'))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <Keyboard className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="font-medium">In-Game HUD &amp; Hotkeys</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="submenu-settings-account-sync"
                  onClick={() => runAndClose(() => onOpenSettingsCategory('account-sync'))}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
                >
                  <Cloud className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="font-medium">Account &amp; Cloud Sync</span>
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
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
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
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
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
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#FAFAFA] transition-colors text-left"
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
          disabled={Boolean(isStartingRecord && !isRecording)}
          data-testid="primary-record-btn"
          className={`inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709] ${
            isRecording
              ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white shadow-[0_0_24px_rgba(225,29,72,0.35)] focus-visible:ring-[#E11D48]'
              : isStartingRecord
                ? 'bg-[#E11D48]/85 text-white shadow-[0_0_20px_rgba(225,29,72,0.3)] cursor-wait'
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
          ) : isStartingRecord ? (
            <>
              <Circle className="w-3 h-3 fill-white text-white animate-pulse shrink-0" aria-hidden="true" />
              <span>Starting…</span>
            </>
          ) : (
            <>
              <Circle className="w-3 h-3 fill-[#E11D48] text-[#E11D48] shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Rec</span>
              <span className="hidden sm:inline">Start Recording</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
