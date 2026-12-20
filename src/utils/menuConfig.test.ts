import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveActiveTopBarMenu,
  SETTINGS_CATEGORIES,
  toggleMenuSelection,
} from './menuConfig';

test('resolveActiveTopBarMenu maps every AppTab to its parent top-bar menu cleanly', () => {
  assert.equal(resolveActiveTopBarMenu('studio'), 'studio');
  assert.equal(resolveActiveTopBarMenu('presets'), 'record');
  assert.equal(resolveActiveTopBarMenu('recordings'), 'record');
  assert.equal(resolveActiveTopBarMenu('live'), 'broadcast');
  assert.equal(resolveActiveTopBarMenu('friends'), 'broadcast');
  assert.equal(resolveActiveTopBarMenu('plugins'), 'broadcast');
  assert.equal(resolveActiveTopBarMenu('settings'), 'settings');
});

test('toggleMenuSelection switches cleanly between menus and closes on repeat click', () => {
  assert.equal(toggleMenuSelection(null, 'record'), 'record');
  assert.equal(toggleMenuSelection('record', 'broadcast'), 'broadcast');
  assert.equal(toggleMenuSelection('broadcast', 'broadcast'), null);
});

test('SETTINGS_CATEGORIES exposes 6 distinct categories starting with Account & Cloud Sync', () => {
  assert.equal(SETTINGS_CATEGORIES.length, 6);
  assert.equal(SETTINGS_CATEGORIES[0].id, 'account-sync');
  const ids = new Set(SETTINGS_CATEGORIES.map((c) => c.id));
  assert.equal(ids.size, 6);
});
