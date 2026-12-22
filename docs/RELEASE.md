# Release procedure — SAMYAK OS by CLECKO 0.1.0

## Host requirements

Use **Ubuntu 24.04 LTS (amd64)** as the build host with Node.js 24, root/sudo,
and network access to Ubuntu noble archives and GitHub release downloads.

```bash
sudo apt-get update
sudo apt-get install -y \
  build-essential ca-certificates curl unzip git dpkg-dev fakeroot \
  live-build debootstrap xorriso squashfs-tools apt-utils isolinux syslinux-common \
  grub-pc-bin grub-efi-amd64-bin mtools dosfstools xvfb gnupg \
  libnss3 libgtk-3-0t64 libasound2t64 libgbm1 libsecret-1-0 libnotify4 xdg-utils
# Node.js 22.12+ (Node 24 LTS recommended):
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs
```

## 1. Checks and app bundle

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## 2. Unsigned .deb packages

```bash
bash scripts/build-debs.sh --check   # tool detection only
bash scripts/build-debs.sh
# -> release/debs/*.deb + release/debs/SHA256SUMS-debs.txt
```

Built packages: `samyak-core`, `samyak-orb`, `samyak-board`, `samyak-session`,
`samyak-artwork` (all version 0.1.0). Packages are **unsigned** until a release
key is available.

Install locally on a test system:

```bash
sudo apt-get install -y ./release/debs/samyak-core_0.1.0_amd64.deb \
  ./release/debs/samyak-artwork_0.1.0_all.deb \
  ./release/debs/samyak-session_0.1.0_amd64.deb \
  ./release/debs/samyak-orb_0.1.0_amd64.deb \
  ./release/debs/samyak-board_0.1.0_amd64.deb
```

## 3. ISO candidate

```bash
sudo -E bash scripts/build-iso.sh --check   # tool detection only
sudo -E bash scripts/build-iso.sh
# -> release/iso/SAMYAK-OS-by-CLECKO-0.1.0-amd64.iso
# -> release/iso/SAMYAK-OS-by-CLECKO-0.1.0-amd64.iso.sha256
```

ISO build notes:

- live-build downloads the full Kubuntu desktop metapackage (several GB, long
  build time, needs a clean `lb clean --purge` after failures).
- The Calamares config uses stock module defaults from the Ubuntu package plus
  our branding and the `shellprocess@remove-live` instance.
- Run `docs/VM-TEST.md` on the built ISO. Do not publish an ISO that has not
  passed that checklist.

## 4. APT repository metadata (optional for beta)

```bash
bash scripts/build-apt-repo.sh
# -> release/apt/ (Packages.gz + Release; unsigned unless SAMYAK_GPG_KEY is set)
SAMYAK_GPG_KEY="<key-id>" bash scripts/build-apt-repo.sh   # signed Release.gpg + InRelease
```

Publishing host and key custody are release-owner steps. See
`distro/apt/README.md`.

## 5. Signing and checksums

No signing keys are present in this environment. Before a public release:

```bash
sha256sum -c release/debs/SHA256SUMS-debs.txt
sha256sum -c release/iso/SAMYAK-OS-by-CLECKO-0.1.0-amd64.iso.sha256
gpg --armor --detach-sign release/iso/SAMYAK-OS-by-CLECKO-0.1.0-amd64.iso
```

Until then, label artifacts clearly as **UNSIGNED RC CANDIDATE**.

## 6. Install / update policy (proposal for release owner)

- Beta testers install from the test ISO or local `.deb` files.
- Updates for 0.1.x: rebuild `.deb`s, bump version in `package.json`,
  `packages/core/package.json`, `scripts/build-debs.sh`, `scripts/build-iso.sh`,
  `distro/branding/os-release`, and `distro/live-build/config/includes.chroot/etc/os-release`,
  then regenerate the APT repo.
- Ubuntu archive sync: rebuild ISO from a dated snapshot (or pinned archive
  mirror) so kernel and package versions are reproducible.
- Secure Boot: the current ISO uses the Ubuntu shim/GRUB chain only if live-build
  pulls signed bootloaders; this is not verified. Decide between Ubuntu shim
  reuse or custom MOK signing before 1.0. Document the decision in
  `docs/DECISIONS.md`.

## 7. Rollback

- App rollback: keep the previous `.deb` set in `release/debs/previous/` and
  reinstall with `apt-get install --reinstall ./old/*.deb`.
- User data rollback: all SAMYAK state is under
  `~/.config/samyak-os`, `~/.local/share/samyak-os`, `~/.local/state/samyak-os`.
  Backup before upgrades; deleting these folders resets the app (files indexed
  by Second Brain are never modified by resetting).
- File operations can be reversed in Board → Approvals ("Undo this plan") while
  the journal entry exists; the journal is stored independently of the UI.
