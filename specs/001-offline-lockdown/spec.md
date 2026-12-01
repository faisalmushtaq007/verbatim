# Feature Specification: Hospital Lockdown (Model Downloads Only)

**Feature Branch**: `001-offline-lockdown`
**Created**: 2026-12-01
**Status**: Draft
**Input**: User description: "Hospital lockdown: remove every runtime network connection and outward-facing feature from the Yogurt fork; models and updates arrive through hospital IT"

## Clarifications

### Session 2026-12-01

- Q: Can model packs change independently of app releases? → A: No. Approved models are fixed by the app release (bundled catalog). (IT model pack later dropped by the next answer; the catalog-bound approval still applies to downloads.)
- Q: How are models installed? → A: Exactly like upstream Yogurt: the app downloads the models it picks for the computer on first launch, verifies them against the bundled catalog, and keeps fetching upgrades (bigger notes/speech models, other-language speech models) in the background with retries. Model downloads are the only allowed outbound traffic. Requires amending Constitution Principle I.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Consultations never leave the clinician's computer (Priority: P1)

A psychiatrist records, transcribes and drafts notes for a consultation. At no point
does the app contact any server, other computer or phone, whether or not the computer is
connected to a network. Features inherited from the meeting-notes app that reach outside
the computer (calendar links and calendar reading, account imports from another notes
service, access for other AI apps, phone pairing, update checks, external help links)
are absent from the clinical build. The single exception is model downloads (User Story
2), which carry no patient data.

**Why this priority**: The department's privacy approval depends on a provable
local-only guarantee (Constitution Principle I). Nothing else can be trialled with real
patients until this holds.

**Independent Test**: On a computer with network monitoring and models already
installed, complete a full consultation (record → transcribe → draft → copy) and confirm
zero outbound connections other than model downloads to the catalog's download hosts,
and zero listening network ports other than ones bound to the computer itself.

**Acceptance Scenarios**:

1. **Given** a computer connected to the hospital network, **When** the clinician
   records, transcribes, drafts and copies a note, **Then** no outbound network
   connection is attempted by the app or any of its helper programs other than model
   downloads, and no consultation data is ever sent.
2. **Given** the clinical build is installed, **When** the clinician opens Settings and
   every menu, **Then** no option exists for calendars, imports from other notes
   services, AI app access, phone pairing or update checks.
3. **Given** the models are installed and the computer has no network at all, **When**
   the clinician uses the app, **Then** every clinical function works and no "offline"
   error appears (pending background model upgrades simply wait).
4. **Given** the app is running, **When** another device on the same network scans for
   services, **Then** the app is not discoverable and accepts no connections.

---

### User Story 2 - Models download automatically on first launch, as in Yogurt (Priority: P1)

The clinician installs and opens the app. As in upstream Yogurt, the app checks the
computer's memory and graphics, picks the notes, speech and search models that suit it
from the list of approved models built into the app release, downloads them with a
progress bar, and checks each file is the approved, unaltered version. A small starter
notes model arrives first so the app is usable sooner; larger models and speech models
for other languages download later in the background, with automatic retries. The
clinician does nothing beyond waiting.

**Why this priority**: The app cannot work without models; this keeps setup as simple
for the clinician as upstream Yogurt.

**Independent Test**: Install the app on a clean computer with internet, open it, and
confirm models download, setup completes and a consultation can be transcribed and
drafted. Then serve one model with altered contents and confirm the app rejects it.

**Acceptance Scenarios**:

1. **Given** a clean install with internet, **When** the app starts for the first time,
   **Then** it downloads and verifies the models suited to the computer's memory and
   graphics and becomes ready without any choice by the clinician.
2. **Given** a downloaded file whose contents differ from the approved version, **When**
   it is verified, **Then** it is discarded, not loaded, and downloaded again; repeated
   failure shows a message naming the affected model.
3. **Given** no internet on first launch, **When** the app starts, **Then** it shows that
   models are waiting to download, keeps retrying, and still allows access to existing
   consultations.
4. **Given** the app is ready with a starter model, **When** a better-suited model
   finishes downloading in the background, **Then** the app switches to it without the
   clinician doing anything.
5. **Given** a download is interrupted, **When** the network returns or the app
   restarts, **Then** the download resumes where it stopped.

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

- The computer is behind a hospital proxy or firewall: model downloads use the system
  proxy (as upstream); if the firewall blocks the download hosts, the app shows that
  models cannot be downloaded and keeps retrying; nothing else is affected.
- An existing upstream install on the same computer already holds meetings, calendar
  links or AI app access settings: the clinical build ignores and does not reuse those
  network-related settings, and does not import data from the upstream app automatically.
- A download is partial or corrupted: the file fails its fingerprint check, is never
  loaded, and is downloaded again.
- Not enough disk space for a model: the app states how much space to free (existing
  behaviour) and does not start the download.
- The computer is too slow to transcribe live: the app records and transcribes after the
  consultation ends (existing behaviour).
- The clinician clicks a link in help text: no web page is opened; help content needed
  for clinical use is shown inside the app.
- The app's internal helper programs talk to each other on the same computer: this is
  allowed only when bound to the computer itself and not reachable from the network.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The clinical build MUST make no outbound network connection at runtime,
  from the app or any helper program it starts, except model downloads (FR-004) to the
  hosts named in the app's bundled model catalog (and their download redirects).
  Model downloads MUST NOT send any consultation, patient or user data.
- **FR-002**: The clinical build MUST NOT include calendar features (calendar links or
  reading the computer's calendars), imports from other notes services, access for other
  AI apps, phone pairing or network discovery; these MUST be absent, not just disabled
  in Settings.
- **FR-003**: The app MUST NOT check for, download or install app updates; it MUST show
  its version and build identifier in Settings.
- **FR-004**: The app MUST download models as upstream Yogurt does: on first launch the
  models picked for the computer, then background upgrades and other-language speech
  models, with resumable downloads and automatic retries. It MUST download only models
  listed in the bundled catalog, from the catalog's URLs.
- **FR-005**: The app MUST verify each downloaded model file against the fingerprint in
  the approved model list built into the app release before use, and MUST refuse files
  that do not match. Adding or changing an approved model requires a new app release.
- **FR-006**: While required models are downloading, unavailable (no internet, blocked
  host, no disk space) or repeatedly rejected, the app MUST show a plain-language status
  naming the model and the reason, and MUST still allow access to existing
  consultations.
- **FR-007**: The app MUST continue to choose models suited to the computer's memory and
  graphics, choosing only among models in the bundled catalog.
- **FR-008**: Any communication between the app and its own helper programs MUST be
  limited to the same computer and MUST NOT be reachable from other devices.
- **FR-009**: The app MUST NOT open external web pages or send anything when links are
  clicked; help needed for clinical use MUST be available inside the app.
- **FR-010**: The app MUST NOT send crash reports, usage data or diagnostics anywhere;
  local logs MUST NOT contain transcript text, note text or patient identifiers.
- **FR-011**: Telehealth recording of the clinician's microphone and the call audio, and
  local use of on-screen speaker names from call apps, MUST keep working.
- **FR-012**: The project MUST include an automated check that runs a full record →
  transcribe → draft → copy flow and fails if any outbound connection to a host outside
  the catalog's download hosts, or any externally reachable listening port, is observed,
  on each supported operating system.
- **FR-013**: Once models are installed, the app MUST run with the operating system's
  network turned off, with no errors about being offline.
- **FR-014**: The model download hosts MUST be documented for hospital IT so they can be
  allowed through the hospital firewall.

### Key Entities

- **Approved model list (catalog)**: Built into each app release; lists each model's
  purpose (speech recognition, notes, search), download URL, size, licence and
  fingerprint; the only source of models the app may download and load.
- **Clinical build**: The distributable version of the app with all outward-facing
  features removed except model downloads; identified by version and build identifier.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A full consultation flow on each of Windows, Ubuntu and macOS produces
  0 outbound connection attempts to hosts other than the catalog's download hosts and
  0 externally reachable listening ports, verified by independent network monitoring.
- **SC-002**: 48 hours of continuous running produces 0 outbound connection attempts to
  hosts other than the catalog's download hosts, and 0 update checks.
- **SC-003**: With the network switched off, 100% of clinical functions (record,
  transcribe, draft, copy, search, review past consultations) complete successfully.
- **SC-004**: On a new computer with internet, the clinician reaches a ready app with
  0 setup choices; hands-on time is limited to installing and opening the app.
- **SC-005**: 100% of altered or incomplete model downloads are rejected in testing and
  never loaded; repeated failures show a message naming the affected model.
- **SC-006**: Transcription and draft quality on the evaluation recordings is unchanged
  from the pre-lockdown build when the same models are used.

## Assumptions

- Hospital IT has a software-deployment tool (or manual process) that can place the
  installer on clinicians' computers.
- Clinical computers can reach the model download hosts (directly or via the system
  proxy) and have room for multi-gigabyte models; the project team approves models and
  checks licences when updating the bundled catalog.
- Constitution Principle I is amended to allow model downloads from catalog hosts; this
  spec depends on that amendment.
- Removing calendar, import, AI-app access and phone features is acceptable to the
  department; none are needed for psychiatric consultations.
- On-screen speaker names from call apps are read locally and are kept; any operating
  system permission they need is requested in the usual way.
- Upstream Yogurt behaviour for recording, transcription, note drafting and search is
  otherwise unchanged by this feature; encryption, consent and audit are separate
  features.
- Models are stored in the app's own data folder per user (as upstream); clinicians
  cannot add models outside the catalog.
