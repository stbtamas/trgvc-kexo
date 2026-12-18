import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../data/defaultStudio';
import {
  applyRecordingPreset,
  COMMUNITY_PRESETS,
  createCustomPreset,
  DEFAULT_MACROS,
  detectHostPlatform,
  evaluateMacros,
  generateNativeBuildScript,
  generateTauriConfigJson,
  NATIVE_PLATFORM_SPECS,
} from './presetsAndDesktop';

test('all community presets apply valid resolutions, formats, and rate controls', () => {
  assert.ok(COMMUNITY_PRESETS.length >= 7);
  for (const preset of COMMUNITY_PRESETS) {
    const next = applyRecordingPreset(DEFAULT_SETTINGS, preset);
    assert.equal(next.activePresetId, preset.id);
    assert.ok(next.videoBitrateKbps >= 2500);
    assert.ok(['CQP', 'CBR', 'VBR'].includes(next.rateControl));
    assert.ok(['lanczos', 'bicubic', 'bilinear'].includes(next.downscaleFilter));
  }

  const master2k = COMMUNITY_PRESETS.find((p) => p.id === 'preset-2k-master-av1');
  assert.ok(master2k);
  const master2kSettings = applyRecordingPreset(DEFAULT_SETTINGS, master2k);
  assert.equal(master2kSettings.resolution, '2560x1440');
  assert.equal(master2kSettings.fps, 60);
  assert.equal(master2kSettings.cqLevel, 15);
  assert.equal(master2kSettings.downscaleFilter, 'lanczos');

  const esports2k = COMMUNITY_PRESETS.find((p) => p.id === 'preset-2k-120-esports');
  assert.ok(esports2k);
  assert.equal(esports2k.settings.resolution, '2560x1440');
  assert.equal(esports2k.settings.fps, 120);

  const verticalPreset = COMMUNITY_PRESETS.find((p) => p.id === 'preset-vertical-4k');
  assert.ok(verticalPreset);
  const verticalSettings = applyRecordingPreset(DEFAULT_SETTINGS, verticalPreset);
  assert.equal(verticalSettings.resolution, '2160x3840');
  assert.equal(verticalSettings.format, 'hevc-mp4');
});

test('createCustomPreset snapshots current settings with trimmed name', () => {
  const custom = createCustomPreset('  Boss Fight 8K  ', '', {
    ...DEFAULT_SETTINGS,
    resolution: '7680x4320',
    fps: 60,
    rateControl: 'CQP',
  });
  assert.equal(custom.name, 'Boss Fight 8K');
  assert.equal(custom.isCustom, true);
  assert.equal(custom.settings.resolution, '7680x4320');
  assert.ok(custom.tagline.includes('7680x4320'));
});

test('evaluateMacros returns only enabled macros matching trigger', () => {
  const recordMacros = evaluateMacros(DEFAULT_MACROS, 'on-record-start');
  assert.equal(recordMacros.length, 1);
  assert.equal(recordMacros[0].action, 'switch-scene');

  const micMacros = evaluateMacros(DEFAULT_MACROS, 'on-mic-mute');
  assert.equal(micMacros.length, 0); // disabled by default
});

test('detectHostPlatform and native desktop packager support Windows, macOS, and Linux', () => {
  assert.equal(detectHostPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows');
  assert.equal(detectHostPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)'), 'macos');
  assert.equal(detectHostPlatform('Mozilla/5.0 (X11; Linux x86_64)'), 'linux');
  assert.equal(NATIVE_PLATFORM_SPECS.length, 3);

  const tauriConf = JSON.parse(generateTauriConfigJson('2.1.0'));
  assert.equal(tauriConf.productName, 'Kexo');
  assert.equal(tauriConf.identifier, 'club.trgvc.kexo');
  assert.equal(tauriConf.version, '2.1.0');

  const winScript = generateNativeBuildScript('windows');
  assert.ok(winScript.filename.endsWith('.ps1'));
  assert.ok(winScript.content.includes('Kexo'));

  const macScript = generateNativeBuildScript('macos');
  assert.ok(macScript.filename.endsWith('.sh'));
  assert.ok(macScript.content.includes('universal-apple-darwin'));

  const linuxScript = generateNativeBuildScript('linux');
  assert.ok(linuxScript.filename.endsWith('.sh'));
  assert.ok(linuxScript.content.includes('pipewire'));
});
