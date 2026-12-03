# Verbatim: deployment guide for IT

How to install, upgrade and remove Verbatim, what it needs from the network and the operating system, and what each
clinician sees the first time they open it. The commands and locations below are what IT can rely on; changing any of
them is a breaking change for sites (specs/006-installer-first-run/contracts/it-deployment.md).

The commands and locations below are what IT can rely on. Changing any of them is a breaking change for sites.

## Artefacts per release

| Platform | Managed | Interactive | Checksums |
|---|---|---|---|
| Windows x64 | `Verbatim-windows-x64.msi` | `Verbatim-windows-x64.exe` | `SHA256SUMS` |
| macOS arm64 | `Verbatim-mac-arm64.pkg` | `Verbatim-mac-arm64.dmg` | `SHA256SUMS` |
| Linux x64 | `verbatim_<version>_amd64.deb` | `Verbatim-linux-x86_64.AppImage` | `SHA256SUMS` |

Pilot builds use the same names with a `-Pilot` infix (for example `Verbatim-Pilot-windows-x64.msi`; the Linux package
is `verbatim-pilot_<version>_amd64.deb`). They are unsigned and say "Pilot – not for clinical use" in the window title,
setup and Settings. Don't use them for real consultations.

Check a download before deploying it: `sha256sum -c SHA256SUMS` (Linux, macOS with coreutils) or compare
`Get-FileHash <file> -Algorithm SHA256` (Windows) with the line for that file.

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

The two voice models used to tell speakers apart on a single microphone (about 50 MB together) come from the same
host and are part of setup: there is nothing new to allow. A computer set up before voice grouping existed fetches
them in the background after the update; until they arrive, transcripts are labelled line by line. If they cannot be
downloaded, setup's models step and Settings → Models say why, with the same reason codes as the other models.

TLS inspection must not alter downloads. Every file is checked against its pinned SHA-256, and a mismatch is
discarded. No other connection is ever made. Voice grouping itself runs on this computer; audio is never sent.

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

## First run, per clinician

The first time each clinician opens Verbatim, a short setup runs before any consultation can be recorded:

1. **Keystore**: checks that the operating system's keystore can protect this user's consultation keys.
2. **Permissions**: the microphone (required) and, for telehealth, the computer's sound (optional).
3. **Models**: downloads and verifies the approved speech and notes models into the user's profile (see Network).
4. **Name**: the clinician's name as it appears on sign-off and letters.
5. **Department policy**: shows the values in force and which came from `policy.json`.
6. **Test recording** (can be skipped): a few words, transcribed on the computer and then deleted.

Progress is kept, so a clinician who closes the app resumes where they stopped. A step IT must fix shows **Copy for
IT**: a short summary with the app version, operating system, step, reason code and fix, never a name, path or any
clinical text. **Settings → Storage → Check setup again** runs every check later (for example after a policy or
permissions change); a step that now fails returns the clinician to setup and recording waits until it passes.

## Reason codes in a "Copy for IT" summary

| Code | What to do |
|---|---|
| `KEYSTORE_UNAVAILABLE`, `KEYSTORE_BASIC_TEXT`, `KEYSTORE_ROUNDTRIP` | See the keystore row in Operating-system prerequisites |
| `MIC_DENIED`, `MIC_BLOCKED_BY_ORG`, `MIC_NONE` | Allow the microphone for Verbatim (`au.verbatim.app`), in the OS or the MDM/Group Policy profile |
| `HOSTS_BLOCKED`, `TLS_FAILED`, `DOWNLOAD_STALLED` | See Network: allow the hosts, without TLS inspection, with a long enough proxy timeout |
| `CHECKSUM` | Check again; if it repeats, something on the network is altering downloads |
| `DISK_SPACE` | Free the stated space on the drive that holds the user's profile |
| `MODELS_SETUP_FAILED` | Not the network: the speech or notes engine failed to start. Reinstall from the current installer; if it repeats, contact support with the summary |
| `POLICY_INVALID` | Fix `policy.json`; the summary lists what is wrong. Defaults apply until then |

