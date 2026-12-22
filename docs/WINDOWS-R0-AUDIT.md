# W0 — Windows Audit and Reuse Map

Date: 2026-12-21 · Product: **SAMYAK Desktop for Windows** (companion build of SAMYAK)
Official flagship: **SAMYAK OS by CLECKO** — Linux distribution on Ubuntu LTS + KDE Plasma.
This track is an installer-based Windows app companion. It is not SAMYAK OS, not an
operating system, and not a Windows cover-up for Linux.

## 1. Repository state found at audit

- The repository started empty and was built in the previous pass as a TypeScript monorepo:
  Electron 45 + React 19 + Zustand + Vite 8 + electron-vite 6 + Vitest 5 + Zod 3, with a
  pure-TypeScript core package (`packages/core`). No git repository on this host.
- Linux track existed: XDG paths, Secret Service/KWallet secret store, `xdg-open` adapter,
  `.deb` build scripts, live-build ISO config, systemd/XDG autostart, Orb capsule inside the
  single Board window, Board with tab strip.
- `electron-builder` 26.18.0 was available in npm; no Windows packaging config existed.
- Linux-track verification from the previous pass: typecheck, 28 tests, build, and dev-host
  Electron smoke passed; `.deb`/ISO were not built (Windows host).

## 2. What was reused unchanged

| Area | Module | Reuse |
| --- | --- | --- |
| Typed memory, pin/edit/search/pause/forget/clear | `packages/core/src/memory-store.ts` | Shared core, no platform leakage |
| Second Brain index, explicit-folder allowlist, PDF text extraction | `packages/core/src/second-brain.ts`, `pdf-text.ts` | Shared core |
| Query parsing ("last month", `.pdf`, topic keywords) | `packages/core/src/query.ts` | Shared core |
| One approval gateway: dry-run → approval → journal → undo → activity | `packages/core/src/action-gateway.ts` | Shared core |
| Activity log | `packages/core/src/activity-log.ts` | Shared core |
| OpenAI-compatible SSE provider with logged fallback | `packages/core/src/provider.ts` | Shared core |
| Atomic JSON stores (temp + rename, corrupt-file quarantine) | `packages/core/src/atomic-store.ts` | Shared core, now supports `migrate` |
| Strict Zod IPC schemas | `packages/core/src/ipc.ts` | Shared core, extended |
| Typed preload bridge | `src/preload/index.ts` | Extended |
| Board panels: Approvals, Activity, Second Brain, Memory, ApprovalModal | `src/renderer/src/components/*` | Reused; Board shell and Settings rewritten |
| Linux distro scripts, deb/ISO build, artwork | `distro/`, `scripts/*.sh`, `packages/platform/linux` | Preserved, behavior unchanged |

## 3. What was refactored

- Platform adapters moved behind workspace packages:
  - `packages/platform/linux/*`: XDG paths (including logs under state), Linux secret policy,
    Secret Service/KWallet encrypted store, `xdg-open`, shortcut constant. Old paths
    `src/main/linux/{paths,secret-service,desktop}.ts` re-export from it, so Linux builds and
    old imports keep working.
  - `packages/platform/windows/*`: `%APPDATA%\SAMYAK` paths (override via absolute
    `SAMYAK_USER_DATA_DIR`), DPAPI secret policy and store, URL/path allowlists around
    `shell.openExternal`/`openPath`/`trashItem`, tray/shortcut/AppUserModelId constants.
- Shared secret store extracted to `packages/core/src/secret-store.ts`
  (`EncryptedSecretStore`, policy interface). Linux policy and class signature preserved.
- Settings store migrated to schema v2 with `preferences.launchAtLogin` (default `false`);
  v1 files are migrated in place.
- Conversation store added (`packages/core/src/conversation-store.ts`, `conversations.json`).
- Orb refactored into its own transparent, frameless, always-on-top overlay `BrowserWindow`
  (`?surface=orb&overlay=1`) on both platforms; Board is the main window with a header
  "Open Orb Ctrl K" button. Orb state is derived from real events
  (idle/listening/thinking/speaking/acting/error/sleeping), no timer animation.
- Board shell rewritten with a 6-view sidebar: Home/Today, Second Brain, Memory,
  AI/Conversations, Approvals & Activity, Settings & Privacy.

## 4. Gaps found and how they were closed

| Gap | Resolution |
| --- | --- |
| No Windows data layout | `getWindowsPaths` + `configureElectronPaths()` sets `userData`/`sessionData` before ready; `%APPDATA%\SAMYAK\{config,data,state,cache,logs}` |
| No Windows secret policy | `windowsSecretPolicy` requires `isEncryptionAvailable() === true` and backend `dpapi`; otherwise key saving throws and the UI shows a warning; no plaintext fallback |
| Opening files via `xdg-open` only | `platform-runtime.ts` selects `openPathWithShell` on Windows and `xdg-open` on Linux; paths still allowlisted against indexed items |
| No tray, global shortcut, single-instance, autostart | `src/main/index.ts`: tray (Show Board / Toggle Orb / Quit), `CommandOrControl+K` with `globalShortcut.register` result check and UI/tray fallback, single-instance lock, opt-in `app.setLoginItemSettings` on Windows |
| No Windows packaging | `electron-builder.yml`: NSIS x64 per-user (`perMachine:false`, `oneClick:false`, `allowElevation:false`), portable x64, `publish: null`, unsigned by default; icons generated locally (`distro/branding/samyak-icon.{png,ico}`) |
| No end-to-end Windows proof | `src/main/smoke-flow.ts` (`--smoke-flow`) runs the full milestone through real services with a local SSE provider mock; `--smoke` verifies Board/Orb DOM, sandboxed bridge, IPC, tray and shortcut |

## 5. Scope cuts enforced (no Coming Soon screens)

Parked from Windows v0.1 and hidden from the UI: Terminal app, Calendar, Automations, Voice,
PIN lock, Devices dashboard, Journal-as-app, the 14–19 mini-app registry. Only Orb and Board
are visible. Board views are limited to the six listed above.

## 6. Platform boundary rules

- Windows-only code lives in `packages/platform/windows/*` and `src/main/platform-runtime.ts`
  (which also owns the Linux branch). Linux-only behavior stays in `packages/platform/linux/*`,
  `src/main/linux/*`, `distro/*`, and `scripts/*.sh` (which are unchanged except icon helper).
- Shared core never imports Electron or platform APIs.
- `test/security.test.ts` checks the Windows adapter contains no `child_process`, PowerShell,
  `cmd.exe`, or registry calls, and that Linux-track scripts contain no NSIS/WSL/PowerShell.

## 7. Verification commands used

```bash
npm run typecheck
npm test
npm run build
npm run smoke:windows                 # --smoke and --smoke-flow with temp SAMYAK_USER_DATA_DIR
CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist:win
npm run release:windows:hash
```

Results are recorded with real command output in `docs/WINDOWS-RELEASE-REPORT.md`.
