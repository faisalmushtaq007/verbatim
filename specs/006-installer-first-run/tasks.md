# Tasks: Installer and First-Run Setup

**Input**: Design documents from `/specs/006-installer-first-run/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (setup-ipc, it-deployment, it-summary), quickstart.md

**Tests**: included. The spec's independent tests and success criteria (SC-001…SC-008) are verified by unit, e2e
and CI installer tests.

**Organization**: tasks are grouped by user story, so each story can be built and tested on its own. Paths are
relative to the repository root.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US4 from spec.md

---

## Phase 1: Setup

- [X] T001 Create `app/src/main/setup/`, `app/test/firstRun/` and `app/e2e/clinical/setup/`; add `test/firstRun` to the `test:clinical` script in `app/package.json`
- [X] T002 [P] Build kind constant: `VERBATIM_BUILD` (`pilot` default | `release`) → `__BUILD_KIND__` define in `app/electron.vite.config.ts` and vitest config; export `BUILD_KIND` and `isPilot` from `app/src/shared/edition.ts` (`'release'` only when the clinical edition is built with `VERBATIM_BUILD=release`), with test `app/test/edition.test.ts`

---

## Phase 2: Foundational (blocking all stories)

- [X] T003 [P] Pure setup state in `app/src/shared/setup.ts`, per data-model.md:
  - Types: `SETUP_STEPS` (keystore, permissions, models, name, policy, test), `StepResult`, `SetupRecord`, `ReasonCode`.
  - Functions: `nextStep(record)`, `canFinish(record)`, `markStale(record, { appVersion, catalogVersion })`
    (models only), `cleanDisplayName(s)` (2–100 chars; strip control characters, `⟦⟧<>`; collapse whitespace).
- [X] T004 [P] Unit test `app/test/firstRun/state.test.ts`:
  - Step order and resume at the first step not passed.
  - `skipped` is allowed only for `test`.
  - `canFinish` requires keystore, permissions (microphone), models, name and policy.
  - A version change marks only `models` stale.
  - Name cleaning keeps "Dr Jane Citizen" and rejects 1-character and 101-character names.
- [X] T005 Settings schema: add an optional `setup: SetupRecord` to the settings type in `app/src/shared/types.ts`
  and read/write helpers (`readSetup`, `writeSetup`) in `app/src/main/setup/record.ts`, using
  `updateSettings`/`readSettings` from `app/src/main/preferences.ts`. Unknown or malformed data falls back to an
  empty record.
- [X] T006 [P] Audit actions `setup.completed`, `setup.step_failed` and `firstRun.test_confirmed` in `app/src/main/protection/audit.ts`
  (`AUDIT_ACTIONS`), with the test `app/test/protection/audit.test.ts` updated.
- [X] T007 Setup API types (`SetupApi` from contracts/setup-ipc.md) in `app/src/shared/types.ts`, and the preload
  bridge `window.verbatim.firstRun` (`setup` already names the model-download API) in `app/src/preload/index.ts`, exposed only when `IS_CLINICAL`.

**Checkpoint**: setup state, persistence and audit are ready, and the stories can proceed.

---

## Phase 3: User Story 2 - A clinician's first run gets them ready to record, safely (P1) 🎯 MVP

**Goal**: first launch shows a gated setup with the keystore, permissions, models and name steps. It resumes after a
quit, and the name becomes the signer.

**Independent Test**: on a fresh profile, complete setup end to end. Then force each failure (no keystore,
microphone denied, models offline, bad checksum) and confirm setup stops at that step with a fix and cannot finish.

- [X] T008 [P] [US2] Unit test `app/test/firstRun/checks.test.ts`, using a fake `SafeStorageLike`, fake permissions and
  fake downloader deps:
  - Keystore:
    - `basic_text` gives `KEYSTORE_BASIC_TEXT`.
    - `isEncryptionAvailable=false` gives `KEYSTORE_UNAVAILABLE`.
    - A failed decrypt round-trip gives `KEYSTORE_ROUNDTRIP`.
    - Pass, with the probe never written to disk.
  - Permissions:
    - Microphone denied gives `MIC_DENIED`.
    - `restricted` gives `MIC_BLOCKED_BY_ORG`.
    - Call audio denied passes with `telehealth: false`.
  - Models:
    - All verified: pass.
    - Missing: starts the download.
    - `DiskSpaceError` gives `DISK_SPACE`.
    - `ChecksumError` gives `CHECKSUM`.
    - Connection refused or DNS failure gives `HOSTS_BLOCKED`.
    - Certificate error gives `TLS_FAILED`.
    - Stall retries exhausted gives `DOWNLOAD_STALLED`.
    - The better notes model missing while the speech model and first notes model are verified: pass.
    - An interrupted download resumes from its partial file (SC-004; extends the existing
      `app/test/downloader.test.ts` resume case at the setup level).
- [X] T009 [US2] Implement the step checks in `app/src/main/setup/checks.ts` (research §3–4):
  - `checkKeystore(ss, platform, unlocked)`: `keystoreStatus`, the protection-unlocked flag, and an in-memory
    round-trip of a random probe.
  - `checkPermissions(permissions)`: microphone required; call audio recorded as `telehealth`.
  - `checkModels(setupDeps, { full })`: passes once the speech model and the first notes model are verified (the
    better notes model is never required, FR-011); verified markers via `isVerified`; `full` re-hashes the files;
    missing models start or resume the existing setup download; the progress shown covers only the two required
    models; errors map to `ReasonCode`.
- [X] T010 [US2] Setup IPC in `app/src/main/setup/index.ts` (`hookSetup(deps)`):
  - Channels: `first-run:state`, `first-run:check`, `first-run:set-name`, `first-run:finish`, and the event `first-run:changed`.
  - Download progress comes from the existing `SetupState`.
  - On launch, run the quick keystore, permission and model-marker checks and apply `markStale` when the app or
    catalog version changed.
  - Audit `setup.step_failed` (id = step) on each new failure, and `setup.completed` when finished.
  - Wire from the clinical branch of `app/src/main/index.ts`.
- [X] T011 [US2] Signer name: in `app/src/main/index.ts`, the sign-off user (`signOff`, letters `user:`) becomes
  `readSetup().displayName ?? osUser()`. Audit `user` stays the OS login. Add the test
  `app/test/firstRun/signer.test.ts`: the display name is used when set, and the OS login otherwise.
- [X] T012 [US2] Gate upstream onboarding: in `app/src/main/preferences.ts`, when `IS_CLINICAL`, `onboarding:plan`
  returns no steps (calendar, imports and accounts never show, FR-022). Recording start is refused until
  `completedAt` is set (`setStartGuard` in `app/src/main/meeting.ts` usage from index.ts), with a reason that points
  to setup.
- [X] T013 [US2] Setup screen `app/src/renderer/src/screens/ClinicalSetup.tsx`:
  - A step list with the result of each step.
  - Steps 1–4:
    - Keystore: result and fix text.
    - Permissions: "Allow" uses the existing `usePermissionFlow`; "Check again"; a telehealth note.
    - Models: progress, size and ETA from `SetupState`; the needed space; the hosts on failure.
    - Name: field with a hint that a full name is used in letters, saved via `firstRun.setName`.
  - Resumes at `next`.
  - "Continue" stays disabled until the current step passes.
  - Clinical strings in English only (no `t()`).
  - Styles go in `app/src/renderer/src/clinical.css`.
- [X] T014 [US2] App gate in `app/src/renderer/src/App.tsx`: when `IS_CLINICAL` and `firstRun.state().next !== null`,
  render `ClinicalSetup` (with the title bar) instead of `Onboarding` and Home.
- [X] T015 [US2] Fake mode for e2e in `app/src/main/setup/index.ts` (fake only):
  - `VERBATIM_FAKE_SETUP_MODELS=ok|offline|checksum|disk` drives the fake download outcome.
  - The existing `VERBATIM_FAKE_KEYSTORE=none` and fake permission controls drive the keystore and permission steps.
- [X] T016 [US2] Update `app/e2e/clinical/harness.ts` so existing clinical e2e tests start with setup complete
  (`VERBATIM_FAKE_SETUP=done` writes a completed record), keeping every 001–004 spec green.
- [X] T017 [P] [US2] E2E `app/e2e/clinical/setup/firstRun.spec.ts`:
  - The steps run in order, setup finishes, and Home is shown.
  - After signing a note off, the signer is "Dr Jane Citizen".
  - Quitting at the name step and relaunching resumes at the name step, with earlier steps ticked.
- [X] T018 [P] [US2] E2E `app/e2e/clinical/setup/failures.spec.ts`: no keystore, microphone denied, models offline
  (fix names `huggingface.co`) and checksum. Each one stops at the right step, and Finish is unavailable (SC-006).

**Checkpoint**: US2 works on its own in a dev build. The MVP is usable.

---

## Phase 4: User Story 1 - IT deploys Verbatim without touching each computer (P1)

**Goal**: silent, per-machine, signed-or-pilot installers for all three platforms, with no models and no updater,
and in-place upgrade.

**Independent Test**: in CI, on each OS: silent install → launch smoke → silent uninstall. A pilot build shows its
label; a release build without signing inputs fails.

- [X] T019 [P] [US1] Builder config test `app/test/firstRun/builderConfig.test.ts`: parse
  `app/electron-builder.clinical.yml` and assert:
  - Targets: Windows `msi` and `nsis` (x64, `perMachine: true`); macOS `pkg` and `dmg`; Linux `deb` and `AppImage`.
  - `publish: null`.
  - A fixed `msi.upgradeCode`.
  - `nsis.deleteAppDataOnUninstall: false`.
  - The NSIS include is `build-clinical/installer-clinical.nsh` (no models page).
  - No `electron-updater` in the files.
- [X] T020 [US1] Update `app/electron-builder.clinical.yml`:
  - Windows targets `msi` and `nsis`; `msi: { perMachine: true, upgradeCode: <fixed GUID>, oneClick: false }`.
  - `nsis: { perMachine: true, oneClick: false, allowElevation: true, include: build-clinical/installer-clinical.nsh, deleteAppDataOnUninstall: false }`.
  - macOS targets `pkg` (install location `/Applications`) and `dmg`.
  - Linux targets `deb` and `AppImage`; deb `maintainer`, `category: Office`, `depends` on libsecret and pulse.
  - Artifact names per contracts/it-deployment.md.
- [X] T021 [P] [US1] Create `app/build-clinical/installer-clinical.nsh`: the per-machine NSIS include, without
  upstream's models-folder page, keeping the "old uninstaller failed" carry-on from `app/build/installer.nsh`.
- [X] T022 [US1] Create `app/scripts/clinical-dist.mjs`:
  - Reads `VERBATIM_BUILD`.
  - Builds the clinical bundle with `__BUILD_KIND__`.
  - **Pilot**: sets `CSC_IDENTITY_AUTO_DISCOVERY=false`, a `-Pilot` artifact infix and the product name
    "Verbatim (Pilot)" via `-c` overrides.
  - **Release**: refuses (exit 1, naming the missing variables) unless the platform's signing inputs exist
    (research §2), then packages and verifies the signatures (`signtool verify /pa`, or `codesign --verify --deep` and
    `spctl -a`).
  - Writes `SHA256SUMS` in `dist-clinical/`.
  - Add the `dist:clinical` script in `app/package.json`.
- [X] T023 [P] [US1] Unit test `app/test/firstRun/clinicalDist.test.ts`: release with no signing inputs exits with the
  list of missing variables; pilot sets the overrides; the `SHA256SUMS` format matches `sha256sum -c`.
- [X] T024 [US1] Pilot label in the app:
  - Window title suffix " — Pilot – not for clinical use" in `app/src/main/index.ts` (and `document.title` in
    `app/src/renderer/src/main.tsx`).
  - Pilot banner in Settings → About in `app/src/renderer/src/screens/Settings.tsx`.
  - Test in `app/test/edition.test.ts`.
- [X] T025 [US1] Smoke mode: `VERBATIM_SMOKE=1` in `app/src/main/index.ts`, honoured in every build. It only waits
  for the window to be ready, prints `SMOKE ok <version> <buildKind> keystore=<ok|unavailable>` and quits with code 0.
  It never uses a fake keystore, never unlocks protection and never writes user data (research §9).
- [X] T026 [US1] Create `app/scripts/installer-smoke.mjs --artefact <file>`, per OS:
  1. Silent install: `msiexec /i … /qn`, `sudo installer -pkg … -target /`, or `sudo apt-get install -y ./…deb`.
  2. Run the installed binary with `VERBATIM_SMOKE=1` and expect `SMOKE ok` with a `buildKind` that matches the
     artefact (either keystore value is accepted).
  3. Silent uninstall; assert the install folder is gone and a seeded user-data folder is still there (FR-004).
- [X] T026a [US1] Upgrade check in `app/scripts/installer-smoke.mjs --upgrade-from <previous artefact>`:
  - Install the previous build and seed a user-data folder.
  - Install the new build.
  - Assert only one copy is installed, the data folder is unchanged, and `SMOKE ok` reports the new version (SC-008).
  - The per-machine NSIS installer runs the old per-user uninstaller silently first (research §1); add that logic to
    `app/build-clinical/installer-clinical.nsh`.
- [X] T027 [US1] CI `.github/workflows/clinical-installers.yml`:
  - Build with `node scripts/clinical-dist.mjs`. Use `VERBATIM_BUILD=release` when the signing secrets exist, and
    pilot otherwise.
  - Upload all six artefacts plus `SHA256SUMS`.
  - Run `installer-smoke.mjs` per OS, plus `--upgrade-from` with the previous release's artefact when one exists.
  - Keep `check-clinical-bundle.mjs --dist` and the helper checks.
  - The draft release notes link `docs/it-deployment.md`.
- [X] T028 [P] [US1] Create `docs/it-deployment.md` from `specs/006-installer-first-run/contracts/it-deployment.md`
  (artefacts, silent commands, hosts to allow, policy paths, OS prerequisites, data-wipe warning); link it from
  `README.md` "For IT".

**Checkpoint**: US1 is verified in CI on all three OSes (SC-001; SC-008 by the upgrade check).

---

## Phase 5: User Story 3 - Department policy and a test recording (P2)

**Goal**: the policy step shows the values in effect and where each comes from. The optional test recording
transcribes locally and leaves nothing behind.

**Independent Test**: with a policy that sets retention and consent wording, the step marks those as "Department".
After a test recording, the profile has no new audio, meeting or transcript, and no connection was attempted.

- [X] T029 [P] [US3] Unit test `app/test/firstRun/policyView.test.ts`:
  - No file: all values come from the default.
  - A valid file with retention and consent: those are "department" and the rest "default".
  - An invalid file: `valid: false` with problems, and every value from the default.
  - The path is the platform path.
- [X] T030 [US3] `policyView(policy, platform)` in `app/src/main/setup/checks.ts`:
  - Builds `PolicyView` (data-model.md) from `loadPolicy` output.
  - Covers retention, consent wording, the note template (name and version) and the letter layouts (names and
    versions).
  - The policy step passes even with an invalid file, which surfaces `POLICY_INVALID` as a warning.
  - Add the `first-run:policy` IPC.
- [X] T031 [P] [US3] Unit test `app/test/firstRun/testRecording.test.ts`, with a fake audio source and fake pipeline:
  - Stops by itself at 30 s.
  - Refuses with `TEST_BUSY` while a meeting is active.
  - Refuses with `TEST_UNCONFIRMED` unless `confirmedAlone: true`, and audits `firstRun.test_confirmed` only when it
    starts.
  - Writes no file (temp dir unchanged).
  - `heard=false` on silence.
  - `discard` clears the transcript.
- [X] T032 [US3] Implement `app/src/main/setup/testRecording.ts` (research §6):
  - Microphone-only capture through the existing audio helper into a standalone `createPipeline` with an in-memory
    sink, capped at 30 s.
  - `first-run:test-start` takes `{ confirmedAlone: true }`, refuses otherwise with `TEST_UNCONFIRMED`, and audits
    `firstRun.test_confirmed`.
  - No meeting, no store writes, no other audit.
  - Channels: `first-run:test-start`, `first-run:test-stop`, `first-run:test-skip`, `first-run:test-discard`.
  - Fake mode returns a fixed transcript.
- [X] T033 [US3] UI steps 5–6 in `app/src/renderer/src/screens/ClinicalSetup.tsx`:
  - Policy: a table with Department/Default badges, the file path and validity, and the problems listed when the
    file is invalid.
  - Test recording: a checkbox "Only I am in the room – this is not a consultation" above Start (Start is disabled
    until it is ticked), then Start / Stop with a level meter (reuse `LevelBars`), the transcript, "No speech heard" with the
    microphone menu, Skip.
  - Finish calls `firstRun.finish()`.
- [X] T034 [P] [US3] E2E `app/e2e/clinical/setup/policyAndTest.spec.ts`:
  - The policy fixture shows the Department badges.
  - Start is disabled until the "Only I am in the room" box is ticked.
  - The test recording shows the fake transcript.
  - Afterwards there is no meeting in the list, no new files in the profile's recordings folder, and the egress
    guard's contacted-hosts list is empty during the test (SC-007, FR-015).
  - Skip finishes setup, and `testSkipped` is set.

**Checkpoint**: US3 works on top of US2.

---

## Phase 6: User Story 4 - Check setup again and the IT summary (P3)

**Goal**: Settings can re-run every check, and any failure gives a copyable, patient-free summary.

**Independent Test**: after setup, deny the microphone and choose "Check setup again". Only the permissions step
fails, and the copied summary has no names, paths or clinical text.

- [X] T035 [P] [US4] Unit test `app/test/firstRun/itSummary.test.ts`:
  - Every IT-facing `ReasonCode` has a fix text; the clinician-fixed codes (`NAME_INVALID`, `NO_SPEECH`,
    `TEST_BUSY`, `TEST_UNCONFIRMED`, `CALL_AUDIO_DENIED`) give no summary (contracts/it-summary.md).
  - The summary has the required fields and at most 12 lines.
  - Denylist: with the display name, OS login, a profile path and a consent text present in the context, none of
    them appear in the output.
  - A pilot build shows the pilot label.
- [X] T036 [US4] `itSummary(step, ctx)` and `FIX_TEXT` in `app/src/shared/setup.ts`, plus the `first-run:it-summary` IPC
  in `app/src/main/setup/index.ts` (OS name, version and architecture from `os`, never `homedir`).
- [X] T037 [US4] `first-run:recheck-all` in `app/src/main/setup/index.ts`: runs every check in full, including
  re-hashing the models, and keeps `displayName` and `completedAt`. If a required step now fails, recording is
  blocked until it passes again.
- [X] T038 [US4] Settings entry `app/src/renderer/src/components/SetupCheck.tsx`:
  - "Check setup again" with the per-step results.
  - "Copy for IT" on a failed step (clipboard).
  - "Run test recording" while `testSkipped`.
  - "Change name".
  - Mounted in `app/src/renderer/src/screens/Settings.tsx` (clinical only), with a `data-settings-item` for search.
  - "Copy for IT" also appears on failed steps in `ClinicalSetup.tsx`.
- [X] T039 [P] [US4] E2E `app/e2e/clinical/setup/recheck.spec.ts`: after setup, switch the fake microphone to denied
  and re-check; only the permissions step fails; the copied summary contains `MIC_DENIED` and not the display name;
  the name is kept.

**Checkpoint**: all four stories work independently.

---

## Phase 7: Polish & Cross-Cutting

- [X] T040 [P] Accessibility pass on `ClinicalSetup.tsx` and `SetupCheck.tsx`:
  - Focus order and Enter/Escape.
  - `aria-live` for step results and progress.
  - Contrast in both colour schemes (Verbatim teal).
  - An e2e keyboard-only run in `app/e2e/clinical/setup/firstRun.spec.ts`.
- [X] T041 [P] Australian English and plain-language copy review of every setup and fix string (`app/src/shared/setup.ts`, `ClinicalSetup.tsx`, `SetupCheck.tsx`)
- [X] T042 Run the full checks:
  - `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:clinical`.
  - Clinical build plus `node scripts/check-clinical-bundle.mjs`.
  - The clinical e2e suite (the offlineFlow and telehealth tests still fail locally only).
  - Record the results in the PR.
- [X] T043 Update `README.md` (install and first run, For IT → `docs/it-deployment.md`) and mark the feature done in
  `specs/006-installer-first-run/checklists/requirements.md` notes

---

## Dependencies & Execution Order

- **Setup (T001–T002)** → **Foundational (T003–T007)**: both block every story.
- **US2 (Phase 3)**: needs Foundational. It is the MVP, because the app cannot be used safely without it.
- **US1 (Phase 4)**: needs only T002, for the build kind. It can run in parallel with US2. Its smoke mode (T025)
  checks only that the window is ready, not setup.
- **US3 (Phase 5)**: needs US2's screen (T013) and IPC (T010).
- **US4 (Phase 6)**: needs US2's checks (T009, T010). The summary (T035–T036) can start right after Foundational.
- **Polish**: last.

Within each story, tests marked [P] are written first and fail before the implementation.

## Parallel Examples

- **Foundational**: T003, T004 and T006 together; then T005 and T007.
- **US2**: T008 alongside T013 (UI with mocked API); T017 and T018 together once T010–T016 are done.
- **US1**: T019, T021, T023 and T028 together; then T020 → T022 → T024–T027.
- **US3**: T029 and T031 together; T030 and T032 in parallel (different concerns in `checks.ts` and
  `testRecording.ts`).
- **US4**: T035 can start right after Foundational.

## Implementation Strategy

1. **MVP**: Phases 1–3 (US2). A dev build has a safe, gated first run, and the signer is the clinician's name.
2. **Add US1**: pilot installers on all three OSes with the CI install smoke test. A department pilot can start.
3. **Add US3**: policy transparency and the test recording.
4. **Add US4**: re-check and the IT summary.
5. **Polish**, then open the PR. Clinical (signed) releases wait until the health service's certificates exist;
   until then CI produces pilot builds.
