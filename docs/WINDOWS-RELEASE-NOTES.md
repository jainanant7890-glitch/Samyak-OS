# SAMYAK Desktop for Windows 0.1.0 — Release Notes (UNSIGNED RC)

**Status: unsigned release candidate.** The installer and portable exe are not
code-signed. Verify SHA-256 checksums (`SHA256SUMS-windows.txt`) and treat
SmartScreen warnings accordingly. See `docs/WINDOWS-RELEASE.md`.

SAMYAK Desktop for Windows is the companion app for the official SAMYAK OS by
CLECKO Linux distribution. It is not SAMYAK OS and does not replace Linux.

## Highlights

- **Two surfaces only**: Orb (transparent always-on-top overlay command
  palette; toggle with Ctrl+K, tray, or the Open Orb button; Esc hides) and the
  Samyak Board main window with six sidebar views: Home / Today, Second Brain,
  Memory, AI / Conversations, Approvals & Activity, Settings & Privacy.
- **Real Orb states** from real events: idle, listening, thinking, speaking,
  acting, error, sleeping. No timer-driven fake "thinking".
- **Core milestone**: "Find my PDFs from last month about computer science,
  summarize each with its real Windows path, and suggest how to organize that
  folder."
  - Searches only folders explicitly added in Second Brain.
  - Shows real paths such as `C:\Users\...\papers\algorithms.pdf`.
  - Streams cited summaries (citation is the real absolute path).
  - Proposes a dry-run move/copy plan, waits for approval, executes and journals
    each step, and undoes fully from the journal.
  - Every step is written to the Activity Log.
- **Memory**: typed records (fact, preference, project, person, event) with
  create, pin, edit, search, pause, forget, clear, and export.
- **AI / Conversations**: completed Orb chat transcripts are saved locally and
  can be reviewed, deleted individually, or cleared.
- **Windows integration**:
  - Data under `%APPDATA%\SAMYAK` with `logs` under it; `SAMYAK_USER_DATA_DIR`
    absolute override for portable/testing.
  - API keys stored with Electron secure storage (DPAPI). If DPAPI is
    unavailable, saving is disabled with a warning — never plaintext.
  - Tray menu: Show Board, Toggle Orb, Quit; app keeps running in tray when the
    Board closes; explicit Quit exits.
  - Global shortcut Ctrl+K with tray/button fallback if registration fails.
  - Opt-in "Launch at login" (off by default; `app.setLoginItemSettings`).
  - Notifications through Electron Notification; external URLs validated
    (https/http only); files/folders opened only through `shell.openPath` after
    allowlist checks.
- **One approval gateway**: dry-run → explicit approval → journal → undo →
  activity. No arbitrary shell commands. v0.1 uses journaled move/copy; delete
  is not exposed in the UI. `shell.trashItem` exists in the adapter with honest
  Recycle-Bin-dependent documentation but no v0.1 button calls it.
- **Packaging**: NSIS x64 per-user installer (no elevation) and portable x64
  exe; optional arm64 portable script. Auto-update disabled.

## Fixes relative to the previous shared shell

- Orb was extracted from the Board window into its own overlay window on both
  Windows and Linux, removing the old capsule-inside-Board layout.
- Settings schema v2 adds `launchAtLogin` with migration from v1.

## Known limitations in 0.1.0

- Unsigned RC: no real signing certificate/HSM was available for this pass.
- Auto-update is not shipped.
- Windows 10/11 GUI install, SmartScreen, high-DPI scaling, real DPAPI
  round-trip across restarts, and Windows toast notifications were not tested
  by a human on a clean machine in this pass; see the tester checklist.
- Windows toast notifications use Electron's Notification API; delivery depends
  on Windows notification settings and Focus Assist.
- Summaries need a configured OpenAI-compatible provider. For low-end machines,
  a local Ollama model at `http://127.0.0.1:11434/v1` works without a key.
- Linux parity on real hardware was not re-run this pass (no Linux host); the
  Linux adapter is preserved and its unit tests pass.
- The Linux track's pending items (`.deb` build, ISO build, VM install) remain
  tracked in `docs/RELEASE-REPORT.md`.
