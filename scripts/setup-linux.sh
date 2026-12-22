#!/usr/bin/env bash
# Prepare an Ubuntu 24.04 LTS development or build machine for SAMYAK OS.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [ "$(uname -s)" != "Linux" ]; then
  echo "This setup script targets Linux (Ubuntu 24.04 LTS). Current host: $(uname -s)."
  exit 2
fi

APT_PACKAGES=(
  build-essential ca-certificates curl unzip git
  libnss3 libgtk-3-0t64 libasound2t64 libgbm1 libx11-6 libxext6 libxrandr2
  libsecret-1-0 gnome-keyring libnotify-bin xdg-utils
  xvfb
)

echo "Installing system packages (needs sudo)..."
sudo apt-get update
sudo apt-get install -y "${APT_PACKAGES[@]}"

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo
  echo "Node.js 22.12+ is required (Vite 8 / electron-vite 6). Ubuntu 24.04 ships Node 18."
  echo "Install Node.js 24, then re-run this script:"
  echo "  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -"
  echo "  sudo apt-get install -y nodejs"
  exit 1
fi

cd "$ROOT"
if [ -f package-lock.json ]; then
  npm ci
else
  npm install
fi

npm run typecheck
npm test
npm run build

echo
echo "SAMYAK OS development environment is ready."
echo "  Launch Orb:   npm start -- --surface=orb"
echo "  Launch Board: npm start -- --surface=board"
echo "  Smoke test:   bash scripts/smoke-xvfb.sh"
echo "  Build debs:   bash scripts/build-debs.sh"
echo "  Build ISO:    sudo -E bash scripts/build-iso.sh   (Ubuntu 24.04 build host)"
