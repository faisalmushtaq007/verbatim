# Feature Specification: Patient Data Protection

**Feature Branch**: `002-patient-data-protection`
**Created**: 2026-12-01
**Status**: Draft
**Input**: User description: "Patient data protection for the clinical edition: encrypt everything stored on the clinician's computer (recordings, transcripts, drafts, notes, search index) with keys held in the operating system's keystore and refuse to store data when no secure keystore exists; require the clinician's OS login plus an app lock after inactivity; record consent from everyone present before recording starts (who, how, when, which clinician), with withdrawal stopping recording and permanently deleting that consultation; an append-only local audit log of security-relevant actions with no clinical content; automatic deletion of audio after sign-off or a configurable retention period, and department-configured retention for transcripts and drafts. Constitution Principles IV (Consent Before Capture) and V (Protected at Rest, Audited, Time-Limited)."

## Clarifications

### Session 2026-12-01

- Q: How long is audio kept if the note is never signed off? → A: 30 days (default; IT may set shorter). Sign-off still deletes audio at once.
- Q: How long are transcripts and draft notes kept? → A: 1 year (default; IT may set shorter).
- Q: Who records consent in the app? → A: The clinician, on everyone's behalf (verbal or written); patients never use the app.
- Q: After how long without use does the app lock? → A: No app lock and no screen-lock requirement (D2). Constitution Principle V's app-lock rule removed in v3.0.0.
- Q: Who can export the audit log? → A: Any user of the app, from Settings.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A lost or stolen laptop reveals nothing (Priority: P1)

A psychiatrist's laptop is lost on the train. Everything the scribe stored about
consultations (recordings, transcripts, drafts, notes, the search index and any
temporary files) is unreadable to whoever finds it, even if they remove the disk and
read it on another computer. The protection is tied to the clinician's own login on that
computer, so the clinician never types a separate password to use the app day to day.

**Why this priority**: Psychiatric records are among the most sensitive health
information, and lost laptops are the most common way they leak. Australian Privacy
Principle 11 requires reasonable security. Nothing else in this feature matters if the
stored data can simply be read.

**Independent Test**: Record and draft a test consultation, quit the app, then search
the computer's disk (including the app's data folder and temporary folders) for words
spoken in it and for its audio. Nothing readable is found. Reopen the app as the same
user: the consultation opens normally.

**Acceptance Scenarios**:

1. **Given** a consultation has been recorded and drafted, **When** the app's data folder
   is copied to another computer and inspected, **Then** no transcript text, note text,
   names or playable audio can be recovered from it.
2. **Given** the computer has no secure system keystore available (for example a Linux
   desktop without one), **When** the clinician tries to record, **Then** the app refuses
   to store anything, explains in plain words that the computer is not set up to protect
   patient data and that IT must fix it, and records nothing.
3. **Given** a different user account on the same computer, **When** it opens the
   clinician's data folder, **Then** it cannot read any consultation.
4. **Given** consultations recorded with the previous (unprotected) clinical build exist,
   **When** the clinician first opens the protected build, **Then** they are protected
   automatically, and no unprotected copy remains on disk.

---

### User Story 2 - Consent is recorded before anything is captured (Priority: P1)

Before a consultation is recorded, the clinician confirms that everyone present has
agreed to the scribe being used. The app records who agreed, how they agreed, when, and
which clinician recorded it. If anyone changes their mind, recording stops at once and
that consultation is permanently deleted, leaving only a non-clinical note in the audit
log that a withdrawal happened.

**Why this priority**: Recording without consent is unlawful in several Australian states
and territories and breaches Ahpra expectations (Constitution Principle IV). The scribe
cannot be trialled with patients without it.

**Independent Test**: Try to start a recording without recording consent (blocked);
record consent and record; then withdraw consent mid-consultation and confirm the
recording stopped, the consultation is gone from every list and search, its files are
gone from disk, and the audit log shows only that consent was withdrawn.

**Acceptance Scenarios**:

1. **Given** no consent has been recorded for a consultation, **When** the clinician
   tries to start recording (button, shortcut, call detection or the recording prompt),
   **Then** recording does not start and the consent step is shown.
2. **Given** the consent step, **When** the clinician records that the patient and each
   other person present agreed (verbally or in writing) and confirms, **Then** recording
   starts and the consultation keeps a consent record with each person's role, the method,
   the time and the clinician.
3. **Given** a recording in progress, **When** the clinician records that consent was
   withdrawn, **Then** recording stops within 2 seconds, and the consultation's audio,
   transcript, drafts, notes and search entries are permanently deleted.
4. **Given** consent is withdrawn after the consultation ended, **When** the clinician
   records the withdrawal, **Then** the same permanent deletion happens.
5. **Given** the department changes the consent wording, **When** the clinician next
   records consent, **Then** the new wording is shown, and each consent record keeps the
   wording version that was shown.

---

### User Story 3 - Every sensitive action leaves a trace, without clinical content (Priority: P2)

The department can review who did what with the scribe on a computer: recordings
started and stopped, consultations viewed, signed off, copied or exported, deleted,
consent recorded and withdrawn, model changes, and settings that affect protection. The audit log never contains transcript text, note text or patient
identifiers, and entries cannot be edited or removed without that being evident.

**Why this priority**: Accountability for access to psychiatric records is expected by
the health service and supports incident investigation; it must not itself become a
second copy of clinical data.

**Independent Test**: Perform each audited action on a test consultation, then read the
audit log: one entry per action with time, clinician, action and consultation reference,
and none of the test consultation's words. Alter one entry: the app reports the log has
been tampered with.

**Acceptance Scenarios**:

1. **Given** any audited action, **When** it happens, **Then** an entry is added with the
   time, the computer user, the action and an opaque consultation reference.
2. **Given** the audit log, **When** it is searched for any word spoken or written in a
   consultation, or for the patient's name, **Then** nothing is found.
3. **Given** someone edits, removes or reorders an earlier entry, **When** the app next
   starts or the log is exported, **Then** the app reports that the log has been altered
   and records that finding.
4. **Given** IT asks for the log, **When** the clinician exports it from Settings, **Then**
   they get a file covering a chosen date range, with the integrity check result, and the
   export itself is audited.

---

### User Story 4 - Data is kept only as long as needed (Priority: P2)

Audio is deleted automatically once the clinician signs off the consultation's note, or
after the department's audio retention period, whichever comes first. Transcripts and
drafts are deleted after the department's retention period. The clinician sees what is
due for deletion and when.

**Why this priority**: Australian Privacy Principle 11.2 requires destroying information
no longer needed; keeping raw audio of psychiatric consultations increases harm if it
leaks.

**Independent Test**: Set short retention periods on a test computer, record and sign off
test consultations, advance the clock, and confirm the right items are deleted (and only
those), each with an audit entry.

**Acceptance Scenarios**:

1. **Given** a consultation's note is signed off, **When** sign-off is recorded, **Then**
   the consultation's audio is permanently deleted, and the transcript and note remain.
2. **Given** a consultation not signed off, **When** the audio retention period passes,
   **Then** its audio is permanently deleted.
3. **Given** the transcript and draft retention period passes, **When** the app runs its
   retention check, **Then** those items are permanently deleted and an audit entry
   records it (without content).
4. **Given** the app was closed when a deletion fell due, **When** it next opens, **Then**
   overdue deletions happen before any consultation is shown.

### Edge Cases

- The system keystore becomes unavailable after data exists (keystore reset, user profile
  restored from backup): existing consultations cannot be opened; the app says so plainly
  and never falls back to storing anything unprotected.
- The clinician's computer account password is reset by IT: consultations remain readable
  only if the keystore survives the reset; otherwise the same message as above.
- Consent withdrawn while the notes model is drafting: drafting stops and nothing it
  produced is kept.
- Several people present (family member, interpreter, student): each is recorded as a
  consenting person by role; a refusal from any one person prevents recording.
- Telehealth: consent from the remote participant is recorded the same way before
  recording starts.
- A backup or export made before deletion: exports carry a visible note that retention
  and consent withdrawal apply to them too; exported copies are outside the app's control.
- The clock is changed backwards: retention uses the latest time the app has seen, so
  data is not kept longer by changing the clock.
- Disk full while protecting data: the app stops recording and says why rather than
  writing anything unprotected.
- The audit log grows large: older entries are kept for the audit retention period and
  then removed with a summary entry that keeps the integrity chain.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The app MUST protect all stored consultation data (audio, transcripts,
  drafts, notes, attendee and speaker names, search indexes, exports cache, temporary and
  partial files) so it cannot be read without the clinician's own computer login.
- **FR-002**: The protection key MUST be held by the operating system's secure keystore
  for the logged-in user; the app MUST NOT store data if no secure keystore is available,
  and MUST tell the clinician that IT must fix it.
- **FR-003**: On first start of the protected build, the app MUST protect any existing
  unprotected consultation data and remove the unprotected copies.
- **FR-004**: The app has no lock of its own; access is protected by the clinician's
  computer login (clarified: no app lock, no screen-lock requirement).
- **FR-005**: Recording MUST NOT start, by any route, until the clinician has recorded
  consent from everyone present for that consultation (patients never use the app), including the role of each person, the method
  (verbal or written), the time, the clinician and the consent wording version.
- **FR-006**: Withdrawal of consent MUST stop recording within 2 seconds and permanently
  delete the consultation's audio, transcript, drafts, notes, names and search entries,
  leaving only an audit entry without clinical content.
- **FR-007**: The consent wording MUST be configurable by the department and versioned.
- **FR-008**: The app MUST keep an append-only audit log of: recording start and stop,
  consultation viewed, sign-off, copy and export, deletion, consent recorded and withdrawn,
  model change, retention deletions, and protection-related setting
  changes.
- **FR-009**: Audit entries MUST NOT contain transcript text, note text, names or other
  patient identifiers; consultations are referred to by an opaque reference.
- **FR-010**: Alteration, removal or reordering of audit entries MUST be detectable, and
  the app MUST report it.
- **FR-011**: Any user of the app MUST be able to export the audit log for a date range
  from Settings, with its integrity result; each export is itself an audit entry.
- **FR-012**: Audio MUST be permanently deleted at note sign-off or after the audio
  retention period (default 30 days, department may set shorter), whichever comes first.
- **FR-013**: Transcripts and drafts MUST be permanently deleted after the department's
  retention period (default 1 year, department may set shorter).
- **FR-014**: Retention periods MUST be set by the department (IT), not changeable by the
  clinician to longer values.
- **FR-015**: Deletions that fell due while the app was closed MUST run before any
  consultation is shown.
- **FR-016**: "Permanently deleted" MUST mean the data cannot be recovered from the app's
  storage, including copies kept for undo, Trash or search.
- **FR-017**: The note sign-off step MUST exist so audio deletion at sign-off is possible:
  the clinician marks a note as reviewed and final; a signed-off note can no longer be
  edited in the app.

### Key Entities

- **Protected store**: All consultation data on disk, unreadable without the user's
  keystore-held key.
- **Consent record**: Per consultation: persons (role, consented yes/no, method), time,
  clinician, wording version; kept for the life of the consultation, and its existence
  (not content) noted in the audit log on withdrawal.
- **Consent wording**: Department-set text with a version.
- **Audit entry**: Time, computer user, action, opaque consultation reference, integrity
  link to the previous entry; no clinical content.
- **Retention policy**: Department-set periods for audio, transcripts and drafts, and the
  audit log.
- **Sign-off**: The clinician's statement that a note is reviewed and final, with time.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A search of a test computer's disk after recording 3 test consultations
  finds 0 occurrences of any spoken word, name or playable audio outside the protected
  store.
- **SC-002**: 100% of attempts to start recording without consent are blocked, across
  every way recording can be started.
- **SC-003**: After consent withdrawal, 0 items from that consultation are recoverable
  through the app or from its storage, and recording stopped within 2 seconds.
- **SC-004**: 100% of audited actions produce exactly one audit entry, and 0 audit
  entries contain consultation words or names.
- **SC-005**: 100% of single-entry edits, removals or reorderings of the audit log are
  detected.
- **SC-006**: 100% of items past their retention time are deleted at the next app start or
  within 1 hour while running.
- **SC-007**: Clinicians need no extra step day to day beyond recording consent and
  signing off: no separate app password and no app lock.

## Assumptions

- The clinical edition (feature 001) is in place; this feature applies to it only.
- Each clinician uses their own computer account; shared logins are not supported.
- Windows Credential Manager/DPAPI, macOS Keychain and a Linux Secret Service (e.g. GNOME
  Keyring or KWallet) count as secure keystores; IT provisions one on Linux computers.
- Consent is recorded by the clinician on everyone's behalf (attesting verbal or written
  consent); patients do not interact with the app (confirmed in clarification).
- Retention periods and consent wording come from the health service's records policy and
  legal advice (constitution TODO(RETENTION), TODO(JURISDICTIONS)); the app ships with
  conservative defaults (audio 30 days, transcripts and drafts 1 year, audit log 7 years)
  that IT can change.
- Department settings (retention, consent wording) are deployed by IT in a
  machine-wide settings file the clinician cannot change.
- Copying a note into the EMR is the permanent record; the app is not the record of truth.
- Backups and exports taken outside the app are the health service's responsibility.
