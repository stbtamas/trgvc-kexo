import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateDiskSpaceHealth,
  formatRecoveredOpfsName,
  generateGitHubReleaseWorkflowYaml,
  sanitizeGitHubRepoSlug,
} from './marathonSafety';

const GB = 1024 * 1024 * 1024;

test('evaluateDiskSpaceHealth classifies healthy, warning, and critical auto-pause states', () => {
  const ok = evaluateDiskSpaceHealth({
    availableBytes: 120 * GB,
    recordedBytes: 10 * GB,
    warningThresholdGb: 15,
    autoPauseOnLowDisk: true,
  });
  assert.equal(ok.severity, 'healthy');
  assert.equal(ok.shouldAutoPause, false);

  const warn = evaluateDiskSpaceHealth({
    availableBytes: 20 * GB,
    recordedBytes: 10 * GB,
    warningThresholdGb: 15,
    autoPauseOnLowDisk: true,
  });
  assert.equal(warn.severity, 'warning');
  assert.equal(warn.shouldAutoPause, false);

  const crit = evaluateDiskSpaceHealth({
    availableBytes: 12 * GB,
    recordedBytes: 10.8 * GB,
    warningThresholdGb: 15,
    autoPauseOnLowDisk: true,
  });
  assert.equal(crit.severity, 'critical');
  assert.equal(crit.shouldAutoPause, true);
});

test('sanitizeGitHubRepoSlug normalizes clean repos and rejects invalid or traversal inputs', () => {
  assert.equal(sanitizeGitHubRepoSlug('https://github.com/trgvc/kexo-studio.git'), 'trgvc/kexo-studio');
  assert.equal(sanitizeGitHubRepoSlug('trgvc/kexo-studio'), 'trgvc/kexo-studio');
  assert.equal(sanitizeGitHubRepoSlug('../etc/passwd'), null);
  assert.equal(sanitizeGitHubRepoSlug('https://evil.test/a/b'), null);
});

test('formatRecoveredOpfsName and generateGitHubReleaseWorkflowYaml emit clean outputs', () => {
  assert.equal(
    formatRecoveredOpfsName('kexo_live_mx81z_Valorant_2026-12-19.webm'),
    'Valorant 2026-12-19.webm'
  );
  const yaml = generateGitHubReleaseWorkflowYaml('trgvc/kexo-studio');
  assert.ok(yaml.includes('stage-ffmpeg.cjs'));
  assert.ok(yaml.includes('stage-ffmpeg.cjs darwin'));
  assert.ok(yaml.includes('package:win'));
  assert.ok(yaml.includes('package:mac:dir'));
  assert.ok(yaml.includes('build-mac-dmg.cjs'));
  assert.ok(yaml.includes('windows-latest'));
  assert.ok(yaml.includes('macos-15'));
  assert.ok(yaml.includes('trgvc/kexo-studio'));
});
