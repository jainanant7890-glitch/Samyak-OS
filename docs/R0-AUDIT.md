# R0 Audit — repository inspection

Date: 2026-12-21

## What was in the folder

The workspace `D:\AI OS` contained only the Freebuff metadata folder `.freebuff/`
(`.gitignore`, `project-id`). There was:

- no `package.json`, no lockfile, no Git history, no source tree, no docs;
- no existing SAMYAK application code, Orb, Board, Second Brain, memory store,
  IPC layer, or provider adapter;
- no Windows-only code to remove (no NSIS, PowerShell, `.bat`, registry code);
- no secrets, `.env` files, or user data in the workspace.

## Stack decision

Because the repo is empty, a clean Linux-only monorepo was scaffolded with the
requested stack:

- TypeScript 5.9, React 19, Zustand 5, Vitest 5, electron-vite 6, Vite 8,
  Electron 45, Zod 3 for IPC validation.
- `packages/core` (`@samyak/core`): pure TypeScript intelligence layer.
- `src/main`: Electron main process + Linux adapters.
- `src/preload`: typed `window.samyak` bridge (contextIsolation, sandbox).
- `src/renderer`: Orb and Board (two surfaces).
- `distro/`: branding, desktop entries, systemd unit, live-build, Calamares,
  SDDM theme, APT repo notes, artwork.
- `scripts/`: Linux setup, deb build, APT repo build, ISO build, Xvfb smoke.
- `docs/`: audit, decisions, architecture, release, VM test, tester checklist.

## Reusable pieces from the brief (implemented fresh)

| Piece from brief | Where it lives now |
| --- | --- |
| Orb UI / command palette | `src/renderer/src/components/Orb.tsx` |
| Board UX | `src/renderer/src/components/Board.tsx` + panels |
| Secure IPC pattern | `src/preload/index.ts`, `src/main/ipc.ts`, `packages/core/src/ipc.ts` |
| Atomic JSON stores | `packages/core/src/atomic-store.ts` (+ memory, settings, activity, plans, journal) |
| Typed memories | `packages/core/src/memory-store.ts` |
| Provider adapters | `packages/core/src/provider.ts` (OpenAI-compatible + SSE streaming + fallback) |
| Tests | `packages/core/test/`, `test/` (28 tests) |
| Approval / undo state machine | `packages/core/src/action-gateway.ts` |
| Second Brain | `packages/core/src/second-brain.ts`, `packages/core/src/query.ts`, `packages/core/src/pdf-text.ts` |
| Linux adapters | `src/main/linux/paths.ts`, `secret-service.ts`, `desktop.ts` |

## Discarded by design (never added)

NSIS, PowerShell, Windows registry/problem APIs, Windows path assumptions in
product code, unsafe custom secret vaults, WSL/VM wrappers, custom kernels,
custom desktop shells, "Coming Soon" screens, telemetry.

## Host constraints found during audit

- The current machine is Windows (Git Bash, Node 24.18.0, npm 11.16.0). There is
  no `dpkg-deb`, `lb`, `debootstrap`, `xorriso`, `mksquashfs`, Xvfb, or Linux
  desktop session here.
- Consequence: app code, typecheck, tests, and JS bundles can be verified here.
  `.deb` and ISO artifacts cannot be built here and are reported as **PENDING**
  with scripts and exact commands, not as passed.

## Initial risks

- Electron 45 and Vite 8 are current majors; `@samyak/core` and `zod` are bundled
  into `out/main/index.js` and `out/preload/index.js` so packages need no
  `node_modules` tree (verified in build output).
- Custom SDDM theme and Calamares sequence need real VM validation (see
  `docs/VM-TEST.md`).
- Signing keys, a build host with Ubuntu archives, and human testers are not
  available in this environment.
