# Kexo Studio v2.22.0 (TRGVC) — Native Windows (.exe NSIS Setup + Portable) Build Script
# Builds the real Native Electron + Bundled FFmpeg GPU Engine (DXGI ddagrab + NVENC / AMF / QSV + WASAPI + In-Game HUD)
# Prerequisites: Node.js 20+ on Windows 10/11 (x64) — NO Rust / Tauri required!
$ErrorActionPreference = "Stop"

Write-Host "1/4 Installing web dependencies & building Kexo Studio v2.22.0 frontend..." -ForegroundColor Cyan
npm install --legacy-peer-deps --no-audit --no-fund
npm run build

Write-Host "2/4 Installing Native Desktop shell dependencies..." -ForegroundColor Cyan
npm --prefix desktop install --legacy-peer-deps --no-audit --no-fund

Write-Host "3/4 Staging release config & bundling static FFmpeg GPU engine (NVENC/AMF/QSV + ddagrab)..." -ForegroundColor Cyan
node desktop/scripts/write-release-config.cjs
node desktop/scripts/stage-ffmpeg.cjs win32

Write-Host "4/4 Packaging standalone Windows NSIS Setup & Portable .exe installers..." -ForegroundColor Green
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
npm --prefix desktop run package:win

Write-Host "Done! Native GPU-accelerated Windows installers ready in desktop/release/:" -ForegroundColor Green
Get-ChildItem -Path "desktop/release/*.exe" | Select-Object Name, @{Name="SizeMB";Expression={[math]::Round($_.Length / 1MB, 1)}}
