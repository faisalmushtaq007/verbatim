# Feature Specification: Offline Hospital Lockdown

**Feature Branch**: `001-offline-lockdown`
**Created**: 2026-12-01
**Status**: Draft
**Input**: User description: "Hospital lockdown: remove every runtime network connection and outward-facing feature from the Yogurt fork; models and updates arrive through hospital IT"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Consultations never leave the clinician's computer (Priority: P1)

A psychiatrist records, transcribes and drafts notes for a consultation. At no point
does the app contact any server, other computer or phone, whether or not the computer is
connected to a network. Features inherited from the meeting-notes app that reach outside
the computer (calendar links and calendar reading, account imports from another notes
service, access for other AI apps, phone pairing, update checks, model downloads,
external help links) are absent from the clinical build.

**Why this priority**: The department's privacy approval depends on a provable
local-only guarantee (Constitution Principle I). Nothing else can be trialled with real
patients until this holds.

**Independent Test**: On a computer with network monitoring, complete a full
consultation (record → transcribe → draft → copy) and confirm zero outbound connections
and zero listening network ports other than ones bound to the computer itself.

**Acceptance Scenarios**:

1. **Given** a computer connected to the hospital network, **When** the clinician
   records, transcribes, drafts and copies a note, **Then** no outbound network
   connection is attempted by the app or any of its helper programs.
2. **Given** the clinical build is installed, **When** the clinician opens Settings and
   every menu, **Then** no option exists for calendars, imports from other notes
   services, AI app access, phone pairing or update checks.
3. **Given** the computer has no network at all, **When** the clinician uses the app,
   **Then** every clinical function works and no "offline" error or warning appears.
4. **Given** the app is running, **When** another device on the same network scans for
   services, **Then** the app is not discoverable and accepts no connections.

---

### User Story 2 - Hospital IT installs and updates models without the internet (Priority: P1)

Hospital IT places an approved model pack (speech recognition, speaker separation as it
becomes available, notes model, search model) in a standard location on each computer,
using their normal software-deployment tools. On launch the app finds the pack, checks
each file is the approved, unaltered version, and uses the best models the computer can
run. If the pack is missing or damaged the app explains what IT needs to fix, instead of
trying to download anything.

**Why this priority**: Without downloads the app cannot work until models arrive another
way; this is required for the local-only build to be usable at all.

**Independent Test**: Install the app with no network, place the model pack, launch, and
confirm setup completes and a consultation can be transcribed and drafted. Then alter one
model file and confirm the app refuses it and names the problem.

**Acceptance Scenarios**:

1. **Given** a valid model pack in the standard location, **When** the app starts for the
   first time, **Then** setup completes without network access and selects models suited
   to the computer's memory and graphics.
2. **Given** a model file whose contents differ from the approved version, **When** the
   app starts, **Then** that model is not loaded and the clinician sees a message telling
   them to contact IT, naming the affected model.
3. **Given** no model pack is present, **When** the app starts, **Then** it shows a clear
   "models not installed — contact IT" screen and does not attempt any download.
4. **Given** IT replaces the pack with a newer approved version, **When** the app next
   starts, **Then** it uses the new models without the clinician doing anything.

---

### User Story 3 - App updates only through hospital IT (Priority: P2)

App updates are delivered by IT redeploying the installer. The app never checks for,
downloads or offers updates itself, and shows its version so IT can confirm what is
installed.

**Why this priority**: Required for the local-only guarantee, but a smaller surface than
models and can follow once Story 1 is in place.

**Independent Test**: Run the app for more than 24 hours with network monitoring and
confirm no update traffic; confirm the version is visible in Settings.

**Acceptance Scenarios**:

1. **Given** the app has run continuously for 48 hours, **When** network activity is
   reviewed, **Then** no update check was made.
2. **Given** IT installs a newer version over an older one, **When** the clinician opens
   the app, **Then** existing consultations, notes and settings are preserved.

---

### User Story 4 - Telehealth still works with no outside connections (Priority: P2)

A psychiatrist runs a telehealth consultation in the hospital's video-call app. The
scribe still records both sides (clinician microphone and call audio) and, where the
call app shows who is speaking, still uses those names, because these come from the
clinician's own computer and not the network.

**Why this priority**: Telehealth is one of the department's two consultation modes; the
lockdown must not remove local features that support it.

**Independent Test**: Run a telehealth test call with network monitoring active and
confirm both sides are transcribed separately and the app made no outbound connections.

**Acceptance Scenarios**:

1. **Given** a telehealth call in progress, **When** the clinician starts recording,
   **Then** both the clinician and the remote participant are transcribed as separate
   speakers.
2. **Given** the call app shows participant names on screen, **When** the transcript is
   produced, **Then** those names may be used for the remote side, and no information is
   sent outside the computer.

### Edge Cases

- The computer is behind a hospital proxy or firewall that blocks or logs connections:
  the app behaves identically, since it makes none.
- An existing upstream install on the same computer already holds meetings, calendar
  links or AI app access settings: the clinical build ignores and does not reuse those
  network-related settings, and does not import data from the upstream app automatically.
- The model pack is only partly copied (deployment interrupted): incomplete files are
  treated as damaged and reported, not loaded.
- The computer is too slow for any model in the pack: the app records and transcribes
  after the consultation ends (existing behaviour) rather than asking to download a
  smaller model.
- The clinician clicks a link in help text: no web page is opened; help content needed
  for clinical use is shown inside the app.
- The app's internal helper programs talk to each other on the same computer: this is
  allowed only when bound to the computer itself and not reachable from the network.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The clinical build MUST make no outbound network connection at runtime,
  from the app or any helper program it starts.
- **FR-002**: The clinical build MUST NOT include calendar features (calendar links or
  reading the computer's calendars), imports from other notes services, access for other
  AI apps, phone pairing or network discovery; these MUST be absent, not just disabled
  in Settings.
- **FR-003**: The app MUST NOT check for, download or install app updates; it MUST show
  its version and build identifier in Settings.
- **FR-004**: The app MUST NOT download models or speech-recognition assets; it MUST load
  models only from an approved model pack in a standard, documented location per
  operating system.
- **FR-005**: The app MUST verify each model file against the approved fingerprint
  listed in the model pack's manifest before use and MUST refuse files that do not match.
- **FR-006**: When models are missing or rejected, the app MUST show a plain-language
  screen naming what is missing and stating that IT must fix it, and MUST still allow
  access to existing consultations.
- **FR-007**: The app MUST continue to choose models suited to the computer's memory and
  graphics, choosing only among models present in the pack.
- **FR-008**: Any communication between the app and its own helper programs MUST be
  limited to the same computer and MUST NOT be reachable from other devices.
- **FR-009**: The app MUST NOT open external web pages or send anything when links are
  clicked; help needed for clinical use MUST be available inside the app.
- **FR-010**: The app MUST NOT send crash reports, usage data or diagnostics anywhere;
  local logs MUST NOT contain transcript text, note text or patient identifiers.
- **FR-011**: Telehealth recording of the clinician's microphone and the call audio, and
  local use of on-screen speaker names from call apps, MUST keep working.
- **FR-012**: The project MUST include an automated check that runs a full record →
  transcribe → draft → copy flow and fails if any outbound connection or externally
  reachable listening port is observed, on each supported operating system.
- **FR-013**: The app MUST run with the operating system's network turned off, with no
  errors or warnings about being offline.
- **FR-014**: The model pack format and standard locations MUST be documented for
  hospital IT, including how to produce the manifest and verify a pack before deployment.

### Key Entities

- **Model pack**: The set of approved model files deployed by IT, plus a manifest listing
  each model's purpose (speech recognition, speaker separation, notes, search), version,
  size, licence/attribution and fingerprint.
- **Model pack manifest**: The trusted list the app checks files against; identifies the
  pack version shown to IT.
- **Clinical build**: The distributable version of the app with all outward-facing
  features removed; identified by version and build identifier.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A full consultation flow on each of Windows, Ubuntu and macOS produces
  0 outbound connection attempts and 0 externally reachable listening ports, verified by
  independent network monitoring.
- **SC-002**: 48 hours of continuous running produces 0 outbound connection attempts.
- **SC-003**: With the network switched off, 100% of clinical functions (record,
  transcribe, draft, copy, search, review past consultations) complete successfully.
- **SC-004**: Hospital IT can deploy the model pack to a new computer and have it ready
  for a consultation in under 15 minutes of hands-on time, using only the provided
  documentation.
- **SC-005**: 100% of altered or incomplete model files are rejected in testing, each
  with a message naming the affected model.
- **SC-006**: Transcription and draft quality on the evaluation recordings is unchanged
  from the pre-lockdown build when the same models are used.

## Assumptions

- Hospital IT has a software-deployment tool (or manual process) that can place an
  installer and a multi-gigabyte model pack on clinicians' computers.
- The model pack is assembled and approved by the project team, who download models
  once on a separate, non-clinical machine; licences are checked at that point.
- Removing calendar, import, AI-app access and phone features is acceptable to the
  department; none are needed for psychiatric consultations.
- On-screen speaker names from call apps are read locally and are kept; any operating
  system permission they need is requested in the usual way.
- Upstream Yogurt behaviour for recording, transcription, note drafting and search is
  otherwise unchanged by this feature; encryption, consent and audit are separate
  features.
- The default standard model location is a read-only, machine-wide folder per operating
  system that IT controls; clinicians cannot add models themselves.
