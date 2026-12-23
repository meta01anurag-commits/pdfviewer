export interface PortPatch {
  file: string;
  summary: string;
  diff: string;
}

export const EVINCE_WIN11_PATCHES: PortPatch[] = [
  {
    file: 'evince-main/meson.build',
    summary: 'Targets Windows 10/11 (0x0A00), uses host_machine for cross-builds, makes libm optional on Windows/MSVC, and disables systemd user units.',
    diff: `-if build_machine.system() == 'windows'
-  common_flags += '-D_WIN32_WINNT=0x0500'
+if host_machine.system() == 'windows'
+  common_flags += ['-D_WIN32_WINNT=0x0A00', '-DWINVER=0x0A00']

-m_dep = cc.find_library('m')
+m_dep = cc.find_library('m', required: host_machine.system() != 'windows')

-install_systemd_user_unit_dir = (systemd_user_unit_dir != 'no')
+install_systemd_user_unit_dir = (ev_platform != 'win32' and host_machine.system() != 'windows' and systemd_user_unit_dir != 'no')`,
  },
  {
    file: 'evince-main/shell/meson.build',
    summary: 'Links Windows GUI flags and sets win_subsystem: windows so evince.exe opens without a black console window.',
    diff: ` evince = executable(
   'evince',
   sources: evince_sources + files('main.c'),
   dependencies: evince_deps,
   c_args: evince_cflags,
+  link_args: evince_ldflags,
+  win_subsystem: 'windows',
   install: true,
 )`,
  },
  {
    file: 'evince-main/previewer/meson.build',
    summary: 'Sets win_subsystem: windows for evince-previewer.exe.',
    diff: ` previewer = executable(
   'evince-previewer',
   previewer_sources,
   link_args: common_ldflags,
+  win_subsystem: 'windows',
   install: true,
 )`,
  },
  {
    file: 'evince-main/shell/ev-application.c',
    summary: 'Spawns bin/evince.exe on Windows and quotes the path for directories containing spaces.',
    diff: `-	path = g_build_filename (dir, "bin", "evince", NULL);
+	path = g_build_filename (dir, "bin", "evince.exe", NULL);

-	g_string_append_printf (cmd, " %s", path);
+	quoted = ev_spawn_quote_argument (path);
+	g_string_append_printf (cmd, " %s", quoted);
+	g_free (quoted);`,
  },
  {
    file: 'evince-main/shell/main.c',
    summary: 'Enables Per-Monitor V2 DPI awareness dynamically on Windows 10/11 for sharp HiDPI text rendering.',
    diff: `+    /* Enable Per-Monitor V2 DPI awareness on Windows 10/11 */
+    HMODULE user32 = GetModuleHandle ("user32.dll");
+    if (user32 != NULL) {
+      SetProcessDpiAwarenessContext_t p_SetDpiAwareness =
+        (SetProcessDpiAwarenessContext_t) GetProcAddress (user32, "SetProcessDpiAwarenessContext");
+      if (p_SetDpiAwareness != NULL)
+        p_SetDpiAwareness ((HANDLE)(INT_PTR)-4);
+    }`,
  },
  {
    file: 'POSIX unistd.h guards (6 files)',
    summary: 'Wrapped <unistd.h> with #ifndef _MSC_VER and mapped getpid to _getpid in ev-file-helpers.c.',
    diff: `+#ifndef _MSC_VER
 #include <unistd.h>
+#else
+#include <io.h>
+#include <process.h>
+#define getpid _getpid
+#endif`,
  },
];

export const BUILD_SCRIPT_SH = `#!/usr/bin/env bash
# Native Windows 11 build script for Evince (run inside MSYS2 UCRT64 shell)
set -euo pipefail

BUILD_DIR="\${BUILD_DIR:-_build-win11}"
DIST_DIR="\${DIST_DIR:-evince-win11-portable}"
PREFIX="/ucrt64"

echo "[1/5] Installing MSYS2 UCRT64 dependencies..."
pacman -Sy --needed --noconfirm \\
  mingw-w64-ucrt-x86_64-toolchain \\
  mingw-w64-ucrt-x86_64-meson \\
  mingw-w64-ucrt-x86_64-ninja \\
  mingw-w64-ucrt-x86_64-pkgconf \\
  mingw-w64-ucrt-x86_64-gtk4 \\
  mingw-w64-ucrt-x86_64-libadwaita \\
  mingw-w64-ucrt-x86_64-glib2 \\
  mingw-w64-ucrt-x86_64-gdk-pixbuf2 \\
  mingw-w64-ucrt-x86_64-cairo \\
  mingw-w64-ucrt-x86_64-poppler \\
  mingw-w64-ucrt-x86_64-exempi \\
  mingw-w64-ucrt-x86_64-libarchive \\
  mingw-w64-ucrt-x86_64-libtiff \\
  mingw-w64-ucrt-x86_64-libgxps \\
  mingw-w64-ucrt-x86_64-djvulibre \\
  mingw-w64-ucrt-x86_64-zlib \\
  mingw-w64-ucrt-x86_64-gettext \\
  mingw-w64-ucrt-x86_64-itstool

echo "[2/5] Configuring Meson for Windows 11..."
meson setup "$BUILD_DIR" \\
  --prefix="$PREFIX" \\
  --buildtype=release \\
  -Dplatform=win32 \\
  -Ddbus=false \\
  -Dnautilus=false \\
  -Dkeyring=disabled \\
  -Dgtk_unix_print=disabled \\
  -Dthumbnail_cache=disabled \\
  -Dthumbnailer=false \\
  -Dintrospection=false \\
  -Dgtk_doc=false \\
  -Duser_doc=false \\
  -Dinternal_synctex=true \\
  -Dinternal_sysprof=true \\
  -Dpdf=enabled \\
  -Dps=disabled \\
  -Dcomics=auto \\
  -Dtiff=auto \\
  -Dxps=auto \\
  -Ddjvu=auto \\
  -Dsystemduserunitdir=no

echo "[3/5] Compiling Evince..."
ninja -C "$BUILD_DIR"

echo "[4/5] Staging portable Windows 11 bundle in $DIST_DIR..."
rm -rf "$DIST_DIR"
DESTDIR="$(pwd)/$DIST_DIR-stage" ninja -C "$BUILD_DIR" install

mkdir -p "$DIST_DIR/bin" "$DIST_DIR/lib" "$DIST_DIR/share"
cp -a "$DIST_DIR-stage$PREFIX/bin/"* "$DIST_DIR/bin/"
cp -a "$DIST_DIR-stage$PREFIX/lib/evince" "$DIST_DIR/lib/" 2>/dev/null || true
cp -a "$DIST_DIR-stage$PREFIX/share/"* "$DIST_DIR/share/"

echo "[5/5] Bundling runtime DLLs and GTK schemas..."
if command -v ldd >/dev/null 2>&1; then
  for bin in "$DIST_DIR/bin/"*.exe "$DIST_DIR/lib/evince/"*/backends/*.dll; do
    [ -e "$bin" ] || continue
    ldd "$bin" | awk '/\\/ucrt64\\/bin\\// {print $3}' | while read -r dll; do
      cp -nu "$dll" "$DIST_DIR/bin/"
    done
  done
fi

mkdir -p "$DIST_DIR/share/glib-2.0/schemas"
cp -nu "$PREFIX/share/glib-2.0/schemas/"* "$DIST_DIR/share/glib-2.0/schemas/" 2>/dev/null || true
glib-compile-schemas "$DIST_DIR/share/glib-2.0/schemas" || true

mkdir -p "$DIST_DIR/share/icons/Adwaita" "$DIST_DIR/share/icons/hicolor"
cp -a "$PREFIX/share/icons/Adwaita/." "$DIST_DIR/share/icons/Adwaita/" 2>/dev/null || true
cp -a "$PREFIX/share/icons/hicolor/." "$DIST_DIR/share/icons/hicolor/" 2>/dev/null || true
cp -a "$PREFIX/share/poppler" "$DIST_DIR/share/" 2>/dev/null || true

cp -f build-aux/windows/evince-win11.manifest "$DIST_DIR/bin/evince.exe.manifest"
rm -rf "$DIST_DIR-stage"

echo "Done! Launch $DIST_DIR/bin/evince.exe on Windows 11."`;

export const WIN11_MANIFEST_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0" xmlns:asmv3="urn:schemas-microsoft-com:asm.v3">
  <assemblyIdentity version="49.0.0.0" processorArchitecture="*" name="GNOME.Evince.DocumentViewer" type="win32" />
  <description>Evince Document Viewer for Windows 11</description>
  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*" />
    </dependentAssembly>
  </dependency>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application>
      <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}" />
    </application>
  </compatibility>
  <asmv3:application>
    <asmv3:windowsSettings>
      <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2, PerMonitor</dpiAwareness>
      <activeCodePage xmlns="http://schemas.microsoft.com/SMI/2019/WindowsSettings">UTF-8</activeCodePage>
      <longPathAware xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">true</longPathAware>
    </asmv3:windowsSettings>
  </asmv3:application>
</assembly>`;

export const GITHUB_WORKFLOW_YML = `name: Build Evince for Windows 11

on:
  workflow_dispatch:
  push:
    branches: [ main ]

jobs:
  build-win11:
    runs-on: windows-latest
    defaults:
      run:
        shell: msys2 {0}
    steps:
      - uses: actions/checkout@v4
      - uses: msys2/setup-msys2@v2
        with:
          msystem: UCRT64
          update: true
          install: >-
            mingw-w64-ucrt-x86_64-toolchain mingw-w64-ucrt-x86_64-meson
            mingw-w64-ucrt-x86_64-ninja mingw-w64-ucrt-x86_64-pkgconf
            mingw-w64-ucrt-x86_64-gtk4 mingw-w64-ucrt-x86_64-libadwaita
            mingw-w64-ucrt-x86_64-glib2 mingw-w64-ucrt-x86_64-gdk-pixbuf2
            mingw-w64-ucrt-x86_64-cairo mingw-w64-ucrt-x86_64-poppler
            mingw-w64-ucrt-x86_64-exempi mingw-w64-ucrt-x86_64-libarchive
            mingw-w64-ucrt-x86_64-libtiff mingw-w64-ucrt-x86_64-libgxps
            mingw-w64-ucrt-x86_64-djvulibre mingw-w64-ucrt-x86_64-zlib
            mingw-w64-ucrt-x86_64-gettext
      - name: Configure and build portable Windows 11 package
        run: bash build-aux/windows/build-win11.sh
      - name: Upload Evince Windows 11 Portable
        uses: actions/upload-artifact@v4
        with:
          name: evince-win11-portable
          path: evince-win11-portable`;
