'use strict';

/**
 * Bundles a verified static FFmpeg binary into `desktop/ffmpeg/` at build/CI time
 * so `Kexo-Studio-Setup-*.exe`, `Kexo-Studio-Portable-*.exe`, macOS `.dmg`, and
 * Linux `.AppImage` / `.deb` ship with Native DXGI (`ddagrab`) + NVENC / AMF / QSV
 * out-of-the-box — matching OBS Studio with ZERO manual FFmpeg installation!
 */

const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const targetArg = (process.argv[2] || process.platform).toLowerCase();
const isWin = targetArg.startsWith('win');
const isMac = targetArg.startsWith('mac') || targetArg === 'darwin';
const binName = isWin ? 'ffmpeg.exe' : 'ffmpeg';

const outDir = path.resolve(__dirname, '..', 'ffmpeg');
const outBin = path.join(outDir, binName);

if (fs.existsSync(outBin) && fs.statSync(outBin).size > 5 * 1024 * 1024) {
  console.log(`[stage-ffmpeg] Existing bundled ${binName} found (${(fs.statSync(outBin).size / (1024 * 1024)).toFixed(1)} MB) — skipping download.`);
  process.exit(0);
}

const downloadUrl = isWin
  ? 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
  : isMac
    ? 'https://evermeet.cx/ffmpeg/getrelease/zip'
    : 'https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz';

const ALLOWED_HOSTS = new Set([
  'www.gyan.dev',
  'gyan.dev',
  'evermeet.cx',
  'johnvansickle.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

function downloadToFile(urlStr, destPath, redirectsLeft = 8) {
  return new Promise((resolve, reject) => {
    if (redirectsLeft <= 0) {
      reject(new Error('Too many redirects downloading FFmpeg'));
      return;
    }
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
      reject(new Error(`Blocked non-allowlisted FFmpeg host: ${parsed.hostname}`));
      return;
    }
    const req = https.get(
      urlStr,
      { headers: { 'User-Agent': 'KexoStudioBuild/2.19.0' }, timeout: 90000 },
      (res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          const next = new URL(res.headers.location, urlStr).toString();
          downloadToFile(next, destPath, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (code !== 200) {
          res.resume();
          reject(new Error(`HTTP ${code} from ${urlStr}`));
          return;
        }
        const out = fs.createWriteStream(destPath);
        res.pipe(out);
        out.on('finish', () => out.close(() => resolve()));
        out.on('error', reject);
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('FFmpeg download timeout')));
  });
}

function findBinaryRecursive(dir, target, depth = 5) {
  if (depth < 0 || !fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === target.toLowerCase()) {
      return full;
    }
    if (entry.isDirectory()) {
      const found = findBinaryRecursive(full, target, depth - 1);
      if (found) return found;
    }
  }
  return null;
}

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kexo-stage-ffmpeg-'));
  try {
    fs.mkdirSync(outDir, { recursive: true });
    const ext = isWin || isMac ? '.zip' : '.tar.xz';
    const archivePath = path.join(tmpDir, `ffmpeg${ext}`);
    const extractDir = path.join(tmpDir, 'extracted');
    fs.mkdirSync(extractDir, { recursive: true });

    console.log(`[stage-ffmpeg] Downloading ${downloadUrl} ...`);
    await downloadToFile(downloadUrl, archivePath);

    console.log('[stage-ffmpeg] Extracting FFmpeg archive...');
    try {
      execFileSync('tar', ['-xf', archivePath, '-C', extractDir], { stdio: 'inherit' });
    } catch (tarErr) {
      if (isWin) {
        execFileSync(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
          ],
          { stdio: 'inherit' }
        );
      } else {
        throw tarErr;
      }
    }

    const found = findBinaryRecursive(extractDir, binName, 5);
    if (!found) {
      throw new Error(`Could not find ${binName} inside extracted archive.`);
    }

    fs.copyFileSync(found, outBin);
    if (!isWin) {
      fs.chmodSync(outBin, 0o755);
    }
    const mb = (fs.statSync(outBin).size / (1024 * 1024)).toFixed(1);
    console.log(`[stage-ffmpeg] Staged ${outBin} (${mb} MB) for electron-builder extraResources.`);
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
})().catch((err) => {
  console.error('[stage-ffmpeg] Failed to stage FFmpeg:', err);
  process.exit(1);
});
