import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildModernWpfSetupScript,
  buildWindowsCompanionScript,
  generateNativeExeBuilderScript,
  generateUnixDesktopInstaller,
  generateWindowsGuiInstaller,
  generateWindowsSetupExe,
  KEXO_APP_VERSION,
  KEXO_DIRECT_SETUP_FILENAME,
  KEXO_SETUP_EXE_FILENAME,
  sanitizeInstallerAppUrl,
} from './desktopInstaller';
import { computePeChecksum } from './winPeBuilder';

function readU16(buf: Uint8Array, off: number): number {
  return buf[off] | (buf[off + 1] << 8);
}

function readU32(buf: Uint8Array, off: number): number {
  return (
    (buf[off] |
      (buf[off + 1] << 8) |
      (buf[off + 2] << 16) |
      (buf[off + 3] << 24)) >>>
    0
  );
}

test('sanitizeInstallerAppUrl keeps clean http/https origins and blocks shell injection', () => {
  assert.equal(
    sanitizeInstallerAppUrl('https://kexo.trgvc.club/studio/?tab=1#top'),
    'https://kexo.trgvc.club/studio'
  );
  assert.equal(sanitizeInstallerAppUrl('javascript:alert(1)'), 'https://kexo.trgvc.club');
  assert.equal(
    sanitizeInstallerAppUrl('https://evil.test/$(calc.exe)'),
    'https://kexo.trgvc.club'
  );
  assert.equal(
    sanitizeInstallerAppUrl("https://evil.test/';calc;"),
    'https://kexo.trgvc.club'
  );
});

test('generateWindowsSetupExe emits a genuine 64-bit Windows GUI PE32+ executable with version and icon resources', () => {
  const iconPath = path.resolve(process.cwd(), 'public', 'pwa-192x192.png');
  const iconBytes = new Uint8Array(fs.readFileSync(iconPath));

  const artifact = generateWindowsSetupExe({
    appUrl: 'https://kexo.trgvc.club',
    verticalMonitorDefault: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    autoLaunchAfterInstall: true,
    iconPngBytes: iconBytes,
  });

  assert.equal(artifact.filename, KEXO_SETUP_EXE_FILENAME);
  assert.equal(artifact.filename, `KexoSetup-v${KEXO_APP_VERSION}.exe`);
  assert.equal(artifact.mimeType, 'application/vnd.microsoft.portable-executable');
  assert.equal(artifact.bytes.length, artifact.sizeBytes);
  assert.ok(artifact.sizeBytes > iconBytes.length + 8000);

  const pe = artifact.bytes;

  // 1. DOS Header ("MZ") & e_lfanew -> 0x80
  assert.equal(pe[0], 0x4d); // 'M'
  assert.equal(pe[1], 0x5a); // 'Z'
  const peOff = readU32(pe, 0x3c);
  assert.equal(peOff, 0x80);

  // 2. PE\0\0 Signature & COFF Header (AMD64, 4 sections)
  assert.equal(pe[peOff], 0x50); // 'P'
  assert.equal(pe[peOff + 1], 0x45); // 'E'
  assert.equal(pe[peOff + 2], 0x00);
  assert.equal(pe[peOff + 3], 0x00);
  const coffOff = peOff + 4;
  assert.equal(readU16(pe, coffOff + 0), 0x8664); // AMD64
  assert.equal(readU16(pe, coffOff + 2), 4); // .text, .rdata, .data, .rsrc
  assert.equal(readU16(pe, coffOff + 16), 0x00f0); // OptionalHeader size = 240

  // 3. PE32+ Optional Header: Magic 0x020B, Entry 0x1000, Subsystem 2 (WINDOWS_GUI)
  const optOff = coffOff + 20;
  assert.equal(readU16(pe, optOff + 0), 0x020b);
  assert.equal(readU32(pe, optOff + 16), 0x1000);
  assert.equal(readU32(pe, optOff + 32), 0x1000); // SectionAlignment
  assert.equal(readU32(pe, optOff + 36), 0x0200); // FileAlignment
  assert.equal(readU16(pe, optOff + 68), 2); // IMAGE_SUBSYSTEM_WINDOWS_GUI
  assert.equal(readU16(pe, optOff + 70), 0x8160); // ASLR + DEP

  // 4. Section headers check (.text, .rdata, .data, .rsrc)
  const secBase = optOff + 240;
  const decoder = new TextDecoder('ascii');
  const sectionNames = [0, 1, 2, 3].map((i) =>
    decoder.decode(pe.subarray(secBase + i * 40, secBase + i * 40 + 8)).replace(/\0+$/, '')
  );
  assert.deepEqual(sectionNames, ['.text', '.rdata', '.data', '.rsrc']);

  // Verify every section raw pointer & size is 0x200-aligned and within file bounds
  for (let i = 0; i < 4; i += 1) {
    const rawSize = readU32(pe, secBase + i * 40 + 16);
    const rawPtr = readU32(pe, secBase + i * 40 + 20);
    assert.equal(rawSize % 0x200, 0);
    assert.equal(rawPtr % 0x200, 0);
    assert.ok(rawPtr + rawSize <= pe.length);
  }

  // 5. Verify kernel32.dll imports & UTF-8 BOM PowerShell WPF payload inside .rdata
  const rdataPtr = readU32(pe, secBase + 1 * 40 + 20);
  const rdataSize = readU32(pe, secBase + 1 * 40 + 16);
  const rdataText = new TextDecoder('utf-8', { fatal: false }).decode(
    pe.subarray(rdataPtr, rdataPtr + rdataSize)
  );
  assert.ok(rdataText.includes('kernel32.dll'));
  assert.ok(rdataText.includes('GetTempPathA'));
  assert.ok(rdataText.includes('CreateFileA'));
  assert.ok(rdataText.includes('WriteFile'));
  assert.ok(rdataText.includes('CloseHandle'));
  assert.ok(rdataText.includes('CreateProcessA'));
  assert.ok(rdataText.includes('ExitProcess'));
  assert.ok(rdataText.includes(`KexoSetup_v${KEXO_APP_VERSION}.ps1`));
  assert.ok(rdataText.includes('PresentationFramework'));
  assert.ok(rdataText.includes('WindowStyle="None"'));
  assert.ok(rdataText.includes('https://kexo.trgvc.club'));

  // 6. Verify .rsrc contains RT_ICON (3), RT_GROUP_ICON (14), RT_VERSION (16), RT_MANIFEST (24) and VS_FIXEDFILEINFO
  const rsrcPtr = readU32(pe, secBase + 3 * 40 + 20);
  const rsrcSize = readU32(pe, secBase + 3 * 40 + 16);
  const rsrcBuf = pe.subarray(rsrcPtr, rsrcPtr + rsrcSize);
  assert.equal(readU16(rsrcBuf, 14), 4); // 4 resource types: 3, 14, 16, 24
  assert.equal(readU32(rsrcBuf, 16), 3); // RT_ICON
  assert.equal(readU32(rsrcBuf, 24), 14); // RT_GROUP_ICON
  assert.equal(readU32(rsrcBuf, 32), 16); // RT_VERSION
  assert.equal(readU32(rsrcBuf, 40), 24); // RT_MANIFEST

  // Check PNG signature (89 50 4E 47) & VS_FIXEDFILEINFO (BD 04 EF FE) exist inside .rsrc
  let foundPng = false;
  let foundVsFixed = false;
  for (let i = 0; i < rsrcBuf.length - 4; i += 1) {
    if (
      rsrcBuf[i] === 0x89 &&
      rsrcBuf[i + 1] === 0x50 &&
      rsrcBuf[i + 2] === 0x4e &&
      rsrcBuf[i + 3] === 0x47
    ) {
      foundPng = true;
    }
    if (
      rsrcBuf[i] === 0xbd &&
      rsrcBuf[i + 1] === 0x04 &&
      rsrcBuf[i + 2] === 0xef &&
      rsrcBuf[i + 3] === 0xfe
    ) {
      foundVsFixed = true;
    }
  }
  assert.ok(foundPng, 'Expected embedded Kexo PNG icon inside .rsrc');
  assert.ok(foundVsFixed, 'Expected VS_FIXEDFILEINFO signature inside .rsrc');

  // Check RT_MANIFEST contains asInvoker & Windows 10/11 supportedOS GUID
  const rsrcUtf8 = new TextDecoder('utf-8', { fatal: false }).decode(rsrcBuf);
  assert.ok(rsrcUtf8.includes('level="asInvoker"'));
  assert.ok(rsrcUtf8.includes('{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}'));
  assert.ok(rsrcUtf8.includes('PerMonitorV2'));

  // Check authentic Microsoft PE CheckSum in Optional Header (optOff + 64 = 0xD8)
  const storedChecksum = readU32(pe, optOff + 64);
  assert.ok(storedChecksum > 0);
  assert.equal(storedChecksum, computePeChecksum(pe, optOff + 64));

  // Check UTF-16LE ProductName & OriginalFilename inside .rsrc
  const utf16Text = Buffer.from(rsrcBuf).toString('utf16le');
  assert.ok(utf16Text.includes('Kexo Studio'));
  assert.ok(utf16Text.includes(KEXO_SETUP_EXE_FILENAME));
  assert.ok(utf16Text.includes('TRGVC'));

  // Check direct 1-file setup.exe filename override
  const directExe = generateWindowsSetupExe({
    appUrl: 'https://kexo.trgvc.club',
    verticalMonitorDefault: false,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    autoLaunchAfterInstall: true,
    iconPngBytes: iconBytes,
    outputFilename: KEXO_DIRECT_SETUP_FILENAME,
  });
  assert.equal(directExe.filename, 'setup.exe');
  assert.equal(directExe.bytes[0], 0x4d);
  assert.equal(directExe.bytes[1], 0x5a);
});

test('buildModernWpfSetupScript embeds self-cleanup, Kexo icon writer, Companion script, and sanitized URL', () => {
  const script = buildModernWpfSetupScript({
    appUrl: "https://evil.test/';calc;",
    verticalMonitorDefault: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    autoLaunchAfterInstall: false,
    version: '2.0.0',
  });
  assert.ok(script.includes("$AppUrl = 'https://kexo.trgvc.club'"));
  assert.ok(script.includes('Write-KexoIconFile'));
  assert.ok(script.includes('KexoCompanion.ps1'));
  assert.ok(script.includes('Launch-Kexo.vbs'));
  assert.ok(script.includes('--disable-infobars'));
  assert.ok(script.includes('Remove-Item -LiteralPath $PSCommandPath'));
  assert.ok(script.includes('$DefaultLaunch = $false'));
});

test('buildWindowsCompanionScript includes game auto-detection, global hotkeys, capture-excluded HUD, and sharing-bar hider', () => {
  const companion = buildWindowsCompanionScript('2.0.0');
  assert.ok(companion.includes('RegisterHotKey'));
  assert.ok(companion.includes('SetWindowDisplayAffinity'));
  assert.ok(companion.includes('0x11')); // WDA_EXCLUDEFROMCAPTURE
  assert.ok(companion.includes('is sharing your screen'));
  assert.ok(companion.includes('Access-Control-Allow-Private-Network'));
  assert.ok(companion.includes('http://127.0.0.1:4466/'));
  assert.ok(companion.includes('cyberpunk2077'));
  assert.ok(companion.includes('valorant-win64-shipping'));
});

test('generateWindowsGuiInstaller produces CRLF WPF GUI setup script with versioned filename', () => {
  const artifact = generateWindowsGuiInstaller({
    appUrl: 'https://kexo.trgvc.club',
    verticalMonitorDefault: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    autoLaunchAfterInstall: true,
  });

  assert.equal(artifact.filename, `KexoSetup-v${KEXO_APP_VERSION}.cmd`);
  assert.ok(artifact.content.includes('\r\n'));
  assert.ok(artifact.content.includes('PresentationFramework'));
  assert.ok(artifact.content.includes('$DefaultVertical = $true'));
  assert.ok(artifact.content.includes('--window-size=1080,1920'));
  assert.ok(artifact.content.includes('Uninstall-Kexo.cmd'));
  assert.ok(artifact.sizeBytes > 1000);
});

test('generateNativeExeBuilderScript outputs Tauri v2 NSIS setup.exe configuration', () => {
  const script = generateNativeExeBuilderScript('https://kexo.trgvc.club');
  assert.equal(script.filename, `Kexo-Build-Setup-v${KEXO_APP_VERSION}.ps1`);
  assert.ok(script.content.includes('"identifier": "club.trgvc.kexo"'));
  assert.ok(script.content.includes('"targets": ["nsis"]'));
});

test('generateUnixDesktopInstaller builds valid macOS and Linux scripts', () => {
  const mac = generateUnixDesktopInstaller('macos', 'https://kexo.trgvc.club');
  assert.equal(mac.filename, `KexoSetup-v${KEXO_APP_VERSION}-macOS.command`);
  assert.ok(mac.content.includes('Kexo.app'));

  const linux = generateUnixDesktopInstaller('linux', 'https://kexo.trgvc.club');
  assert.equal(linux.filename, `KexoSetup-v${KEXO_APP_VERSION}-Linux.sh`);
  assert.ok(linux.content.includes('club.trgvc.kexo.desktop'));
});
