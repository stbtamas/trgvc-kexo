import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSecondaryWorkspaceTab,
  PRIMARY_NAV_TABS,
  resolveMoreMenuTriggerLabel,
  SECONDARY_WORKSPACE_ITEMS,
  SETTINGS_CATEGORIES,
  toggleMenuSelection,
} from './menuConfig';

test('PRIMARY_NAV_TABS and SECONDARY_WORKSPACE_ITEMS partition all 7 app tabs cleanly', () => {
  const primaryIds = PRIMARY_NAV_TABS.map((t) => t.id);
  const secondaryIds = SECONDARY_WORKSPACE_ITEMS.map((t) => t.id);

  assert.deepEqual(primaryIds, ['studio', 'live', 'recordings']);
  assert.deepEqual(secondaryIds, ['presets', 'plugins', 'friends', 'settings']);

  const combined = new Set([...primaryIds, ...secondaryIds]);
  assert.equal(combined.size, 7);
});

test('isSecondaryWorkspaceTab and resolveMoreMenuTriggerLabel track active workspace accurately', () => {
  assert.equal(isSecondaryWorkspaceTab('studio'), false);
  assert.equal(isSecondaryWorkspaceTab('live'), false);
  assert.equal(isSecondaryWorkspaceTab('recordings'), false);
  assert.equal(isSecondaryWorkspaceTab('presets'), true);
  assert.equal(isSecondaryWorkspaceTab('plugins'), true);
  assert.equal(isSecondaryWorkspaceTab('friends'), true);
  assert.equal(isSecondaryWorkspaceTab('settings'), true);

  assert.equal(resolveMoreMenuTriggerLabel('studio'), 'More');
  assert.equal(resolveMoreMenuTriggerLabel('recordings'), 'More');
  assert.equal(resolveMoreMenuTriggerLabel('presets'), 'Presets');
  assert.equal(resolveMoreMenuTriggerLabel('plugins'), 'Plugins');
  assert.equal(resolveMoreMenuTriggerLabel('friends'), 'Friends');
  assert.equal(resolveMoreMenuTriggerLabel('settings'), 'Settings');
});

test('toggleMenuSelection switches cleanly between menus and closes on repeat click', () => {
  assert.equal(toggleMenuSelection(null, 'capture'), 'capture');
  assert.equal(toggleMenuSelection('capture', 'broadcast'), 'broadcast');
  assert.equal(toggleMenuSelection('broadcast', 'broadcast'), null);
});

test('SETTINGS_CATEGORIES exposes 5 distinct categories', () => {
  assert.equal(SETTINGS_CATEGORIES.length, 5);
  const ids = new Set(SETTINGS_CATEGORIES.map((c) => c.id));
  assert.equal(ids.size, 5);
});
