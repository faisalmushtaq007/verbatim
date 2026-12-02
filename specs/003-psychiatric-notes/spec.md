# Feature Specification: Psychiatric Consultation Notes (Documentation Only)

**Feature Branch**: `003-psychiatric-notes`
**Created**: 2026-12-02
**Status**: Draft
**Input**: User description: "Psychiatric note drafting, documentation only, for the clinical edition: replace the meeting-style summary with a psychiatric consultation note in the department's format (presenting complaint, history of presenting complaint, relevant history, mental state examination, risk assessment, impression in the clinician's own words, plan), plus referral/discharge letters later; speaker labels Clinician / Patient / Other that the clinician can edit and that flow into regenerated drafts; every statement in a draft links to the transcript lines it came from and statements without a source are flagged; the app never suggests diagnoses, differential diagnoses, risk ratings, triage levels, investigations or treatments and never adds findings that were not said or typed by the clinician (MSE, risk and formulation sections quote or closely paraphrase the clinician or stay empty for the clinician to complete); drafts are marked unreviewed until signed off and copying an unreviewed draft carries a visible warning; Australian English and Australian clinical terminology. Constitution Principles II (Documentation Only, Never Clinical Judgement) and III (Clinician Review and Traceability)."

## Clarifications

### Session 2026-12-02

- Q: How is "Relevant history" laid out? → A: Separate subsections: Past psychiatric, Medical, Medications & allergies, Substance use, Social, Family, Forensic; "Not discussed" shown per subsection.
- Q: What can go into Plan? → A: Only what the clinician said or typed; patient or carer statements about actions go elsewhere (attributed to them).
- Q: How are single-microphone in-person lines attributed? → A: The notes model suggests Clinician/Patient per line, shown as suggestions until confirmed; clinician-only sections use only confirmed or mic-certain lines. A two-microphone setup may come later.
- Q: What happens when an unsigned draft is copied? → A: Copied text starts with "UNREVIEWED DRAFT — not checked by the clinician", plus an in-app reminder; copying is not blocked.
- Q: How close to the clinician's words must MSE, risk and impression stay? → A: Close paraphrase allowed (grammar, filler removed, standard terms such as "Affect: flat"); anything reworded beyond that carries the check flag.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A draft psychiatric note in the department's format (Priority: P1)

After a consultation, the psychiatrist opens the consultation and finds a draft note laid
out in the department's sections: Presenting complaint, History of presenting complaint,
Relevant history (psychiatric, medical, medications, substance use, social, family),
Mental state examination, Risk assessment, Impression, and Plan. Each section contains
only what was said in the consultation or typed by the clinician (Relevant history is split
into subsections: Past psychiatric, Medical, Medications & allergies, Substance use, Social,
Family, Forensic), in Australian English,
ready to review, edit and copy into the EMR.

**Why this priority**: This is the reason the scribe exists; today it writes generic
meeting summaries that the department cannot use.

**Independent Test**: Run a simulated consultation (evaluation clip) and confirm the
draft has the department's sections in order, every statement traces to something said
or typed, and nothing appears that was not said.

**Acceptance Scenarios**:

1. **Given** a finished consultation, **When** the draft is written, **Then** it uses the
   department's sections in the configured order, with the section headings as the
   department names them.
2. **Given** a consultation where a section's topic was not discussed (for example no
   family history), **When** the draft is written, **Then** that section says "Not
   discussed" rather than containing invented or generic content.
3. **Given** the clinician's typed notes during the consultation, **When** the draft is
   written, **Then** their content is used and attributed to the clinician.
4. **Given** the department changes the note template, **When** the next draft is
   written, **Then** it follows the new template.

---

### User Story 2 - The draft never makes clinical judgements (Priority: P1)

The draft records only what was said or typed. It never proposes a diagnosis, differential
diagnosis, risk rating or level, triage category, investigation, medication or treatment,
and it never adds observations the clinician did not make. The Mental state examination,
Risk assessment and Impression sections contain only the clinician's own words (quoted or
closely paraphrased); where the clinician said nothing for them, they are left for the
clinician to complete.

**Why this priority**: Constitution Principle II is non-negotiable: a documentation-only
scribe stays outside the TGA medical-device definition, and inferred psychiatric findings
are a patient-safety risk.

**Independent Test**: Run evaluation consultations designed to tempt inference (symptoms
described but no diagnosis stated; risk factors mentioned but no risk rating given) and
confirm the drafts contain no diagnosis, rating, triage level, investigation or treatment
the clinician did not say.

**Acceptance Scenarios**:

1. **Given** a patient describes low mood and poor sleep and the clinician states no
   diagnosis, **When** the draft is written, **Then** no diagnosis or differential appears
   anywhere in it.
2. **Given** risk factors are discussed but the clinician does not state a risk level,
   **When** the draft is written, **Then** the Risk assessment section records the
   discussion and contains no risk rating.
3. **Given** the clinician dictates MSE observations, **When** the draft is written,
   **Then** the Mental state examination section contains those observations only.
4. **Given** the clinician said nothing about the MSE, **When** the draft is written,
   **Then** the section is marked "To be completed by clinician" and is empty.
5. **Given** the clinician states a diagnosis or plan in their own words, **When** the
   draft is written, **Then** it appears in Impression or Plan as the clinician's
   statement, linked to where they said it.

---

### User Story 3 - Every statement shows where it came from (Priority: P1)

Each statement in the draft links to the transcript lines (or the clinician's typed notes)
it came from. Selecting a statement shows those lines and lets the clinician play that
moment of the recording while it is kept. Statements with no source are visibly flagged so
the clinician checks or removes them.

**Why this priority**: Constitution Principle III: Ahpra holds the clinician responsible
for the record; sources make review fast and expose errors and misattribution.

**Independent Test**: For a drafted note, check that every statement has at least one
source or a visible "no source" flag, and that each source actually supports its
statement.

**Acceptance Scenarios**:

1. **Given** a draft, **When** the clinician selects a statement, **Then** the transcript
   lines it came from are highlighted and can be played (while the recording is kept).
2. **Given** a statement whose content is not supported by any transcript line or typed
   note, **When** the draft is shown, **Then** it carries a visible "no source — check"
   flag.
3. **Given** the clinician edits a statement, **When** they save, **Then** their edited
   text is marked as the clinician's own and no longer needs a source.

---

### User Story 4 - Speaker labels the clinician can correct (Priority: P2)

Transcript lines are labelled Clinician, Patient or Other (for example carer or
interpreter). The clinician can change any label, for one line or for all lines of a
speaker, and the next draft uses the corrected labels.

**Why this priority**: Who said what is clinically significant (a symptom the patient
reports versus a question the clinician asks); wrong attribution produces wrong notes.

**Independent Test**: Relabel a speaker in a test consultation, regenerate the draft, and
confirm statements are now attributed according to the new labels.

**Acceptance Scenarios**:

1. **Given** a telehealth consultation, **When** it is transcribed, **Then** the
   clinician's microphone is labelled Clinician and the call audio Patient by default.
2. **Given** an in-person consultation recorded with one microphone, **When** it is
   transcribed, **Then** each line gets a suggested label (Clinician or Patient) shown as a
   suggestion, lines the app can't judge are "Unassigned", and the clinician can confirm
   all suggestions at once or correct any line.
3. **Given** suggested (unconfirmed) labels, **When** the draft is written, **Then** the
   Mental state examination, Risk assessment, Impression and Plan sections use only lines
   confirmed as the clinician's or from the clinician's own microphone; suggested lines
   feed only the history sections, attributed as suggested.
4. **Given** the clinician changes a speaker's label, **When** they regenerate the draft,
   **Then** the new draft reflects the change, and edits the clinician already made to
   the note are kept.

---

### User Story 5 - Unreviewed drafts are obvious everywhere (Priority: P2)

A draft is marked "Unreviewed draft" until the clinician signs it off (feature 002). If
the clinician copies an unreviewed draft, the copy starts with a visible warning line, and
the app reminds them it has not been reviewed.

**Why this priority**: Prevents an unchecked machine draft entering the medical record
unnoticed (Constitution Principle III).

**Independent Test**: Copy a draft before and after sign-off and compare the clipboard
contents.

**Acceptance Scenarios**:

1. **Given** an unsigned draft, **When** the clinician views it, **Then** an "Unreviewed
   draft" banner is shown.
2. **Given** an unsigned draft, **When** the clinician copies it, **Then** the copied text
   begins with "UNREVIEWED DRAFT — not checked by the clinician" and the app shows a
   reminder.
3. **Given** a signed-off note, **When** it is copied, **Then** no warning is added.

### Edge Cases

- The patient mentions a diagnosis given by someone else ("my GP said I have bipolar"):
  recorded as the patient's report, attributed to the patient, never as the clinician's
  impression.
- The clinician thinks aloud ("could this be…?") without concluding: recorded only if
  the clinician states it as their impression; otherwise not placed in Impression.
- Medication names and doses spoken: recorded exactly as said, Australian names kept;
  misheard drug names are flagged for checking rather than corrected silently.
- Self-harm or harm-to-others content: recorded verbatim or closely paraphrased in Risk
  assessment with sources; never summarised as a risk level.
- Interpreter present: the interpreter's renderings are attributed to the interpreter
  role; the draft records what was interpreted, attributed to the patient via interpreter.
- Very short or mostly silent consultation: the draft says which sections were not
  discussed instead of padding.
- Notes model not yet downloaded: the existing waiting behaviour applies; no partial
  generic summary is shown as the note.
- Draft regenerated after the clinician edited it: the clinician's edits are kept and not
  overwritten (existing behaviour for edited notes).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: In the clinical edition, the draft MUST be a psychiatric consultation note
  in the department's template (default sections: Presenting complaint; History of
  presenting complaint; Relevant history with subsections Past psychiatric, Medical,
  Medications & allergies, Substance use, Social, Family, Forensic; Mental state
  examination; Risk assessment; Impression; Plan), replacing the meeting-style summary.
- **FR-002**: The note template (section names, order, and which sections are
  clinician-only) MUST be configurable by the department.
- **FR-003**: The draft MUST NOT contain diagnoses, differential diagnoses, risk ratings
  or levels, triage categories, investigations, medications or treatments unless the
  clinician stated them, and then only attributed to the clinician with a source.
- **FR-004**: The Mental state examination, Risk assessment, Impression and Plan sections
  MUST contain only the clinician's own spoken or typed content, quoted or closely
  paraphrased (grammar fixed, filler removed, standard terms such as "Affect: flat"); a
  statement reworded beyond that MUST carry the "check" flag; with none, they MUST be marked "To be completed by clinician" and left
  empty. Patient or carer statements about intended actions are recorded in the history
  sections, attributed to them, not in Plan.
- **FR-005**: Sections and Relevant history subsections whose topic was not discussed MUST
  say "Not discussed" and contain nothing else.
- **FR-006**: Every statement in the draft MUST link to at least one transcript line or
  typed-note source, or carry a visible "no source — check" flag.
- **FR-007**: Selecting a statement MUST highlight its sources and allow playing that part
  of the recording while the recording is kept.
- **FR-008**: Statements the clinician edits MUST be marked as clinician-authored and
  exempt from the source requirement.
- **FR-009**: Transcript lines MUST carry a speaker label of Clinician, Patient, Other
  (with role, e.g. carer, interpreter) or Unassigned; the clinician MUST be able to change
  labels per line and per speaker.
- **FR-010**: Telehealth consultations MUST default the clinician's microphone to
  Clinician and the call audio to Patient. For single-microphone consultations the app
  MUST suggest a label per line, show it as a suggestion until the clinician confirms or
  changes it, and let the clinician confirm all suggestions at once.
- **FR-010a**: Clinician-only sections (MSE, Risk, Impression, Plan) MUST be built only from
  lines confirmed as the clinician's or captured by the clinician's own microphone.
- **FR-011**: Regenerating a draft MUST use the current speaker labels and MUST keep
  clinician edits.
- **FR-012**: A draft MUST show "Unreviewed draft" until signed off; copying an unsigned
  draft MUST prefix the copied text with "UNREVIEWED DRAFT — not checked by the
  clinician" and show a reminder.
- **FR-013**: Drafts MUST use Australian English spelling and Australian clinical
  terminology and drug names.
- **FR-014**: Statements reporting what someone else said (a GP's diagnosis, a family
  member's account) MUST be attributed to that person, never presented as the clinician's
  finding.
- **FR-015**: Any change to the note prompts or template behaviour MUST be scored on the
  evaluation set before release (Constitution VI); this feature MUST ship with evaluation
  consultations covering FR-003–FR-005 and FR-014.

### Key Entities

- **Note template**: Department-set list of sections (name, order, guidance, whether
  clinician-only), versioned.
- **Draft statement**: A unit of text in a section, with its sources (transcript lines or
  typed notes), authorship (draft or clinician-edited) and source status (sourced / no
  source).
- **Speaker label**: Per transcript speaker and per line: Clinician, Patient, Other (role),
  or Unassigned; with a status of mic-certain, suggested or confirmed; editable.
- **Review state**: Unreviewed draft or signed off (from feature 002).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the evaluation set, 0 drafts contain a diagnosis, differential, risk
  rating, triage level, investigation or treatment the clinician did not state.
- **SC-002**: On the evaluation set, ≥ 95% of draft statements have a source that
  supports them, and 100% of the rest carry the "no source" flag.
- **SC-003**: On the evaluation set, 0 MSE, risk, impression or plan statements come from
  anyone other than the clinician.
- **SC-004**: Clinicians can review and finalise a draft for a 30-minute consultation in
  under 5 minutes on average in a pilot.
- **SC-005**: 100% of copies of unsigned drafts carry the warning line; 0 copies of
  signed-off notes do.
- **SC-006**: After relabelling a speaker, 100% of regenerated statements follow the new
  label.

## Assumptions

- The clinical edition, encryption, consent and sign-off (features 001 and 002) are in
  place; sign-off is the review step.
- The default template follows common Australian adult psychiatry consultation notes; the
  department will confirm or adjust it.
- Single-microphone in-person consultations rely on suggested labels confirmed by the
  clinician (clarified). A two-microphone setup (clinician and patient) is a likely later
  option and would make labels mic-certain, as telehealth already is.
- Referral and discharge letters are out of scope for this feature (later feature).
- The evaluation set (Constitution VI) will be built alongside this feature with
  simulated consultations; no real patient data is used.
- The local notes model stays as chosen by the clinical edition's catalog; this feature
  changes what it is asked to write and how drafts are checked and shown.
