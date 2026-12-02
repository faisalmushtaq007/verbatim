# Contract: IT deployment (becomes `docs/it-deployment.md`)

The commands and locations below are what IT can rely on. Changing any of them is a breaking change for sites.

## Artefacts per release

| Platform | Managed | Interactive | Checksums |
|---|---|---|---|
| Windows x64 | `Verbatim-windows-x64.msi` | `Verbatim-windows-x64.exe` | `SHA256SUMS` |
| macOS arm64 | `Verbatim-mac-arm64.pkg` | `Verbatim-mac-arm64.dmg` | `SHA256SUMS` |
| Linux x64 | `verbatim_<version>_amd64.deb` | `Verbatim-linux-x86_64.AppImage` | `SHA256SUMS` |

Pilot builds use the same names with a `-Pilot` infix (for example `Verbatim-Pilot-windows-x64.msi`). They are
unsigned and say "Pilot – not for clinical use" everywhere.

## Silent install, upgrade and removal

| Platform | Install / upgrade | Remove (keeps user data) |
|---|---|---|
| Windows (MSI) | `msiexec /i Verbatim-windows-x64.msi /qn /norestart` | `msiexec /x Verbatim-windows-x64.msi /qn` |
| Windows (EXE) | `Verbatim-windows-x64.exe /S` (elevated) | `"%ProgramFiles%\Verbatim\Uninstall Verbatim.exe" /S` |
| macOS | `installer -pkg Verbatim-mac-arm64.pkg -target /` | `rm -rf /Applications/Verbatim.app` |
| Linux | `apt-get install -y ./verbatim_<version>_amd64.deb` | `apt-get remove -y verbatim` |

- The install is per machine for all users. It needs administrator rights once; clinicians never need them.
- Upgrades replace the app in place. Each user's consultations, keys, name and settings are kept.
- Verbatim never updates itself. To upgrade, deploy the newer installer.
- Removing the app leaves user data in each profile. To wipe data as well, delete the per-user data folder:
  - Windows: `%APPDATA%\Verbatim`
  - macOS: `~/Library/Application Support/Verbatim`
  - Linux: `~/.config/Verbatim`

  Deleting this folder destroys consultations. Follow the health service's records policy first.

## Network

First-run setup downloads the approved models once per user, about 5–12 GB depending on the computer. Allow outbound
HTTPS on port 443 to exactly these hosts:

- `huggingface.co`
- `us.aws.cdn.hf.co` (CDN redirect; run `scripts/trace-download-hosts.mjs` from the hospital network before rollout,
  because another region may get a different CDN host)

TLS inspection must not alter downloads. Every file is checked against its pinned SHA-256, and a mismatch is
discarded. No other connection is ever made.

## Department policy

Place `policy.json` here (machine-wide, read-only for users):

- Windows: `%ProgramData%\Verbatim\policy.json`
- macOS: `/Library/Application Support/Verbatim/policy.json`
- Linux: `/etc/verbatim/policy.json`

The format is in `specs/002-patient-data-protection/contracts/policy-file.md`. The setup policy step shows each
clinician which values came from this file.

## Operating-system prerequisites

| Platform | Needs |
|---|---|
| Windows | a loaded user profile (DPAPI); microphone privacy access allowed for desktop apps |
| macOS | 14+; an unlocked login keychain; microphone and (for telehealth) system audio recording allowed, or pre-approved by an MDM PPPC profile for `au.verbatim.app` |
| Linux | Ubuntu 22.04/24.04; PulseAudio or PipeWire; a Secret Service keyring (GNOME Keyring or KWallet) unlocked at login |
