'use strict';

/**
 * Post-packaging macOS Universal (.app -> ad-hoc codesign -> UDZO .dmg) builder.
 *
 * 1. Locates `Kexo Studio.app` inside `desktop/release/` (e.g. `mac-universal/Kexo Studio.app`).
 * 2. Ensures bundled `Contents/Resources/ffmpeg/ffmpeg` is executable (0755) and logs its Mach-O slices.
 * 3. Applies ad-hoc code signing (`codesign --force --deep --sign -`) so Apple Silicon (M1–M4)
 *    kernel `amfid` accepts the `@electron/universal` lipo-merged Mach-O slices without a paid
 *    Apple Developer certificate.
 * 4. Packages a compressed UDZO `.dmg` (`Kexo-Studio-<version>-macOS-universal.dmg`) with an
 *    `/Applications` drag-install symlink and Spotlight lock protection (`.metadata_never_index`
 *    + automatic `hdiutil` retry on transient `Resource busy`).
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

if (process.platform !== 'darwin') {
  console.error('[build-mac-dmg] This script must run on macOS (darwin).');
  process.exit(1);
}

const desktopDir = path.resolve(__dirname, '..');
const releaseDir = path.join(desktopDir, 'release');
const pkg = JSON.parse(fs.readFileSync(path.join(desktopDir, 'package.json'), 'utf8'));
const version = String(pkg.version || '2.22.0').trim();

function findAppBundle(rootDir, maxDepth = 3) {
  if (maxDepth < 0 || !fs.existsSync(rootDir)) return null;
  const preferred = path.join(rootDir, 'mac-universal', 'Kexo Studio.app');
  if (fs.existsSync(preferred)) return preferred;

  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'Kexo Studio.app') return full;
      const nested = findAppBundle(full, maxDepth - 1);
      if (nested) return nested;
    }
  }
  return null;
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

const appDir = process.argv[2] ? path.resolve(process.argv[2]) : findAppBundle(releaseDir, 3);
if (!appDir || !fs.existsSync(appDir)) {
  console.error(`[build-mac-dmg] Could not locate packaged "Kexo Studio.app" under ${releaseDir}`);
  process.exit(1);
}

console.log(`[build-mac-dmg] Found packaged app bundle: ${appDir}`);

const bundledFfmpeg = path.join(appDir, 'Contents', 'Resources', 'ffmpeg', 'ffmpeg');
if (fs.existsSync(bundledFfmpeg)) {
  fs.chmodSync(bundledFfmpeg, 0o755);
  try {
    const lipoInfo = execFileSync('lipo', ['-info', bundledFfmpeg], { encoding: 'utf8' }).trim();
    console.log(`[build-mac-dmg] Bundled FFmpeg architectures: ${lipoInfo}`);
  } catch {
    // non-fatal diagnostic
  }
  console.log('[build-mac-dmg] Ad-hoc signing bundled FFmpeg binary...');
  execFileSync('codesign', ['--force', '--sign', '-', bundledFfmpeg], { stdio: 'inherit' });
} else {
  console.warn(`[build-mac-dmg] Warning: ${bundledFfmpeg} not found inside app bundle.`);
}

console.log('[build-mac-dmg] Applying ad-hoc deep signature to Kexo Studio.app for Apple Silicon...');
execFileSync('codesign', ['--force', '--deep', '--sign', '-', appDir], { stdio: 'inherit' });
execFileSync('codesign', ['--verify', '--deep', '--strict', appDir], { stdio: 'inherit' });

const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kexo-dmg-stage-'));
const outDmg = path.join(releaseDir, `Kexo-Studio-${version}-macOS-universal.dmg`);

try {
  // Prevent macOS Spotlight worker (mdworker) from locking the staging directory during hdiutil create
  fs.writeFileSync(path.join(stageDir, '.metadata_never_index'), '');

  const stagedApp = path.join(stageDir, 'Kexo Studio.app');
  execFileSync('ditto', [appDir, stagedApp], { stdio: 'inherit' });
  fs.symlinkSync('/Applications', path.join(stageDir, 'Applications'));

  fs.rmSync(outDmg, { force: true });

  let created = false;
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      console.log(
        `[build-mac-dmg] Creating compressed UDZO DMG (attempt ${attempt}/3) -> ${outDmg}`
      );
      execFileSync(
        'hdiutil',
        [
          'create',
          '-volname',
          'Kexo Studio',
          '-srcfolder',
          stageDir,
          '-ov',
          '-format',
          'UDZO',
          outDmg,
        ],
        { stdio: 'inherit' }
      );
      created = true;
      break;
    } catch (err) {
      lastErr = err;
      fs.rmSync(outDmg, { force: true });
      if (attempt < 3) {
        console.warn(`[build-mac-dmg] hdiutil attempt ${attempt} failed — retrying in 3s...`);
        sleepSync(3000);
      }
    }
  }

  if (!created) {
    throw lastErr || new Error('hdiutil failed to create DMG');
  }

  if (!fs.existsSync(outDmg) || fs.statSync(outDmg).size < 25 * 1024 * 1024) {
    throw new Error(`Generated DMG is missing or unexpectedly small: ${outDmg}`);
  }

  const dmgMb = (fs.statSync(outDmg).size / (1024 * 1024)).toFixed(1);
  console.log(`[build-mac-dmg] Successfully built ${outDmg} (${dmgMb} MB)`);
} finally {
  try {
    fs.rmSync(stageDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup failures
  }
}
