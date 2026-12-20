import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../data/defaultStudio';
import {
  applyRecordingPreset,
  buildCustomPresetFromInput,
  COMMUNITY_PRESETS,
  createCustomPreset,
  DEFAULT_MACROS,
  detectHostPlatform,
  evaluateMacros,
  generateNativeBuildScript,
  generateTauriConfigJson,
  getPresetsForResolution,
  NATIVE_PLATFORM_SPECS,
  PRESET_RESOLUTION_GROUPS,
  RESOLUTION_PRESET_MATRIX,
} from './presetsAndDesktop';

test('every resolution group provides Performance, Balanced, and Best Quality tiers with strictly increasing bitrates', () => {
  assert.equal(PRESET_RESOLUTION_GROUPS.length, 8);
  assert.equal(RESOLUTION_PRESET_MATRIX.length, 24);
  assert.equal(COMMUNITY_PRESETS.length, 24);

  for (const group of PRESET_RESOLUTION_GROUPS) {
    const tiers = getPresetsForResolution(group.id);
    assert.equal(tiers.length, 3, `Expected 3 tiers for ${group.id}`);
    const [perf, bal, best] = tiers;
    assert.equal(perf.qualityTier, 'performance');
    assert.equal(bal.qualityTier, 'balanced');
    assert.equal(best.qualityTier, 'best-quality');
    assert.equal(perf.settings.resolution, group.id);
    assert.equal(bal.settings.resolution, group.id);
    assert.equal(best.settings.resolution, group.id);
    assert.ok(
      (perf.settings.videoBitrateKbps ?? 0) < (bal.settings.videoBitrateKbps ?? 0),
      `Balanced bitrate should exceed Performance for ${group.id}`
    );
    assert.ok(
      (bal.settings.videoBitrateKbps ?? 0) < (best.settings.videoBitrateKbps ?? 0),
      `Best Quality bitrate should exceed Balanced for ${group.id}`
    );

    const applied = applyRecordingPreset(DEFAULT_SETTINGS, best);
    assert.equal(applied.activePresetId, best.id);
    assert.equal(applied.resolution, group.id);
    assert.equal(applied.downscaleFilter, 'lanczos');
  }
});

test('buildCustomPresetFromInput clamps dimensions to even pixels and honors custom FPS/bitrate', () => {
  const custom = buildCustomPresetFromInput({
    name: '  Ultrawide Boss Run  ',
    resolution: 'custom',
    customWidth: 3441,
    customHeight: 1440,
    fps: 144,
    videoBitrateKbps: 48000,
    format: 'av1-webm',
    storagePreset: 'archive-quality',
    rateControl: 'CQP',
    cqLevel: 15,
    downscaleFilter: 'lanczos',
    hardwareEncoder: 'nvenc',
  });
  assert.equal(custom.name, 'Ultrawide Boss Run');
  assert.equal(custom.isCustom, true);
  assert.equal(custom.qualityTier, 'custom');
  assert.equal(custom.settings.resolution, 'custom');
  assert.equal(custom.settings.customWidth, 3440);
  assert.equal(custom.settings.customHeight, 1440);
  assert.equal(custom.settings.fps, 144);
  assert.equal(custom.settings.videoBitrateKbps, 48000);
  assert.equal(custom.settings.hardwareEncoder, 'nvenc');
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
  assert.ok(custom.tagline.includes('7680×4320'));
});

test('evaluateMacros returns only enabled macros matching trigger', () => {
  const recordMacros = evaluateMacros(DEFAULT_MACROS, 'on-record-start');
  assert.equal(recordMacros.length, 1);
  assert.equal(recordMacros[0].action, 'switch-scene');

  const micMacros = evaluateMacros(DEFAULT_MACROS, 'on-mic-mute');
  assert.equal(micMacros.length, 0);
});

test('detectHostPlatform and native desktop packager support Windows, macOS, and Linux', () => {
  assert.equal(detectHostPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows');
  assert.equal(detectHostPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)'), 'macos');
  assert.equal(detectHostPlatform('Mozilla/5.0 (X11; Linux x86_64)'), 'linux');
  assert.equal(NATIVE_PLATFORM_SPECS.length, 3);

  const tauriConf = JSON.parse(generateTauriConfigJson('2.6.0'));
  assert.equal(tauriConf.productName, 'Kexo');
  assert.equal(tauriConf.identifier, 'club.trgvc.kexo');
  assert.equal(tauriConf.version, '2.6.0');

  const winScript = generateNativeBuildScript('windows');
  assert.ok(winScript.filename.endsWith('.ps1'));
  assert.ok(winScript.content.includes('build:win'));

  const macScript = generateNativeBuildScript('macos');
  assert.ok(macScript.filename.endsWith('.sh'));
  assert.ok(macScript.content.includes('build:mac'));

  const linuxScript = generateNativeBuildScript('linux');
  assert.ok(linuxScript.filename.endsWith('.sh'));
  assert.ok(linuxScript.content.includes('build:linux'));
});
