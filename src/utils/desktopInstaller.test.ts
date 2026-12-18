import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateNativeExeBuilderScript,
  generateUnixDesktopInstaller,
  generateWindowsGuiInstaller,
  sanitizeInstallerAppUrl,
} from './desktopInstaller';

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

test('generateWindowsGuiInstaller produces CRLF WPF GUI setup script with chosen options', () => {
  const artifact = generateWindowsGuiInstaller({
    appUrl: 'https://kexo.trgvc.club',
    verticalMonitorDefault: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    autoLaunchAfterInstall: true,
  });

  assert.equal(artifact.filename, 'Kexo-Setup-Win11.cmd');
  assert.ok(artifact.content.includes('\r\n'));
  assert.ok(artifact.content.includes('PresentationFramework'));
  assert.ok(artifact.content.includes('$DefaultVertical = $true'));
  assert.ok(artifact.content.includes("--window-size=1080,1920"));
  assert.ok(artifact.content.includes('Uninstall-Kexo.cmd'));
  assert.ok(artifact.sizeBytes > 1000);
});

test('generateNativeExeBuilderScript outputs Tauri v2 NSIS setup.exe configuration', () => {
  const script = generateNativeExeBuilderScript('https://kexo.trgvc.club');
  assert.equal(script.filename, 'Kexo-Build-Setup-Exe.ps1');
  assert.ok(script.content.includes('"identifier": "club.trgvc.kexo"'));
  assert.ok(script.content.includes('"targets": ["nsis"]'));
});

test('generateUnixDesktopInstaller builds valid macOS and Linux scripts', () => {
  const mac = generateUnixDesktopInstaller('macos', 'https://kexo.trgvc.club');
  assert.equal(mac.filename, 'Kexo-Install-macOS.command');
  assert.ok(mac.content.includes('Kexo.app'));

  const linux = generateUnixDesktopInstaller('linux', 'https://kexo.trgvc.club');
  assert.equal(linux.filename, 'Kexo-Install-Linux.sh');
  assert.ok(linux.content.includes('club.trgvc.kexo.desktop'));
});
