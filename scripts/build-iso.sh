#!/usr/bin/env bash
# Build the SAMYAK OS live/installer ISO with Debian/Ubuntu live-build tooling.
# Requires root (live-build uses chroot and loop mounts) and Ubuntu 24.04 with live-build.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="0.1.0"
LIVE_DIR="$ROOT/distro/live-build"
ISO_DIR="$ROOT/release/iso"
ISO_NAME="SAMYAK-OS-by-CLECKO-${VERSION}-amd64.iso"
MODE="build"
if [ "${1:-}" = "--check" ]; then
  MODE="check"
fi

HOST="$(uname -s)"
if [ "$HOST" != "Linux" ]; then
  echo "SAMYAK ISO build requires Linux with live-build, debootstrap, and root privileges."
  echo "Current host: $HOST. Use an Ubuntu 24.04 build host or the CI packaging workflow."
  echo "Planned ISO: release/iso/${ISO_NAME}"
  exit 2
fi

MISSING=()
for tool in lb debootstrap xorriso mksquashfs dpkg-deb; do
  command -v "$tool" >/dev/null 2>&1 || MISSING+=("$tool")
done
if [ "${#MISSING[@]}" -gt 0 ]; then
  echo "Missing ISO build tools: ${MISSING[*]}"
  echo "Install them on Ubuntu 24.04 with:"
  echo "  sudo apt-get update && sudo apt-get install -y live-build debootstrap xorriso squashfs-tools dpkg-dev apt-utils ca-certificates curl unzip isolinux syslinux-common grub-pc-bin grub-efi-amd64-bin mtools dosfstools nodejs npm"
  echo "Node.js 22.12+ is required for the app build; see scripts/setup-linux.sh."
  exit 2
fi

if [ "$MODE" = "check" ]; then
  echo "Tool check OK on Linux: lb, debootstrap, xorriso, mksquashfs, dpkg-deb."
  echo "The real build also needs root and network access to Ubuntu noble archives."
  echo "No ISO was built (--check)."
  exit 0
fi

if [ "$(id -u)" -ne 0 ]; then
  echo "live-build needs root. Re-run with:"
  echo "  sudo -E bash scripts/build-iso.sh"
  exit 2
fi

bash "$ROOT/scripts/build-debs.sh"

mkdir -p "$LIVE_DIR/config/packages.chroot" "$ISO_DIR"
rm -f "$LIVE_DIR/config/packages.chroot/"*.deb
cp "$ROOT/release/debs/"*.deb "$LIVE_DIR/config/packages.chroot/"

chmod +x "$LIVE_DIR/auto/config" "$LIVE_DIR/config/hooks/live/"*.hook.chroot 2>/dev/null || true
chmod +x "$LIVE_DIR/config/hooks/normal/"*.hook.binary 2>/dev/null || true

(
  cd "$LIVE_DIR"
  lb clean --purge
  lb build
)

BUILT_ISO="$LIVE_DIR/live-image-amd64.hybrid.iso"
if [ ! -f "$BUILT_ISO" ]; then
  echo "ERROR: live-build finished without producing live-image-amd64.hybrid.iso."
  exit 1
fi
mv "$BUILT_ISO" "$ISO_DIR/$ISO_NAME"
( cd "$ISO_DIR" && sha256sum "$ISO_NAME" > "$ISO_NAME.sha256" )

echo "ISO built: $ISO_DIR/$ISO_NAME"
cat "$ISO_DIR/$ISO_NAME.sha256"
echo "Next: run the VM checklist in docs/VM-TEST.md before claiming Gate G3 or G5."
