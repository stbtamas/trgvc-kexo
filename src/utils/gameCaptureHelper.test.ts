import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanWindowTitleForGame,
  inferGameFromProcess,
  rankCaptureSources,
  selectAutoGameCaptureSource,
} from './gameCaptureHelper';

test('inferGameFromProcess detects known games and generic Unreal Engine shipping binaries', () => {
  assert.equal(inferGameFromProcess('cod.exe'), 'Call of Duty');
  assert.equal(inferGameFromProcess('VALORANT-Win64-Shipping.exe'), 'Valorant');
  assert.equal(inferGameFromProcess('GTA5_Enhanced.exe'), 'Grand Theft Auto V');
  assert.equal(inferGameFromProcess('Palworld-Win64-Shipping.exe'), 'Palworld');
  // Generic unknown Unreal Engine game should use clean window title or formatted slug
  assert.equal(
    inferGameFromProcess('MyNewArena-Win64-Shipping.exe', 'My New Arena (64-bit, DX12)'),
    'My New Arena'
  );
  assert.equal(inferGameFromProcess('SkyRunnerGame-Win64-Shipping.exe', 'N/A'), 'Skyrunner');
  // Non-game apps must return null
  assert.equal(inferGameFromProcess('chrome.exe', 'YouTube'), null);
  assert.equal(inferGameFromProcess('Discord.exe', 'Discord'), null);
});

test('cleanWindowTitleForGame strips API suffixes and ignores OS shell titles', () => {
  assert.equal(cleanWindowTitleForGame('Counter-Strike 2 - Direct3D 11 (64-bit)'), 'Counter-Strike 2');
  assert.equal(cleanWindowTitleForGame('Program Manager'), null);
  assert.equal(cleanWindowTitleForGame('Kexo Studio'), null);
  assert.equal(cleanWindowTitleForGame('N/A'), null);
});

test('rankCaptureSources separates games, windows, and screens and hides Kexo own windows', () => {
  const ranked = rankCaptureSources(
    [
      { id: 'window:1:0', name: 'Kexo Studio', isScreen: false, thumbnailDataUrl: '' },
      { id: 'window:2:0', name: 'Google Chrome', isScreen: false, thumbnailDataUrl: '' },
      { id: 'screen:0:0', name: 'Screen 1', isScreen: true, thumbnailDataUrl: '' },
      {
        id: 'window:3:0',
        name: 'Call of Duty HQ',
        isScreen: false,
        thumbnailDataUrl: '',
        detectedGameTitle: 'Call of Duty',
        isLikelyGame: true,
      },
      {
        id: 'window:4:0',
        name: 'Elden Ring',
        isScreen: false,
        thumbnailDataUrl: '',
        isLikelyGame: true,
      },
    ],
    'Call of Duty'
  );

  assert.equal(ranked.games.length, 2);
  assert.equal(ranked.games[0].name, 'Call of Duty HQ');
  assert.equal(ranked.windows.length, 1);
  assert.equal(ranked.windows[0].name, 'Google Chrome');
  assert.equal(ranked.screens.length, 1);
  assert.equal(ranked.screens[0].name, 'Screen 1');
});

test('selectAutoGameCaptureSource auto-selects detected game window or falls back to primary monitor for exclusive fullscreen', () => {
  const sources = [
    { id: 'window:1:0', name: 'Kexo Studio', isScreen: false, thumbnailDataUrl: '' },
    { id: 'screen:0:0', name: 'Display 1', isScreen: true, thumbnailDataUrl: '' },
    {
      id: 'window:9:0',
      name: 'Counter-Strike 2',
      isScreen: false,
      thumbnailDataUrl: '',
      detectedGameTitle: 'Counter-Strike 2',
      isLikelyGame: true,
    },
  ];

  const matched = selectAutoGameCaptureSource(sources, 'Counter-Strike 2', true);
  assert.equal(matched.matchKind, 'detected-game');
  assert.equal(matched.source?.id, 'window:9:0');

  // Exclusive fullscreen game before HWND enumerates -> primary screen fallback
  const screenOnly = selectAutoGameCaptureSource(
    [{ id: 'screen:0:0', name: 'Display 1', isScreen: true, thumbnailDataUrl: '' }],
    'Valorant',
    true
  );
  assert.equal(screenOnly.matchKind, 'primary-screen');
  assert.equal(screenOnly.source?.id, 'screen:0:0');

  // Disabling screen fallback returns none when no game window is present
  const noScreen = selectAutoGameCaptureSource(
    [{ id: 'screen:0:0', name: 'Display 1', isScreen: true, thumbnailDataUrl: '' }],
    'Valorant',
    false
  );
  assert.equal(noScreen.matchKind, 'none');
  assert.equal(noScreen.source, null);
});

