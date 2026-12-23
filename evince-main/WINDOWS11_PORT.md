# Running Evince on Windows 11

This copy of Evince has been patched for Windows 11 compatibility.

## Source Changes Applied
1. `meson.build`: Changed `build_machine` to `host_machine` for Windows detection, upgraded `_WIN32_WINNT` from `0x0500` (Windows 2000) to `0x0A00` (Windows 10/11) with `WINVER=0x0A00`, made `libm` optional on Windows/MSVC, and disabled `systemd` user units for `win32`.
2. `shell/meson.build` & `previewer/meson.build`: Enabled `win_subsystem: 'windows'` and passed `evince_ldflags` so Evince launches cleanly without opening a console window.
3. `shell/ev-application.c`: Changed Windows child spawn binary from `bin/evince` to `bin/evince.exe` and quoted the executable path so directories with spaces (e.g., `C:\Program Files\...`) work properly.
4. `shell/main.c`: Enabled dynamic Per-Monitor V2 DPI awareness (`SetProcessDpiAwarenessContext`) for crisp rendering on Windows 11 HiDPI displays.
5. `libdocument/ev-file-helpers.c`, `libdocument/ev-image.c`, `libview/ev-print-operation.c`, `shell/ev-window.c`, `shell/ev-application.c`, `previewer/ev-previewer.c`: Guarded `<unistd.h>` with `#ifndef _MSC_VER` (and mapped `getpid` to `_getpid` on MSVC).
6. Added `build-aux/windows/evince-win11.manifest`, `build-aux/windows/build-win11.sh`, and `.github/workflows/windows-build.yml`.

## Option 1: Build Native `.exe` on Windows 11 (MSYS2 UCRT64)
1. Install [MSYS2](https://www.msys2.org/).
2. Open the **MSYS2 UCRT64** terminal.
3. `cd` into `evince-main` and run:
   ```bash
   bash build-aux/windows/build-win11.sh
   ```
4. Launch `evince-win11-portable\bin\evince.exe`.

## Option 2: Automated Cloud Build (No Local Setup)
Push `evince-main` to a GitHub repository and run the **Build Evince for Windows 11** workflow under the **Actions** tab to download the `evince-win11-portable` artifact.
