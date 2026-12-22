# Decisions — SAMYAK OS by CLECKO 0.1.0

Status: accepted for the 0.1.0 release candidate. Date: 2026-12-21.

## D-001 Product and release shape

SAMYAK OS by CLECKO is an installable Linux distribution built on Ubuntu 24.04
LTS (noble), amd64 first, with KDE Plasma as the default desktop. It is not
Windows software, not an NSIS installer, and not a WSL/VM wrapper. The first
release is a proven desktop remaster (live-build) plus the SAMYAK intelligence
layer and branded installer/greeter/artwork.

## D-002 Base and desktop flavor

The repo had no earlier decision file and was empty, so the documented default
applies: **Ubuntu LTS + KDE Plasma** (`kubuntu-desktop` metapackage, SDDM,
Calamares installer). Debian is not used for 0.1.0.

## D-003 Application stack

TypeScript + React + Zustand + Vitest + electron-vite + Electron, as requested.
No extra frameworks. Styling is plain CSS. The renderer has two visible
surfaces only: Orb and Board.

## D-004 Scope cuts (no fake screens)

Parked for later releases and not shown in the UI: terminal app, calendar,
automations, voice, PIN lock, devices dashboard, journal app, the old app
registry, ecosystem apps inside core. Two surfaces stay: Orb (capsule/palette +
workflow output) and Samyak Board (Approvals & Undo, Second Brain, Memory,
Activity, Settings).

## D-005 Secrets

API keys are entered once in Board → Settings and sent to the main process.
Main encrypts them with Electron `safeStorage` backed by the Linux Secret
Service (gnome-keyring/libsecret) or KWallet, stored in
`$XDG_CONFIG_HOME/samyak-os/secret.bin`. If Electron reports `basic_text` or no
backend, saving fails with an explanatory error. There is no plaintext vault
fallback. `settings:get` returns only `apiKeySet` and the backend name. The
renderer never receives a stored key. Provider logs sanitize `sk-...` and
`Bearer ...` patterns.

## D-006 Provider adapter

One OpenAI-compatible chat-completions adapter (`packages/core/src/provider.ts`)
with SSE streaming, non-stream JSON support, and one optional fallback endpoint.
Works with cloud OpenAI-compatible APIs and local Ollama/LM Studio
(`http://127.0.0.1:11434/v1`, `http://127.0.0.1:1234/v1`) with no key required.
Defaults: `https://api.openai.com/v1` and `gpt-4o-mini` (user-editable).
Fallback attempts are logged to Activity without keys.

## D-007 Second Brain

- Folders are added only through the native folder picker in the main process.
- Supported files: `.pdf`, `.txt`, `.md`, `.markdown`, `.rst`, `.tex`, `.csv`.
- Index lives in `$XDG_DATA_HOME/samyak-os/brain-index.json`; folder allowlist
  in `$XDG_CONFIG_HOME/samyak-os/brain.json`. No symlink traversal; root `/`
  rejected; hidden files skipped; 25 MB / 200k character caps.
- PDF text extraction is a small pure-JS extractor (plain + FlateDecode text
  streams). When extraction fails the file stays indexed by name and metadata,
  and the summary prompt says text could not be extracted.
- Indexing never moves or rewrites files. Remove-from-index keeps files on disk.

## D-008 Query semantics for the milestone

`"last month"` means the previous full calendar month in local time (inclusive
start, exclusive end). `"this month"`, `"last 7 days"`, `"today"`,
`"yesterday"`, month names (optional year), and file types (`pdf`, `txt`,
`markdown`, `rst`, `tex`, `csv`) are parsed. Remaining topic words are stopword-
filtered keywords; when keywords exist, a document must match at least one.

## D-009 Organizer and approvals

- Plan operations: `move` (default in the milestone UI) or `copy`.
- Default destination subfolder is derived from `about <topic>` in the goal
  (for example `Computer Science`), sanitized to a single path segment. Any
  destination must stay strictly inside the indexed folder.
- Name collisions get ` (2)`, ` (3)`, etc.; existing files are never overwritten.
- Dry-run propose does not touch the filesystem. Approve executes and journals
  each step with a sha256 of the source. Undo reverses in reverse order; a copy
  modified after execution is not deleted by undo (error recorded). Cross-device
  move falls back to copy + unlink.
- Moving uses `rename`/copy+unlink; delete-to-trash is not exposed in the 0.1.0
  UI, so no delete action can be triggered from the renderer.

## D-010 Memory

Typed records: `fact`, `preference`, `project`, `person`, `event`. Atomic JSON
at `$XDG_DATA_HOME/samyak-os/memory.json`. CRUD, pin/unpin, search, pause
(no memory is sent to the AI while paused), forget, clear-all (explicit
confirmation in both IPC schema and UI), and export JSON. Pinned and recent
records are added to the AI system prompt only when memory is not paused.

## D-011 Linux integration

- XDG config/data/cache/state directories (`src/main/linux/paths.ts`).
- Autostart: systemd user unit `samyak-os.service` (wanted by
  `graphical-session.target`) plus XDG autostart `/etc/xdg/autostart/samyak-os.desktop`
  for KDE. The app has a single-instance lock, so both paths do not duplicate.
- Notifications use Electron `Notification` (freedesktop notification service).
- Opening files/folders uses `xdg-open` via `execFile`/spawn without a shell,
  only for paths that are in the indexed allowlist (indexed folder or indexed
  document) and exist.
- API keys via safeStorage backed by Secret Service/KWallet; the ISO/session
  packages depend on `gnome-keyring` and `libsecret-1-0`.

## D-012 Packaging and ISO

- `.deb` packages are built with `dpkg-deb` by `scripts/build-debs.sh`:
  `samyak-core` (Electron runtime + bundled app in `/opt/samyak-os`),
  `samyak-orb`, `samyak-board`, `samyak-session`, `samyak-artwork`.
- Main/preload bundles include `@samyak/core` and `zod`; no `node_modules` in
  the package.
- ISO built with `live-build --mode ubuntu --distribution noble --architectures amd64`
  plus `kubuntu-desktop`, `calamares`, SAMYAK `.deb`s in `packages.chroot`,
  branded os-release/issue/lsb-release, boot menu labels, SDDM theme, Plasma
  wallpaper, Calamares branding, and a skel desktop launcher "Install SAMYAK OS".
- Live autologin uses `/etc/sddm.conf.d/00-samyak-live.conf`; Calamares
  `shellprocess@remove-live` deletes it on the installed system.
- Artwork is original SVG generated locally for this project (orb mark, orbit
  lines, navy/violet palette). No third-party copyrighted artwork is embedded.
- APT repository metadata tooling is included (`scripts/build-apt-repo.sh`);
  no public repository is published in this run.

## D-013 Gates

- G0, and the code/testable parts of G1/G2, are verified in this repo on the
  available Windows host (typecheck, tests, production bundle, security scans).
- Real Linux desktop launch (Orb/Board), Xvfb smoke, `.deb` build, ISO build,
  VM boot/install, signing, and human testing are **PENDING** because this host
  is Windows without Linux tooling, signing keys, or testers. No gate is marked
  passed without that evidence. See `docs/RELEASE-REPORT.md`.

## D-014 Windows companion track and platform adapters

SAMYAK Desktop for Windows is a companion app build, not an OS and not SAMYAK OS.
Both tracks share renderer, preload, core, Orb, and Board. Platform behavior is
behind adapters: `packages/platform/linux/*` (XDG paths, Secret Service/KWallet,
`xdg-open`) and `packages/platform/windows/*` (`%APPDATA%\SAMYAK` paths, DPAPI
policy/store, URL allowlist, `shell.openPath`/`openExternal`/`trashItem`). Linux
imports were preserved as re-exports (`src/main/linux/*`) so Linux builds do not
change. Product name resolves per platform in main: "SAMYAK Desktop by CLECKO"
on win32, "SAMYAK OS by CLECKO" elsewhere.

## D-015 Orb overlay window and Board sidebar

Orb is now a separate transparent, frameless, always-on-top overlay window
(`?surface=orb&overlay=1`) on both platforms instead of a capsule embedded in
the Board. Board remains the main window. Orb state is computed from real
signals (overlay visibility, input focus, pending request, streaming content,
workflow status, last error, busy flag); there are no timer-driven fake states.
Board navigation is a 6-item sidebar: Home/Today, Second Brain, Memory,
AI/Conversations, Approvals & Activity, Settings & Privacy. On Windows closing
Board hides it to the tray; tray Quit exits. Linux Board close still quits.

## D-016 Windows secrets and autostart

Windows secret policy requires `isEncryptionAvailable() === true` and backend
`dpapi`; otherwise saving throws and Settings shows the refusal. No plaintext
fallback. Shared encrypted-file logic lives in `packages/core/src/secret-store.ts`.
Settings schema v2 adds `preferences.launchAtLogin` (default false, migrated
from v1 by `SettingsStore`). Autostart is applied only through the settings
update handler using `app.setLoginItemSettings({ openAtLogin, args: ['--autostart'] })`,
never enabled by default. Linux autostart remains the `samyak-session` package.

## D-017 Windows packaging and unsigned RC policy

`electron-builder.yml` builds an NSIS x64 per-user installer (`perMachine:false`,
`oneClick:false`, `allowElevation:false`, user-selectable directory,
`deleteAppDataOnUninstall:false`) and a portable x64 exe, appId
`com.clecko.samyak.desktop`, productName `SAMYAK Desktop`, executable
`SamyakDesktop`, `publish: null`, `npmRebuild: false`. No signing certificate or
HSM secret exists in this repository, so output is labeled **unsigned RC** and
checksums are written by `scripts/hash-windows-artifacts.mjs`. Signing is only
possible with a real cert/HSM supplied by the release owner. Auto-update is
disabled and no telemetry is added. Icons are original, generated locally by
`scripts/generate-icons.mjs`.

## D-018 Windows actions and undo semantics

No arbitrary shell. The Windows adapter uses only Electron `shell.openPath`
(allowlisted indexed paths/folders), `shell.openExternal` (http/https only),
and `shell.trashItem` (Recycle-Bin dependent; documented, not called by any
v0.1 UI or IPC handler). No `child_process`, PowerShell, `cmd.exe`, or registry
access in the adapter. File mutations remain journaled move/copy with dry-run,
approval, undo, and activity logging through the shared `ActionGateway`.

## D-019 Windows gates

W0–W5 for the Windows track are tracked in `docs/WINDOWS-RELEASE-REPORT.md`
with real command evidence. Unsigned artifacts cannot satisfy W5's signing
condition, so W5 stays PENDING unless a real signing path and Windows 10/11
human install tests exist.
