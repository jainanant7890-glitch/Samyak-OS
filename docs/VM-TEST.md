# VM test checklist — SAMYAK OS by CLECKO 0.1.0

Build the ISO on an Ubuntu 24.04 host (`sudo -E bash scripts/build-iso.sh`) and
verify the `.sha256` file. Use a VM with at least 4 GB RAM and 25 GB disk.
Test both UEFI (recommended) and BIOS if possible.

## A. Boot (G3)

- [ ] ISO boots to the SAMYAK OS boot menu; entries show "Try or Install SAMYAK
      OS" (and safe graphics entry). Branding volume label is SAMYAK_OS_0_1_0.
- [ ] Live session starts and logs in automatically as `samyak` with KDE Plasma.
- [ ] `cat /etc/os-release` shows `PRETTY_NAME="SAMYAK OS by CLECKO 0.1.0"`.
- [ ] Wallpaper and SDDM theme show SAMYAK artwork.
- [ ] Desktop has "Install SAMYAK OS" launcher; desktop notification explains
      Try vs Install.
- [ ] Live session starts SAMYAK Orb automatically (or via app menu). If it does
      not start, check `systemctl --user status samyak-os.service` and
      `~/.config/autostart/samyak-os.desktop`.

## B. Installer (G3)

- [ ] Launch "Install SAMYAK OS" (Calamares) from the live desktop.
- [ ] Welcome page shows SAMYAK branding and 0.1.0.
- [ ] Complete locale, keyboard, partition (erase disk), user creation.
- [ ] Installer finishes without errors; reboot into installed system.
- [ ] Installed system boots to SDDM with SAMYAK theme; log in as created user.
- [ ] Live autologin is gone (`/etc/sddm.conf.d/00-samyak-live.conf` removed).
- [ ] `hostnamectl` shows the installed hostname; `/etc/os-release` is SAMYAK.
- [ ] SAMYAK Orb starts after login (systemd user unit or XDG autostart); only
      one window opens on second launch.

## C. Intelligence layer on installed system (G1/G2)

- [ ] Open Board from app menu or Orb. `cat /etc/os-release` and Settings → About
      show XDG paths under `~/.config`, `~/.local/share`, `~/.local/state`.
- [ ] In Settings, store an API key (or set Ollama base URL
      `http://127.0.0.1:11434/v1`, model `llama3.1`, no key).
      - With gnome-keyring unlocked, API key saves; restart app and Orb chat still
        works (key loaded from Secret Service-backed storage).
      - `cat ~/.config/samyak-os/secret.bin` does not contain the plaintext key.
      - Renderer devtools (`typeof require === 'undefined'`, `typeof process ===
        'undefined'`, `typeof window.samyak === 'object'`).
- [ ] Orb chat question streams tokens into the bubble.
- [ ] Second Brain → Add folder → choose a folder with PDFs from last month about
      a topic. Confirm count, real absolute paths, and that no files moved yet.
- [ ] Run the milestone phrase (or "Run PDF organizer demo"):
      "Find my PDFs from last month about computer science, summarize each with
      its real Linux path, and suggest how to organize that folder."
      - [ ] Only indexed folders are searched.
      - [ ] Results show absolute paths (open one with the Open button).
      - [ ] Summaries stream and cite `[absolute-path]` for each file.
      - [ ] Dry-run plan appears; no files changed before approval.
      - [ ] Approve moves files into `<folder>/Computer Science/`; journal and
            activity show the operation.
      - [ ] Undo restores every original path and removes the created folder.
      - [ ] "Save organizer preference" adds a typed preference memory; pin/edit/
            forget/pause/export all work.
- [ ] Memory pause stops memory injection; a new chat still works.
- [ ] No telemetry or network calls except the configured AI provider
      (optional check with a network monitor).

## D. Failure and security checks

- [ ] Rejecting a plan leaves files unchanged.
- [ ] Renaming/deleting a source file after planning makes approve log an honest
      failure instead of overwriting anything.
- [ ] Editing a copied file before undo prevents silent deletion and reports an
      undo error.
- [ ] IPC from devtools: `window.samyak.brain.addFolder()` opens the native
      picker; there is no method to run shell commands.

## E. Evidence to capture

Record for the release report: ISO sha256, VM tool/version, firmware mode
(UEFI/BIOS), and screenshots or logs for boot menu, live desktop, Calamares
welcome, installed desktop, Orb streaming, Board approval modal, undo success.
