# Architecture — SAMYAK OS by CLECKO 0.1.0

## Layers

```
Renderer (React + Zustand)          src/renderer/
  Orb surface + Board surface
        │  window.samyak (typed only)
        ▼
Preload (contextBridge, sandboxed)  src/preload/index.ts
        │  fixed allowlisted channels only
        ▼
Main process (privileged)           src/main/
  ipc.ts       trusted sender + Zod validation + handlers
  services.ts  wires core stores to XDG paths + safeStorage
  linux/       XDG paths, Secret Service store, xdg-open adapter
        │
        ▼
@samyak/core (pure TypeScript)      packages/core/src/
  memory-store.ts      typed memory (fact/preference/project/person/event)
  second-brain.ts      explicit-folder index + search + summary prompts
  query.ts             date/type/topic query parser
  pdf-text.ts          minimal pure-JS PDF text extraction
  provider.ts          OpenAI-compatible SSE streaming + logged fallback
  action-gateway.ts    dry-run plan -> approval -> journal -> undo
  activity-log.ts      local activity timeline
  ipc.ts               one strict Zod schema per invoke channel
  atomic-store.ts      temp-file + rename JSON persistence
  settings-store.ts    provider settings (no secrets)
```

## Data files (XDG)

| Data | Path |
| --- | --- |
| Provider settings | `$XDG_CONFIG_HOME/samyak-os/settings.json` |
| Encrypted API key | `$XDG_CONFIG_HOME/samyak-os/secret.bin` (0o600) |
| Indexed folder allowlist | `$XDG_CONFIG_HOME/samyak-os/brain.json` |
| Encrypted/derived index | `$XDG_DATA_HOME/samyak-os/brain-index.json` |
| Typed memory | `$XDG_DATA_HOME/samyak-os/memory.json` |
| Pending/recent plans | `$XDG_STATE_HOME/samyak-os/plans.json` |
| Mutation journal | `$XDG_STATE_HOME/samyak-os/journal.json` |
| Activity log | `$XDG_STATE_HOME/samyak-os/activity.json` |

All stores use `AtomicJsonStore` (write temp file in the same directory, then
rename). Corrupt files are renamed to `*.corrupt-<timestamp>` and defaults are
returned.

## Milestone flow

1. User sends "Find my PDFs from last month about computer science, summarize
   each with its real Linux path, and suggest how to organize that folder."
2. `brain.search` parses type `.pdf`, date range = previous calendar month,
   keywords `computer`, `science`, and searches only indexed folders. Results
   contain real absolute paths and snippets.
3. `provider.summarize` streams a summary per document (SSE chunks forwarded
   over `provider:chunk`). The prompt requires citation `[absolute-path]`.
4. `actions.proposeOrganize` builds a dry-run plan: move selected files into
   `<indexed folder>/<Topic>` (for example `Computer Science`) with collision-safe
   names. No filesystem mutation occurs.
5. Renderer opens the approval modal. Approve calls `actions.approve`, which
   executes and journals each move; reject leaves files untouched.
6. Undo reverses journaled steps and restores the original paths; failure modes
   (missing file, occupied original path, modified copy) are recorded, not hidden.
7. Every step is written to the activity log and shown in Board → Activity.
8. Optional preference memory can be saved, pinned, edited, forgotten, paused,
   exported, or cleared in Board → Memory.

## Security boundaries

- Renderer: no `require`, no `process`, no `ipcRenderer`, no `node:*` imports,
  no API key values. Enforced by `test/security.test.ts` and the production CSP
  (`script-src 'self'`, `connect-src 'self'`).
- Preload: only fixed `IPC.*` channels, one `on*` subscriber per event channel
  with an unsubscribe function.
- Main: every handler checks trusted sender URL (dev origin or `out/renderer/`),
  validates the payload with the channel's strict schema, and sanitizes error
  text before returning it. `BrowserWindow` denies new windows, navigation
  outside the app, and all permission requests.
- File mutations only through `ActionGateway` with path containment checks under
  the indexed folder root. `xdg-open` is the only external executable reachable
  from IPC, and only for paths already in the index.

## Session and distro integration

- `samyak-session` installs `/usr/lib/systemd/user/samyak-os.service`, a
  `graphical-session.target.wants` symlink, `/etc/xdg/autostart/samyak-os.desktop`,
  and SAMYAK `/etc/os-release`, `/etc/issue`, `/etc/lsb-release`.
- `samyak-core` bundles Electron + app in `/opt/samyak-os`, launcher
  `/usr/bin/samyak-os`, sets `chrome-sandbox` mode 4755 in postinst.
- `samyak-orb` and `samyak-board` install launchers and desktop entries with
  `--surface=orb` / `--surface=board`.
- `samyak-artwork` installs logo/icons, Plasma wallpaper, SDDM theme, Calamares
  branding, and `/usr/share/samyak/branding`.
- `distro/live-build` builds the Ubuntu noble amd64 hybrid ISO and includes the
  `.deb`s from `config/packages.chroot`, live autologin, Calamares settings, and
  boot-menu branding hooks.

## Windows companion track (SAMYAK Desktop for Windows)

Same renderer, preload, core, Orb, and Board as Linux; only the adapter layer
differs. The product name resolves to "SAMYAK Desktop by CLECKO" on win32 and
"SAMYAK OS by CLECKO" elsewhere; the Windows track is packaged separately with
electron-builder (NSIS per-user x64 + portable x64, unsigned RC by default,
`publish: null`).

```
packages/platform/linux/    XDG paths, Secret Service/KWallet policy, xdg-open
packages/platform/windows/  %APPDATA%\SAMYAK paths, DPAPI policy + store,
                            URL allowlist, shell.openPath/openExternal/trashItem
src/main/platform-runtime.ts  selects the adapter, configures Electron paths,
                            secret store, file opener, logger
```

Windows data layout (`app.getPath('userData')`, set before app ready):

| Data | Path |
| --- | --- |
| Root | `%APPDATA%\SAMYAK` (override: absolute `SAMYAK_USER_DATA_DIR`) |
| Config | `%APPDATA%\SAMYAK\config` (`settings.json`, `secret.bin`, `brain.json`) |
| Data | `%APPDATA%\SAMYAK\data` (`brain-index.json`, `memory.json`, `conversations.json`) |
| State | `%APPDATA%\SAMYAK\state` (`plans.json`, `journal.json`, `activity.json`) |
| Cache | `%APPDATA%\SAMYAK\cache` |
| Logs | `%APPDATA%\SAMYAK\logs` |

Linux keeps the XDG layout above (logs under `$XDG_STATE_HOME/samyak-os/logs`).

Main-process Windows integration (`src/main/index.ts`):

- Two windows: Board (main, hidden-to-tray on close) and Orb overlay
  (frameless, transparent, always-on-top, skipTaskbar, loaded with
  `?surface=orb&overlay=1`). `--surface=orb` starts with the overlay shown and
  Board hidden; `--autostart` marks an autostart launch.
- Tray menu: Show Board, Toggle Orb, Quit. Orb is hidden rather than destroyed
  when closed so Ctrl+K can show it again quickly.
- `CommandOrControl+K` registered with `globalShortcut.register`; the result is
  reported by `--smoke` and the Board button/tray remain as fallback.
- Single-instance lock; a second launch shows the Board.
- Autostart: `app.setLoginItemSettings({ openAtLogin, args: ['--autostart'] })`
  only when the user toggles the opt-in preference (default off).
- Notifications use Electron `Notification`.
- Conversations: local `ConversationStore` (`conversations.json`); an Orb chat is
  created on the first prompt and its assistant reply is appended when the
  stream completes. Board → AI / Conversations lists, deletes, or clears them.
- Settings schema v2 adds `preferences.launchAtLogin`; v1 files are migrated.

Windows package build: `electron-builder.yml` + `.github/workflows/windows.yml`
+ `scripts/smoke-windows.mjs` (`--smoke`, `--smoke-flow`) +
`scripts/hash-windows-artifacts.mjs`. See `docs/WINDOWS-RELEASE.md` and
`docs/WINDOWS-RELEASE-REPORT.md`.
