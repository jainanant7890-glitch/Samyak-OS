#!/usr/bin/env bash
# Build SAMYAK OS .deb packages: samyak-core, samyak-orb, samyak-board, samyak-session, samyak-artwork.
# Linux-only (needs dpkg-deb and a Linux Electron runtime).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="0.1.0"
ARCH="amd64"
OUT="$ROOT/release/debs"
BUILD="$ROOT/release/build"
MODE="build"
if [ "${1:-}" = "--check" ]; then
  MODE="check"
fi

HOST="$(uname -s)"
if [ "$HOST" != "Linux" ]; then
  echo "SAMYAK .deb packaging requires Linux (dpkg-deb and a Linux Electron runtime)."
  echo "Current host: $HOST. Run this script on Ubuntu 24.04 or in the CI packaging job."
  echo "Planned packages: samyak-core, samyak-orb, samyak-board, samyak-session, samyak-artwork (version ${VERSION}, ${ARCH})."
  exit 2
fi

MISSING=()
for tool in dpkg-deb curl unzip sha256sum du; do
  command -v "$tool" >/dev/null 2>&1 || MISSING+=("$tool")
done
command -v node >/dev/null 2>&1 || MISSING+=("node")
command -v npm >/dev/null 2>&1 || MISSING+=("npm")

if [ "${#MISSING[@]}" -gt 0 ]; then
  echo "Missing required tools: ${MISSING[*]}"
  echo "Install them on Ubuntu 24.04 with:"
  echo "  sudo apt-get update && sudo apt-get install -y dpkg-dev fakeroot curl unzip ca-certificates nodejs npm"
  echo "Note: Vite 8 needs Node.js 22.12 or newer; Ubuntu 24.04 ships Node 18, so install Node 24 (see scripts/setup-linux.sh)."
  exit 2
fi

if [ "$MODE" = "check" ]; then
  cd "$ROOT"
  ELECTRON_VERSION="$(node -p "require('electron/package.json').version" 2>/dev/null || echo 'not installed')"
  echo "Tool check OK on Linux: dpkg-deb, curl, unzip, sha256sum, node $(node -v), npm $(npm -v)."
  echo "Electron version resolved from node_modules: ${ELECTRON_VERSION}"
  echo "No packages were built (--check)."
  exit 0
fi

cd "$ROOT"

if [ ! -d node_modules ]; then
  if [ -f package-lock.json ]; then npm ci; else npm install; fi
fi

npm run build

ELECTRON_VERSION="$(node -p "require('electron/package.json').version")"
APP_VERSION="$(node -p "require('./package.json').version")"
if [ "$APP_VERSION" != "$VERSION" ]; then
  echo "ERROR: package.json version ($APP_VERSION) does not match script version ($VERSION)."
  exit 1
fi

CACHE="$ROOT/distro/cache"
mkdir -p "$CACHE"
ZIP="$CACHE/electron-v${ELECTRON_VERSION}-linux-x64.zip"
if [ ! -f "$ZIP" ]; then
  echo "Downloading Electron v${ELECTRON_VERSION} linux-x64 runtime..."
  curl -fL --retry 3 -o "$ZIP.part" \
    "https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}/electron-v${ELECTRON_VERSION}-linux-x64.zip"
  mv "$ZIP.part" "$ZIP"
fi

rm -rf "$BUILD" "$OUT"
mkdir -p "$BUILD/runtime" "$OUT"
unzip -q "$ZIP" -d "$BUILD/runtime"

# --- Shared app payload -------------------------------------------------------
APP="$BUILD/app"
mkdir -p "$APP/out" "$APP/distro"
cp -a "$ROOT/out/." "$APP/out/"
cp -a "$ROOT/distro/branding" "$APP/distro/branding"
cat > "$APP/package.json" <<EOF
{
  "name": "samyak-os",
  "productName": "SAMYAK OS by CLECKO",
  "version": "${VERSION}",
  "private": true,
  "main": "out/main/index.js"
}
EOF

write_control() {
  local pkgdir="$1" package="$2" arch="$3" depends="$4" description="$5"
  mkdir -p "$pkgdir/DEBIAN"
  {
    echo "Package: $package"
    echo "Version: $VERSION"
    echo "Section: utils"
    echo "Priority: optional"
    echo "Architecture: $arch"
    echo "Maintainer: CLECKO <release@samyak.example.invalid>"
    echo "Installed-Size: $(du -sk --exclude=DEBIAN "$pkgdir" | cut -f1)"
    if [ -n "$depends" ]; then
      echo "Depends: $depends"
    fi
    echo "Description: $description"
  } > "$pkgdir/DEBIAN/control"
  chmod 0644 "$pkgdir/DEBIAN/control"
}

build_deb() {
  local pkgdir="$1" package="$2" arch="$3"
  dpkg-deb --root-owner-group --build "$pkgdir" "$OUT/${package}_${VERSION}_${arch}.deb" >/dev/null
  echo "Built ${package}_${VERSION}_${arch}.deb"
}

# --- samyak-core: Electron runtime + bundled Orb/Board app --------------------
CORE="$BUILD/samyak-core"
mkdir -p "$CORE/opt/samyak-os" "$CORE/usr/bin"
cp -a "$BUILD/runtime/." "$CORE/opt/samyak-os/"
rm -rf "$CORE/opt/samyak-os/resources/app" "$CORE/opt/samyak-os/resources/default_app.asar"
mkdir -p "$CORE/opt/samyak-os/resources/app"
cp -a "$APP/." "$CORE/opt/samyak-os/resources/app/"
cat > "$CORE/usr/bin/samyak-os" <<'EOF'
#!/bin/sh
exec /opt/samyak-os/electron /opt/samyak-os/resources/app "$@"
EOF
chmod 0755 "$CORE/usr/bin/samyak-os"
write_control "$CORE" "samyak-core" "$ARCH" \
  "libgtk-3-0t64 | libgtk-3-0, libnss3, libnspr4, libatk1.0-0t64 | libatk1.0-0, libatk-bridge2.0-0t64 | libatk-bridge2.0-0, libcups2t64 | libcups2, libdrm2, libxkbcommon0, libxcomposite1, libxdamage1, libxfixes3, libxrandr2, libgbm1, libasound2t64 | libasound2, libpango-1.0-0, libcairo2, libx11-6, libxext6, libsecret-1-0, libnotify4, xdg-utils" \
  "SAMYAK OS runtime: Electron runtime and the Orb/Board intelligence layer"
mkdir -p "$CORE/DEBIAN"
cat > "$CORE/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
# Chromium SUID sandbox helper. Required for the sandboxed renderer on Ubuntu 24.04.
if [ -f /opt/samyak-os/chrome-sandbox ]; then
  chown root:root /opt/samyak-os/chrome-sandbox 2>/dev/null || true
  chmod 4755 /opt/samyak-os/chrome-sandbox 2>/dev/null || true
fi
exit 0
EOF
chmod 0755 "$CORE/DEBIAN/postinst"
build_deb "$CORE" "samyak-core" "$ARCH"

# --- samyak-orb ---------------------------------------------------------------
ORB="$BUILD/samyak-orb"
mkdir -p "$ORB/usr/bin" "$ORB/usr/share/applications"
cat > "$ORB/usr/bin/samyak-orb" <<'EOF'
#!/bin/sh
exec /usr/bin/samyak-os --surface=orb "$@"
EOF
chmod 0755 "$ORB/usr/bin/samyak-orb"
cp "$ROOT/distro/desktop/samyak-orb.desktop" "$ORB/usr/share/applications/samyak-orb.desktop"
write_control "$ORB" "samyak-orb" "$ARCH" "samyak-core (= ${VERSION})" \
  "SAMYAK Orb command capsule (AI chat and document workflows)"
build_deb "$ORB" "samyak-orb" "$ARCH"

# --- samyak-board -------------------------------------------------------------
BOARD="$BUILD/samyak-board"
mkdir -p "$BOARD/usr/bin" "$BOARD/usr/share/applications"
cat > "$BOARD/usr/bin/samyak-board" <<'EOF'
#!/bin/sh
exec /usr/bin/samyak-os --surface=board "$@"
EOF
chmod 0755 "$BOARD/usr/bin/samyak-board"
cp "$ROOT/distro/desktop/samyak-board.desktop" "$BOARD/usr/share/applications/samyak-board.desktop"
write_control "$BOARD" "samyak-board" "$ARCH" "samyak-core (= ${VERSION})" \
  "SAMYAK Board: approvals, undo journal, Second Brain, memory, activity"
build_deb "$BOARD" "samyak-board" "$ARCH"

# --- samyak-session -----------------------------------------------------------
SESSION="$BUILD/samyak-session"
mkdir -p \
  "$SESSION/usr/lib/systemd/user" \
  "$SESSION/etc/systemd/user/graphical-session.target.wants" \
  "$SESSION/etc/xdg/autostart" \
  "$SESSION/usr/share/doc/samyak-session"
cp "$ROOT/distro/systemd/samyak-os.service" "$SESSION/usr/lib/systemd/user/samyak-os.service"
chmod 0644 "$SESSION/usr/lib/systemd/user/samyak-os.service"
ln -sf /usr/lib/systemd/user/samyak-os.service \
  "$SESSION/etc/systemd/user/graphical-session.target.wants/samyak-os.service"
cp "$ROOT/distro/autostart/samyak-os.desktop" "$SESSION/etc/xdg/autostart/samyak-os.desktop"
cp "$ROOT/distro/branding/os-release" "$SESSION/etc/os-release"
cp "$ROOT/distro/branding/lsb-release" "$SESSION/etc/lsb-release"
cp "$ROOT/distro/branding/issue" "$SESSION/etc/issue"
cp "$ROOT/distro/branding/os-release" "$SESSION/usr/share/doc/samyak-session/os-release.samyak"
cat > "$SESSION/usr/share/doc/samyak-session/README.Debian" <<'EOF'
SAMYAK OS session integration
============================

- /usr/lib/systemd/user/samyak-os.service starts SAMYAK Orb after the
  graphical session (enabled through graphical-session.target.wants).
- /etc/xdg/autostart/samyak-os.desktop is the XDG autostart fallback for KDE.
- The app holds a single-instance lock, so the service and autostart never
  create two windows.
- /etc/os-release identifies the distribution as SAMYAK OS by CLECKO.
- API keys use Electron safeStorage backed by the Secret Service
  (gnome-keyring/libsecret) or KWallet. The insecure basic_text backend is
  refused.
EOF
cat > "$SESSION/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
if command -v systemctl >/dev/null 2>&1; then
  systemctl --global enable samyak-os.service >/dev/null 2>&1 || true
fi
exit 0
EOF
mkdir -p "$SESSION/DEBIAN"
chmod 0755 "$SESSION/DEBIAN/postinst"
printf '%s\n' /etc/os-release /etc/lsb-release /etc/issue /etc/xdg/autostart/samyak-os.desktop > "$SESSION/DEBIAN/conffiles"
write_control "$SESSION" "samyak-session" "$ARCH" \
  "samyak-core (= ${VERSION}), libsecret-1-0, libnotify-bin, xdg-utils, gnome-keyring | kwalletmanager" \
  "SAMYAK OS session integration, autostart, systemd user unit, and os-release identity"
build_deb "$SESSION" "samyak-session" "$ARCH"

# --- samyak-artwork -----------------------------------------------------------
ART="$BUILD/samyak-artwork"
mkdir -p \
  "$ART/usr/share/icons/hicolor/scalable/apps" \
  "$ART/usr/share/pixmaps" \
  "$ART/usr/share/wallpapers/Samyak/contents/images" \
  "$ART/usr/share/backgrounds/samyak" \
  "$ART/usr/share/sddm/themes/samyak" \
  "$ART/usr/share/calamares/branding/samyak" \
  "$ART/usr/share/samyak/branding"
cp "$ROOT/distro/branding/samyak-icon.svg" "$ART/usr/share/icons/hicolor/scalable/apps/samyak-os.svg"
cp "$ROOT/distro/branding/samyak-icon.svg" "$ART/usr/share/icons/hicolor/scalable/apps/samyak-orb.svg"
cp "$ROOT/distro/branding/samyak-icon.svg" "$ART/usr/share/icons/hicolor/scalable/apps/samyak-board.svg"
cp "$ROOT/distro/branding/samyak-icon.svg" "$ART/usr/share/pixmaps/samyak-os.svg"
cp "$ROOT/distro/artwork/plasma-wallpaper/metadata.json" "$ART/usr/share/wallpapers/Samyak/metadata.json"
cp "$ROOT/distro/branding/samyak-wallpaper.svg" "$ART/usr/share/wallpapers/Samyak/contents/images/1920x1080.svg"
cp "$ROOT/distro/branding/samyak-wallpaper.svg" "$ART/usr/share/backgrounds/samyak/samyak-wallpaper.svg"
cp "$ROOT/distro/artwork/sddm-samyak/Main.qml" "$ART/usr/share/sddm/themes/samyak/Main.qml"
cp "$ROOT/distro/artwork/sddm-samyak/theme.conf" "$ART/usr/share/sddm/themes/samyak/theme.conf"
cp "$ROOT/distro/branding/samyak-wallpaper.svg" "$ART/usr/share/sddm/themes/samyak/background.svg"
cp "$ROOT/distro/branding/samyak-logo.svg" "$ART/usr/share/sddm/themes/samyak/logo.svg"
cp "$ROOT/distro/calamares/branding.desc" "$ART/usr/share/calamares/branding/samyak/branding.desc"
cp "$ROOT/distro/branding/samyak-logo.svg" "$ART/usr/share/calamares/branding/samyak/samyak-logo.svg"
cp "$ROOT/distro/branding/samyak-icon.svg" "$ART/usr/share/calamares/branding/samyak/samyak-icon.svg"
cp "$ROOT/distro/branding/samyak-welcome.svg" "$ART/usr/share/calamares/branding/samyak/samyak-welcome.svg"
cp "$ROOT/distro/branding/"*.svg "$ART/usr/share/samyak/branding/"
cp "$ROOT/distro/branding/os-release" "$ART/usr/share/samyak/branding/os-release"
cp "$ROOT/distro/branding/lsb-release" "$ART/usr/share/samyak/branding/lsb-release"
cp "$ROOT/distro/branding/issue" "$ART/usr/share/samyak/branding/issue"
mkdir -p "$ART/DEBIAN"
cat > "$ART/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi
exit 0
EOF
chmod 0755 "$ART/DEBIAN/postinst"
write_control "$ART" "samyak-artwork" "all" "hicolor-icon-theme" \
  "SAMYAK OS artwork: logo, wallpaper, SDDM greeter theme, Calamares branding"
build_deb "$ART" "samyak-artwork" "all"

# --- Checksums ----------------------------------------------------------------
( cd "$OUT" && sha256sum ./*.deb > SHA256SUMS-debs.txt )
echo "Checksums written to $OUT/SHA256SUMS-debs.txt"
cat "$OUT/SHA256SUMS-debs.txt"
