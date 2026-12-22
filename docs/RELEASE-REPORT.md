# Release report — SAMYAK OS by CLECKO 0.1.0 RC

Date: 2026-12-21
Authoring host: Windows (MINGW64_NT-10.0-26300-ARM64), Node v24.18.0, npm 11.16.0.
No Linux tooling (`dpkg-deb`, `lb`, `debootstrap`, `xorriso`, `mksquashfs`, Xvfb)
and no signing keys, VM, or human testers were available on this host.

## 1. Gate status

| Gate | Status | Evidence |
| --- | --- | --- |
| G0 Audit / decisions | **PASS** | Empty workspace verified (only `.freebuff/`). `docs/R0-AUDIT.md`, `docs/DECISIONS.md`, `AGENTS.md` written. No Windows-only code existed to remove. |
| G1 Intelligence layer on Linux desktop | **PENDING (partly verified)** | `npm run typecheck` exit 0; `npm test` 8 files / 28 tests pass; `npm run build` exit 0. Runtime smoke with Electron 45.8.2 on the Windows dev host (hidden window, XDG redirected to temp): `--surface=board` and `--surface=orb` both printed `SAMYAK_SMOKE_OK` with `api:"object"`, `requireType:"undefined"`, `processType:"undefined"`, Board/Orb visible, and a live `window.samyak.app.info()` IPC call returning product/version. AI SSE streaming verified against a mock OpenAI-compatible server, not a real provider key. **Not verified on a Linux desktop** (no Linux host here). |
| G2 Linux session integration | **PENDING** | Implemented: XDG paths (`src/main/linux/paths.ts`), Secret Service/KWallet-only `safeStorage` store (`secret-service.ts`, tests reject `basic_text`), `xdg-open` allowlisted adapter, systemd user unit + XDG autostart, `.deb` packaging scripts. Not installed or started in a Linux session here, so no on-session evidence. |
| G3 Bootable ISO candidate | **PENDING — ISO NOT built/tested here** | `docs/RELEASE.md`, `scripts/build-iso.sh`, `distro/live-build/` (Ubuntu noble + KDE), Calamares branding/config, SDDM theme, wallpaper, os-release. `npm run iso:check` exited 2 on this host with an honest Linux requirement message. No ISO file or ISO sha256 exists. |
| G4 Beta-ready artifacts | **PENDING** | Install/update/release docs and tester checklist exist. No real `.deb`, ISO, or checksums were produced on this host; artifacts are unsigned; no testers yet. `npm run debs:check` exited 2 on this host (Linux required). |
| G5 v1 release | **PENDING — NOT claimed** | Requires ISO boot, install, first-login autostart, milestone demo in VM, and complete signing/release procedure. None of the VM steps were possible here. |

## 2. Artifacts created

Repository root: `D:\AI OS` (no Git repository initialized, no commits made).

- App bundles (built and verified):
  - `out/main/index.js` (172 kB; bundles `@samyak/core` + `zod`; externals: `electron` + Node builtins only)
  - `out/preload/index.js` (4.3 kB; external: `electron` only)
  - `out/renderer/index.html`, `out/renderer/assets/index-DU4tN6zg.css` (13.11 kB),
    `out/renderer/assets/index-BOQ8wlNz.js` (640.90 kB), `out/renderer/logo.svg`
- Core package: `packages/core/` (`@samyak/core`, compiled to `packages/core/dist/`)
- App source: `src/main/`, `src/preload/`, `src/renderer/`
- Tests: `packages/core/test/` (7 files), `test/` (2 files)
- Distro: `distro/branding/` (original SVG logo/icon/wallpaper/welcome, os-release,
  issue, lsb-release), `distro/desktop/`, `distro/autostart/`,
  `distro/systemd/`, `distro/calamares/`, `distro/artwork/`, `distro/apt/`,
  `distro/live-build/`
- Scripts: `scripts/setup-linux.sh`, `scripts/test.sh`, `scripts/build-debs.sh`,
  `scripts/build-apt-repo.sh`, `scripts/build-iso.sh`, `scripts/smoke-xvfb.sh`
- CI: `.github/workflows/ci.yml`
- Docs: `AGENTS.md`, `docs/R0-AUDIT.md`, `docs/DECISIONS.md`,
  `docs/ARCHITECTURE.md`, `docs/RELEASE.md`, `docs/RELEASE-NOTES.md`,
  `docs/VM-TEST.md`, `docs/TESTER-CHECKLIST.md`, `docs/RELEASE-REPORT.md`
- Lockfile: `package-lock.json`
- **Not built here:** `.deb` files, ISO file, APT repository, signed artifacts,
  checksums for those artifacts (`release/` directory does not exist).

## 3. What works now (verified) and how to run

Verified on this host:

- `npm run typecheck` → exit 0
- `npm test` → 8 test files, 28 tests passed
- `npm run build` → exit 0
- Real Electron smoke (dev host, hidden window): both surfaces passed, IPC roundtrip worked,
  renderer had no Node globals.
- `bash -n` passed for all shell scripts and live-build hooks.
- `npm run debs:check`, `npm run iso:check`, `bash scripts/smoke-xvfb.sh` each
  refused on the Windows host with exit 2 and an explicit Linux requirement message.

Launch commands on a Linux desktop (after `bash scripts/setup-linux.sh`, or
`npm ci && npm run build` using Node 22.12+):

```bash
# Launch Orb surface
npm start -- --surface=orb

# Launch Board surface
npm start -- --surface=board

# Development mode
npm run dev

# Headless security smoke (Linux + Xvfb)
bash scripts/smoke-xvfb.sh
```

Board milestone flow:

1. Board → Second Brain → **Add folder…** and pick a folder with PDFs.
2. Orb → **Run PDF organizer demo** (or type the milestone sentence).
3. Orb lists only indexed matches with real absolute paths, streams a summary per
   document with `[absolute-path]` citation, and shows a dry-run plan.
4. **Review & approve** opens the approval modal; **Approve & move** executes and
   journals each step; **Reject** changes nothing.
5. Board → Approvals & Undo → **Undo this plan** restores files and removes the
   created subfolder; Activity shows propose/approve/undo entries.
6. Optional **Save organizer preference** (or Board → Memory) creates a typed
   memory that can be pinned, edited, searched, forgotten, paused, exported, or cleared.

For AI output, set the provider in Board → Settings (OpenAI-compatible base URL +
model + key, or local Ollama `http://127.0.0.1:11434/v1`). On Linux, key storage
requires a working Secret Service/KWallet backend; without one, saving a key is
refused with an explanation.

## 4. What remains for the official release

1. **Linux build host** (Ubuntu 24.04, Node 24, sudo, network to noble archives
   and GitHub) to run `bash scripts/build-debs.sh` and `sudo -E bash scripts/build-iso.sh`.
2. **VM verification** of the ISO using `docs/VM-TEST.md` (boot menu, live KDE
   desktop, SDDM theme, Calamares install, autostart on first login, milestone
   demo with a real provider or Ollama, undo). Capture ISO sha256 and logs.
3. **Signing**: GPG key for APT repository metadata and ISO/`.deb` signatures;
   currently all artifacts would be **UNSIGNED RC CANDIDATE**.
4. **Human testers (2–5)** using `docs/TESTER-CHECKLIST.md`.
5. **APT repository host and update policy**: publish `release/apt/` over HTTPS,
   publish the keyring separately, decide update cadence.
6. **Ubuntu archive snapshot / reproducible build** decision for the ISO.
7. **Secure Boot decision**: reuse Ubuntu shim chain or MOK signing.
8. **Real-provider end-to-end check** (a live API key or local Ollama) on the
   installed system; tests here used a mock OpenAI-compatible server.

## 5. Security review

- **IPC surface**: 29 allowlisted invoke channels (`IPC` in
  `packages/core/src/api-types.ts`), each with exactly one strict Zod schema in
  `INVOKE_SCHEMAS` (test asserts exact key match; unknown channels and extra
  fields rejected). 5 main→renderer event channels are exposed only through
  typed `on*` subscriptions in preload.
- **Sender validation**: main rejects IPC whose frame URL is not the dev renderer
  origin or a file under `out/renderer/`.
- **Renderer isolation**: `contextIsolation: true`, `nodeIntegration: false`,
  `sandbox: true`, `webSecurity: true`; window opens denied, navigation outside
  app prevented, permission requests denied. Production CSP: `script-src 'self'`,
  `connect-src 'self'`, `object-src 'none'`. Static security tests scan renderer
  sources for `require`, `ipcRenderer`, `node:*`, `fs`, `child_process`, `process.*`,
  `safeStorage`, and hardcoded keys. Runtime smoke confirmed `typeof require` and
  `typeof process` are `undefined` in the loaded window.
- **Secrets**: API key moves renderer → main once via `provider:set-api-key`;
  encrypted with Electron `safeStorage` and only ciphertext is written to
  `~/.config/samyak-os/secret.bin` (mode 0600). On Linux, only
  `gnome_libsecret`/`kwallet*` backends are accepted; `basic_text`/unknown are
  refused and no file is created (tested). `settings:get` returns only
  `apiKeySet` and backend name. Provider/shield errors and logs redact `sk-...`
  and `Bearer ...`.
- **File action allowlist**: `system:open-path` accepts only an exact indexed
  folder path or indexed document path that exists, then runs `xdg-open` via
  `spawn` with no shell. `ActionGateway` re-validates every `from`/`to` path as
  strictly inside the approved folder root before approve and undo; existing
  destinations are never overwritten; subfolder names reject separators and
  `..`; source paths come from the index, not the renderer.
- **Undo correctness**: journal entries are persisted after every file step and
  the plan is marked in-progress before the first mutation, so an interrupted
  approve/undo can be retried. Undo runs in reverse; copies are removed only if
  the sha256 still matches; occupied originals or missing files are reported,
  not overwritten. Tests cover complete move undo (folder removed), copy undo,
  modified-copy refusal, invalid state transitions, traversal names, collision
  naming, cross-folder rejection, and the full milestone (search → summarize →
  propose → approve → undo → activity → memory).
- **Indexing**: explicit native folder picker only, root `/` rejected, symlinks
  skipped, hidden files and caps applied, index/removal never modifies user files.
- **No telemetry/analytics**: no such code or dependency exists.

## 6. Risks and rollback

Risks:

- ISO/Calamares/SDDM/live-build configuration has not run in a real build or VM;
  package names (for example `calamares-settings-ubuntu-common`, `kubuntu-desktop`,
  KDE session name) may need adjustment on the first Ubuntu 24.04 build.
- Custom SDDM QML theme could break greeter login; fall back to `breeze` theme by
  removing `/etc/sddm.conf.d/10-samyak-theme.conf` if needed.
- The live autologin removal depends on Calamares `shellprocess@remove-live`
  running; verify that file is gone on the installed system.
- PDF extraction does not handle scanned/encrypted or complex CID PDFs; summaries
  then rely on filename/metadata and state that text extraction failed.
- Electron 45 is a recent major; AppImage-specific behavior in KDE Wayland
  (global shortcuts, notifications) was not tested. Notifications rely on
  Electron's freedesktop implementation.
- Build host availability: Electron runtime download is ~110 MB; ISO build pulls
  several GB from Ubuntu archives.

Rollback:

- App: reinstall the previous `.deb` set (keep copies under `release/debs/previous/`).
- User state: back up/remove `~/.config/samyak-os`, `~/.local/share/samyak-os`,
  `~/.local/state/samyak-os`. Indexed user files are never changed by resetting.
- File actions: undo from Board → Approvals while journal entries exist; the
  journal/plans are atomic JSON files in `~/.local/state/samyak-os/` and preserve
  completed steps even if the app crashes mid-operation.
- ISO: keep the previous known-good ISO and its sha256; revert by republishing it.

---

## Addendum 2026-12-21 — companion Windows track pass

A separate track, **SAMYAK Desktop for Windows** (unsigned RC 0.1.0), was added
in this same repository after the Linux report above. It shares the core,
renderer, Orb and Board; platform code moved behind `packages/platform/linux`
and `packages/platform/windows` with re-exports kept. Linux-track scripts and
distro files are unchanged. The Linux gates G0–G5 above were not re-run and
keep their status. `npm run typecheck` (exit 0), `npm test` (now 9 files / 37
tests, pass) and `npm run build` (exit 0) pass with the new structure, but no
Linux runtime, `.deb`, or ISO was executed here. See
`docs/WINDOWS-RELEASE-REPORT.md` for the Windows W0–W5 gates and
`docs/WINDOWS-R0-AUDIT.md` for the reuse map.
