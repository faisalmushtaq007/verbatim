# Feature Specification: Installer and First-Run Setup

**Feature Branch**: `006-installer-first-run`
**Created**: 2026-12-02
**Status**: Draft
**Input**: User description: "Installer and first-run setup for Verbatim (clinical edition): signed installers per platform (Windows MSI/NSIS for managed deployment, macOS dmg/pkg, Linux AppImage/deb) that IT can deploy silently, with the approved speech and language models either bundled or fetched once from the allowlist; no auto-update (updates only by IT redeploying). First run: a short setup that checks the keystore works, checks microphone (and system audio for telehealth) permission, confirms the models are present and verified (checksums) or downloads them from the allowlist with progress and resume, records the clinician's display name for sign-off and letters, shows the department policy in effect (retention, consent wording, template, letter layouts) and where it comes from, and ends with a short test recording that never leaves the computer. Setup is resumable and can be re-run from Settings; failures explain what IT needs to fix. Australian English; Constitution Principles I (offline) and the 002 protection rules apply."

## Clarifications

### Session 2026-12-02

- Q: Which platforms must the first release cover? → A: All three — Windows, macOS and Linux installers are all release-gated.
- Q: What should release builds do until the health service's signing certificates exist? → A: Unsigned pilot builds are allowed, labelled "Pilot – not for clinical use" in the installer and the app; clinical releases must be signed.
- Q: How do the approved models reach the computer? → A: Download only — installers contain no models and there is no IT model pack; first run downloads them once from the catalog's approved hosts, which IT must allow.
- Q: Can the clinician skip the test recording? → A: Yes; the skip is remembered and Settings offers the test later.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - IT deploys Verbatim to a department without touching each computer (Priority: P1)

Hospital IT packages Verbatim with their software-deployment tool and pushes it to the department's
computers silently, for every user of the computer. The installer is signed by the health service, so
the operating system and endpoint protection accept it without warnings. IT can also place the
department's policy file and allow the approved model hosts through the network, so clinicians never
need administrator rights to start working.

**Why this priority**: without a deployable, trusted installer, the product cannot reach a clinician at
all; every other story depends on it.

**Independent Test**: on a clean computer of each supported platform, run the silent install command
as IT would, with no user interaction; Verbatim appears for every user, launches, and reports the
installer's signature as valid. Removing it with the silent uninstall command leaves no app files
behind and does not touch consultation data unless IT asks for that.

**Acceptance Scenarios**:

1. **Given** a clean Windows computer, **When** IT runs the managed installer silently, **Then** Verbatim
   is installed for all users with no prompts, and the operating system shows the health service as the
   verified publisher.
2. **Given** a clean macOS computer, **When** IT deploys the signed, notarised package through their
   management tool, **Then** Verbatim is installed in Applications with no prompts and opens without a
   Gatekeeper warning.
3. **Given** a clean Linux computer, **When** IT installs the package with the system package manager,
   **Then** Verbatim is installed for all users and appears in the application menu.
4. **Given** the network allows only the approved model hosts, **When** a clinician opens Verbatim for
   the first time, **Then** the models are downloaded from those hosts and verified, and no other
   connection is made.
5. **Given** a pilot build made without the health service's certificates, **When** it is installed or
   opened, **Then** the installer and the app both show "Pilot – not for clinical use".
6. **Given** an older Verbatim is installed, **When** IT deploys a newer version, **Then** it replaces
   the old version in place and every clinician's consultations, keys and settings survive.
7. **Given** any installed Verbatim, **When** it runs, **Then** it never checks for, downloads or offers
   an update.

---

### User Story 2 - A clinician's first run gets them ready to record, safely (Priority: P1)

The first time a clinician opens Verbatim, a short setup walks them through what must be true before a
consultation can be recorded: the computer's keystore works (so consultations can be encrypted), the
microphone and, for telehealth, the call audio can be heard, the approved models are present and
verified (or are downloaded once, with progress), and their name is recorded for sign-off and letters.
Each step says plainly whether it passed. The clinician can stop part-way and carry on later from the
same step.

**Why this priority**: a clinician who starts recording with no keystore, no microphone or no verified
model would lose the consultation; setup is where those failures must surface, not mid-consultation.

**Independent Test**: on a freshly installed computer, open Verbatim as a new user and complete setup
end to end; then repeat on a computer where one check is made to fail (no keystore, microphone denied,
model missing with no network) and confirm setup stops at that step with an explanation and cannot be
finished until it is fixed.

**Acceptance Scenarios**:

1. **Given** a new user on a working computer, **When** they open Verbatim, **Then** setup shows the
   steps in order — keystore, recording permissions, models, your name, department policy, test
   recording — with each step's result.
2. **Given** the keystore check fails, **When** setup reaches that step, **Then** it stops, says
   consultations cannot be protected on this computer, shows what IT needs to fix, and recording stays
   unavailable.
3. **Given** the models are missing and the computer can reach the approved hosts, **When** setup reaches
   the models step, **Then** it downloads only the approved models, shows progress and size, verifies
   each against its pinned checksum, and continues once all pass.
4. **Given** a model download is interrupted (network drops, app closed), **When** the clinician opens
   Verbatim again, **Then** setup resumes from the models step and the download continues from where it
   stopped.
5. **Given** a downloaded model fails verification, **When** setup checks it, **Then** the
   file is not used, the clinician is told it failed verification, and the step does not pass.
6. **Given** the microphone permission is denied, **When** setup reaches the recording step, **Then** it
   explains how to turn it on (or that IT has blocked it) and offers to check again.
7. **Given** the clinician enters their name, **When** they later sign off a note or letter, **Then** that
   name is used as the signer.
8. **Given** the clinician quits part-way, **When** they open Verbatim again, **Then** setup resumes at
   the first step not yet passed, keeping the steps already passed.

---

### User Story 3 - The clinician sees the department's rules and proves recording works (Priority: P2)

Before the first real consultation, the clinician sees the department policy that applies to them —
how long recordings and consultations are kept, the consent wording they will read out, the note
template and the letter layouts — and whether each comes from the department's policy file or from
Verbatim's defaults. Setup ends with a short test recording that is transcribed on the computer, shown
back to them, and then deleted, so they know recording works before a patient is in the room.

**Why this priority**: valuable for trust and catching misconfiguration early, but the app is usable
without it once Stories 1 and 2 pass.

**Independent Test**: with a policy file that sets a shorter retention and custom consent wording, run
setup; the policy step shows those values marked as set by the department and the remaining values
marked as defaults. Run the test recording with network monitoring on; the transcript appears, nothing
leaves the computer, and no recording or transcript of the test remains afterwards.

**Acceptance Scenarios**:

1. **Given** a department policy file is present, **When** the policy step is shown, **Then** each
   setting shows its value and whether it comes from the department or from the default.
2. **Given** the policy file is present but invalid, **When** the policy step is shown, **Then** it says
   the file could not be used, which settings fell back to defaults, and what IT needs to fix.
3. **Given** the clinician starts the test recording, **When** they speak for a few seconds and stop,
   **Then** the words they said appear as a transcript within a short time, with no network connection
   made.
4. **Given** the test recording is finished, **When** setup completes, **Then** neither the test audio nor
   its transcript is kept, and it does not appear as a consultation or in the audit log as one.
5. **Given** the clinician does not want to record a test, **When** they choose to skip it, **Then**
   setup can finish, and the skip is noted so Settings can offer the test later.
6. **Given** the clinician has not confirmed that they are alone, **When** they try to start the test,
   **Then** it does not start.

---

### User Story 4 - Setup can be checked again later, and failures are actionable for IT (Priority: P3)

From Settings, a clinician (or IT at the desk) can re-run setup to re-check every step at any time —
after a computer change, a new microphone or a policy update. Any failed step shows a short summary IT
can act on (what failed, on which computer and version, and the likely fix), which can be copied
without including any patient data.

**Why this priority**: support tool; improves recovery but not needed for the first consultation.

**Independent Test**: after setup has passed, revoke the microphone permission, re-run setup from
Settings and confirm only that step fails, with a copyable IT summary that contains no names,
transcripts or patient details.

**Acceptance Scenarios**:

1. **Given** setup was completed before, **When** the clinician chooses "Check setup again" in Settings,
   **Then** every step is re-checked and the results shown, without losing the clinician's name or
   consultations.
2. **Given** a step fails, **When** the clinician copies the IT summary, **Then** it contains the app
   version, operating system, the failed step and its reason, and no patient, transcript or note text.
3. **Given** a previously passing step now fails at app launch (e.g. the keystore is unavailable),
   **When** Verbatim opens, **Then** recording is unavailable and the clinician is pointed to the setup
   check, as already required by the patient data protection rules.

---

### Edge Cases

- A computer shared by several clinicians: each user account runs its own setup (own name, own keys,
  own model check).
- The approved model hosts are blocked: the models step fails with a message naming the hosts IT must
  allow; setup cannot finish.
- Not enough disk space for the models: the step says how much space is needed before downloading
  anything.
- Proxy or TLS-inspecting network: downloads that fail certificate checks are reported as such; models
  are still only accepted if their checksums match.
- The clinician enters a single word as their name: the name is accepted but letters keep the
  "[Clinician name]" placeholder, as today; setup tells them a full name works best in letters.
- The microphone works but no call audio permission (telehealth): setup passes for in-person use and
  clearly says telehealth recording will not capture the other side until it is allowed.
- A newer installer is deployed while setup is half-way: setup resumes, re-checking any step whose
  requirements changed (e.g. a new approved model).
- The test recording hears nothing (muted or wrong microphone): setup says no speech was heard and offers
  to choose another microphone or try again.
- The policy file changes after setup: the change applies at next launch as today; re-running the setup
  check shows the new values.

## Requirements *(mandatory)*

### Functional Requirements

**Installers (IT)**

- **FR-001**: Verbatim MUST ship as a Windows installer suitable for managed (silent, all-users)
  deployment, a macOS signed and notarised package and disk image, and Linux packages for the system
  package manager plus a portable form.
- **FR-002**: Each installer MUST support installation and removal without user interaction, using the
  platform's standard silent options, and MUST be documented for IT.
- **FR-003**: Clinical releases of the Windows and macOS installers and the app inside them MUST be
  code-signed with the health service's certificate (and notarised on macOS). Until those exist,
  unsigned pilot builds MAY be produced; a pilot build MUST show "Pilot – not for clinical use" in its
  installer and in the app, and a clinical release build MUST fail if signing is not possible.
- **FR-004**: Installing a newer version MUST upgrade in place and keep every user's consultations,
  keys, name and settings. Uninstalling MUST NOT delete consultation data unless IT explicitly asks for
  it with a documented option.
- **FR-005**: The app MUST NOT check for, download, offer or install updates (Principle I); the
  installers MUST NOT add any update service or scheduled task.
- **FR-006**: Installers MUST NOT contain the models. The approved models MUST be downloaded once at
  first run, only from the catalog's approved hosts, and verified against the catalog's pinned checksums
  before use. The IT documentation MUST list the hosts to allow.
- **FR-007**: The installer MUST NOT include patient data, sample consultations or any outward-facing
  feature, and the clinical bundle check MUST pass on every release build.

**First-run setup (clinician)**

- **FR-008**: On first launch for a user, Verbatim MUST show setup before recording is possible, with
  these steps in order: keystore, recording permissions, models, your name, department policy, test
  recording.
- **FR-009**: The keystore step MUST confirm a protection key can be created and read back from the
  operating system's keystore; if not, recording MUST stay unavailable and the step MUST show what IT
  needs to fix.
- **FR-010**: The recording permissions step MUST check microphone access (required) and call-audio
  access (required for telehealth only), offering to request access or explaining how to turn it on,
  and MUST say when an organisation setting blocks it.
- **FR-011**: The models step MUST confirm every model the clinical edition needs is present and passes
  its pinned checksum. "Needs" means the speech model and the first notes model; the optional better notes
  model keeps downloading in the background and is never required; missing models MUST be downloaded only from the catalog's approved hosts, with
  visible progress and size, resumable after interruption, and MUST NOT send any user or patient data.
- **FR-012**: The models step MUST check free disk space before downloading and say how much is needed.
- **FR-013**: The name step MUST record the clinician's display name (prefilled from the computer's
  account where available, editable); that name MUST be used as the signer for note and letter sign-off.
- **FR-014**: The department policy step MUST show retention periods, consent wording, the note
  template and the letter layouts in effect, each marked as from the department's policy file or from
  the default, and MUST say where the policy file was looked for and whether it was valid.
- **FR-015**: The test recording step MUST record a short sample (up to 30 seconds), transcribe it on
  the computer, show the transcript, and then delete the audio and transcript; it MUST NOT create a
  consultation and MUST make no network connection. Before the test starts, the clinician MUST confirm
  "Only I am in the room – this is not a consultation"; the test cannot start without it. The confirmation
  is recorded as a counts-only audit event (`setup.test_confirmed`), which is the consent Constitution IV
  requires; no patient consent record is created.
- **FR-016**: The test recording MAY be skipped; every other step MUST pass before setup can finish
  (call-audio access only when the clinician wants telehealth).
- **FR-017**: Setup progress MUST be kept per user so that quitting part-way resumes at the first step
  not yet passed; passed steps MUST be re-checked quickly on resume, and a step whose requirements
  changed (new version, new model) MUST be checked again.
- **FR-018**: Settings MUST offer "Check setup again", which re-runs every step's check without losing
  data or the clinician's name.
- **FR-019**: Any failed step MUST offer a copyable IT summary (app version, operating system, step,
  reason, suggested fix) that contains no patient, transcript, note or letter text.
- **FR-020**: Setup MUST record audit events with counts only (setup.completed, setup.step_failed with
  the step name), consistent with the existing audit log rules.
- **FR-021**: All setup text MUST be in Australian English, use the Verbatim name, and be readable with
  the app's existing accessibility support (keyboard, screen reader, both colour schemes).
- **FR-022**: Upstream first-run screens that do not apply to the clinical edition (calendar,
  third-party imports, accounts) MUST NOT appear.

### Key Entities

- **Setup state** (per user): each step's last result (passed, failed with reason, skipped), when it was
  checked, and the app version and catalog version it was checked against.
- **Clinician profile** (per user): the display name used for sign-off and letters.
- **IT summary**: a short, copyable, patient-free description of a failed step.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: IT can install Verbatim silently on each supported platform with zero user prompts, and
  the operating system shows a valid publisher signature on Windows and macOS.
- **SC-002**: A clinician whose models have already downloaded completes setup (including the test
  recording) in under 5 minutes.
- **SC-003**: The only connections made during setup are to the approved model hosts; once the models
  are present, setup (including the test recording) completes with the network off.
- **SC-004**: An interrupted model download resumes without restarting from zero in 100% of tested
  interruptions (network drop, app quit).
- **SC-005**: A model file altered by even one byte is rejected in 100% of tests.
- **SC-006**: Each deliberately broken check (no keystore, microphone denied, model missing offline,
  invalid policy file) stops at the right step with a message naming what IT needs to fix, in 100% of
  tests.
- **SC-007**: After the test recording, no audio, transcript or consultation from it remains on the
  computer.
- **SC-008**: Upgrading from the previous version keeps 100% of existing consultations, names and
  settings readable.

## Assumptions

- The health service provides the code-signing certificates (Windows) and Apple developer identity
  (macOS) and keeps them; until then, unsigned pilot builds are used for testing only.
- Supported platforms are those the app already supports: Windows 10/11 64-bit, current macOS on Apple
  silicon and Intel where upstream supports it, and current Ubuntu LTS. Linux packages are unsigned by
  the operating system's standards; IT verifies them by published checksum.
- Models are not bundled inside the installer because of their size (several GB) and there is no model
  pack; they are downloaded once from the allowlist at first run, as Principle I already allows.
- Per-machine (all-users) installation is the default for managed deployment; consultation data, keys
  and setup state remain per user, as today.
- The existing patient data protection rules (002) for the keystore, encryption, consent, audit and
  retention are unchanged; this feature only surfaces them in setup.
- Continuous-integration release automation for the installers is part of this feature only to the
  extent needed to produce signed builds; broader CI work stays deferred.
