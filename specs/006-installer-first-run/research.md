# Research: Installer and First-Run Setup

All Technical Context unknowns are resolved below. Each section gives the decision, the reasons for it, and the
alternatives considered.

## 1. Installer formats and silent deployment

- **Decision**:

  | Platform | Managed install (silent) | Interactive | Uninstall (silent) |
  |---|---|---|---|
  | Windows | MSI, per-machine: `msiexec /i Verbatim-windows-x64.msi /qn` | NSIS `.exe`, per-machine; `/S` silent | `msiexec /x {ProductCode} /qn`, or `"Uninstall Verbatim.exe" /S` |
  | macOS | `.pkg` into `/Applications`: `installer -pkg Verbatim-mac-arm64.pkg -target /` (MDM pushes the same) | `.dmg` | remove `/Applications/Verbatim.app` (documented script) |
  | Linux | `.deb`: `apt-get install -y ./verbatim_<v>_amd64.deb` | AppImage (portable, per user) | `apt-get remove -y verbatim` |

  - The MSI keeps a fixed `upgradeCode`, so a newer MSI upgrades in place.
  - **Moving from earlier per-user installs**: existing clinical installs are per-user NSIS. The new per-machine
    NSIS installer finds the old per-user uninstaller (HKCU uninstall key) and runs it silently, which keeps the
    data. MSI deployments document "remove the per-user build first", and the smoke test checks that only one copy
    remains.
  - The NSIS installer is `perMachine: true` and `oneClick: false`. It has no models-folder page: the upstream
    `installer.nsh` page writes a per-user `models-dir.txt` from an elevated, all-users installer, which is wrong for
    a machine-wide install.
  - `deleteAppDataOnUninstall` stays `false`. User data lives in each user's profile, so no uninstaller touches it.
    IT has a documented removal script for the case where they decide to wipe data.

- **Rationale**:
  - Intune and SCCM line-of-business deployment expects MSI; Win32-app packaging accepts NSIS with `/S`.
  - Jamf, Intune for Mac and Munki deploy `.pkg` files.
  - Ubuntu fleets use `apt`.
  - electron-builder already builds every one of these targets, so no new tooling is needed.

- **Alternatives considered**:
  - MSIX: needs store-style signing and its sandbox breaks the native helpers.
  - Squirrel: per-user, with an updater built in, which breaks Principle I.
  - Snap or Flatpak: their sandboxes block PulseAudio and pipewire capture and the native helpers.
  - RPM: no Red Hat fleet is in scope, so it is deferred.

## 2. Signing: clinical release vs pilot

- **Decision**:
  - The build kind is set by `VERBATIM_BUILD=pilot|release`. The default is `pilot`.
  - It is stamped into the bundle as `BUILD_KIND` (an electron-vite `define`, like `__CLINICAL__`).
  - **Release**:
    - `clinical-dist.mjs` refuses to package unless the signing inputs are present:
      - Windows: `WIN_CSC_LINK`/`WIN_CSC_KEY_PASSWORD`, or Azure Trusted Signing variables.
      - macOS: `CSC_LINK`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`.
    - It then signs (including `.dll` and `.node`, as upstream does) and notarises on macOS.
    - It also checks the signatures after packaging: `signtool verify /pa` on Windows; `codesign --verify --deep`
      and `spctl -a` on macOS.
  - **Pilot**:
    - Unsigned (`CSC_IDENTITY_AUTO_DISCOVERY=false`).
    - Artefacts are named `Verbatim-Pilot-*`.
    - The MSI/NSIS product name is "Verbatim (Pilot)", and the window title says "Verbatim — Pilot – not for clinical
      use".
    - Settings shows a pilot banner.
  - Linux packages are not code-signed by distribution convention. CI publishes `SHA256SUMS` with every build, for
    both kinds.

- **Rationale**:
  - The clarification allows pilot builds until the health service's certificates exist.
  - Stamping the build kind at build time means it cannot be switched at run time.
  - A failed release build is safer than an unsigned release.

- **Alternatives considered**:
  - A runtime environment flag: easy to misuse.
  - A self-signed certificate: endpoint protection treats it like unsigned code, with more confusion.

## 3. Models: download only

- **Decision**:
  - No model is placed in any installer, and there is no machine-wide model pack (as clarified).
  - The models step reuses the existing setup download (`SetupState`, `downloader.ts`), which already provides:
    - Resume from `.part` files.
    - Restart after a stalled connection.
    - The pinned SHA-256 check and `.ok` marker.
    - A disk-space check with headroom (`DiskSpaceError`).
    - Downloading only inside the egress guard's download window, to `DOWNLOAD_HOSTS`.
  - Models live in each user's profile (`modelsFolder()`), as today.
  - The step adds three things to what the download already does:
    - It names the hosts to allow when a connection fails (see `docs/it-deployment.md`).
    - It names the required space up front.
    - It re-hashes the files on "Check setup again" rather than trusting the marker.

- **Rationale**: the download machinery is proven and already meets Principle I. Duplicating it would add risk.

- **Alternatives considered**:
  - A shared machine-wide models folder: rejected with the model pack. A per-machine folder writable by every user
    would also be a tampering surface.
  - A `modelsFolder` setting in the policy file, for small C: drives: deferred until a site needs it.

## 4. Keystore check

- **Decision**: the keystore step passes when all three hold:
  1. `keystoreStatus(safeStorage)` is `ok`.
  2. Protection was unlocked at launch, so the data keys exist and can be read back.
  3. A fresh random 32-byte probe survives `encryptString`/`decryptString`.

  The probe is never stored. A failure reports the selected backend (for example Linux `basic_text`) and the
  matching IT fix, such as "install and unlock GNOME Keyring or KWallet" or "Windows user profile is not loaded
  (DPAPI)".

- **Rationale**: the existing launch check already blocks recording. Setup only explains the failure earlier and
  says what IT can do about it.

- **Alternatives considered**: only checking `isEncryptionAvailable()`. That misses Linux's `basic_text` fallback,
  which `keystoreStatus` already rejects.

## 5. Display name for sign-off

- **Decision**:
  - The display name is stored as `setup.displayName` in the per-user settings file.
  - It is 2–100 characters, trimmed, with control characters, `⟦⟧` and `<>` stripped (the same rules as
    `cleanAddressee`).
  - `signOff` and `signLetter` use it, falling back to the OS login only if it is somehow missing (for example, a
    user from before this feature who has not re-run setup).
  - The field starts empty, because Electron cannot read a full name portably.
  - Letters keep the existing rule: a name with no space shows "[Clinician name]". Setup says so under the field.
  - Signatures already made keep the name they were signed with.

- **Rationale**:
  - Using the clinician's own name strengthens attribution (Principle III).
  - The name is not patient data, so the plain settings file is appropriate.
  - FR-013's "prefilled where available" is honoured as "not available".

- **Alternatives considered**:
  - Calling `id -F` or `net user`: spawns OS tools and the results vary by platform.
  - Putting the name in the encrypted database: it is needed before the database is unlocked on a keystore failure,
    to label the IT summary. In fact the summary leaves the name out, so this does not matter either way.

## 6. Test recording without breaking consent or retention

- **Decision**:
  - Microphone only, capped at 30 s.
  - The capture runs through the existing audio helper into a standalone `createPipeline` instance with an in-memory
    sink.
  - Before Start, the clinician ticks "Only I am in the room – this is not a consultation". Without it,
    `setup:test-start` refuses with `TEST_UNCONFIRMED`. The confirmation is audited as `setup.test_confirmed`
    (counts only).
  - It creates no meeting, writes no audio file, and adds nothing to the store. The only audit line is the
    confirmation.
  - The transcript is shown and then dropped when the step is left.
  - It is refused while a consultation is recording.
  - Silence is detected by the existing VAD. In that case the step reports "No speech heard" and offers the
    microphone menu.
  - The egress guard is already active, so a stray connection would be refused and logged; the e2e test also asserts
    that no connection was attempted.

- **Rationale**:
  - Constitution IV requires consent from everyone present before recording. The clinician's own confirmation that
    they are alone is that consent, and it is recorded in the app as an audit event. This rationale goes in the
    plan's Constitution Check.
  - The 30 s cap and the absence of a meeting keep the test from turning into an unconsented recording.

- **Alternatives considered**:
  - A real meeting deleted straight afterwards: it would touch the store, the audit log and retention.
  - Playing back the recorded audio: needs keeping audio, and adds nothing to the transcript check.

## 7. Setup state, resume and re-check

- **Decision**:
  - `SetupRecord` lives in settings and holds, per step: `status`, `checkedAt` and `reason`. It also records
    `appVersion`, `catalogVersion`, `completedAt` and `testSkipped`.
  - Resume opens the first step that is not `passed` (or `skipped`, for the test).
  - On every launch, the keystore, permission and model-marker checks run silently (< 1 s).
  - If the app or catalog version differs from the one recorded, the models step is marked `stale` and checked
    again.
  - "Check setup again" runs every check in full, including re-hashing the models, and keeps the name.

- **Rationale**: this meets FR-017/FR-018 without blocking the clinician after every upgrade.

- **Alternatives considered**: re-running the full setup after every upgrade. That irritates clinicians and adds no
  safety, because the launch checks already block recording.

## 8. The IT summary

- **Decision**:
  - The summary is plain text with these fields: app name and version, build kind, operating system and version,
    the step, a reason code, a one-line reason, and the suggested fix.
  - It contains no names (not even the display name), file paths under the user's profile, transcript, note,
    letter, policy consent text or audit content.
  - It is built by `itSummary()` in `shared/setup.ts`, so a unit test can assert the denylist.
  - It is copied to the clipboard only.

- **Rationale**: FR-019 requires the summary to be useful to IT and free of patient data.

- **Alternatives considered**: exporting a diagnostics archive. That risks including logs; it is out of scope.

## 9. CI installer smoke test

- **Decision**:
  - `installer-smoke.mjs` runs per OS on the packaged artefact:
    1. Silent install (`msiexec /qn`, `sudo installer -pkg`, `sudo apt-get install ./*.deb`).
    2. Launch the installed binary with `VERBATIM_SMOKE=1`. The app only waits for the window to be ready, prints
       `SMOKE ok <version> <buildKind> keystore=<ok|unavailable>` and exits 0. It never uses a fake keystore, never
       unlocks protection and never writes user data, so it is safe in every build. CI accepts either keystore
       value (runners may have no keyring) but requires `buildKind` to match the artefact.
    3. Silent uninstall, then assert the install folder is gone.
  - A release build also verifies its signatures in this step.
  - An upgrade check (`--upgrade-from <previous artefact>`) installs the previous build, seeds a user-data folder,
    installs the new build, and asserts one installed copy, unchanged data and the new version (SC-008).

- **Rationale**: SC-001 requires a real silent install on each platform.

- **Alternatives considered**: testing only the unpacked directory, as the workflow does today. That misses the
  install and uninstall logic.

## 10. Scope guard: CI babysitting

The installer workflow gains these jobs. Unrelated CI failures (offlineFlow and telehealth e2e on runners) stay out
of scope, as the user directed.

## 11. Deviations found while implementing

- **Test recording folder (§6)**: the audio helper always writes files, so the test records into a throwaway
  `<profile>/setup-test` folder. Only the microphone's samples are read, in memory; the folder is deleted when the test
  stops and swept at every launch. No consultation, transcript or audit content is created (only `setup.test_confirmed`).
- **"Check setup again" and the models (§7)**: the models step re-checks the verified markers written after each file's
  SHA-256 matched, not a re-hash of 5–12 GB. A changed catalog or app version still marks the step stale.
- **No keystore at all**: the app still stops at launch with the existing dialog (feature 002), before setup can show.
  The setup keystore step covers a keystore that is present but broken (round trip, basic text on Linux).
- **Pilot product name (§2)**: the product name stays "Verbatim" in pilot builds; the pilot shows in the artefact names
  (`-Pilot-`), the window title, the setup header and Settings. Renaming the product would change install folders and
  the uninstall entry between pilot and release, which breaks the upgrade check (SC-008).
- **Fix text hosts**: the shared fix text says "the model download hosts"; the main process fills in the allowlist
  (`DOWNLOAD_HOSTS`) when it builds the IT summary, so the renderer bundle never carries host names.
- **Smoke mode (§9)**: smoke prints its line once the app is ready (no window), in a temporary profile it deletes, and
  skips the Wayland relaunch and the single-instance lock so CI reads the line from the same process.
- **Linux launcher**: `build/linux-launcher.sh` started `verbatim-bin` by name, so an installed Verbatim (`verbatim-bin`)
  could not start. It now starts its own resolved path plus `-bin`. Found by running smoke on the packaged app.
- **Fake microphone**: in fake mode the setup's permission check reads the fake microphone on every platform (Linux and
  Windows otherwise report it as always on), so the e2e can deny it.
