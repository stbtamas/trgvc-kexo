'use strict';

const fs = require('node:fs');
const path = require('node:path');

const desktopDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(desktopDir, 'package.json'), 'utf8'));
const existingPath = path.join(desktopDir, 'release-config.json');

let fallbackRepo = '';
try {
  const existing = JSON.parse(fs.readFileSync(existingPath, 'utf8'));
  if (typeof existing.githubRepo === 'string') {
    fallbackRepo = existing.githubRepo.trim();
  }
} catch {
  // ignore missing/corrupt template
}

const payload = {
  githubRepo: (process.env.GITHUB_REPOSITORY || fallbackRepo).trim(),
  version: String(pkg.version || '2.8.0'),
  builtAt: new Date().toISOString(),
};

fs.writeFileSync(existingPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
console.log(`[kexo] Wrote desktop/release-config.json -> ${payload.githubRepo || '(unset)'} v${payload.version}`);
