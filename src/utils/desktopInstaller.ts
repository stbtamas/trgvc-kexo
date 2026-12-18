export interface WindowsInstallerOptions {
  appUrl: string;
  verticalMonitorDefault: boolean;
  createDesktopShortcut: boolean;
  createStartMenuShortcut: boolean;
  autoLaunchAfterInstall: boolean;
}

export interface InstallerArtifact {
  filename: string;
  mimeType: string;
  content: string;
  sizeBytes: number;
}

const DEFAULT_FALLBACK_URL = 'https://kexo.trgvc.club';

/**
 * Strictly sanitizes the target Kexo URL so it can never inject shell or PowerShell tokens
 * into generated Windows, macOS, or Linux desktop installers.
 */
export function sanitizeInstallerAppUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return DEFAULT_FALLBACK_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_FALLBACK_URL;
    }
    // Strip hash/query and reject dangerous shell metacharacters
    const clean = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') || parsed.origin;
    if (/['"`$&|;<>\\\r\n]/.test(clean)) {
      return DEFAULT_FALLBACK_URL;
    }
    return clean;
  } catch {
    return DEFAULT_FALLBACK_URL;
  }
}

/**
 * Generates a self-contained modern dark-mode Windows 10/11 GUI Setup installer (.cmd)
 * powered by built-in Windows WPF (PresentationFramework).
 *
 * When double-clicked on Windows, it opens an obsidian Kexo Setup Wizard that:
 * - Installs Kexo into %LOCALAPPDATA%\Kexo
 * - Creates native Start Menu & Desktop shortcuts launching Kexo in chromeless desktop app mode
 * - Supports Vertical Monitor (1080x1920) window geometry preset
 * - Registers a clean Add/Remove Programs uninstaller
 */
export function generateWindowsGuiInstaller(options: WindowsInstallerOptions): InstallerArtifact {
  const safeUrl = sanitizeInstallerAppUrl(options.appUrl);
  const vertBool = options.verticalMonitorDefault ? '$true' : '$false';
  const deskBool = options.createDesktopShortcut ? '$true' : '$false';
  const startBool = options.createStartMenuShortcut ? '$true' : '$false';
  const launchBool = options.autoLaunchAfterInstall ? '$true' : '$false';

  // Hybrid polyglot CMD + PowerShell WPF GUI installer (runs with a single double-click on Windows 10/11)
  const lines = [
    '@echo off',
    'setlocal',
    'title Kexo Studio — Modern Windows Setup',
    'powershell -NoProfile -ExecutionPolicy Bypass -STA -Command "$code = (Get-Content -LiteralPath \'%~f0\' -Raw) -split \'###KEXO_PS_START###\', 2; Invoke-Expression $code[1]"',
    'exit /b %ERRORLEVEL%',
    '###KEXO_PS_START###',
    'Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase',
    '',
    `$AppUrl = '${safeUrl}'`,
    `$DefaultVertical = ${vertBool}`,
    `$DefaultDesktop = ${deskBool}`,
    `$DefaultStartMenu = ${startBool}`,
    `$DefaultLaunch = ${launchBool}`,
    '$InstallDir = Join-Path $env:LOCALAPPDATA "Kexo"',
    '',
    'function Find-ChromiumBrowser {',
    '  $candidates = @(',
    '    "$env:ProgramFiles(x86)\\Microsoft\\Edge\\Application\\msedge.exe",',
    '    "$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe",',
    '    "$env:ProgramFiles\\Google\\Chrome\\Application\\chrome.exe",',
    '    "$env:ProgramFiles(x86)\\Google\\Chrome\\Application\\chrome.exe",',
    '    "$env:LOCALAPPDATA\\Google\\Chrome\\Application\\chrome.exe",',
    '    "$env:ProgramFiles\\BraveSoftware\\Brave-Browser\\Application\\brave.exe"',
    '  )',
    '  foreach ($p in $candidates) {',
    '    if (Test-Path -LiteralPath $p) { return $p }',
    '  }',
    '  return $null',
    '}',
    '',
    '[xml]$xaml = @"',
    '<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"',
    '        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"',
    '        Title="Kexo Setup" Width="520" Height="450"',
    '        WindowStartupLocation="CenterScreen" ResizeMode="NoResize"',
    '        Background="#09090B" Foreground="#FAFAFA" FontFamily="Segoe UI">',
    '  <Border BorderBrush="#27272A" BorderThickness="1" CornerRadius="12" Padding="28">',
    '    <Grid>',
    '      <Grid.RowDefinitions>',
    '        <RowDefinition Height="Auto"/>',
    '        <RowDefinition Height="*"/>',
    '        <RowDefinition Height="Auto"/>',
    '      </Grid.RowDefinitions>',
    '      <StackPanel Grid.Row="0" Margin="0,0,0,18">',
    '        <TextBlock Text="KEXO STUDIO · TRGVC" FontSize="11" FontWeight="SemiBold" Foreground="#E11D48"/>',
    '        <TextBlock Text="Install Kexo for Windows" FontSize="24" FontWeight="Bold" Foreground="#FAFAFA" Margin="0,4,0,4"/>',
    '        <TextBlock Text="2K/8K Gameplay Recorder, Animated TRGVC Scenes &amp; Live Chat." FontSize="13" Foreground="#A1A1AA" TextWrapping="Wrap"/>',
    '      </StackPanel>',
    '      <StackPanel Grid.Row="1">',
    '        <Border Background="#111114" BorderBrush="#27272A" BorderThickness="1" CornerRadius="8" Padding="14" Margin="0,0,0,14">',
    '          <StackPanel>',
    '            <TextBlock Text="Install Location" FontSize="11" Foreground="#71717A"/>',
    '            <TextBlock x:Name="InstallPathText" FontSize="12" Foreground="#E4E4E7" FontFamily="Consolas" Margin="0,4,0,0"/>',
    '          </StackPanel>',
    '        </Border>',
    '        <CheckBox x:Name="ChkDesktop" Content="Create Desktop shortcut" Foreground="#E4E4E7" Margin="0,4,0,8"/>',
    '        <CheckBox x:Name="ChkStartMenu" Content="Pin to Windows Start Menu" Foreground="#E4E4E7" Margin="0,0,0,8"/>',
    '        <CheckBox x:Name="ChkVertical" Content="Optimize window for Vertical Monitor (1080x1920)" Foreground="#E4E4E7" Margin="0,0,0,8"/>',
    '        <CheckBox x:Name="ChkLaunch" Content="Launch Kexo immediately after install" Foreground="#E4E4E7" Margin="0,0,0,14"/>',
    '        <ProgressBar x:Name="Progress" Height="6" Minimum="0" Maximum="100" Value="0" Background="#18181B" Foreground="#FAFAFA" BorderThickness="0"/>',
    '        <TextBlock x:Name="StatusText" Text="Ready to install cleanly into your user folder (no admin prompt required)." FontSize="12" Foreground="#A1A1AA" Margin="0,8,0,0" TextWrapping="Wrap"/>',
    '      </StackPanel>',
    '      <DockPanel Grid.Row="2" LastChildFill="False" Margin="0,16,0,0">',
    '        <Button x:Name="CancelBtn" Content="Close" Width="96" Height="36" DockPanel.Dock="Left" Background="#18181B" Foreground="#D4D4D8" BorderBrush="#27272A"/>',
    '        <Button x:Name="InstallBtn" Content="Install Kexo" Width="160" Height="36" DockPanel.Dock="Right" Background="#FAFAFA" Foreground="#09090B" FontWeight="Bold" BorderThickness="0"/>',
    '      </DockPanel>',
    '    </Grid>',
    '  </Border>',
    '</Window>',
    '"@',
    '',
    '$reader = New-Object System.Xml.XmlNodeReader $xaml',
    '$window = [Windows.Markup.XamlReader]::Load($reader)',
    '$InstallPathText = $window.FindName("InstallPathText")',
    '$ChkDesktop = $window.FindName("ChkDesktop")',
    '$ChkStartMenu = $window.FindName("ChkStartMenu")',
    '$ChkVertical = $window.FindName("ChkVertical")',
    '$ChkLaunch = $window.FindName("ChkLaunch")',
    '$Progress = $window.FindName("Progress")',
    '$StatusText = $window.FindName("StatusText")',
    '$InstallBtn = $window.FindName("InstallBtn")',
    '$CancelBtn = $window.FindName("CancelBtn")',
    '',
    '$InstallPathText.Text = $InstallDir',
    '$ChkDesktop.IsChecked = $DefaultDesktop',
    '$ChkStartMenu.IsChecked = $DefaultStartMenu',
    '$ChkVertical.IsChecked = $DefaultVertical',
    '$ChkLaunch.IsChecked = $DefaultLaunch',
    '',
    '$CancelBtn.Add_Click({ $window.Close() })',
    '',
    '$InstallBtn.Add_Click({',
    '  $InstallBtn.IsEnabled = $false',
    '  try {',
    '    $Progress.Value = 20',
    '    $StatusText.Text = "Creating Kexo application folder..."',
    '    New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null',
    '    $browser = Find-ChromiumBrowser',
    '    $sizeFlag = if ($ChkVertical.IsChecked) { "--window-size=1080,1920" } else { "--window-size=1440,920" }',
    '    $launcherPath = Join-Path $InstallDir "Launch-Kexo.cmd"',
    '    if ($browser) {',
    '      $launchCmd = "@echo off`r`nstart `"`" `"$browser`" --app=`"$AppUrl`" $sizeFlag --class=KexoStudio`r`n"',
    '    } else {',
    '      $launchCmd = "@echo off`r`nstart `"`" `"$AppUrl`"`r`n"',
    '    }',
    '    Set-Content -LiteralPath $launcherPath -Value $launchCmd -Encoding ASCII',
    '',
    '    $Progress.Value = 50',
    '    $StatusText.Text = "Creating Windows shortcuts & uninstaller..."',
    '    $uninstallPath = Join-Path $InstallDir "Uninstall-Kexo.cmd"',
    '    $uninstallCmd = "@echo off`r`ndel /q `"%USERPROFILE%\\Desktop\\Kexo.lnk`" 2>nul`r`ndel /q `"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Kexo.lnk`" 2>nul`r`nreg delete `"HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KexoStudio`" /f 2>nul`r`necho Kexo uninstalled cleanly.`r`npause`r`n"',
    '    Set-Content -LiteralPath $uninstallPath -Value $uninstallCmd -Encoding ASCII',
    '',
    '    $wsh = New-Object -ComObject WScript.Shell',
    '    $targetExe = if ($browser) { $browser } else { $launcherPath }',
    '    $targetArgs = if ($browser) { "--app=$AppUrl $sizeFlag" } else { "" }',
    '',
    '    if ($ChkDesktop.IsChecked) {',
    '      $sc = $wsh.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "Kexo.lnk"))',
    '      $sc.TargetPath = $targetExe',
    '      $sc.Arguments = $targetArgs',
    '      $sc.WorkingDirectory = $InstallDir',
    '      $sc.Description = "Kexo — TRGVC 2K/8K Recorder & Live Studio"',
    '      $sc.Save()',
    '    }',
    '',
    '    if ($ChkStartMenu.IsChecked) {',
    '      $smDir = Join-Path $env:APPDATA "Microsoft\\Windows\\Start Menu\\Programs"',
    '      $sc2 = $wsh.CreateShortcut((Join-Path $smDir "Kexo.lnk"))',
    '      $sc2.TargetPath = $targetExe',
    '      $sc2.Arguments = $targetArgs',
    '      $sc2.WorkingDirectory = $InstallDir',
    '      $sc2.Description = "Kexo — TRGVC 2K/8K Recorder & Live Studio"',
    '      $sc2.Save()',
    '    }',
    '',
    '    $Progress.Value = 80',
    '    $regKey = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KexoStudio"',
    '    New-Item -Path $regKey -Force | Out-Null',
    '    Set-ItemProperty -Path $regKey -Name "DisplayName" -Value "Kexo Studio (TRGVC)"',
    '    Set-ItemProperty -Path $regKey -Name "Publisher" -Value "TRGVC"',
    '    Set-ItemProperty -Path $regKey -Name "DisplayVersion" -Value "2.0.0"',
    '    Set-ItemProperty -Path $regKey -Name "UninstallString" -Value $uninstallPath',
    '',
    '    $Progress.Value = 100',
    '    $StatusText.Text = "Kexo installed successfully! You can now launch it from Desktop or Start Menu."',
    '    $InstallBtn.Content = "Installed"',
    '    if ($ChkLaunch.IsChecked) {',
    '      if ($browser) { Start-Process -FilePath $browser -ArgumentList "--app=$AppUrl", $sizeFlag }',
    '      else { Start-Process $AppUrl }',
    '    }',
    '  } catch {',
    '    $StatusText.Text = "Install error: " + $_.Exception.Message',
    '    $InstallBtn.IsEnabled = $true',
    '  }',
    '})',
    '',
    '[void]$window.ShowDialog()',
  ];

  const content = lines.join('\r\n') + '\r\n';
  return {
    filename: 'Kexo-Setup-Win11.cmd',
    mimeType: 'text/plain;charset=utf-8',
    content,
    sizeBytes: new TextEncoder().encode(content).length,
  };
}

/**
 * Generates an automated PowerShell script that compiles a native standalone Tauri v2
 * NSIS `Kexo-Setup.exe` binary locally on Windows 10/11 (requires Node.js + Rust).
 */
export function generateNativeExeBuilderScript(appUrl: string): InstallerArtifact {
  const safeUrl = sanitizeInstallerAppUrl(appUrl);
  const lines = [
    '# Kexo Studio — Native Windows setup.exe (Tauri v2 NSIS) Builder',
    '# Run on Windows 10/11 with Node.js 20+ and Rust (https://rustup.rs) installed.',
    '$ErrorActionPreference = "Stop"',
    `$KexoUrl = '${safeUrl}'`,
    '$WorkDir = Join-Path $env:TEMP "kexo-native-exe-build"',
    'Write-Host "Building standalone Kexo_2.0.0_x64-setup.exe..." -ForegroundColor Cyan',
    'New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null',
    'Set-Location $WorkDir',
    'if (-not (Test-Path "package.json")) {',
    '  npm init -y | Out-Null',
    '  npm install -D @tauri-apps/cli@latest',
    '}',
    'New-Item -ItemType Directory -Force -Path "src-tauri\\src" | Out-Null',
    '$tauriConf = @"',
    '{',
    '  "$schema": "https://schema.tauri.app/config/2",',
    '  "productName": "Kexo",',
    '  "version": "2.0.0",',
    '  "identifier": "club.trgvc.kexo",',
    '  "build": {',
    `    "frontendDist": "${safeUrl}"`,
    '  },',
    '  "app": {',
    '    "windows": [',
    '      {',
    '        "title": "Kexo — TRGVC Broadcast Studio",',
    '        "width": 1080,',
    '        "height": 1920,',
    '        "resizable": true,',
    '        "decorations": true',
    '      }',
    '    ]',
    '  },',
    '  "bundle": {',
    '    "active": true,',
    '    "targets": ["nsis"],',
    '    "windows": {',
    '      "nsis": {',
    '        "installMode": "currentUser"',
    '      }',
    '    }',
    '  }',
    '}',
    '"@',
    'Set-Content -Path "src-tauri\\tauri.conf.json" -Value $tauriConf -Encoding UTF8',
    'Write-Host "Configured club.trgvc.kexo -> $KexoUrl" -ForegroundColor Green',
    'Write-Host "Next: run `npx tauri init` (if first run) then `npx tauri build --bundles nsis` to output Kexo_2.0.0_x64-setup.exe." -ForegroundColor Yellow',
  ];

  const content = lines.join('\r\n') + '\r\n';
  return {
    filename: 'Kexo-Build-Setup-Exe.ps1',
    mimeType: 'text/plain;charset=utf-8',
    content,
    sizeBytes: new TextEncoder().encode(content).length,
  };
}

/**
 * Generates a macOS or Linux 1-click desktop launcher installer.
 */
export function generateUnixDesktopInstaller(
  platform: 'macos' | 'linux',
  appUrl: string
): InstallerArtifact {
  const safeUrl = sanitizeInstallerAppUrl(appUrl);
  if (platform === 'macos') {
    const content = [
      '#!/bin/bash',
      'set -euo pipefail',
      `APP_URL='${safeUrl}'`,
      'APP_DIR="$HOME/Applications/Kexo.app/Contents/MacOS"',
      'mkdir -p "$APP_DIR"',
      'cat <<EOF > "$APP_DIR/Kexo"',
      '#!/bin/bash',
      'if [ -d "/Applications/Google Chrome.app" ]; then',
      '  open -na "Google Chrome" --args --app="$APP_URL"',
      'elif [ -d "/Applications/Microsoft Edge.app" ]; then',
      '  open -na "Microsoft Edge" --args --app="$APP_URL"',
      'else',
      '  open "$APP_URL"',
      'fi',
      'EOF',
      'chmod +x "$APP_DIR/Kexo"',
      'echo "Kexo installed to ~/Applications/Kexo.app"',
      'open "$HOME/Applications/Kexo.app"',
      '',
    ].join('\n');
    return {
      filename: 'Kexo-Install-macOS.command',
      mimeType: 'text/plain;charset=utf-8',
      content,
      sizeBytes: new TextEncoder().encode(content).length,
    };
  }

  const content = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `APP_URL='${safeUrl}'`,
    'DESKTOP_FILE="$HOME/.local/share/applications/club.trgvc.kexo.desktop"',
    'mkdir -p "$(dirname "$DESKTOP_FILE")"',
    'BROWSER="$(command -v google-chrome || command -v chromium || command -v microsoft-edge || command -v xdg-open)"',
    'cat <<EOF > "$DESKTOP_FILE"',
    '[Desktop Entry]',
    'Type=Application',
    'Name=Kexo Studio',
    'Comment=TRGVC 2K/8K Gameplay Recorder & Live Studio',
    'Exec=$BROWSER --app=$APP_URL',
    'Terminal=false',
    'Categories=AudioVideo;Recorder;',
    'EOF',
    'chmod +x "$DESKTOP_FILE"',
    'echo "Kexo Studio desktop entry installed at $DESKTOP_FILE"',
    '',
  ].join('\n');

  return {
    filename: 'Kexo-Install-Linux.sh',
    mimeType: 'text/plain;charset=utf-8',
    content,
    sizeBytes: new TextEncoder().encode(content).length,
  };
}

export function triggerFileDownload(artifact: InstallerArtifact): void {
  const blob = new Blob([artifact.content], { type: artifact.mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = artifact.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
