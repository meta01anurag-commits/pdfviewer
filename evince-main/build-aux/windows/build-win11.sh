#!/usr/bin/env bash
# Native Windows 11 build script for Evince (run inside MSYS2 UCRT64 shell)
set -euo pipefail

BUILD_DIR="${BUILD_DIR:-_build-win11}"
DIST_DIR="${DIST_DIR:-evince-win11-portable}"
PREFIX="/ucrt64"

echo "[1/5] Installing MSYS2 UCRT64 dependencies..."
pacman -Sy --needed --noconfirm \
  mingw-w64-ucrt-x86_64-toolchain \
  mingw-w64-ucrt-x86_64-meson \
  mingw-w64-ucrt-x86_64-ninja \
  mingw-w64-ucrt-x86_64-pkgconf \
  mingw-w64-ucrt-x86_64-gtk4 \
  mingw-w64-ucrt-x86_64-libadwaita \
  mingw-w64-ucrt-x86_64-glib2 \
  mingw-w64-ucrt-x86_64-gdk-pixbuf2 \
  mingw-w64-ucrt-x86_64-cairo \
  mingw-w64-ucrt-x86_64-poppler \
  mingw-w64-ucrt-x86_64-exempi \
  mingw-w64-ucrt-x86_64-libarchive \
  mingw-w64-ucrt-x86_64-libtiff \
  mingw-w64-ucrt-x86_64-libgxps \
  mingw-w64-ucrt-x86_64-djvulibre \
  mingw-w64-ucrt-x86_64-zlib \
  mingw-w64-ucrt-x86_64-gettext \
  mingw-w64-ucrt-x86_64-itstool

echo "[2/5] Configuring Meson for Windows 11..."
meson setup "$BUILD_DIR" \
  --prefix="$PREFIX" \
  --buildtype=release \
  -Dplatform=win32 \
  -Ddbus=false \
  -Dnautilus=false \
  -Dkeyring=disabled \
  -Dgtk_unix_print=disabled \
  -Dthumbnail_cache=disabled \
  -Dthumbnailer=false \
  -Dintrospection=false \
  -Dgtk_doc=false \
  -Duser_doc=false \
  -Dinternal_synctex=true \
  -Dinternal_sysprof=true \
  -Dpdf=enabled \
  -Dps=disabled \
  -Dcomics=auto \
  -Dtiff=auto \
  -Dxps=auto \
  -Ddjvu=auto \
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
    ldd "$bin" | awk '/\/ucrt64\/bin\// {print $3}' | while read -r dll; do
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

echo "Done! Launch $DIST_DIR/bin/evince.exe on Windows 11."
