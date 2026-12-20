import { AppTab } from '../types/studio';

export type TopBarMenuId = 'record' | 'broadcast' | 'settings';

export type StudioStageMenuId = 'capture' | 'broadcast' | 'view';

export type PresetsSubTabId = 'presets' | 'optimizer' | 'macros';

export type SettingsCategoryId =
  | 'account-sync'
  | 'video'
  | 'audio'
  | 'hud-hotkeys'
  | 'storage'
  | 'desktop-app';

export interface PrimaryNavItem {
  id: AppTab;
  label: string;
}

export interface SubMenuItem {
  id: string;
  label: string;
  description: string;
  group: string;
}

export interface SettingsCategoryItem {
  id: SettingsCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export const SETTINGS_CATEGORIES: readonly SettingsCategoryItem[] = [
  {
    id: 'account-sync',
    label: 'Account & Cloud Sync',
    shortLabel: 'Account',
    description: 'Sign in, auto-sync settings across installs & JSON backup',
  },
  {
    id: 'video',
    label: 'Video & Encoder',
    shortLabel: 'Video',
    description: 'Resolution up to 8K, FPS, bitrate, codecs & auto-record',
  },
  {
    id: 'audio',
    label: 'Audio & Canvas',
    shortLabel: 'Audio',
    description: 'Sample rate, voice ducking, spike highlights & framing',
  },
  {
    id: 'hud-hotkeys',
    label: 'HUD & Hotkeys',
    shortLabel: 'HUD & Keys',
    description: 'Private in-game overlay & global shortcuts',
  },
  {
    id: 'storage',
    label: 'Storage & Marathon',
    shortLabel: 'Storage',
    description: '100GB+ direct-to-disk folder, segments & crash safety',
  },
  {
    id: 'desktop-app',
    label: 'Desktop App & Builds',
    shortLabel: 'Desktop',
    description: 'Native Windows, macOS & Linux installers & releases',
  },
];

/**
 * Resolves which top-level menu group owns the currently active tab
 * so the active underline indicator always aligns with the right menu.
 */
export function resolveActiveTopBarMenu(activeTab: AppTab): 'studio' | TopBarMenuId {
  switch (activeTab) {
    case 'studio':
      return 'studio';
    case 'presets':
    case 'recordings':
      return 'record';
    case 'live':
    case 'friends':
    case 'plugins':
      return 'broadcast';
    case 'settings':
      return 'settings';
    default:
      return 'studio';
  }
}

/**
 * Toggles a single-open menu bar state cleanly: clicking the open menu closes it;
 * clicking another menu switches directly to it.
 */
export function toggleMenuSelection<T extends string>(current: T | null, target: T): T | null {
  return current === target ? null : target;
}
