'use strict';

/**
 * Bundles a verified static FFmpeg binary into `desktop/ffmpeg/` at build/CI time
 * so `Kexo-Studio-Setup-*.exe`, `Kexo-Studio-Portable-*.exe`, macOS `.dmg`, and
 * Linux `.AppImage` / `.deb` ship with Native DXGI (`ddagrab`) / VideoToolbox /
 * NVENC / AMF / QSV out-of-the-box — matching OBS Studio with ZERO manual FFmpeg install!
 *
 * On macOS (`darwin`), downloads both `darwin-arm64` and `darwin-x64` static builds
 * from `eugeneware/ffmpeg-static` on GitHub Releases (replacing the defunct HTTP 410
 * `evermeet.cx` endpoint) and fuses them with `/usr/bin/lipo -create` into a genuine
 * Universal (`arm64` + `x86_64`) Mach-O fat binary.
 */

const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { pipeline } = require('node:stream/promises');
const { execFileSync } = require('node:child_process');

const targetArg = (process.argv[2] || process.platform).toLowerCase();
const isWin = targetArg.startsWith('win');
const isMac = targetArg.startsWith('mac') || targetArg === 'darwin';
const binName = isWin ? 'ffmpeg.exe' : 'ffmpeg';

const outDir = process.env.KEXO_FFMPEG_OUT_DIR
  ? path.resolve(process.env.KEXO_FFMPEG_OUT_DIR)
  : path.resolve(__dirname, '..', 'ffmpeg');
const outBin = path.join(outDir, binName);

if (fs.existsSync(outBin) && fs.statSync(outBin).size > 5 * 1024 * 1024) {
  console.log(
    `[stage-ffmpeg] Existing bundled ${binName} found (${(
      fs.statSync(outBin).size /
      (1024 * 1024)
    ).toFixed(1)} MB) — skipping download.`
  );
  process.exit(0);
}

const MAC_FFMPEG_ARM64_GZ_URL =
  'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-darwin-arm64.gz';
const MAC_FFMPEG_X64_GZ_URL =
  'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-darwin-x64.gz';
const WIN_FFMPEG_PRIMARY_ZIP_URL =
  'https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip';
const WIN_FFMPEG_FALLBACK_ZIP_URL =
  'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip';
const LINUX_FFMPEG_TAR_URL =
  'https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz';

const ALLOWED_HOSTS = new Set([
  'www.gyan.dev',
  'gyan.dev',
  'johnvansickle.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function downloadToFileOnce(urlStr, destPath, redirectsLeft = 8) {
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
      {
        headers: {
          'User-Agent': 'KexoStudioBuild/2.22.0',
          Accept: 'application/octet-stream, */*',
        },
        timeout: 90000,
      },
      (res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          const next = new URL(res.headers.location, urlStr).toString();
          downloadToFileOnce(next, destPath, redirectsLeft - 1).then(resolve, reject);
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

async function downloadToFile(urlStr, destPath, maxAttempts = 3) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await downloadToFileOnce(urlStr, destPath);
      return;
    } catch (err) {
      lastErr = err;
      try {
        fs.rmSync(destPath, { force: true });
      } catch {
        // ignore partial cleanup failure
      }
      if (attempt < maxAttempts) {
        const backoffMs = attempt * 2000;
        console.warn(
          `[stage-ffmpeg] Download attempt ${attempt}/${maxAttempts} failed (${
            err instanceof Error ? err.message : String(err)
          }) — retrying in ${backoffMs}ms...`
        );
        await sleep(backoffMs);
      }
    }
  }
  throw lastErr || new Error(`Failed to download ${urlStr}`);
}

async function gunzipFile(srcGzPath, destBinPath) {
  await pipeline(
    fs.createReadStream(srcGzPath),
    zlib.createGunzip(),
    fs.createWriteStream(destBinPath)
  );
}

function assertValidMachOBinary(filePath, label) {
  const stat = fs.statSync(filePath);
  if (stat.size < 10 * 1024 * 1024) {
    throw new Error(`${label} binary is unexpectedly small (${stat.size} bytes)`);
  }
  const fd = fs.openSync(filePath, 'r');
  const header = Buffer.alloc(4);
  try {
    fs.readSync(fd, header, 0, 4, 0);
  } finally {
    fs.closeSync(fd);
  }
  const magic = header.readUInt32BE(0);
  // Mach-O 64-bit LE (0xcffaedfe), Mach-O 64-bit BE (0xfeedfacf), or Universal Fat (0xcafebabe / 0xbebafeca)
  const validMagics = new Set([0xcffaedfe, 0xfeedfacf, 0xcafebabe, 0xbebafeca]);
  if (!validMagics.has(magic)) {
    throw new Error(
      `${label} does not have a valid Mach-O magic header (got 0x${magic.toString(16)})`
    );
  }
}

async function stageMacUniversalFfmpeg(tmpDir) {
  const arm64Gz = path.join(tmpDir, 'ffmpeg-darwin-arm64.gz');
  const x64Gz = path.join(tmpDir, 'ffmpeg-darwin-x64.gz');
  const arm64Bin = path.join(tmpDir, 'ffmpeg-darwin-arm64');
  const x64Bin = path.join(tmpDir, 'ffmpeg-darwin-x64');

  try {
    console.log(`[stage-ffmpeg] Downloading macOS arm64 FFmpeg (${MAC_FFMPEG_ARM64_GZ_URL}) ...`);
    await downloadToFile(MAC_FFMPEG_ARM64_GZ_URL, arm64Gz);
    await gunzipFile(arm64Gz, arm64Bin);
    assertValidMachOBinary(arm64Bin, 'darwin-arm64 FFmpeg');
    fs.chmodSync(arm64Bin, 0o755);

    if (process.platform === 'darwin') {
      console.log(`[stage-ffmpeg] Downloading macOS x64 FFmpeg (${MAC_FFMPEG_X64_GZ_URL}) ...`);
      await downloadToFile(MAC_FFMPEG_X64_GZ_URL, x64Gz);
      await gunzipFile(x64Gz, x64Bin);
      assertValidMachOBinary(x64Bin, 'darwin-x64 FFmpeg');
      fs.chmodSync(x64Bin, 0o755);

      console.log('[stage-ffmpeg] Fusing arm64 + x86_64 into Universal Mach-O binary via lipo...');
      execFileSync('lipo', ['-create', '-output', outBin, arm64Bin, x64Bin], {
        stdio: 'inherit',
      });
      assertValidMachOBinary(outBin, 'darwin-universal FFmpeg');
      fs.chmodSync(outBin, 0o755);
      return;
    }

    // Cross-staging darwin from Linux/Windows where Apple's lipo tool is not present
    fs.copyFileSync(arm64Bin, outBin);
    fs.chmodSync(outBin, 0o755);
  } catch (downloadErr) {
    if (process.platform === 'darwin') {
      const systemCandidates = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'];
      for (const candidate of systemCandidates) {
        if (fs.existsSync(candidate)) {
          const realCandidate = fs.realpathSync(candidate);
          if (fs.statSync(realCandidate).size > 5 * 1024 * 1024) {
            console.warn(
              `[stage-ffmpeg] Primary download failed (${
                downloadErr instanceof Error ? downloadErr.message : String(downloadErr)
              }); falling back to system FFmpeg at ${realCandidate}`
            );
            fs.copyFileSync(realCandidate, outBin);
            fs.chmodSync(outBin, 0o755);
            return;
          }
        }
      }
    }
    throw downloadErr;
  }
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

    if (isMac) {
      await stageMacUniversalFfmpeg(tmpDir);
    } else {
      const downloadUrl = isWin ? WIN_FFMPEG_PRIMARY_ZIP_URL : LINUX_FFMPEG_TAR_URL;
      const ext = isWin ? '.zip' : '.tar.xz';
      const archivePath = path.join(tmpDir, `ffmpeg${ext}`);
      const extractDir = path.join(tmpDir, 'extracted');
      fs.mkdirSync(extractDir, { recursive: true });

      console.log(`[stage-ffmpeg] Downloading ${downloadUrl} ...`);
      try {
        await downloadToFile(downloadUrl, archivePath);
      } catch (primaryErr) {
        if (!isWin) throw primaryErr;
        console.warn(
          `[stage-ffmpeg] Primary Windows FFmpeg GPL build download failed (${
            primaryErr instanceof Error ? primaryErr.message : String(primaryErr)
          }); falling back to ${WIN_FFMPEG_FALLBACK_ZIP_URL} ...`
        );
        await downloadToFile(WIN_FFMPEG_FALLBACK_ZIP_URL, archivePath);
      }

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
