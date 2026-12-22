# AGENTS.md — SAMYAK by CLECKO

## Project identity

Two tracks share one repository, one UI, and one intelligence core:

1. **SAMYAK OS by CLECKO** (official flagship, Linux): installable Linux
   distribution, amd64 first, based on **Ubuntu 24.04 LTS (noble)** with
   **KDE Plasma**. Release shape: proven desktop remaster (live-build) + this
   repository's intelligence layer packaged as `.deb` (`samyak-core`,
   `samyak-orb`, `samyak-board`, `samyak-session`, `samyak-artwork`).
   The Linux track gates are G0–G5 in `docs/RELEASE-REPORT.md`.
2. **SAMYAK Desktop for Windows** (companion build, Windows): installer-based
   desktop app for Windows 10/11 x64, built with electron-builder (NSIS per-user
   + portable). It is a companion to SAMYAK OS — not an operating system, not
   SAMYAK OS itself, and not a Windows cover-up for Linux. Gates are W0–W5 in
   `docs/WINDOWS-RELEASE-REPORT.md`.

Stack: TypeScript, React 19, Zustand, Vitest, electron-vite, Electron, pure-TypeScript
`@samyak/core` package, workspace platform adapters.

Two visible surfaces only, on both platforms: **Orb** (transparent always-on-top
overlay capsule / command palette + workflow results) and **Samyak Board** (main
window: Home/Today, Second Brain, Memory, AI/Conversations, Approvals & Activity,
Settings & Privacy).

## Hard rules

- Linux remains official and must not break. Do not make Windows-only changes in
  shared core or renderer that assume Windows.
- Platform code lives behind adapters:
  - `packages/platform/windows/*` for Windows (`@samyak/platform-windows`)
  - `packages/platform/linux/*` for Linux (`@samyak/platform-linux`)
  - shared core (`packages/core`) for AI gateway, memory, Second Brain, approvals,
    activity log, undo, conversations, IPC schemas.
- Windows-only artifacts belong to the Windows track (`electron-builder.yml`,
  `.github/workflows/windows.yml`, `scripts/smoke-windows.mjs`,
  `scripts/hash-windows-artifacts.mjs`, `docs/WINDOWS-*.md`). Do not add NSIS,
  PowerShell, registry, WMI, `.bat`, `.cmd`, `.ps1`, or Windows path code to the
  Linux track (`distro/`, `packages/platform/linux/`, `src/main/linux/`, `*.sh`).
- Neither track is a WSL/VM wrapper or a custom kernel.
- Never commit API keys, tokens, `.env` files, personal data, private user paths,
  or signing certificates. Linux user data lives in XDG paths
  (`$XDG_*_HOME/samyak-os`); Windows user data lives in `%APPDATA%\SAMYAK`
  (override: absolute `SAMYAK_USER_DATA_DIR`).
- No telemetry, analytics, automatic upload, or automatic update
  (`publish: null` on Windows; no update channel).
- No "Coming Soon" screens. Parked from v0.1: terminal app, calendar,
  automations, voice, PIN lock, devices dashboard, journal app, the old 14–19
  app registry, ecosystem apps inside core.

## Security and IPC rules

- Renderer (`src/renderer/`) must never import Node APIs, `fs`, `child_process`,
  `electron`, `ipcRenderer`, or `contextBridge`. It talks only to `window.samyak`.
- Preload (`src/preload/index.ts`) exposes one typed bridge (`contextBridge.exposeInMainWorld('samyak', api)`).
  Never expose `ipcRenderer`, `require`, or arbitrary channel names.
- Every invoke channel is allowlisted in `packages/core/src/api-types.ts` (`IPC`)
  and has one strict Zod schema in `packages/core/src/ipc.ts`. Unknown channels
  and extra fields are rejected.
- Main process validates the sender and every payload. `BrowserWindow` uses
  `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, denied
  window opens, denied permission requests, and navigation blocking.
- No arbitrary shell from the renderer. Linux: `xdg-open` via `execFile` without
  a shell for indexed paths only. Windows: only validated `shell.openPath`
  (indexed paths/folders), `shell.openExternal` (http/https only), and
  `shell.trashItem` (documented as Recycle-Bin dependent; not wired to UI in
  v0.1). No PowerShell, `cmd.exe`, registry, or `child_process` in the Windows
  adapter.
- File mutations go through `ActionGateway` only: dry-run → pending approval →
  approve → journal → undo, logged to Activity. v0.1 plans use move/copy.
- Second Brain indexes explicitly picked folders only and never moves, rewrites,
  deletes, or uploads files during indexing.
- Secrets: API keys stored only through Electron `safeStorage`-style encrypted
  store. Linux requires Secret Service/KWallet backend (never `basic_text`).
  Windows requires `isEncryptionAvailable() === true` and backend `dpapi`. If the
  requirement fails, saving is refused with a clear warning; there is no
  plaintext vault fallback. Stored keys never return to the renderer
  (`settings:get` returns only `apiKeySet` and backend name).
- Windows autostart is opt-in only (`preferences.launchAtLogin`, default false);
  never enable it without user consent.

## Commands

```bash
npm ci                      # install dependencies (set ELECTRON_SKIP_BINARY_DOWNLOAD=1 for checks only)
npm run typecheck           # build core types + typecheck main/preload + renderer
npm test                    # vitest: core, IPC, memory, search, approvals/undo, milestone, security, windows platform, secrets
npm run build               # build out/main, out/preload, out/renderer

# Linux track (Linux host)
npm start -- --surface=orb  # launch Orb overlay
npm start -- --surface=board
bash scripts/smoke-xvfb.sh  # Linux headless smoke test (Xvfb)
bash scripts/build-debs.sh  # build .deb packages into release/debs
bash scripts/build-iso.sh   # root + live-build: build ISO into release/iso
npm run debs:check && npm run iso:check
bash scripts/setup-linux.sh # fresh Linux host setup

# Windows track (Windows host or windows-latest runner)
npm run smoke:windows       # headless --smoke + --smoke-flow with temp SAMYAK_USER_DATA_DIR
npm run icons               # regenerate local PNG/ICO branding icons
set CSC_IDENTITY_AUTO_DISCOVERY=false
npm run dist:win            # NSIS x64 per-user + portable x64 into release/windows
npm run dist:win:arm64      # optional portable arm64
npm run release:windows:hash
```

## Definition of Done

A change is done when:

1. `npm run typecheck`, `npm test`, and `npm run build` pass (plus
   `npm run smoke:windows` for Windows-affecting changes, or `scripts/smoke-xvfb.sh`
   on Linux when available).
2. New IPC channels have a constant in `IPC`, a strict schema in `INVOKE_SCHEMAS`,
   a preload method, and a main handler.
3. Renderer code stays free of Node/Electron imports and secrets.
4. Mutating behavior is dry-run first, approved, journaled, undoable, and logged.
5. Platform-specific behavior lives in the matching platform adapter, never in
   shared core; the other platform's builds and tests still pass.
6. Docs match reality. Never claim a gate passed without command evidence, a
   completed VM/human test, or a built artifact. Unsigned Windows artifacts are
   always labeled "unsigned RC"; signing is never faked.
7. No secrets, private paths, or certificates are committed.

## Gate report format

Linux track (details in `docs/RELEASE-REPORT.md`):

| Gate | Status | Evidence |
| --- | --- | --- |
| G0 Audit/decisions | PASS/FAIL/PENDING | file paths + key findings |
| G1 Intelligence layer on Linux desktop | PASS/FAIL/PENDING | commands run, outputs, smoke test result |
| G2 Linux session integration | PASS/FAIL/PENDING | packages/scripts + on-session evidence |
| G3 Bootable ISO candidate | PASS/FAIL/PENDING | ISO path + sha256 + VM evidence, or "ISO NOT built/tested here" |
| G4 Beta-ready artifacts | PASS/FAIL/PENDING | checksums, unsigned note, docs, tester checklist |
| G5 v1 release | PASS/FAIL/PENDING | only if ISO boots, installs, autostarts, milestone demo passes in VM, and artifacts are signed/procedure complete |

Windows track (details in `docs/WINDOWS-RELEASE-REPORT.md`):

| Gate | Status | Evidence |
| --- | --- | --- |
| W0 Audit/reuse map | PASS/FAIL/PENDING | `docs/WINDOWS-R0-AUDIT.md` |
| W1 App runs on Windows desktop | PASS/FAIL/PENDING | build + `--smoke` evidence |
| W2 Windows integration | PASS/FAIL/PENDING | safeStorage/DPAPI policy, tray, Ctrl+K, paths, notifications, allowlist |
| W3 Packageable | PASS/FAIL/PENDING | NSIS x64 + portable artifacts + hashes, or honest CI-only status |
| W4 Beta-ready | PASS/FAIL/PENDING | checksums, release notes, install/uninstall docs, tester checklist; human testers |
| W5 v1 Windows release | PASS/FAIL/PENDING | only if installer built, tested on Windows 10/11, signing real or unsigned-RC policy explicit, milestone demo passes |

Rules: `PASS` only with real evidence from this environment. `PENDING` means
code/scripts exist but the required host, VM, keys, or testers were not
available. `FAIL` means a check ran and failed.
