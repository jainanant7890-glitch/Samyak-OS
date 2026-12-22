#!/usr/bin/env bash
# Build a flat APT repository (Packages.gz + Release) from release/debs.
# Optional GPG signing when SAMYAK_GPG_KEY names an existing secret key.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEBS="$ROOT/release/debs"
REPO="$ROOT/release/apt"
DIST="stable"
COMPONENT="main"

if [ "$(uname -s)" != "Linux" ]; then
  echo "APT repository metadata requires Linux tools (dpkg-scanpackages or apt-ftparchive)."
  echo "Current host: $(uname -s)."
  exit 2
fi

if [ ! -d "$DEBS" ] || ! ls "$DEBS"/*.deb >/dev/null 2>&1; then
  echo "No .deb files in $DEBS. Run scripts/build-debs.sh first."
  exit 2
fi

if command -v dpkg-scanpackages >/dev/null 2>&1; then
  SCANNER="dpkg-scanpackages"
elif command -v apt-ftparchive >/dev/null 2>&1; then
  SCANNER="apt-ftparchive"
else
  echo "Missing dpkg-scanpackages (dpkg-dev) or apt-ftparchive (apt-utils)."
  echo "Install on Ubuntu 24.04: sudo apt-get install -y dpkg-dev apt-utils gnupg"
  exit 2
fi

rm -rf "$REPO"
mkdir -p "$REPO/pool/main/s" "$REPO/dists/$DIST/$COMPONENT/binary-amd64"

for deb in "$DEBS"/*.deb; do
  base="$(basename "$deb")"
  pkg="${base%%_*}"
  mkdir -p "$REPO/pool/main/s/$pkg"
  cp "$deb" "$REPO/pool/main/s/$pkg/$base"
done

(
  cd "$REPO"
  if [ "$SCANNER" = "dpkg-scanpackages" ]; then
    dpkg-scanpackages --multiversion pool > "dists/$DIST/$COMPONENT/binary-amd64/Packages" 2>/dev/null
  else
    apt-ftparchive packages pool > "dists/$DIST/$COMPONENT/binary-amd64/Packages"
  fi
  gzip -9 -k -f "dists/$DIST/$COMPONENT/binary-amd64/Packages"
  {
    echo "Origin: SAMYAK OS by CLECKO"
    echo "Label: SAMYAK OS"
    echo "Suite: $DIST"
    echo "Codename: $DIST"
    echo "Architectures: amd64 all"
    echo "Components: $COMPONENT"
    echo "Description: SAMYAK OS by CLECKO 0.1.0 packages"
    echo "SHA256:"
    for f in "dists/$DIST/$COMPONENT/binary-amd64/Packages" "dists/$DIST/$COMPONENT/binary-amd64/Packages.gz"; do
      echo " $(sha256sum "$f" | cut -d' ' -f1) $(stat -c%s "$f") $f"
    done
  } > "dists/$DIST/Release"
)

if [ -n "${SAMYAK_GPG_KEY:-}" ]; then
  if ! command -v gpg >/dev/null 2>&1; then
    echo "SAMYAK_GPG_KEY is set but gpg is missing. Install gnupg."
    exit 2
  fi
  gpg --batch --yes --local-user "$SAMYAK_GPG_KEY" --armor --detach-sign \
    --output "$REPO/dists/$DIST/Release.gpg" "$REPO/dists/$DIST/Release"
  gpg --batch --yes --local-user "$SAMYAK_GPG_KEY" --armor --detach-sign \
    --output "$REPO/dists/$DIST/InRelease" "$REPO/dists/$DIST/Release"
  echo "Repository signed with key $SAMYAK_GPG_KEY."
else
  echo "Repository built UNSIGNED. Set SAMYAK_GPG_KEY to sign Release metadata before publishing."
fi

echo "APT repository written to $REPO"
