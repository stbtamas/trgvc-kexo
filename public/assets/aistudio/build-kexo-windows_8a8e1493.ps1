# Kexo (TRGVC) — Native Windows (.exe / .msi) Build Script (Tauri v2)
# Prerequisites: Node.js 20+, Rustup (MSVC toolchain), WebView2 Runtime
$ErrorActionPreference = "Stop"

Write-Host "Building Kexo frontend..." -ForegroundColor Cyan
npm install
npm run build

if (-not (Test-Path "src-tauri")) {
  npx @tauri-apps/cli@latest init --app-name "Kexo" --window-title "Kexo" --frontend-dist "../dist" --dev-url "http://localhost:3000"
}

Write-Host "Compiling native Windows NSIS (.exe) & MSI installers..." -ForegroundColor Green
npx @tauri-apps/cli@latest build --target x86_64-pc-windows-msvc
Write-Host "Installers ready in src-tauri/target/release/bundle/" -ForegroundColor Green
