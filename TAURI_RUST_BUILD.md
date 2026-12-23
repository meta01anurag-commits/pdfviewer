# PDF VIEWER — Tauri 2 + Rust Build & Distribution Guide

Low-RAM **PDF VIEWER** for Windows 11 powered by **Tauri 2**, **Rust (`lopdf`)**, and **WebView2** with full text selection, copy/find bar, Windows 11 Default PDF Viewer registration, and your uploaded PDF logo for both the app and `.pdf` files.

## What's Included

- **Text Selection, Copy & Find Words**: Crisp selectable PDF text layer preserving line breaks (`hasEOL`), `Ctrl+C` / `Ctrl+F` (prefills selected text), and a floating **Copy / Find** action bar when selecting words.
- **Renamed to `PDF VIEWER`**: Updated window title, app header, installer product name, shortcuts, and file-type labels.
- **Same Uploaded PDF Logo Everywhere**: Multi-resolution `src-tauri/icons/icon.ico` and `build/icon.ico` built from the uploaded orange/red PDF logo (`public/pwa-192x192.png` + `public/pwa-512x512.png`), embedded into the app icon, installer, and Windows `.pdf` file association icon (`pdf-viewer.ico`).
- **Windows 11 Default PDF Viewer Support**: `src-tauri/nsis/hooks.nsh` registers `PDF VIEWER` in `HKCU\Software\RegisteredApplications` and `HKCU\Software\Classes\.pdf\OpenWithProgids`, plus a **Set as Default PDF Viewer** option in the app menu that opens Windows 11 Default Apps settings (`ms-settings:defaultapps`). Double-clicking any `.pdf` opens it in `PDF VIEWER` (and opens additional files in new tabs via single-instance forwarding).
- **Low-RAM Rust Backend (`src-tauri/`)**:
  - `lopdf` for metadata, outline, streaming search, merge, split, delete, and rotate operations.
  - Optional `pdfium-render` gated behind `--features pdfium` (disabled by default so no extra DLLs are required).
  - In-memory `OptimisticStore<T>` (`apply` / `commit` / `rollback`) in both Rust (`src-tauri/src/optimistic.rs`) and TypeScript (`src/lib/optimisticStore.ts`).

## Automatic Windows Installer Build on GitHub

1. Upload/push this repository to GitHub (`main` or `master` branch).
2. Open the **Actions** tab on GitHub — the **Build Windows Installer (PDF VIEWER)** workflow runs automatically (you can also click **Run workflow** manually at any time).
3. When it finishes, open the run and download **`PDF-VIEWER-Windows-Installers`**, which contains:
   - NSIS installer (`.exe`) — installs **PDF VIEWER** and registers it for `.pdf` files
   - MSI installer (`.msi`)
   - `PDF-VIEWER-Portable.exe`

## Local Windows 11 Build

```bash
cargo install tauri-cli --version "^2" --locked
cargo tauri build
```

Optional native PDFium thumbnail build (requires `pdfium.dll`):
```bash
cargo tauri build -- --features pdfium
```
