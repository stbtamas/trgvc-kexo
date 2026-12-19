import { AppTab } from '../types/studio';

export type StudioStageMenuId = 'capture' | 'broadcast' | 'view';

export type SettingsCategoryId =
  | 'storage'
  | 'video'
  | 'audio'
  | 'hud-hotkeys'
  | 'sync-desktop';

export interface PrimaryNavItem {
  id: AppTab;
  label: string;
}

export interface SecondaryMenuItem {
  id: AppTab;
  label: string;
  description: string;
  group: 'production' | 'system';
}

export interface SettingsCategoryItem {
  id: SettingsCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

/**
 * Primary top-level tabs kept strictly to 3 core creator workflows so the
 * top bar stays calm, single-line, and uncluttered.
 */
export const PRIMARY_NAV_TABS: readonly PrimaryNavItem[] = [
  { id: 'studio', label: 'Studio' },
  { id: 'live', label: 'Go Live' },
  { id: 'recordings', label: 'Recordings' },
];

/**
 * Secondary workspaces grouped cleanly under the top bar "More" menu.
 */
export const SECONDARY_WORKSPACE_ITEMS: readonly SecondaryMenuItem[] = [
  {
    id: 'presets',
    label: 'Presets & Hardware',
    description: '2K/4K/8K profiles & auto optimizer',
    group: 'production',
  },
  {
    id: 'plugins',
    label: 'Plugins & OBS Bridge',
    description: 'OBS WebSocket v5 & extensions',
    group: 'production',
  },
  {
    id: 'friends',
    label: 'Squad & Friends',
    description: 'Presence, invites & shared clips',
    group: 'production',
  },
  {
    id: 'settings',
    label: 'Settings & Cloud Sync',
    description: 'Encoder, hotkeys, storage & backup',
    group: 'system',
  },
];

export const SETTINGS_CATEGORIES: readonly SettingsCategoryItem[] = [
  {
    id: 'storage',
    label: 'Storage & Marathon',
    shortLabel: 'Storage',
    description: '100GB+ direct-to-disk folder, segments & safety',
  },
  {
    id: 'video',
    label: 'Video & Capture',
    shortLabel: 'Video',
    description: 'Resolution, FPS, bitrate, codecs & auto-record',
  },
  {
    id: 'audio',
    label: 'Audio & Canvas',
    shortLabel: 'Audio',
    description: 'Sample rate, ducking, spike highlights & framing',
  },
  {
    id: 'hud-hotkeys',
    label: 'HUD & Hotkeys',
    shortLabel: 'HUD & Keys',
    description: 'Private in-game overlay & global shortcuts',
  },
  {
    id: 'sync-desktop',
    label: 'Sync & Desktop',
    shortLabel: 'Sync & App',
    description: 'Cloud backup, JSON export, native builds & reset',
  },
];

export function isSecondaryWorkspaceTab(tab: AppTab): boolean {
  return SECONDARY_WORKSPACE_ITEMS.some((item) => item.id === tab);
}

/**
 * Returns the concise display label for the "More" dropdown trigger in TopBar.
 * When a secondary workspace is active, displays its short name so orientation is obvious.
 */
export function resolveMoreMenuTriggerLabel(activeTab: AppTab): string {
  switch (activeTab) {
    case 'presets':
      return 'Presets';
    case 'plugins':
      return 'Plugins';
    case 'friends':
      return 'Friends';
    case 'settings':
      return 'Settings';
    default:
      return 'More';
  }
}

/**
 * Toggles a single-open menu bar state cleanly: clicking the open menu closes it;
 * clicking another menu switches directly to it.
 */
export function toggleMenuSelection<T extends string>(current: T | null, target: T): T | null {
  return current === target ? null : target;
}
