#!/usr/bin/env bash
# Headless smoke test: start SAMYAK OS under Xvfb, confirm the preload bridge exists
# and the renderer has no Node require/process globals.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [ "$(uname -s)" != "Linux" ]; then
  echo "xvfb smoke test requires Linux. Current host: $(uname -s)."
  exit 2
fi

if ! command -v xvfb-run >/dev/null 2>&1; then
  echo "xvfb-run is missing. Install it with: sudo apt-get update && sudo apt-get install -y xvfb"
  exit 2
fi

if [ ! -f out/main/index.js ] || [ ! -f out/renderer/index.html ]; then
  echo "Build output missing; running npm run build..."
  npm run build
fi

ELECTRON_BIN="node_modules/electron/dist/electron"
if [ ! -x "$ELECTRON_BIN" ]; then
  echo "Electron binary is missing at $ELECTRON_BIN."
  echo "Run: npm rebuild electron   (or reinstall without ELECTRON_SKIP_BINARY_DOWNLOAD=1)"
  exit 2
fi

LOG="$(mktemp)"
set +e
if [ "${SMOKE_NO_SANDBOX:-0}" = "1" ]; then
  # CI containers only: Chromium's SUID sandbox needs user namespaces or setuid.
  timeout 90 xvfb-run -a "$ELECTRON_BIN" . --smoke --no-sandbox >"$LOG" 2>&1
else
  timeout 90 xvfb-run -a "$ELECTRON_BIN" . --smoke >"$LOG" 2>&1
fi
STATUS=$?
set -e

grep -E "SAMYAK_SMOKE|Error|error" "$LOG" | tail -20 || true
if [ "$STATUS" -ne 0 ] || ! grep -q "SAMYAK_SMOKE_OK" "$LOG"; then
  echo "XVFB SMOKE FAILED (exit $STATUS)"
  tail -40 "$LOG"
  rm -f "$LOG"
  exit 1
fi

echo "XVFB SMOKE PASSED"
rm -f "$LOG"
