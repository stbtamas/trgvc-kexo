import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPaneWidth,
  CommandPaletteAction,
  DEFAULT_STUDIO_PANE_SIZES,
  filterCommandPaletteActions,
  PANE_LIMITS,
  resolveResponsiveStudioTier,
  sanitizeStudioPaneSizes,
} from './workspaceLayout';

test('resolveResponsiveStudioTier maps desktop, compact split-screen, and mobile widths cleanly', () => {
  assert.equal(resolveResponsiveStudioTier(1440), 'desktop');
  assert.equal(resolveResponsiveStudioTier(1080), 'desktop');
  assert.equal(resolveResponsiveStudioTier(960), 'compact');
  assert.equal(resolveResponsiveStudioTier(720), 'compact');
  assert.equal(resolveResponsiveStudioTier(680), 'mobile');
  assert.equal(resolveResponsiveStudioTier(390), 'mobile');
});

test('clampPaneWidth respects min/max bounds and protects center canvas width', () => {
  assert.equal(clampPaneWidth('left', 100, 1440, 312), PANE_LIMITS.leftMin);
  assert.equal(clampPaneWidth('left', 500, 1440, 312), PANE_LIMITS.leftMax);
  assert.equal(clampPaneWidth('left', 300, 1440, 312), 300);

  // On a tighter 1080px desktop window with 312px right pane, left pane cannot crush the 460px center canvas
  const constrained = clampPaneWidth('left', 380, 1080, 312);
  assert.ok(constrained <= 1080 - 312 - PANE_LIMITS.minCenterWidth - 40);
  assert.ok(constrained >= PANE_LIMITS.leftMin);
});

test('sanitizeStudioPaneSizes recovers safely from invalid or out-of-range storage values', () => {
  assert.deepEqual(sanitizeStudioPaneSizes(null), DEFAULT_STUDIO_PANE_SIZES);
  assert.deepEqual(
    sanitizeStudioPaneSizes({ leftWidth: 9999, rightWidth: -50, leftCollapsed: 1, rightCollapsed: 0 }),
    {
      leftWidth: PANE_LIMITS.leftMax,
      rightWidth: PANE_LIMITS.rightMin,
      leftCollapsed: true,
      rightCollapsed: false,
    }
  );
});

test('filterCommandPaletteActions ranks exact and prefix label matches first across menu groups', () => {
  const sample: CommandPaletteAction[] = [
    {
      id: 'settings-audio',
      label: 'Audio & Voice Settings',
      description: 'Configure mic DSP, voice chain and sample rate',
      group: 'Settings & App',
      keywords: ['mic', 'sound', 'dsp'],
    },
    {
      id: 'smart-presets',
      label: 'Smart Hardware Presets',
      description: '1-click GPU tuned presets for your PC',
      group: 'Record & Quality',
      keywords: ['nvenc', 'fps', 'quality'],
    },
    {
      id: 'auto-config',
      label: 'Auto-Config PC Wizard',
      description: 'Benchmark GPU, CPU and SSD automatically',
      group: 'Record & Quality',
      keywords: ['optimize', 'preset', 'wizard'],
    },
  ];

  assert.equal(filterCommandPaletteActions(sample, '').length, 3);
  const presetResults = filterCommandPaletteActions(sample, 'preset');
  assert.equal(presetResults[0].id, 'smart-presets');
  assert.equal(presetResults.length, 2);

  const micResults = filterCommandPaletteActions(sample, 'mic dsp');
  assert.equal(micResults.length, 1);
  assert.equal(micResults[0].id, 'settings-audio');
});
