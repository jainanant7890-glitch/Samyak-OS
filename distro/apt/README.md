# SAMYAK OS APT repository (local metadata)

`scripts/build-apt-repo.sh` builds an unsigned (or optionally GPG-signed) flat APT
repository from `release/debs/`:

```
release/apt/
  pool/main/s/samyak-*/
  dists/stable/main/binary-amd64/Packages
  dists/stable/main/binary-amd64/Packages.gz
  dists/stable/Release
  dists/stable/Release.gpg        (only when SAMYAK_GPG_KEY is set)
```

## Publish on a host

1. Build packages: `bash scripts/build-debs.sh`
2. Build metadata: `bash scripts/build-apt-repo.sh`
3. Copy `release/apt/` to your HTTPS host (for example `https://apt.samyak.example.invalid/`).
4. Sign the repository with a release key that is kept offline (not in this repo).
5. On tester machines:

```
sudo install -d -m 0755 /etc/apt/keyrings
sudo cp samyak-archive-keyring.gpg /etc/apt/keyrings/
echo "deb [signed-by=/etc/apt/keyrings/samyak-archive-keyring.gpg] https://apt.samyak.example.invalid stable main" \
  | sudo tee /etc/apt/sources.list.d/samyak.list
sudo apt-get update
sudo apt-get install samyak-core samyak-orb samyak-board samyak-session samyak-artwork
```

No public repository exists yet for 0.1.0. Treat this as a release-engineering step
for the release owner; see `docs/RELEASE.md`.
