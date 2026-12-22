# SAMYAK OS by CLECKO 0.1.0 — Release Candidate notes

Status: release candidate. Artifacts built from this tree are unsigned unless
signed by the release owner.

## What is in this release

- **Base**: Ubuntu 24.04 LTS (noble) amd64 live/installer ISO with KDE Plasma.
- **Branding**: SAMYAK OS by CLECKO boot labels, `/etc/os-release`, issue,
  wallpaper, SDDM greeter theme, Calamares installer branding, original SVG logo.
- **Orb**: command capsule for AI chat (streaming) and the PDF organizer workflow.
- **Board**: approvals with dry-run modal, undo for moved/copied files, mutation
  journal, Second Brain folder index, typed memory, activity timeline, settings.
- **Second Brain**: explicit folder picker, PDF/text/markdown index, natural
  language filters (type, last month, topic), real absolute path display,
  PDF text extraction, citations in summaries.
- **AI provider**: OpenAI-compatible adapter, SSE streaming, configurable
  base URL/model, optional fallback endpoint with logged fallback attempts.
  Local Ollama/LM Studio compatible (no key needed).
- **Memory**: typed records (fact, preference, project, person, event), pin,
  edit, search, pause, forget, clear-all, export.
- **Security**: sandboxed renderer with contextIsolation, typed preload bridge,
  Zod-validated allowlisted IPC, single approval gateway for file mutations,
  Secret Service/KWallet-backed key storage (no insecure fallback), no telemetry.
- **Packages**: `samyak-core`, `samyak-orb`, `samyak-board`, `samyak-session`,
  `samyak-artwork`; APT repo metadata script.

## Parked / not in 0.1.0

Terminal app, calendar, automations, voice, PIN lock, devices dashboard, journal
app, old app registry, ecosystem apps inside core. No placeholder "Coming Soon"
screens exist.

## Known gaps in this build environment

- ISO and `.deb` artifacts were not built or VM-tested on the release-candidate
  authoring host (Windows, no Linux tooling). Run `docs/RELEASE.md` on an Ubuntu
  24.04 build host and complete `docs/VM-TEST.md`.
- No signing keys were used. Verify checksums and confirm the signing procedure
  before public distribution.
- PDF text extraction supports plain and FlateDecode text streams; scanned PDFs
  and advanced encodings will be indexed by name/metadata with an honest
  "text could not be extracted" note in the summary prompt.

## Upgrade / data locations

App data is stored under XDG paths in `samyak-os/` (config, data, state).
Removing those folders resets SAMYAK state; it never touches indexed user files.
