# Implementation Plan: Installer and First-Run Setup

**Branch**: `006-installer-first-run` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/006-installer-first-run/spec.md`

## Summary

Verbatim gets installers IT can deploy silently on all three platforms, and a clinical first-run setup that
proves the computer is ready before the first consultation.

- **Installers**:
  - Windows: a per-machine MSI for managed deployment, plus a per-machine NSIS `.exe`.
  - macOS: a `.pkg` and a `.dmg`.
  - Linux: a `.deb` and an AppImage.
  - None of them contains a model, and none has an update feed.
  - Builds come in two kinds:
    - **Clinical release**: must be signed (and notarised on macOS). The build fails without a certificate.
    - **Pilot**: unsigned. It carries the label "Pilot – not for clinical use" in the installer, the window
      title and Settings.
- **First-run setup** replaces upstream's permission-only onboarding in the clinical edition. It has six steps:
  1. Keystore round-trip.
  2. Microphone and call-audio permission.
  3. Models: present and verified, or downloaded from the allowlist.
  4. The clinician's display name, which becomes the signer for sign-off.
  5. The department policy in effect, with the source of each value.
  6. An optional ≤ 30 s test recording, transcribed in memory and discarded.
- **Resuming and re-checking**: progress is kept per user and resumes after a quit. "Check setup again" in
  Settings re-runs every check. A failed step offers a patient-free summary that can be copied for IT.

## Technical Context

**Language/Version**: TypeScript 5.9, Electron 44.9 (Node 24); NSIS/WiX via electron-builder; Bash/PowerShell in CI
**Primary Dependencies**: existing pieces, no new runtime dependencies.
- `downloader.ts`: resume, checksum, disk check.
- `catalog.ts` and `shared/downloadHosts.ts`.
- `permissions.ts`.
- `protection/keys.ts` (`keystoreStatus`, `loadOrCreateKey`).
- `protection/policy.ts` (`loadPolicy`).
- `asr/pipeline.ts` (`createPipeline`).
- `preferences.ts` (settings file, onboarding IPC).
- electron-builder targets `msi`, `nsis`, `pkg`, `dmg`, `deb` and `AppImage`.

**Storage**:
- New `setup` object in the per-user settings file: step results, versions and the display name. Neither is
  patient data.
- Nothing is written to the encrypted database except the audit lines.

**Testing**:
- Vitest:
  - Setup state machine.
  - Each step's check with fakes.
  - The IT summary contains no patient data.
  - Builder config: targets, per-machine install, no `publish`, pilot label.
- Playwright clinical e2e: full first run in fake mode, resume after relaunch, failure paths
  (`VERBATIM_FAKE_KEYSTORE=none`, mic denied, model missing offline, invalid policy), Settings "Check setup again".
- CI installer jobs: silent install, launch smoke test, silent uninstall, and a check of the pilot label or signature.

**Target Platform**: Windows 10/11 x64, macOS 14+ arm64 (x64 where upstream builds it), Ubuntu 22.04/24.04 x64.
Clinical edition only.

**Project Type**: Desktop app (Electron), existing `app/` layout.

**Performance Goals**:
- Setup checks after the download: < 5 s in total.
- Test-recording transcript: < 15 s after stop on the reference laptop.
- Setup complete in < 5 min once the models are present (SC-002).

**Constraints**:
- Principle I: setup connects only to the catalog hosts.
- No update service or scheduled task.
- `deleteAppDataOnUninstall: false`.
- Clinical bundle check passes on every release.
- Upstream edition unchanged.
- Australian English, English-only strings, following the existing i18n rule for clinical strings.

**Scale/Scope**: one setup flow of 6 steps; 6 installer artefacts; 3 CI install jobs.

## Constitution Check

- [x] **I. Local only**:
  - Setup's only network use is the existing catalog download (allowlisted hosts, pinned SHA-256).
  - The test recording runs entirely locally.
  - No update feed (`publish: null`, no updater package, no scheduled task).
  - The IT summary is copied by hand, never sent.
- [x] **II. Documentation only**: not affected. Setup writes no clinical content.
- [x] **III. Review & traceability**: sign-off now uses the clinician's own display name instead of the OS login.
  This strengthens attribution.
- [x] **IV. Consent before capture**:
  - The test recording starts only after the clinician confirms "Only I am in the room – this is not a
    consultation", recorded as the audit event `setup.test_confirmed`. That is the consent of everyone present.
  - It is capped at 30 s, held in memory and never stored.
  - It cannot be started while a consultation is recording.
  - Real consultations still require consent.
- [x] **V. At rest / audited / time-limited**:
  - Keystore failure still blocks recording; setup only surfaces it earlier.
  - Audit `setup.completed` and `setup.step_failed`, counts and step id only.
  - The test audio and transcript are never written to disk.
- [x] **VI. Evaluation-gated models**: no model, prompt or quantisation change.
- [x] **VII. Cross-platform fork**:
  - All three platforms are built and tested in CI.
  - Upstream onboarding is untouched; the clinical setup is a separate screen selected by `IS_CLINICAL`.

**Post-design re-check**: all gates pass (see research §6 for the test-recording consent reasoning).

## Project Structure

### Documentation (this feature)

```text
specs/006-installer-first-run/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── setup-ipc.md          # renderer ↔ main setup API
│   ├── it-deployment.md      # silent install/uninstall commands, hosts to allow, policy location
│   └── it-summary.md         # the copyable failure summary format
├── checklists/requirements.md
└── tasks.md                  # /speckit-tasks
```

### Source Code

```text
app/
├── electron-builder.clinical.yml        # + msi/nsis per-machine, pkg, deb targets; pilot vs release signing
├── build-clinical/installer-clinical.nsh # NEW: per-machine NSIS without the models-folder page
├── scripts/
│   ├── clinical-dist.mjs                # NEW: builds pilot or release (VERBATIM_BUILD=pilot|release), fails a
│   │                                    #      release with no certificate, stamps the pilot flag into the bundle
│   └── installer-smoke.mjs              # NEW: CI silent install → launch → uninstall per platform
├── src/shared/edition.ts                # + BUILD_KIND ('pilot' | 'release'), pilot label
├── src/shared/setup.ts                  # NEW: step ids, SetupRecord types, nextStep(), needsRecheck(), itSummary()
├── src/main/setup/
│   ├── index.ts                         # NEW: IPC setup:*, runs checks, persists, audits
│   ├── checks.ts                        # NEW: keystore round-trip, permissions, models, policy view
│   └── testRecording.ts                 # NEW: ≤30 s mic capture → standalone ASR pipeline → in-memory transcript
├── src/main/index.ts                    # signer = setup display name (fallback OS login); pilot title suffix
├── src/main/preferences.ts              # clinical: firstRunPlan replaced by setup gate
├── src/main/protection/audit.ts         # + setup.completed, setup.step_failed
├── src/preload/index.ts, src/shared/types.ts     # setup API
├── src/renderer/src/screens/ClinicalSetup.tsx    # NEW: the six-step setup UI
├── src/renderer/src/components/SetupCheck.tsx    # NEW: Settings "Check setup again" + IT summary copy
├── src/renderer/src/App.tsx                      # IS_CLINICAL → ClinicalSetup until setup complete
└── test/firstRun/*.test.ts, e2e/clinical/setup/*.spec.ts
.github/workflows/clinical-installers.yml         # + msi/pkg/deb, signing when secrets exist, installer smoke
docs/it-deployment.md                             # NEW: from contracts/it-deployment.md
```

**Structure Decision**:
- Setup logic lives in `main/setup/` (checks) and `shared/setup.ts` (pure state, so it is unit-testable).
- The UI is a new clinical screen; upstream's `Onboarding.tsx` is left alone (Principle VII).
- Model download reuses the existing `SetupState` and downloader; the setup screen only presents it.

## Implementation Phases (for /speckit-tasks)

1. **Setup core** (US2):
   - `shared/setup.ts` state and resume logic.
   - `main/setup/checks.ts` keystore, permission and model checks.
   - IPC, persistence and audit.
   - Unit tests.
2. **Setup UI** (US2): `ClinicalSetup.tsx` steps 1–4, App gate, the display name used as signer, e2e for the happy
   path, resume and each failure.
3. **Policy view + test recording** (US3): policy step with source and validity; `testRecording.ts`; e2e confirming
   the test leaves no data and makes no connection.
4. **Re-check + IT summary** (US4): Settings entry, `itSummary()`, copy, a no-patient-data test.
5. **Installers** (US1):
   - Builder targets, per-machine install, pilot/release split, pilot label.
   - `clinical-dist.mjs`.
   - `installer-smoke.mjs`.
   - CI matrix.
   - `docs/it-deployment.md`.
6. **Polish**: accessibility pass (keyboard, screen reader, both colour schemes), Australian English copy review,
   README "For IT" link.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Separate clinical setup screen instead of extending upstream `Onboarding.tsx` | Six clinical steps, including keystore, name, policy and test recording, with hard gates that upstream lacks | Branching inside upstream onboarding would scatter `IS_CLINICAL` through a shared file and make upstream merges harder (Principle VII) |
| Two Windows installer formats (MSI + NSIS) | MSI is what Intune/SCCM line-of-business deployment expects; NSIS `/S` covers sites that use Win32 app packaging | MSI only would lose the familiar double-click installer for small sites; NSIS only would need an MSI wrapper at every site |
