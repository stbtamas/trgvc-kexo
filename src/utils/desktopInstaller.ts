import { buildWindowsSetupExe } from './winPeBuilder';

export const KEXO_APP_VERSION = '2.0.0';
export const KEXO_SETUP_EXE_FILENAME = `KexoSetup-v${KEXO_APP_VERSION}.exe`;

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

export interface BinaryInstallerArtifact {
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
  sizeBytes: number;
  version: string;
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
    const clean = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') || parsed.origin;
    if (/['"`$&|;<>\\\r\n]/.test(clean)) {
      return DEFAULT_FALLBACK_URL;
    }
    return clean;
  } catch {
    return DEFAULT_FALLBACK_URL;
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function formatBytesCompact(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Builds the modern, borderless dark-mode obsidian WPF Setup Wizard PowerShell payload
 * embedded inside `KexoSetup-v2.0.0.exe`.
 */
export function buildModernWpfSetupScript(
  options: WindowsInstallerOptions & {
    version?: string;
    iconPngBase64?: string;
    selfCleanupTempScript?: boolean;
  }
): string {
  const safeUrl = sanitizeInstallerAppUrl(options.appUrl);
  const version = (options.version || KEXO_APP_VERSION).replace(/[^0-9A-Za-z._-]/g, '') || KEXO_APP_VERSION;
  const vertBool = options.verticalMonitorDefault ? '$true' : '$false';
  const deskBool = options.createDesktopShortcut ? '$true' : '$false';
  const startBool = options.createStartMenuShortcut ? '$true' : '$false';
  const launchBool = options.autoLaunchAfterInstall ? '$true' : '$false';
  const iconB64 = (options.iconPngBase64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  const selfCleanup = options.selfCleanupTempScript !== false;

  const lines = [
    '# Kexo Studio Modern Windows Setup Wizard',
    `# Version: v${version} | Publisher: TRGVC`,
    'Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase',
    '',
    `$AppVersion = '${version}'`,
    `$AppUrl = '${safeUrl}'`,
    `$DefaultVertical = ${vertBool}`,
    `$DefaultDesktop = ${deskBool}`,
    `$DefaultStartMenu = ${startBool}`,
    `$DefaultLaunch = ${launchBool}`,
    `$IconPngBase64 = '${iconB64}'`,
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
    'function Write-KexoIconFile([string]$Path, [string]$PngBase64) {',
    '  if ([string]::IsNullOrWhiteSpace($PngBase64)) { return $false }',
    '  try {',
    '    $pngBytes = [Convert]::FromBase64String($PngBase64)',
    '    $header = New-Object byte[] 22',
    '    # ICONDIR: reserved(0), type(1=ICO), count(1)',
    '    $header[2] = 1; $header[4] = 1',
    '    # ICONDIRENTRY: 192x192, 32-bit PNG payload at offset 22',
    '    $header[6] = 192; $header[7] = 192; $header[10] = 1; $header[12] = 32',
    '    $lenBytes = [BitConverter]::GetBytes([uint32]$pngBytes.Length)',
    '    [Array]::Copy($lenBytes, 0, $header, 14, 4)',
    '    $offBytes = [BitConverter]::GetBytes([uint32]22)',
    '    [Array]::Copy($offBytes, 0, $header, 18, 4)',
    '    $ico = New-Object byte[] (22 + $pngBytes.Length)',
    '    [Array]::Copy($header, 0, $ico, 0, 22)',
    '    [Array]::Copy($pngBytes, 0, $ico, 22, $pngBytes.Length)',
    '    [System.IO.File]::WriteAllBytes($Path, $ico)',
    '    return $true',
    '  } catch { return $false }',
    '}',
    '',
    'function Step-Ui {',
    '  $window.Dispatcher.Invoke([Action]{}, [System.Windows.Threading.DispatcherPriority]::Background)',
    '}',
    '',
    '[xml]$xaml = @"',
    '<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"',
    '        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"',
    `        Title="Kexo Setup v${version}" Width="560" Height="530"`,
    '        WindowStartupLocation="CenterScreen" ResizeMode="NoResize"',
    '        WindowStyle="None" AllowsTransparency="True" Background="Transparent"',
    '        Foreground="#FAFAFA" FontFamily="Segoe UI">',
    '  <Window.Resources>',
    '    <Style x:Key="ModernCheck" TargetType="CheckBox">',
    '      <Setter Property="Foreground" Value="#E4E4E7"/>',
    '      <Setter Property="FontSize" Value="13"/>',
    '      <Setter Property="Margin" Value="0,0,0,10"/>',
    '      <Setter Property="Cursor" Value="Hand"/>',
    '    </Style>',
    '    <Style x:Key="PrimaryBtn" TargetType="Button">',
    '      <Setter Property="Background" Value="#FAFAFA"/>',
    '      <Setter Property="Foreground" Value="#09090B"/>',
    '      <Setter Property="FontWeight" Value="SemiBold"/>',
    '      <Setter Property="FontSize" Value="13"/>',
    '      <Setter Property="Cursor" Value="Hand"/>',
    '      <Setter Property="Template">',
    '        <Setter.Value>',
    '          <ControlTemplate TargetType="Button">',
    '            <Border x:Name="bg" Background="{TemplateBinding Background}" CornerRadius="10" Padding="18,0">',
    '              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>',
    '            </Border>',
    '            <ControlTemplate.Triggers>',
    '              <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="bg" Property="Background" Value="#FFFFFF"/></Trigger>',
    '              <Trigger Property="IsEnabled" Value="False"><Setter TargetName="bg" Property="Opacity" Value="0.55"/></Trigger>',
    '            </ControlTemplate.Triggers>',
    '          </ControlTemplate>',
    '        </Setter.Value>',
    '      </Setter>',
    '    </Style>',
    '    <Style x:Key="GhostBtn" TargetType="Button">',
    '      <Setter Property="Background" Value="#16161B"/>',
    '      <Setter Property="Foreground" Value="#D4D4D8"/>',
    '      <Setter Property="FontSize" Value="12"/>',
    '      <Setter Property="Cursor" Value="Hand"/>',
    '      <Setter Property="Template">',
    '        <Setter.Value>',
    '          <ControlTemplate TargetType="Button">',
    '            <Border x:Name="bg" Background="{TemplateBinding Background}" BorderBrush="#27272A" BorderThickness="1" CornerRadius="10" Padding="14,0">',
    '              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>',
    '            </Border>',
    '            <ControlTemplate.Triggers>',
    '              <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="bg" Property="Background" Value="#222229"/></Trigger>',
    '            </ControlTemplate.Triggers>',
    '          </ControlTemplate>',
    '        </Setter.Value>',
    '      </Setter>',
    '    </Style>',
    '  </Window.Resources>',
    '  <Border Margin="12" Background="#09090B" BorderBrush="#27272A" BorderThickness="1" CornerRadius="16">',
    '    <Border.Effect>',
    '      <DropShadowEffect BlurRadius="22" ShadowDepth="6" Opacity="0.65" Color="#000000"/>',
    '    </Border.Effect>',
    '    <Grid>',
    '      <Grid.RowDefinitions>',
    '        <RowDefinition Height="52"/>',
    '        <RowDefinition Height="*"/>',
    '        <RowDefinition Height="72"/>',
    '      </Grid.RowDefinitions>',
    '',
    '      <!-- Custom Draggable Title Bar -->',
    '      <Border x:Name="DragBar" Grid.Row="0" Background="#0D0D11" BorderBrush="#1F1F24" BorderThickness="0,0,0,1" CornerRadius="16,16,0,0" Padding="20,0,14,0">',
    '        <DockPanel LastChildFill="False">',
    '          <StackPanel Orientation="Horizontal" VerticalAlignment="Center" DockPanel.Dock="Left">',
    '            <!-- Kexo Aperture-K Geometric Logo -->',
    '            <Canvas Width="26" Height="26" Margin="0,0,10,0">',
    '              <Border Width="26" Height="26" CornerRadius="6" Background="#141418" BorderBrush="#3F3F46" BorderThickness="1"/>',
    '              <Rectangle Canvas.Left="6" Canvas.Top="5" Width="3.5" Height="16" RadiusX="1.2" RadiusY="1.2" Fill="#E11D48"/>',
    '              <Polygon Points="11,13 18.5,5 21,5 14,13 21,21 18.5,21" Fill="#FAFAFA"/>',
    '              <Polygon Points="16.5,11 20.5,13 16.5,15" Fill="#FB7185"/>',
    '            </Canvas>',
    '            <TextBlock Text="Kexo Setup" FontSize="13" FontWeight="SemiBold" Foreground="#FAFAFA" VerticalAlignment="Center"/>',
    `            <Border Background="#18181D" BorderBrush="#27272A" BorderThickness="1" CornerRadius="6" Padding="7,2" Margin="10,0,0,0" VerticalAlignment="Center">`,
    `              <TextBlock Text="v${version} · x64" FontFamily="Consolas" FontSize="10" Foreground="#34D399"/>`,
    '            </Border>',
    '          </StackPanel>',
    '          <StackPanel Orientation="Horizontal" VerticalAlignment="Center" DockPanel.Dock="Right">',
    '            <Button x:Name="MinBtn" Content="—" Width="30" Height="28" Background="Transparent" Foreground="#A1A1AA" BorderThickness="0" FontSize="11" Cursor="Hand"/>',
    '            <Button x:Name="CloseBtn" Content="✕" Width="30" Height="28" Background="Transparent" Foreground="#A1A1AA" BorderThickness="0" FontSize="12" Cursor="Hand"/>',
    '          </StackPanel>',
    '        </DockPanel>',
    '      </Border>',
    '',
    '      <!-- Main Wizard Body -->',
    '      <StackPanel Grid.Row="1" Margin="26,22,26,12">',
    '        <TextBlock Text="TRGVC BROADCAST SUITE" FontSize="10" FontWeight="SemiBold" Foreground="#E11D48"/>',
    '        <TextBlock Text="Install Kexo Studio" FontSize="26" FontWeight="Bold" Foreground="#FAFAFA" Margin="0,3,0,4"/>',
    '        <TextBlock Text="2K/8K gameplay recorder, animated TRGVC scenes, OBS importer, and vertical live chat studio." FontSize="12.5" Foreground="#A1A1AA" TextWrapping="Wrap" Margin="0,0,0,18"/>',
    '',
    '        <!-- Destination Card -->',
    '        <Border Background="#111116" BorderBrush="#24242B" BorderThickness="1" CornerRadius="10" Padding="14,12" Margin="0,0,0,16">',
    '          <Grid>',
    '            <Grid.ColumnDefinitions>',
    '              <ColumnDefinition Width="*"/>',
    '              <ColumnDefinition Width="Auto"/>',
    '            </Grid.ColumnDefinitions>',
    '            <StackPanel Grid.Column="0">',
    '              <TextBlock Text="DESTINATION FOLDER" FontSize="10" FontWeight="SemiBold" Foreground="#71717A"/>',
    '              <TextBlock x:Name="InstallPathText" FontSize="12" Foreground="#E4E4E7" FontFamily="Consolas" Margin="0,4,0,0"/>',
    '            </StackPanel>',
    '            <Border Grid.Column="1" Background="#0F291E" BorderBrush="#14532D" BorderThickness="1" CornerRadius="6" Padding="8,4" VerticalAlignment="Center">',
    '              <TextBlock Text="No Admin UAC" FontSize="10" Foreground="#34D399" FontWeight="SemiBold"/>',
    '            </Border>',
    '          </Grid>',
    '        </Border>',
    '',
    '        <!-- Setup Options -->',
    '        <CheckBox x:Name="ChkDesktop" Style="{StaticResource ModernCheck}" Content="Create Desktop shortcut with Kexo icon"/>',
    '        <CheckBox x:Name="ChkStartMenu" Style="{StaticResource ModernCheck}" Content="Add to Start Menu &amp; Windows Apps (clean uninstaller)"/>',
    '        <CheckBox x:Name="ChkVertical" Style="{StaticResource ModernCheck}" Content="Optimize window geometry for Vertical Monitor (1080×1920)"/>',
    '        <CheckBox x:Name="ChkLaunch" Style="{StaticResource ModernCheck}" Content="Launch Kexo Studio immediately after installation"/>',
    '',
    '        <!-- Progress Meter -->',
    '        <Border Background="#18181D" CornerRadius="4" Height="8" Margin="0,12,0,8" ClipToBounds="True">',
    '          <ProgressBar x:Name="Progress" Height="8" Minimum="0" Maximum="100" Value="0" Background="Transparent" Foreground="#E11D48" BorderThickness="0"/>',
    '        </Border>',
    '        <TextBlock x:Name="StatusText" Text="Ready to install Kexo Studio cleanly into your user folder." FontSize="12" Foreground="#A1A1AA" TextWrapping="Wrap"/>',
    '      </StackPanel>',
    '',
    '      <!-- Footer Action Bar -->',
    '      <Border Grid.Row="2" Background="#0D0D11" BorderBrush="#1F1F24" BorderThickness="0,1,0,0" CornerRadius="0,0,16,16" Padding="24,0">',
    '        <DockPanel LastChildFill="False">',
    '          <Button x:Name="CancelBtn" Style="{StaticResource GhostBtn}" Content="Cancel" Width="96" Height="38" DockPanel.Dock="Left" VerticalAlignment="Center"/>',
    `          <Button x:Name="InstallBtn" Style="{StaticResource PrimaryBtn}" Content="Install Kexo v${version}" Width="184" Height="38" DockPanel.Dock="Right" VerticalAlignment="Center"/>`,
    '        </DockPanel>',
    '      </Border>',
    '    </Grid>',
    '  </Border>',
    '</Window>',
    '"@',
    '',
    '$reader = New-Object System.Xml.XmlNodeReader $xaml',
    '$window = [Windows.Markup.XamlReader]::Load($reader)',
    '$DragBar = $window.FindName("DragBar")',
    '$MinBtn = $window.FindName("MinBtn")',
    '$CloseBtn = $window.FindName("CloseBtn")',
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
    '$script:InstallDone = $false',
    '',
    '$DragBar.Add_MouseLeftButtonDown({ try { $window.DragMove() } catch {} })',
    '$MinBtn.Add_Click({ $window.WindowState = "Minimized" })',
    '$CloseBtn.Add_Click({ $window.Close() })',
    '$CancelBtn.Add_Click({ $window.Close() })',
    '',
    '$InstallBtn.Add_Click({',
    '  if ($script:InstallDone) { $window.Close(); return }',
    '  $InstallBtn.IsEnabled = $false',
    '  try {',
    '    $Progress.Value = 18',
    '    $StatusText.Text = "Preparing $InstallDir..."',
    '    Step-Ui',
    '    New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null',
    '',
    '    $Progress.Value = 38',
    '    $StatusText.Text = "Writing Kexo icon and desktop launcher..."',
    '    Step-Ui',
    '    $icoPath = Join-Path $InstallDir "kexo.ico"',
    '    $hasIco = Write-KexoIconFile -Path $icoPath -PngBase64 $IconPngBase64',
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
    '    $Progress.Value = 62',
    '    $StatusText.Text = "Creating Windows shortcuts & clean uninstaller..."',
    '    Step-Ui',
    '    $uninstallPath = Join-Path $InstallDir "Uninstall-Kexo.cmd"',
    '    $uninstallCmd = "@echo off`r`ntitle Uninstall Kexo Studio`r`ndel /q `"%USERPROFILE%\\Desktop\\Kexo.lnk`" 2>nul`r`ndel /q `"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Kexo.lnk`" 2>nul`r`nreg delete `"HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KexoStudio`" /f 2>nul`r`necho Kexo Studio v$AppVersion has been uninstalled cleanly.`r`ntimeout /t 2 >nul`r`n"',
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
    '      $sc.Description = "Kexo Studio v$AppVersion — TRGVC 2K/8K Recorder & Live Studio"',
    '      if ($hasIco) { $sc.IconLocation = "$icoPath,0" }',
    '      $sc.Save()',
    '    }',
    '',
    '    if ($ChkStartMenu.IsChecked) {',
    '      $smDir = Join-Path $env:APPDATA "Microsoft\\Windows\\Start Menu\\Programs"',
    '      $sc2 = $wsh.CreateShortcut((Join-Path $smDir "Kexo.lnk"))',
    '      $sc2.TargetPath = $targetExe',
    '      $sc2.Arguments = $targetArgs',
    '      $sc2.WorkingDirectory = $InstallDir',
    '      $sc2.Description = "Kexo Studio v$AppVersion — TRGVC 2K/8K Recorder & Live Studio"',
    '      if ($hasIco) { $sc2.IconLocation = "$icoPath,0" }',
    '      $sc2.Save()',
    '    }',
    '',
    '    $Progress.Value = 85',
    '    $StatusText.Text = "Registering Kexo Studio v$AppVersion in Windows Apps..."',
    '    Step-Ui',
    '    $regKey = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KexoStudio"',
    '    New-Item -Path $regKey -Force | Out-Null',
    '    Set-ItemProperty -Path $regKey -Name "DisplayName" -Value "Kexo Studio (TRGVC)"',
    '    Set-ItemProperty -Path $regKey -Name "Publisher" -Value "TRGVC"',
    '    Set-ItemProperty -Path $regKey -Name "DisplayVersion" -Value $AppVersion',
    '    Set-ItemProperty -Path $regKey -Name "InstallLocation" -Value $InstallDir',
    '    Set-ItemProperty -Path $regKey -Name "UninstallString" -Value $uninstallPath',
    '    if ($hasIco) { Set-ItemProperty -Path $regKey -Name "DisplayIcon" -Value $icoPath }',
    '',
    '    $Progress.Value = 100',
    '    $StatusText.Text = "Kexo Studio v$AppVersion installed successfully! Launch from Desktop or Start Menu."',
    '    $StatusText.Foreground = [Windows.Media.BrushConverter]::new().ConvertFromString("#34D399")',
    '    $script:InstallDone = $true',
    '    $InstallBtn.Content = "Finish"',
    '    $InstallBtn.IsEnabled = $true',
    '    $CancelBtn.Content = "Close"',
    '    Step-Ui',
    '    if ($ChkLaunch.IsChecked) {',
    '      if ($browser) { Start-Process -FilePath $browser -ArgumentList "--app=$AppUrl", $sizeFlag }',
    '      else { Start-Process $AppUrl }',
    '    }',
    '  } catch {',
    '    $StatusText.Text = "Install error: " + $_.Exception.Message',
    '    $StatusText.Foreground = [Windows.Media.BrushConverter]::new().ConvertFromString("#FB7185")',
    '    $InstallBtn.IsEnabled = $true',
    '  }',
    '})',
    '',
    'try {',
    '  [void]$window.ShowDialog()',
    '} finally {',
  ];

  if (selfCleanup) {
    lines.push(
      '  if ($PSCommandPath -and (Test-Path -LiteralPath $PSCommandPath)) {',
      '    Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue',
      '  }'
    );
  }
  lines.push('}');

  return lines.join('\r\n') + '\r\n';
}

/**
 * Generates a genuine, single-file native 64-bit Windows GUI PE32+ executable (`KexoSetup-v2.0.0.exe`).
 * Embeds:
 *  - Real Win32 RT_ICON & RT_GROUP_ICON (Kexo Aperture-K PNG icon)
 *  - Real Win32 RT_VERSION (FileVersion 2.0.0.0, ProductName Kexo Studio, TRGVC)
 *  - Modern borderless obsidian WPF Setup Wizard with zero black console flash
 */
export function generateWindowsSetupExe(
  options: WindowsInstallerOptions & {
    version?: string;
    iconPngBytes?: Uint8Array | null;
  }
): BinaryInstallerArtifact {
  const version = (options.version || KEXO_APP_VERSION).replace(/[^0-9A-Za-z._-]/g, '') || KEXO_APP_VERSION;
  const filename = `KexoSetup-v${version}.exe`;
  const iconPngBase64 = options.iconPngBytes ? bytesToBase64(options.iconPngBytes) : '';
  const scriptPayloadUtf8 = buildModernWpfSetupScript({
    ...options,
    version,
    iconPngBase64,
    selfCleanupTempScript: true,
  });

  const bytes = buildWindowsSetupExe({
    version,
    productName: 'Kexo Studio',
    fileDescription: `Kexo Studio v${version} Setup Installer`,
    companyName: 'TRGVC',
    originalFilename: filename,
    scriptPayloadUtf8,
    iconPngBytes: options.iconPngBytes ?? null,
    iconDimension: 192,
  });

  return {
    filename,
    mimeType: 'application/vnd.microsoft.portable-executable',
    bytes,
    sizeBytes: bytes.length,
    version,
  };
}

/**
 * Generates a lightweight `.cmd` fallback installer launching the same modern obsidian WPF wizard.
 */
export function generateWindowsGuiInstaller(options: WindowsInstallerOptions): InstallerArtifact {
  const psScript = buildModernWpfSetupScript({
    ...options,
    version: KEXO_APP_VERSION,
    selfCleanupTempScript: false,
  });

  const header = [
    '@echo off',
    'setlocal',
    `title Kexo Studio v${KEXO_APP_VERSION} — Windows Setup`,
    'powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -Command "$code = (Get-Content -LiteralPath \'%~f0\' -Raw) -split \'###KEXO_PS_START###\', 2; Invoke-Expression $code[1]"',
    'exit /b %ERRORLEVEL%',
    '###KEXO_PS_START###',
  ].join('\r\n');

  const content = `${header}\r\n${psScript}`;
  return {
    filename: `KexoSetup-v${KEXO_APP_VERSION}.cmd`,
    mimeType: 'text/plain;charset=utf-8',
    content,
    sizeBytes: new TextEncoder().encode(content).length,
  };
}

/**
 * Generates an automated PowerShell script that compiles a standalone Tauri v2
 * NSIS `Kexo-Setup.exe` binary locally on Windows 10/11 (requires Node.js + Rust).
 */
export function generateNativeExeBuilderScript(appUrl: string): InstallerArtifact {
  const safeUrl = sanitizeInstallerAppUrl(appUrl);
  const lines = [
    `# Kexo Studio v${KEXO_APP_VERSION} — Native Windows setup.exe (Tauri v2 NSIS) Builder`,
    '# Run on Windows 10/11 with Node.js 20+ and Rust (https://rustup.rs) installed.',
    '$ErrorActionPreference = "Stop"',
    `$KexoUrl = '${safeUrl}'`,
    '$WorkDir = Join-Path $env:TEMP "kexo-native-exe-build"',
    `Write-Host "Building standalone Kexo_${KEXO_APP_VERSION}_x64-setup.exe..." -ForegroundColor Cyan`,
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
    `  "version": "${KEXO_APP_VERSION}",`,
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
    `Write-Host "Next: run \`npx tauri init\` (if first run) then \`npx tauri build --bundles nsis\` to output Kexo_${KEXO_APP_VERSION}_x64-setup.exe." -ForegroundColor Yellow`,
  ];

  const content = lines.join('\r\n') + '\r\n';
  return {
    filename: `Kexo-Build-Setup-v${KEXO_APP_VERSION}.ps1`,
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
      `echo "Kexo v${KEXO_APP_VERSION} installed to ~/Applications/Kexo.app"`,
      'open "$HOME/Applications/Kexo.app"',
      '',
    ].join('\n');
    return {
      filename: `KexoSetup-v${KEXO_APP_VERSION}-macOS.command`,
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
    `Name=Kexo Studio v${KEXO_APP_VERSION}`,
    'Comment=TRGVC 2K/8K Gameplay Recorder & Live Studio',
    'Exec=$BROWSER --app=$APP_URL',
    'Terminal=false',
    'Categories=AudioVideo;Recorder;',
    'EOF',
    'chmod +x "$DESKTOP_FILE"',
    `echo "Kexo Studio v${KEXO_APP_VERSION} desktop entry installed at $DESKTOP_FILE"`,
    '',
  ].join('\n');

  return {
    filename: `KexoSetup-v${KEXO_APP_VERSION}-Linux.sh`,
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

export function triggerBinaryDownload(artifact: BinaryInstallerArtifact): void {
  const copy = new Uint8Array(artifact.bytes.byteLength);
  copy.set(artifact.bytes);
  const blob = new Blob([copy.buffer], { type: artifact.mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = artifact.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
