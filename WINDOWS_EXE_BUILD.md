# Building Evince for Windows 11 (`.exe` + Default PDF Reader)

The built Windows 11 `.exe` automatically hides the web preview's ZIP/build menu items and registers `.pdf` file associations so you can double-click any PDF in Windows Explorer to open it directly in Evince.

## Option 1 — One-Click Script (Easiest)
1. Download the project **ZIP** from the preview and extract it on Windows 11.
2. Ensure **Node.js LTS** is installed (`https://nodejs.org`).
3. Double-click **`build-exe.bat`**.
4. Your installer and portable `.exe` appear inside the **`release\`** folder!

## Option 2 — Manual Command (PowerShell / CMD)
```powershell
$env:ELECTRON_MIRROR="https://cdn.npmmirror.com/binaries/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://cdn.npmmirror.com/binaries/electron-builder-binaries/"
npm.cmd install --legacy-peer-deps
npm.cmd install -D electron electron-builder --legacy-peer-deps
npm.cmd run build:exe
```

## Output Files (`release\`)
- **`Evince-Setup-1.0.0-x64.exe`** — Full Windows 11 installer (registers `.pdf` association + Start Menu & Desktop shortcuts)
- **`Evince-Portable-1.0.0.exe`** — Standalone portable app (no installation required)

## Set as Default PDF Reader on Windows 11
1. Run **`Evince-Setup-1.0.0-x64.exe`**.
2. Right-click any `.pdf` file → **Open with** → **Choose another app**.
3. Select **Evince** and click **Always**.
   - Or go to **Windows Settings → Apps → Default apps**, search **`.pdf`**, and pick **Evince**.
4. Double-clicking any PDF now opens it straight in Evince. Opening additional PDFs while Evince is running opens them as tabs inside the same window.
