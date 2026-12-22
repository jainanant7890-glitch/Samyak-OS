# Release report — SAMYAK Desktop for Windows 0.1.0 (Unsigned RC)

Date: 2026-12-21
Host: Windows, `Microsoft Windows NT 10.0.26300.0`, process architecture `AMD64`,
Node v24.18.0, npm 11.16.0, Electron 45.8.2, electron-builder 26.18.0.
Repository: `D:\AI OS` (not a git repository; no commits).
Product boundary: this is **SAMYAK Desktop for Windows**, the companion app for
the official **SAMYAK OS by CLECKO** Linux distribution. It is not an OS.

## 1. Gate status (W0–W5)

| Gate | Status | Evidence |
| --- | --- | --- |
| W0 — Audit and reuse map | **PASS** | `docs/WINDOWS-R0-AUDIT.md` written after inspecting the repo: stack (Electron 45, React 19, Zustand, Vite 8, electron-vite 6, Vitest 5, Zod 3, pure-TS core), reuse map (core memory/Second Brain/query/PDF text/provider/gateway/activity/atomic stores, preload, panels, Linux scripts preserved), gaps closed, scope cuts, platform boundary. `AGENTS.md` updated to dual-track rules. |
| W1 — App runs on Windows desktop | **PASS (automated, headless)** | `npm run typecheck` exit 0; `npm test` 9 files / 37 tests pass; `npm run build` exit 0 (`out/main/index.js` 201,071 B, `out/preload/index.js` 5,125 B, renderer JS 662,837 B + CSS 17,800 B). `npm run smoke:windows` passed both checks. `--smoke`: Board visible, brand `SAMYAK DESKTOP`, product `SAMYAK Desktop by CLECKO`, `hasOrbButton:true`, `sidebarItems:6`, logs path under userData; Orb overlay visible, `orb-overlay` + capsule present, state label `Listening`, overlay class on; `window.samyak` is an object, `require`/`process` are `undefined`; orb before/show/hide true; `shortcutRegistered:true`, `trayCreated:true`. Same result from the packaged `release/windows/win-unpacked/SamyakDesktop.exe` (x64) and `release/windows/win-arm64-unpacked/SamyakDesktop.exe` (arm64) with temp `SAMYAK_USER_DATA_DIR`. AI streaming was verified through a local OpenAI-compatible SSE mock (2 deltas per document), not with a live third-party key. No human viewed the windows. |
| W2 — Windows integration | **PASS (automated)** | Paths: `%APPDATA%\SAMYAK` default + absolute `SAMYAK_USER_DATA_DIR` override; logs under userData — unit-tested and shown in both smokes. Secrets: policy refuses missing DPAPI and `basic_text`, accepts `dpapi`; store writes ciphertext only and clears; no plaintext fallback (unit test). Real Electron probe on this host: `safeStorage.isEncryptionAvailable() === true`, encrypt/decrypt round-trip true, ciphertext does not contain the plaintext (`getSelectedStorageBackend` is Linux-only, so backend is resolved as `dpapi` on win32 by policy). Tray + Ctrl+K + single-instance + hidden-to-tray lifecycle in `src/main/index.ts`; tray created and Ctrl+K registered in `--smoke`. Autostart opt-in only via `app.setLoginItemSettings` (default false, settings v1→v2 migration tested with a unit test). URL allowlist rejects `javascript:`, `file:`, `ms-settings:`; `shell.openPath`/`trashItem` wrappers unit-tested with fakes; Windows adapter has no `child_process`/PowerShell/registry. Not exercised at runtime: a real Windows toast display, and `shell.trashItem` (no v0.1 UI calls it). |
| W3 — Packageable | **PASS** | `electron-builder.yml` (NSIS x64 per-user + portable x64, arm64 portable, `publish: null`, unsigned) built with `CSC_IDENTITY_AUTO_DISCOVERY=false`: `SAMYAK-Desktop-Setup-0.1.0-x64.exe` (122,743,757 B), `SAMYAK-Desktop-0.1.0-x64-portable.exe` (111,289,353 B), `SAMYAK-Desktop-0.1.0-arm64-portable.exe` (106,025,075 B), blockmap, `SHA256SUMS-windows.txt`. Authenticode status for all three exes: `NotSigned`; FileVersion `0.1.0`, ProductName `SAMYAK Desktop`. Unpacked x64 and arm64 binaries passed `--smoke` and `--smoke-flow`. The NSIS installer was not run through its GUI install/uninstall on this host (that would modify the user's machine). `.github/workflows/windows.yml` reproduces build + smoke + packaging on `windows-latest`. |
| W4 — Beta-ready | **PENDING** | Artifacts, checksums, release notes (`docs/WINDOWS-RELEASE-NOTES.md`), install/uninstall/update docs (`docs/WINDOWS-RELEASE.md`), and tester checklist (`docs/WINDOWS-TESTER-CHECKLIST.md`) exist. Human testers on clean Windows 10 and Windows 11 machines are required and were not available here. |
| W5 — v1 Windows release | **PENDING — NOT claimed** | Requires a GUI install test on Windows 10 and 11, real code signing (or an explicitly accepted unsigned-RC release decision by the owner), and passing tester checklist. No certificate/HSM exists here, so artifacts are unsigned RC. |

Rules used: `PASS` only with evidence observed in this run; `PENDING` means
code/docs exist but a required host, certificate, or human test was not available.

### Core milestone evidence (real services, `--smoke-flow`)

Run on the dev host, the packaged x64 unpacked exe, and the packaged arm64
unpacked exe with a temporary `SAMYAK_USER_DATA_DIR`:

```text
SAMYAK_FLOW {"platform":"win32","indexedCount":4,
  "results":["C:\\Users\\ASUS\\AppData\\Local\\Temp\\tmp...\\smoke-flow\\papers\\algorithms.pdf",
             "C:\\Users\\ASUS\\AppData\\Local\\Temp\\tmp...\\smoke-flow\\papers\\databases.pdf"],
  "summaries":[{"path":"...algorithms.pdf","deltas":2},{"path":"...databases.pdf","deltas":2}],
  "planStatuses":["pending","executed","undone"],"subfolder":"Computer Science",
  "journalEntries":2,
  "activityKinds":["action.undone","action.approved","action.proposed","provider.log","provider.log","brain.folder-added"],
  "memory":"create/pin/edit/search/pause/forget ok"}
SAMYAK_FLOW_OK
```

What it proves, against real temp files and a local SSE mock provider:

1. Only the explicitly added folder is indexed (4 docs; `.txt` and an older PDF are indexed but filtered by the query).
2. Search returns exactly the 2 matching PDFs, with real Windows paths (`^[A-Za-z]:\\`).
3. Each summary streams (2 deltas) and cites its real absolute path.
4. Dry-run plan is `pending`, subfolder `Computer Science`; files remain at original paths before approval.
5. Approve moves both files for real; both exist under `Computer Science`, originals gone.
6. Undo restores both originals, removes moved copies, leaves unrelated files untouched.
7. Journal has 2 done entries with `undoneAt`; activity log contains folder-added, proposed, approved, undone.
8. Memory create/pin/edit/search/context/pause/forget all pass.

## 2. Artifacts and paths

Repository root: `D:\AI OS`. All Windows packages are in `release/windows/`
(unsigned RC; `release/` is git-ignored):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `SAMYAK-Desktop-Setup-0.1.0-x64.exe` | 122,743,757 | `2eea21aede668a111190fc51243a738faa4d07d4c516669fba87df9b58d3622a` |
| `SAMYAK-Desktop-0.1.0-x64-portable.exe` | 111,289,353 | `d813b080d760a9133bebe235fd934bdaa704521387c30b6200b61b7ba1133652` |
| `SAMYAK-Desktop-0.1.0-arm64-portable.exe` | 106,025,075 | `4cf06c08afa090db3ffb9d6facaa97fff18dc92e220d66431be7591d3ccab967` |
| `SAMYAK-Desktop-Setup-0.1.0-x64.exe.blockmap` | 129,582 | `997d532593745de6e0597498da4fb90892dd491699a578b0a4512a2636549114` |

- Checksums file: `release/windows/SHA256SUMS-windows.txt` (marked
  "UNSIGNED RC CANDIDATE").
- Unpacked app folders (smoke-tested): `release/windows/win-unpacked/`,
  `release/windows/win-arm64-unpacked/`.
- Build metadata: `release/windows/builder-debug.yml`.
- App bundles: `out/main/index.js`, `out/preload/index.js`,
  `out/renderer/{index.html,logo.svg,assets/index-*.css,index-*.js}`.
- Icons: `distro/branding/samyak-icon.png` (sha256 `084f6c33...34fd51`),
  `samyak-icon.ico` (sha256 `c9cca23f...be804c`), generated locally by
  `scripts/generate-icons.mjs` (original artwork, no third-party assets).
- Source: `packages/platform/{windows,linux}/`, `packages/core/`,
  `src/main/{index,ipc,services,platform-runtime,smoke-flow}.ts`,
  `src/preload/index.ts`, `src/renderer/src/` (Orb overlay rewrite, Board
  sidebar, `HomePanel`, `ConversationsPanel`, `SettingsPanel`, styles).
- Config/scripts: `electron-builder.yml`, `.github/workflows/windows.yml`,
  `scripts/smoke-windows.mjs`, `scripts/hash-windows-artifacts.mjs`,
  `scripts/generate-icons.mjs`.
- Tests: 9 files / 37 tests (added `test/windows-platform.test.ts` with 8 tests;
  updated `test/security.test.ts` to scope Linux-only bans and check the Windows
  adapter; extended IPC validator tests).
- Docs: `docs/WINDOWS-R0-AUDIT.md`, `docs/WINDOWS-RELEASE.md`,
  `docs/WINDOWS-RELEASE-NOTES.md`, `docs/WINDOWS-TESTER-CHECKLIST.md`,
  `docs/WINDOWS-RELEASE-REPORT.md`; updated `AGENTS.md`,
  `docs/ARCHITECTURE.md`, `docs/DECISIONS.md` (D-014–D-019).
- **Not produced here:** signed artifacts (no certificate/HSM); Windows Store
  package; an auto-update feed (disabled by design); Linux `.deb`/ISO (unchanged
  Linux-track gates remain in `docs/RELEASE-REPORT.md`).

### Commands run and results

| Command | Result |
| --- | --- |
| `npm run typecheck` | exit 0 (run before packaging and again after all edits) |
| `npm test` | exit 0 — 9 files, 37 tests passed |
| `npm run build` | exit 0 |
| `npm run smoke:windows` | exit 0 — `SAMYAK_SMOKE_OK` + `SAMYAK_FLOW_OK` |
| `CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist:win` | first attempt was cut by a tool timeout; a second attempt hit `EBUSY` on `win-unpacked` (leftover temp folder); a clean `npx electron-builder --win nsis portable --x64 --config electron-builder.yml` run exited 0 and produced all x64 artifacts. Both setup exe and portable exe are from that successful run. |
| `CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist:win:arm64` | exit 0 — portable arm64 exe |
| `npm run release:windows:hash` | exit 0 — 4 checksums written |
| Packaged `win-unpacked/SamyakDesktop.exe --smoke` / `--smoke-flow` | both `SAMYAK_SMOKE_OK`, `SAMYAK_FLOW_OK` |
| Packaged `win-arm64-unpacked/SamyakDesktop.exe --smoke` / `--smoke-flow` | both `SAMYAK_SMOKE_OK`, `SAMYAK_FLOW_OK` |
| Safe storage probe (Electron 45 on this host) | `{"platform":"win32","available":true,"backend":"n/a","roundtrip":true}` |
| `Get-AuthenticodeSignature` on all three exes | `NotSigned`; Product `SAMYAK Desktop`, FileVersion `0.1.0` |

Packaging notes: electron-builder printed a harmless warning that its npm
dependency collector could not spawn `powershell.exe` from this Git Bash
environment and then used manual `node_modules` traversal; `npmRebuild:false`
skips native rebuilds and no native module is shipped. Windows antivirus briefly
locked the output file and electron-builder waited for unlock.

## 3. Windows install, run, update

Exact steps are in `docs/WINDOWS-RELEASE.md`. Summary:

- **Install:** verify the setup exe against `SHA256SUMS-windows.txt` with
  `Get-FileHash ... -Algorithm SHA256`; run `SAMYAK-Desktop-Setup-0.1.0-x64.exe`.
  It is per-user, does not request elevation, installs under
  `%LOCALAPPDATA%\Programs\samyak-desktop`, and adds Start Menu/Desktop
  shortcuts "SAMYAK Desktop". Unsigned RC: SmartScreen may warn; continue only
  after verifying the hash.
- **Run:** open "SAMYAK Desktop". Board opens. Press **Ctrl+K**, click
  **Open Orb** in the header, or use the tray menu to toggle the Orb overlay.
  Esc hides Orb. Tray: Show Board, Toggle Orb, Quit. Set the AI provider and
  add indexed folders in Board.
- **Portable:** run `SAMYAK-Desktop-0.1.0-x64-portable.exe` (or the arm64
  portable exe). Set an absolute `SAMYAK_USER_DATA_DIR` to isolate data.
- **Data:** `%APPDATA%\SAMYAK\{config,data,state,cache,logs}`.
- **Update:** auto-update is disabled. Install a newer verified installer over
  the old one, or replace the portable exe; data in `%APPDATA%\SAMYAK` is kept.
- **Uninstall:** Settings → Apps → "SAMYAK Desktop 0.1.0" → Uninstall.
  `%APPDATA%\SAMYAK` is retained (`deleteAppDataOnUninstall: false`); delete it
  manually for a full reset.

## 4. What remains for Linux parity (so Windows does not become a fork)

1. **Runtime verification on Linux:** `scripts/smoke-xvfb.sh` and the new
   `--smoke-flow` must be run on a Linux host/VM with the rewritten Orb overlay
   and Board sidebar. The Linux adapter unit tests pass, and typecheck/tests/
   build pass, but no Linux runtime was executed this pass.
2. **`docs/RELEASE-REPORT.md` G1–G3:** `.deb` build, ISO build, and VM
   boot/install remain pending; they were not affected by this pass and must be
   re-run on Linux with the new overlay window on KDE/Wayland/X11.
3. **Linux session autostart vs. Windows preference:** Windows uses the opt-in
   `launchAtLogin` setting; Linux still uses the systemd/XDG autostart from
   `samyak-session`. Decide whether Linux should also honor the Board toggle
   (currently it is labeled as package-managed), so both tracks match.
4. **Linux docs:** `docs/TESTER-CHECKLIST.md`, `docs/RELEASE-NOTES.md`, and
   `docs/VM-TEST.md` still describe the earlier UI (Orb in the main window,
   tab strip). Update them to the overlay window + 6-view sidebar.
5. **Smoke parity:** Linux has `--smoke` + `smoke-xvfb.sh`; run
   `electron . --smoke-flow` on Linux as well, and add it to
   `scripts/smoke-xvfb.sh` so both tracks share the same milestone proof.
6. **Shared improvements for both tracks:** real toast/notification triggering
   in smoke, an actual DPAPI/Secret Service round-trip inside `--smoke`, and
   visual/high-DPI review are still open on both platforms (only Windows was
   exercised here).

## 5. Security review summary

- **Preload API surface:** one typed bridge, `window.samyak`, with sub-objects
  `app`, `settings`, `system`, `memory`, `brain`, `provider`, `actions`,
  `activity`, `conversations`, `orb`. Only fixed `IPC.*` channels are invoked;
  events use three fixed subscriptions (`onProviderChunk`, `onApproval`,
  `onOrbVisibility`) with unsubscribe functions. No `ipcRenderer`, `require`,
  `process`, raw channels, or Node modules exposed. `sandbox: true`,
  `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`,
  denied `window.open`, denied permission requests, blocked navigation and
  webviews.
- **IPC channels:** all channels live in `packages/core/src/api-types.ts` and
  each has one strict Zod schema in `packages/core/src/ipc.ts`; main validates
  the sender and payload. New channels: `conversations:list/delete/clear`,
  `orb:show/hide`; new event `orb:visibility`. Tests cover valid/invalid
  payloads (e.g. `conversationsClear` requires `confirm: true`,
  `settingsUpdate` validates `launchAtLogin` boolean, `orbShow` rejects extra
  fields).
- **Secrets:** Windows policy requires encryption available and `dpapi`;
  otherwise saving throws and the UI warns. Shared encrypted store writes
  ciphertext only (tested: plaintext absent from file). Keys never return to the
  renderer; `settings:get` returns only `apiKeySet` and storage backend. Linux
  policy still rejects `basic_text`/unknown backends. No plaintext vault.
- **File action allowlist:** no arbitrary shell. Windows adapter uses only
  `shell.openPath` for allowlisted indexed paths/folders, `shell.openExternal`
  for validated `http`/`https` URLs only, and `shell.trashItem` (documented as
  Recycle-Bin-dependent; not wired to UI in v0.1). No `child_process`,
  PowerShell, `cmd.exe`, or registry in the adapter (enforced by security
  tests). All mutations go through `ActionGateway` with path containment checks.
- **Undo correctness:** dry-run propose touches nothing; approve executes and
  journals each step with source hashes; undo reverses in reverse order, refuses
  to delete a copy modified after execution (error recorded), and restores
  originals. `--smoke-flow` verified the full cycle on real files: originals
  moved, copies removed on undo, both restored, unrelated file untouched,
  journal entries marked `undoneAt`, activity log complete.
- **Test coverage:** 37 tests include renderer boundary scan, preload boundary
  scan, BrowserWindow flags, no-shell main scan, Windows adapter scan, Linux
  track scan, Windows/Linux platform policy and path tests, settings v1→v2 and
  atomic-store migration, conversations, IPC validators, and milestone tests.

## 6. Known risks and rollback plan

Risks:

- **Unsigned RC:** SmartScreen warnings and no publisher identity; users must
  verify checksums. W5 cannot pass without real signing.
- **No human GUI verification:** the app was checked headlessly (DOM via
  `executeJavaScript`, real services, real files, local SSE mock). Visual
  layout, transparency, always-on-top behavior, high-DPI scaling, real toast
  display, and the NSIS GUI install/uninstall wizard were not observed here.
- **No live AI provider call:** streaming was proven with a local SSE mock;
  real cloud/local model behavior and latency are untested.
- **Host architecture:** this host reports Windows NT 10.0.26300 with an AMD64
  process environment; ARM64 portable built and passed smoke, but neither build
  was tested on a separate clean x64 or ARM64 machine.
- **Cross-platform runtime drift:** Linux runtime was not re-run after the Orb
  overlay rewrite; Linux G-gates remain pending.
- **PDF extraction limits:** scanned/encrypted/complex PDFs rely on filename
  and metadata; summaries state when text extraction fails.
- **Trash/undo semantics:** v0.1 does not expose delete. If delete is added
  later, `shell.trashItem` restore depends on the Windows Recycle Bin, not on
  SAMYAK's journal.
- **Packaging retry sensitivity:** antivirus/file locks on Windows can delay or
  fail electron-builder output; close the app and retry packaging if `EBUSY`
  occurs.

Rollback:

- **App:** uninstall "SAMYAK Desktop 0.1.0" from Settings → Apps, or delete the
  portable exe. Previous verified installer copies should be kept if rolling
  back to an older version.
- **User data:** back up `%APPDATA%\SAMYAK` before changes. To reset, delete
  `%APPDATA%\SAMYAK` (or the custom `SAMYAK_USER_DATA_DIR`). File moves are
  never undone by deleting app data; use Board → Approvals & Activity → Undo
  while journal entries exist.
- **File actions:** journal and plan files are atomic JSON under
  `%APPDATA%\SAMYAK\state\`; completed steps survive a crash, so undo is
  available after restart.
- **Source:** the repository has no git history; keep a copy of `release/windows/`
  and the source tree before future edits. No signing certificate or secret is
  stored in the repo.
