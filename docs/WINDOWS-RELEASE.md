# SAMYAK Desktop for Windows — Build, Install, Update

Version 0.1.0 · **UNSIGNED RC** unless a release owner signs the artifacts.
SAMYAK Desktop for Windows is an installer-based companion app for the official
SAMYAK OS by CLECKO Linux distribution. It is not an operating system and does
not replace or modify SAMYAK OS.

## 1. Artifacts

Built into `release/windows/`:

| File | What it is |
| --- | --- |
| `SAMYAK-Desktop-Setup-0.1.0-x64.exe` | NSIS installer, per-user, x64 |
| `SAMYAK-Desktop-0.1.0-x64-portable.exe` | Single-file portable launcher, x64 |
| `win-unpacked/` | Unpacked app folder (`SamyakDesktop.exe`) used for local smoke tests |
| `SHA256SUMS-windows.txt` | SHA-256 of top-level artifacts |
| `*.blockmap`, `latest*.yml` | electron-builder metadata; auto-update is disabled (`publish: null`) |

Artifacts are **unsigned RC** in this repository: no certificate, HSM, or CI
signing secret exists here. Never label an unsigned artifact as signed.

## 2. Build from source

Requirements: Windows 10/11 x64 (or Windows Server / GitHub `windows-latest`),
Node.js 24, npm 11, network access for `npm ci` and the Electron binary.

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run smoke:windows
set CSC_IDENTITY_AUTO_DISCOVERY=false
npm run dist:win
npm run release:windows:hash
```

`npm run dist:win` builds the NSIS x64 installer and the portable x64 exe.
`npm run dist:win:arm64` builds a portable arm64 exe only; it is optional and
not part of the default release (see the report for this run's status).
`npm run icons` regenerates the locally generated PNG/ICO icons
(`distro/branding/samyak-icon.{png,ico}`); they contain no third-party artwork.

GitHub Actions: `.github/workflows/windows.yml` runs the same steps on
`windows-latest` and uploads the unsigned RC artifacts.

## 3. Code signing (only with a real certificate)

Signing is intentionally not faked. To sign, a release owner must provide one of:

- CI secrets `CSC_LINK` (base64 or path to a `.pfx`) and `CSC_KEY_PASSWORD`, or
- a custom electron-builder sign hook pointing to an HSM/token.

Do not commit certificates or passwords. Without them, `CSC_IDENTITY_AUTO_DISCOVERY=false`
forces unsigned output and electron-builder logs "no code signing certificate
configured, signing is skipped". After a real signed build, set
`SAMYAK_SIGNED=1` when running `npm run release:windows:hash` and update the
release notes.

## 4. Install, run, uninstall

### Installer (recommended)

1. Verify `SAMYAK-Desktop-Setup-0.1.0-x64.exe` against `SHA256SUMS-windows.txt`:

   ```powershell
   Get-FileHash .\SAMYAK-Desktop-Setup-0.1.0-x64.exe -Algorithm SHA256
   ```

2. Run the installer. It is per-user (`perMachine: false`, `allowElevation: false`),
   installs to `%LOCALAPPDATA%\Programs\samyak-desktop`, and creates Start Menu
   and Desktop shortcuts named "SAMYAK Desktop". Windows UAC is not requested.
3. Because the RC is unsigned, Windows SmartScreen may show "Windows protected
   your PC". Choose "More info" → "Run anyway" only if you trust the source and
   the hash matches.
4. Start "SAMYAK Desktop". Board opens; press **Ctrl+K**, click **Open Orb** in
   the Board header, or use the tray menu to toggle the Orb overlay.
5. First run: open **Settings & Privacy** and set an OpenAI-compatible provider
   (cloud OpenAI-compatible URL + key, or local Ollama at
   `http://127.0.0.1:11434/v1` with no key). Then add folders in **Second Brain**.
6. Uninstall via Settings → Apps → "SAMYAK Desktop 0.1.0" → Uninstall, or the
   Start Menu folder. User data in `%APPDATA%\SAMYAK` is kept
   (`deleteAppDataOnUninstall: false`); delete that folder manually if desired.

### Portable

Run `SAMYAK-Desktop-0.1.0-x64-portable.exe`. It unpacks to a temporary folder on
each launch and uses the normal `%APPDATA%\SAMYAK` data folder unless
`SAMYAK_USER_DATA_DIR` is set to an absolute path before launch. For an
isolated, fully portable data folder:

```powershell
$env:SAMYAK_USER_DATA_DIR = 'D:\SAMYAK-Data'
.\SAMYAK-Desktop-0.1.0-x64-portable.exe
```

## 5. Where data lives

| Data | Path |
| --- | --- |
| App userData root | `%APPDATA%\SAMYAK` (override: absolute `SAMYAK_USER_DATA_DIR`) |
| Provider settings | `%APPDATA%\SAMYAK\config\settings.json` |
| Encrypted API key | `%APPDATA%\SAMYAK\config\secret.bin` (DPAPI-encrypted via Electron secure storage; no plaintext fallback) |
| Indexed folder allowlist | `%APPDATA%\SAMYAK\config\brain.json` |
| Second Brain index | `%APPDATA%\SAMYAK\data\brain-index.json` |
| Typed memory | `%APPDATA%\SAMYAK\data\memory.json` |
| Conversations | `%APPDATA%\SAMYAK\data\conversations.json` |
| Plans | `%APPDATA%\SAMYAK\state\plans.json` |
| Mutation journal | `%APPDATA%\SAMYAK\state\journal.json` |
| Activity log | `%APPDATA%\SAMYAK\state\activity.json` |
| Logs | `%APPDATA%\SAMYAK\logs` |
| Cache | `%APPDATA%\SAMYAK\cache` |

If Windows DPAPI (Electron secure storage) is unavailable, key saving is
refused with a clear error and the UI warns; there is no plaintext vault.
Settings v1 files are migrated to v2 (`preferences.launchAtLogin`, default off).

## 6. Update policy

Auto-update is **disabled** (`publish: null`; no `electron-updater` dependency,
no update feed, no telemetry). Update by installing a newer verified installer
over the existing per-user install, or replace the portable exe. User data and
settings stay in `%APPDATA%\SAMYAK` and survive updates and uninstalls.
A future auto-update channel requires real code signing and a publish policy
before it may be enabled.

## 7. Smoke tests

```bash
npm run smoke:windows
```

Runs two headless checks with a temporary `SAMYAK_USER_DATA_DIR`:

- `--smoke` launches the Electron app hidden, checks the Board DOM (6 sidebar
  views, Open Orb button), Orb overlay DOM (`orb-overlay`, capsule, state label),
  that `window.samyak` exposes no `require`/`process`, that orb show/hide and
  toggle work, and that the tray was created and Ctrl+K registered.
- `--smoke-flow` runs the full milestone through real main-process services with
  real temp files and a local SSE mock provider: index → search → cited streamed
  summaries with real paths → dry-run → approve move → undo restore → journal →
  activity log → memory CRUD/pin/search/pause/forget.

To smoke the packaged unpacked build against an isolated data folder:

```powershell
$env:SAMYAK_USER_DATA_DIR = "$env:TEMP\samyak-packaged-smoke"
.\release\windows\win-unpacked\SamyakDesktop.exe --smoke
.\release\windows\win-unpacked\SamyakDesktop.exe --smoke-flow
```

That is a process-level check of the unpacked binary, not a substitute for a
human install test on Windows 10 and 11 (see `docs/WINDOWS-TESTER-CHECKLIST.md`).
