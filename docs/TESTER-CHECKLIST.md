# Beta tester checklist (2–5 testers)

Version: SAMYAK OS by CLECKO 0.1.0 RC. Artifacts are unsigned unless the release
owner states otherwise. Do not test on a machine whose data you cannot lose.

## Tester profile

- 2–5 people who can run a VM or spare a laptop and have 30–45 minutes.
- At least one tester with a PDF collection; one with an OpenAI-compatible API key
  or a local Ollama install; one without any AI provider (offline path).

## Before you start

- [ ] You know which artifact you test: ISO sha256 or `.deb` set sha256.
- [ ] You have a backup or a disposable VM.
- [ ] You know where your test PDFs are (for example a folder with 3–5 PDFs
      dated last month about one topic).

## Test script

1. **Boot**: Boot the ISO in a VM (UEFI). Note the boot menu label, live
   autologin, KDE desktop, wallpaper, and `/etc/os-release`.
2. **Try**: Open Orb. It opens without errors. Ask a simple question with a
   provider configured; tokens stream. Settings shows the key is stored. Try
   Ollama (base URL `http://127.0.0.1:11434/v1`, model `llama3.1`) if available.
3. **Second Brain**: Board → Second Brain → Add folder. Pick your PDF folder.
   Search `pdf last month`. Note whether results are correct and whether paths
   are real absolute paths. Confirm files did not move.
4. **Milestone**: Orb → "Run PDF organizer demo" (or type the milestone
   sentence). Check: summaries cite `[path]`, plan shows from → to, nothing has
   changed yet. Approve. Check files moved. Press Undo in Board → Approvals.
   Check every file is back and the created subfolder is gone. Check Activity.
5. **Memory**: Save the organizer preference, pin it, edit it, search it,
   forget it. Pause memory, then resume, then export JSON.
6. **Install**: Run "Install SAMYAK OS" from the live desktop, install to the
   VM disk, reboot, log in. Confirm SAMYAK starts on first login, only one
   window, and the live autologin is gone.
7. **Negative checks**: Reject a plan (files unchanged). Add an API key without
   gnome-keyring/kwallet running if you can (must refuse, no plaintext file).
8. **Privacy**: Confirm no account signup or telemetry prompt appears. Check
   that only your provider receives prompts.

## Report back

For each failed item give: step number, what you expected, what happened, VM
tool + firmware mode, and the relevant log lines (`~/.local/state/samyak-os/`).
File sign-off: tester name/date, VM or hardware, artifact sha256, pass/fail per
section (Boot, Orb, Board, Milestone, Memory, Install, Security).
