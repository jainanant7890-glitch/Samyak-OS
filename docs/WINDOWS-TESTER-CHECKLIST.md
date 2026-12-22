# SAMYAK Desktop for Windows — Tester Checklist (0.1.0 Unsigned RC)

Test on a clean **Windows 11 x64** machine and a clean **Windows 10 22H2 x64**
machine (physical or VM). Record OS build, display scaling (100%, 125%, 150%,
200%), GPU/remote-desktop status, and pass/fail per item. Do not mark an item
pass without the observed result.

## A. Artifact integrity and install

- [ ] `Get-FileHash` of the installer and portable exe matches `SHA256SUMS-windows.txt`.
- [ ] Confirm the files are unsigned (`Get-AuthenticodeSignature` reports NotSigned)
      and the release is labeled "unsigned RC".
- [ ] Installer starts per-user without a UAC elevation prompt.
- [ ] SmartScreen (if shown): "More info" → "Run anyway" works after hash check.
- [ ] Install completes; "SAMYAK Desktop" appears in Start Menu and Desktop.
- [ ] Launch from Start Menu: Board window opens, product name shows
      "SAMYAK Desktop by CLECKO" (not "SAMYAK OS") and version 0.1.0.
- [ ] Window layout is usable at 100%, 125%, 150%, 200% scaling on a high-DPI
      display; sidebar and header do not overlap or clip.

## B. Surfaces and Windows integration

- [ ] Board sidebar has 6 views: Home / Today, Second Brain, Memory,
      AI / Conversations, Approvals & Activity, Settings & Privacy.
- [ ] Press Ctrl+K: Orb overlay appears, transparent background, on top of other
      windows, rounded capsule; pressing Ctrl+K again hides it.
- [ ] Orb overlay can be dragged by its title bar and stays above a maximized
      browser/Explorer window.
- [ ] Esc hides the Orb; the × button hides the Orb.
- [ ] Board header "Open Orb" button toggles/shows the Orb when Ctrl+K is
      captured by another app; tray "Toggle Orb" also works.
- [ ] Tray icon exists with menu: Show Board, Toggle Orb, Quit.
- [ ] Closing the Board leaves the app in the tray; tray → Show Board restores
      it; tray → Quit exits the process (check Task Manager).
- [ ] Orb state label changes with real events: "Listening" when the input is
      focused, "Thinking" while a request is pending, "Speaking" while text
      streams, "Error" on a failed provider, "Idle" otherwise, "Sleeping" when
      hidden. It must not animate "Thinking" without a pending request.
- [ ] Launching the app a second time focuses the existing window
      (single-instance) instead of opening a duplicate.
- [ ] Settings → Startup: "Launch at login" is off by default. Enable it, sign
      out/in, and confirm the app starts hidden/with Board (check Task Manager
      or tray); disable it and confirm it no longer autostarts.
- [ ] Task Manager startup tab reflects the autostart change.

## C. Secrets and privacy

- [ ] Settings & Privacy shows storage backend `dpapi` and "no key stored"
      initially.
- [ ] Store a dummy key (e.g. `sk-test-not-real`): status becomes "key stored";
      `%APPDATA%\SAMYAK\config\secret.bin` exists and does **not** contain the
      plaintext string (open in a text editor or `Select-String`).
- [ ] Restart the app: status is still "key stored" and the key was not sent
      back into the window (the password field stays empty).
- [ ] Remove key: status returns to "no key stored" and `secret.bin` no longer
      yields a key.
- [ ] On a machine/account where DPAPI is unavailable (or with secure storage
      forced unavailable), storing a key fails with a clear error and no
      plaintext file is written. Do not bypass this check.
- [ ] Renderer devtools check: `typeof require === 'undefined'`,
      `typeof process === 'undefined'`, `typeof window.samyak === 'object'`, and
      `window.samyak` exposes no `ipcRenderer`.
- [ ] No outbound network requests occur until a prompt is sent to the
      configured AI provider (observe with a local mock or network monitor).
      No telemetry/analytics endpoints exist.

## D. Core milestone (use a local mock or real compatible provider)

Prepare a test folder (for example `D:\SamyakTest\papers`) with:

- two `.pdf` files containing computer science text, modified last calendar month;
- one `.pdf` about computer science from two months ago;
- one `.txt` file from last month.

Steps:

- [ ] Second Brain → Add folder → choose only the test folder. A native folder
      picker opens; the app never silently indexes other folders. Index shows 4 docs.
- [ ] Change nothing on disk; verify files are untouched after indexing.
- [ ] Configure provider in Settings (real endpoint or local Ollama/mock). If
      no provider is configured, the workflow shows a clear warning and
      summaries are marked unavailable; search and the plan still work.
- [ ] Ctrl+K, paste or type:
      `Find my PDFs from last month about computer science, summarize each with its real path, and suggest how to organize that folder.`
      (or Home → Run demo).
- [ ] Result lists exactly the 2 matching PDFs from last month (not the old PDF,
      not the txt), each with a real `C:\...` or `D:\...` path.
- [ ] Click "Open" on a result: the PDF opens in the default PDF viewer.
- [ ] Summaries stream progressively (no single instant blob) and each cites
      its real absolute path.
- [ ] A dry-run plan box appears: Move 2 files into `<folder>\Computer Science`.
      Nothing has moved on disk yet (verify in Explorer).
- [ ] Click "Review & approve": the modal lists source → destination paths.
      "Reject" leaves files unchanged. Re-run and approve instead.
- [ ] After approval, both files exist under `Computer Science`; original paths
      are gone; the old PDF and txt are untouched; Execution records appear.
- [ ] Approvals & Activity shows journal entries and activity entries
      (`brain.folder-added`, `action.proposed`, `action.approved`, `action.undone`).
- [ ] Undo restores both files to their original paths and removes the moved copies.
- [ ] Approvals & Activity shows the undo; activity log includes `action.undone`.
- [ ] Save organizer preference (or add a memory in Memory view), pin it, edit
      it, search it, pause memory and confirm it is not sent to the AI, unpause,
      forget it.
- [ ] AI / Conversations lists the completed Orb conversation; delete it;
      create another and use Clear all.

## E. Robustness

- [ ] Network failure / wrong provider URL: Orb shows an Error state with a
      readable message; no crash; files untouched.
- [ ] Add a folder with many files or a large PDF: indexing stays responsive and
      skips unsupported/large files safely; no file is modified.
- [ ] Add the same folder twice or a folder with no matching docs: no crash,
      honest empty-result message.
- [ ] Move a file out of the folder manually after a plan is proposed, then
      approve: failure is reported per item, not hidden; undo restores what it can.
- [ ] Kill the app during a pending plan: on restart, the plan is still pending
      and no files were moved without approval.
- [ ] Windows notifications: confirm a notification appears on plan execution or
      provider fallback if triggered; if not, record Windows settings/Focus Assist.

## F. Uninstall and rollback

- [ ] Uninstall from Settings → Apps. Shortcuts and program files are removed.
- [ ] `%APPDATA%\SAMYAK` is retained by design; confirm notes match behavior.
- [ ] Optional: delete `%APPDATA%\SAMYAK` to reset to a clean state.
- [ ] Portable build: set `SAMYAK_USER_DATA_DIR` to an absolute folder, run,
      confirm data is written there, remove the folder to roll back.

## G. Sign-off

| Field | Value |
| --- | --- |
| Tester | |
| Date | |
| Windows edition/build | |
| Scaling tested | |
| Installer hash verified | yes/no |
| Milestone passed | yes/no |
| Blocking issues found | |
| Overall result | PASS / FAIL |
