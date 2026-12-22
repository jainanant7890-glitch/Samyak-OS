#!/usr/bin/env bash
# Run all local checks: typecheck, unit/integration tests, production build.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

npm run typecheck
npm test
npm run build

echo "ALL CHECK STEPS PASSED"
