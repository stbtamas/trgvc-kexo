import { buildWindowsSetupExe } from './winPeBuilder';

export const KEXO_APP_VERSION = '2.17.4';
export const KEXO_SETUP_EXE_FILENAME = `KexoSetup-v${KEXO_APP_VERSION}.exe`;
export const KEXO_DIRECT_SETUP_FILENAME = 'setup.exe';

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
 * Builds the native Windows Game Companion (`KexoCompanion.ps1`) bundled inside `KexoSetup-v2.2.0.exe`.
 * Provides:
 *  1. OS-level Auto Game Detection (scans running Windows game executables).
 *  2. Always-on-top, click-through, capture-excluded (`SetWindowDisplayAffinity(0x11)`) In-Game Recording HUD.
 *  3. Global Win32 hotkeys (`RegisterHotKey` for F9 Record, F10 Pause, F8 HUD, F7 Privacy Shield) active inside games.
 *  4. Automatic suppression of Chrome/Edge bottom-center "is sharing your screen" floating bars.
 *  5. Localhost HTTP bridge (`http://127.0.0.1:4466`) for instant two-way sync with Kexo Studio.
 */
export function buildWindowsCompanionScript(version: string = KEXO_APP_VERSION): string {
  const safeVer = version.replace(/[^0-9A-Za-z._-]/g, '') || KEXO_APP_VERSION;
  const lines = [
    '# Kexo Studio Windows Game Companion',
    `# Version: v${safeVer} | Auto Game Detect + In-Game Capture-Excluded HUD + Global Hotkeys + Sharing-Bar Suppressor`,
    'Add-Type -AssemblyName System.Windows.Forms, System.Drawing',
    '',
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Text;',
    'using System.Runtime.InteropServices;',
    'public static class KexoNative {',
    '  public const int WM_HOTKEY = 0x0312;',
    '  public const int GWL_EXSTYLE = -20;',
    '  public const int WS_EX_LAYERED = 0x80000;',
    '  public const int WS_EX_TRANSPARENT = 0x20;',
    '  public const int WS_EX_TOOLWINDOW = 0x80;',
    '  public const int WS_EX_NOACTIVATE = 0x08000000;',
    '  public const uint WDA_EXCLUDEFROMCAPTURE = 0x11;',
    '  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);',
    '  [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);',
    '  [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr hWnd, int id);',
    '  [DllImport("user32.dll")] public static extern bool SetWindowDisplayAffinity(IntPtr hWnd, uint dwAffinity);',
    '  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);',
    '  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);',
    '  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);',
    '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);',
    '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int maxCount);',
    '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);',
    '  public static int HideChromiumSharingBars() {',
    '    int hidden = 0;',
    '    EnumWindows((hWnd, lParam) => {',
    '      if (!IsWindowVisible(hWnd)) return true;',
    '      var sb = new StringBuilder(256);',
    '      GetWindowText(hWnd, sb, sb.Capacity);',
    '      string title = sb.ToString();',
    '      if (!string.IsNullOrEmpty(title) && (title.Contains("is sharing your screen") || title.Contains("is sharing a window") || title.Contains("is sharing your monitor"))) {',
    '        ShowWindow(hWnd, 0);',
    '        hidden++;',
    '      }',
    '      return true;',
    '    }, IntPtr.Zero);',
    '    return hidden;',
    '  }',
    '}',
    '"@',
    '',
    `$CompanionVersion = '${safeVer}'`,
    '$script:State = [hashtable]::Synchronized(@{',
    '  isRecording = $false; isPaused = $false; isLive = $false;',
    '  recordDurationSec = 0; liveFps = 60; gameName = "";',
    '  hudEnabled = $true; hudCorner = "top-right"; privacyShieldActive = $false;',
    '  detectedProcess = $null; detectedGameTitle = $null;',
    '  hotkeysRegistered = $false; sharingBarHiddenCount = 0;',
    '  events = (New-Object System.Collections.ArrayList); nextEventId = 1',
    '})',
    '',
    '$GameProcessMap = @{',
    '  "valorant-win64-shipping"="Valorant"; "cs2"="Counter-Strike 2"; "csgo"="Counter-Strike";',
    '  "fortniteclient-win64-shipping"="Fortnite"; "r5apex"="Apex Legends"; "league of legends"="League of Legends";',
    '  "dota2"="Dota 2"; "overwatch"="Overwatch 2"; "cod"="Call of Duty"; "gta5"="Grand Theft Auto V";',
    '  "fivem"="FiveM (GTA RP)"; "eldenring"="Elden Ring"; "cyberpunk2077"="Cyberpunk 2077";',
    '  "rocketleague"="Rocket League"; "rainbowsix"="Rainbow Six Siege"; "javaw"="Minecraft";',
    '  "minecraft.windows"="Minecraft"; "robloxplayerbeta"="Roblox"; "escapefromtarkov"="Escape from Tarkov";',
    '  "helldivers2"="Helldivers 2"; "marvel-win64-shipping"="Marvel Rivals"; "deadlock"="Deadlock";',
    '  "rustclient"="Rust"; "tslgame"="PUBG: Battlegrounds"; "dayz_x64"="DayZ"; "baldursgate3"="Baldurs Gate 3";',
    '  "genshinimpact"="Genshin Impact"; "starfield"="Starfield"; "diablo iv"="Diablo IV";',
    '  "pathofexile_x64"="Path of Exile"; "wow"="World of Warcraft"; "destiny2"="Destiny 2";',
    '  "warframe.x64"="Warframe"; "forzahorizon5"="Forza Horizon 5"; "fc24"="EA Sports FC 24"; "fc25"="EA Sports FC 25"',
    '}',
    '',
    'function Queue-HotkeyEvent([string]$Action) {',
    '  $id = $script:State.nextEventId',
    '  $script:State.nextEventId = $id + 1',
    '  [void]$script:State.events.Add(@{ id = $id; action = $Action; ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() })',
    '  while ($script:State.events.Count -gt 32) { $script:State.events.RemoveAt(0) }',
    '}',
    '',
    '# Always-on-top, click-through, capture-excluded WinForms HUD Overlay',
    '$hudForm = New-Object System.Windows.Forms.Form',
    '$hudForm.FormBorderStyle = "None"',
    '$hudForm.TopMost = $true',
    '$hudForm.ShowInTaskbar = $false',
    '$hudForm.StartPosition = "Manual"',
    '$hudForm.Size = New-Object System.Drawing.Size(244, 62)',
    '$hudForm.BackColor = [System.Drawing.Color]::FromArgb(14, 14, 18)',
    '$hudForm.Opacity = 0.90',
    '',
    '$lblStatus = New-Object System.Windows.Forms.Label',
    '$lblStatus.Location = New-Object System.Drawing.Point(12, 8)',
    '$lblStatus.Size = New-Object System.Drawing.Size(220, 22)',
    '$lblStatus.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)',
    '$lblStatus.ForeColor = [System.Drawing.Color]::FromArgb(161, 161, 170)',
    '$lblStatus.Text = "NOT RECORDING · F9"',
    '$hudForm.Controls.Add($lblStatus)',
    '',
    '$lblMeta = New-Object System.Windows.Forms.Label',
    '$lblMeta.Location = New-Object System.Drawing.Point(12, 32)',
    '$lblMeta.Size = New-Object System.Drawing.Size(220, 20)',
    '$lblMeta.Font = New-Object System.Drawing.Font("Consolas", 9)',
    '$lblMeta.ForeColor = [System.Drawing.Color]::FromArgb(212, 212, 216)',
    '$lblMeta.Text = "Kexo HUD · 60 FPS · Ready"',
    '$hudForm.Controls.Add($lblMeta)',
    '',
    '$hudForm.Add_HandleCreated({',
    '  $h = $hudForm.Handle',
    '  $ex = [KexoNative]::GetWindowLong($h, [KexoNative]::GWL_EXSTYLE)',
    '  $newEx = $ex -bor [KexoNative]::WS_EX_LAYERED -bor [KexoNative]::WS_EX_TRANSPARENT -bor [KexoNative]::WS_EX_TOOLWINDOW -bor [KexoNative]::WS_EX_NOACTIVATE',
    '  [void][KexoNative]::SetWindowLong($h, [KexoNative]::GWL_EXSTYLE, $newEx)',
    '  [void][KexoNative]::SetWindowDisplayAffinity($h, [KexoNative]::WDA_EXCLUDEFROMCAPTURE)',
    '  $r1 = [KexoNative]::RegisterHotKey($h, 101, 0, 0x78) # F9 Toggle Record',
    '  $r2 = [KexoNative]::RegisterHotKey($h, 102, 0, 0x79) # F10 Pause/Resume',
    '  $r3 = [KexoNative]::RegisterHotKey($h, 103, 0, 0x77) # F8 Toggle HUD',
    '  $r4 = [KexoNative]::RegisterHotKey($h, 104, 0, 0x76) # F7 Privacy Shield',
    '  $r5 = [KexoNative]::RegisterHotKey($h, 105, 4, 0x78) # Shift+F9 Stop Record',
    '  $script:State.hotkeysRegistered = ($r1 -or $r2)',
    '})',
    '',
    '# MessageFilter to catch WM_HOTKEY anywhere in Windows / fullscreen games',
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Windows.Forms;',
    'public class KexoHotkeyFilter : IMessageFilter {',
    '  public Action<int> OnHotkey;',
    '  public bool PreFilterMessage(ref Message m) {',
    '    if (m.Msg == 0x0312 && OnHotkey != null) { OnHotkey(m.WParam.ToInt32()); return true; }',
    '    return false;',
    '  }',
    '}',
    '"@ -ReferencedAssemblies System.Windows.Forms',
    '',
    '$hkFilter = New-Object KexoHotkeyFilter',
    '$hkFilter.OnHotkey = {',
    '  param([int]$id)',
    '  switch ($id) {',
    '    101 { Queue-HotkeyEvent "toggle_record" }',
    '    102 { Queue-HotkeyEvent "pause_resume" }',
    '    103 { Queue-HotkeyEvent "toggle_hud" }',
    '    104 { Queue-HotkeyEvent "privacy_shield" }',
    '    105 { Queue-HotkeyEvent "stop_record" }',
    '  }',
    '}',
    '[System.Windows.Forms.Application]::AddMessageFilter($hkFilter)',
    '',
    '# Background Localhost HTTP Bridge (127.0.0.1:4466)',
    '$listener = New-Object System.Net.HttpListener',
    '$listener.Prefixes.Add("http://127.0.0.1:4466/")',
    'try { $listener.Start() } catch { exit 0 }',
    '',
    '$httpTask = [System.Threading.Tasks.Task]::Run([Action]{',
    '  while ($listener.IsListening) {',
    '    try {',
    '      $ctx = $listener.GetContext()',
    '      $req = $ctx.Request',
    '      $res = $ctx.Response',
    '      $res.Headers.Add("Access-Control-Allow-Origin", "*")',
    '      $res.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")',
    '      $res.Headers.Add("Access-Control-Allow-Headers", "Content-Type")',
    '      $res.Headers.Add("Access-Control-Allow-Private-Network", "true")',
    '      if ($req.HttpMethod -eq "OPTIONS") { $res.StatusCode = 204; $res.Close(); continue }',
    '      if ($req.Url.AbsolutePath -eq "/state" -and $req.HttpMethod -eq "POST") {',
    '        $reader = New-Object System.IO.StreamReader($req.InputStream, $req.ContentEncoding)',
    '        $body = $reader.ReadToEnd()',
    '        try {',
    '          $parsed = $body | ConvertFrom-Json',
    '          if ($null -ne $parsed.isRecording) { $script:State.isRecording = [bool]$parsed.isRecording }',
    '          if ($null -ne $parsed.isPaused) { $script:State.isPaused = [bool]$parsed.isPaused }',
    '          if ($null -ne $parsed.isLive) { $script:State.isLive = [bool]$parsed.isLive }',
    '          if ($null -ne $parsed.recordDurationSec) { $script:State.recordDurationSec = [int]$parsed.recordDurationSec }',
    '          if ($null -ne $parsed.liveFps) { $script:State.liveFps = [int]$parsed.liveFps }',
    '          if ($null -ne $parsed.gameName) { $script:State.gameName = [string]$parsed.gameName }',
    '          if ($null -ne $parsed.hudEnabled) { $script:State.hudEnabled = [bool]$parsed.hudEnabled }',
    '          if ($null -ne $parsed.hudCorner) { $script:State.hudCorner = [string]$parsed.hudCorner }',
    '        } catch {}',
    '        $out = [System.Text.Encoding]::UTF8.GetBytes("{`"ok`":true}")',
    '        $res.ContentType = "application/json"; $res.OutputStream.Write($out, 0, $out.Length); $res.Close(); continue',
    '      }',
    '      $sinceId = 0',
    '      if ($req.QueryString["since"]) { [void][int]::TryParse($req.QueryString["since"], [ref]$sinceId) }',
    '      $filteredEvents = @($script:State.events | Where-Object { $_.id -gt $sinceId })',
    '      $payload = @{',
    '        ok = $true; version = $CompanionVersion;',
    '        processName = $script:State.detectedProcess;',
    '        detectedGame = $script:State.detectedGameTitle;',
    '        windowTitle = $script:State.detectedGameTitle;',
    '        hotkeysRegistered = $script:State.hotkeysRegistered;',
    '        sharingBarHiddenCount = $script:State.sharingBarHiddenCount;',
    '        events = $filteredEvents',
    '      } | ConvertTo-Json -Depth 4 -Compress',
    '      $bytes = [System.Text.Encoding]::UTF8.GetBytes($payload)',
    '      $res.ContentType = "application/json"; $res.OutputStream.Write($bytes, 0, $bytes.Length); $res.Close()',
    '    } catch {}',
    '  }',
    '})',
    '',
    '# 800ms UI & Game Detector Timer',
    '$timer = New-Object System.Windows.Forms.Timer',
    '$timer.Interval = 800',
    '$timer.Add_Tick({',
    '  $hiddenNow = [KexoNative]::HideChromiumSharingBars()',
    '  if ($hiddenNow -gt 0) { $script:State.sharingBarHiddenCount += $hiddenNow }',
    '  $foundProc = $null; $foundTitle = $null',
    '  foreach ($p in (Get-Process -ErrorAction SilentlyContinue)) {',
    '    $k = $p.ProcessName.ToLowerInvariant()',
    '    if ($GameProcessMap.ContainsKey($k)) { $foundProc = $p.ProcessName; $foundTitle = $GameProcessMap[$k]; break }',
    '  }',
    '  $script:State.detectedProcess = $foundProc',
    '  $script:State.detectedGameTitle = $foundTitle',
    '',
    '  $screen = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea',
    '  $margin = 16',
    '  $x = if ($script:State.hudCorner -like "*left*") { $screen.Left + $margin } else { $screen.Right - $hudForm.Width - $margin }',
    '  $y = if ($script:State.hudCorner -like "*bottom*") { $screen.Bottom - $hudForm.Height - $margin } else { $screen.Top + $margin }',
    '  $hudForm.Location = New-Object System.Drawing.Point($x, $y)',
    '  $hudForm.Visible = [bool]$script:State.hudEnabled',
    '',
    '  $sec = [int]$script:State.recordDurationSec',
    '  $ts = [TimeSpan]::FromSeconds($sec).ToString("hh\\:mm\\:ss")',
    '  if ($script:State.isRecording -and $script:State.isPaused) {',
    '    $lblStatus.ForeColor = [System.Drawing.Color]::FromArgb(251, 191, 36)',
    '    $lblStatus.Text = "PAUSED · $ts"',
    '  } elseif ($script:State.isRecording) {',
    '    $lblStatus.ForeColor = [System.Drawing.Color]::FromArgb(251, 113, 133)',
    '    $lblStatus.Text = "● RECORDING · $ts"',
    '  } elseif ($script:State.isLive) {',
    '    $lblStatus.ForeColor = [System.Drawing.Color]::FromArgb(251, 113, 133)',
    '    $lblStatus.Text = "● LIVE · $ts"',
    '  } else {',
    '    $lblStatus.ForeColor = [System.Drawing.Color]::FromArgb(161, 161, 170)',
    '    $lblStatus.Text = "NOT RECORDING · F9"',
    '  }',
    '  $gName = if ($script:State.gameName) { $script:State.gameName } elseif ($foundTitle) { $foundTitle } else { "No game" }',
    '  $lblMeta.Text = "$($script:State.liveFps) FPS · $gName"',
    '})',
    '$timer.Start()',
    '[System.Windows.Forms.Application]::Run($hudForm)',
    '$listener.Stop()',
  ];

  return lines.join('\r\n') + '\r\n';
}

/**
 * Builds the modern, borderless dark-mode obsidian WPF Setup Wizard PowerShell payload
 * embedded inside `KexoSetup-v2.2.0.exe`.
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
  const companionScriptUtf8 = buildWindowsCompanionScript(version);
  const companionB64 = bytesToBase64(new TextEncoder().encode(companionScriptUtf8));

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
    `$CompanionBase64 = '${companionB64}'`,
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
    '    $StatusText.Text = "Installing Kexo icon, Windows Game Companion & launcher..."',
    '    Step-Ui',
    '    $icoPath = Join-Path $InstallDir "kexo.ico"',
    '    $hasIco = Write-KexoIconFile -Path $icoPath -PngBase64 $IconPngBase64',
    '    $companionPath = Join-Path $InstallDir "KexoCompanion.ps1"',
    '    if (-not [string]::IsNullOrWhiteSpace($CompanionBase64)) {',
    '      [System.IO.File]::WriteAllBytes($companionPath, [Convert]::FromBase64String($CompanionBase64))',
    '    }',
    '    $browser = Find-ChromiumBrowser',
    '    $sizeFlag = if ($ChkVertical.IsChecked) { "--window-size=1080,1920" } else { "--window-size=1440,920" }',
    '    $launchUrl = if ($AppUrl.Contains("?")) { "$AppUrl&companion=1" } else { "$AppUrl/?companion=1" }',
    '    $launcherPath = Join-Path $InstallDir "Launch-Kexo.cmd"',
    '    $vbsPath = Join-Path $InstallDir "Launch-Kexo.vbs"',
    '    if ($browser) {',
    '      $launchCmd = "@echo off`r`nstart /b `"`" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File `"$companionPath`"`r`nstart `"`" `"$browser`" --app=`"$launchUrl`" $sizeFlag --disable-infobars --class=KexoStudio`r`n"',
    '      $vbsBody = "Set sh = CreateObject(`"WScript.Shell`")`r`nsh.Run `"powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File `"`"$companionPath`"`"`", 0, False`r`nsh.Run `"`"`"$browser`"`" --app=`"`"$launchUrl`"`" $sizeFlag --disable-infobars --class=KexoStudio`", 1, False`r`n"',
    '    } else {',
    '      $launchCmd = "@echo off`r`nstart /b `"`" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File `"$companionPath`"`r`nstart `"`" `"$launchUrl`"`r`n"',
    '      $vbsBody = "Set sh = CreateObject(`"WScript.Shell`")`r`nsh.Run `"powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File `"`"$companionPath`"`"`", 0, False`r`nsh.Run `"`"`"$launchUrl`"`"`", 1, False`r`n"',
    '    }',
    '    Set-Content -LiteralPath $launcherPath -Value $launchCmd -Encoding ASCII',
    '    Set-Content -LiteralPath $vbsPath -Value $vbsBody -Encoding ASCII',
    '',
    '    $Progress.Value = 62',
    '    $StatusText.Text = "Creating Windows shortcuts & clean uninstaller..."',
    '    Step-Ui',
    '    $uninstallPath = Join-Path $InstallDir "Uninstall-Kexo.cmd"',
    '    $uninstallCmd = "@echo off`r`ntitle Uninstall Kexo Studio`r`ndel /q `"%USERPROFILE%\\Desktop\\Kexo.lnk`" 2>nul`r`ndel /q `"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Kexo.lnk`" 2>nul`r`nreg delete `"HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KexoStudio`" /f 2>nul`r`necho Kexo Studio v$AppVersion has been uninstalled cleanly.`r`ntimeout /t 2 >nul`r`n"',
    '    Set-Content -LiteralPath $uninstallPath -Value $uninstallCmd -Encoding ASCII',
    '',
    '    $wsh = New-Object -ComObject WScript.Shell',
    '    $targetExe = "$env:SystemRoot\\System32\\wscript.exe"',
    '    $targetArgs = "`"$vbsPath`""',
    '',
    '    if ($ChkDesktop.IsChecked) {',
    '      $sc = $wsh.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "Kexo.lnk"))',
    '      $sc.TargetPath = $targetExe',
    '      $sc.Arguments = $targetArgs',
    '      $sc.WorkingDirectory = $InstallDir',
    '      $sc.Description = "Kexo Studio v$AppVersion — TRGVC 100GB+ Recorder, Live Studio & In-Game HUD"',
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
    '      $sc2.Description = "Kexo Studio v$AppVersion — TRGVC 100GB+ Recorder, Live Studio & In-Game HUD"',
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
    '    $StatusText.Text = "Kexo Studio v$AppVersion + Windows Companion installed! Launch from Desktop or Start Menu."',
    '    $StatusText.Foreground = [Windows.Media.BrushConverter]::new().ConvertFromString("#34D399")',
    '    $script:InstallDone = $true',
    '    $InstallBtn.Content = "Finish"',
    '    $InstallBtn.IsEnabled = $true',
    '    $CancelBtn.Content = "Close"',
    '    Step-Ui',
    '    if ($ChkLaunch.IsChecked) {',
    '      Start-Process -FilePath "$env:SystemRoot\\System32\\wscript.exe" -ArgumentList "`"$vbsPath`""',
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
    outputFilename?: string;
  }
): BinaryInstallerArtifact {
  const version = (options.version || KEXO_APP_VERSION).replace(/[^0-9A-Za-z._-]/g, '') || KEXO_APP_VERSION;
  const requestedName = (options.outputFilename || '').replace(/[^0-9A-Za-z._-]/g, '');
  const filename =
    requestedName && /\.exe$/i.test(requestedName) ? requestedName : `KexoSetup-v${version}.exe`;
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
