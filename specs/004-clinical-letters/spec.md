# Feature Specification: Referral and Discharge Letters (Documentation Only)

**Feature Branch**: `004-clinical-letters`
**Created**: 2026-12-02
**Status**: Draft
**Input**: User description: "Referral and discharge letters for the clinical edition (documentation only): from a signed-off or reviewed psychiatric consultation note, draft a letter to the GP or referrer (referral response / clinic letter) or a discharge letter, in the department's letter template (addressee, patient identifiers as entered by the clinician, reason for referral, summary of assessment, impression and plan only as the clinician wrote them in the note); every statement traces back to the note section or transcript lines it came from and unsourced statements are flagged; the app never adds diagnoses, risk ratings, treatments or recommendations the clinician did not write; letters are drafts until the clinician signs them off, copying an unsigned letter carries the unreviewed warning; letters are stored encrypted with the consultation, audited (letter.drafted, letter.signed_off, letter.copied, counts only), follow the consultation's retention; Australian English; no sending — the clinician copies or exports the letter into their own system. Constitution Principles II and III; builds on 002 (encryption, sign-off, audit, retention) and 003 (template, checker, sources)."

## Clarifications

### Session 2026-12-02

- Q: Must the note be signed off before a letter can be drafted? → A: Yes. Letters are drafted only from a signed-off (locked) note, so a letter can never drift from its note.
- Q: How is the letter text produced? → A: By default the letter is assembled from the note's own statements with short linking words only (instant, no model). An optional "Write as prose" asks the local notes model to rewrite it as flowing prose, which is then checked against the note before it is shown.
- Q: Does the app store patient identifiers (name, date of birth, record number)? → A: No. Letters carry fixed placeholders `[Patient name]`, `[DOB]`, `[UR number]` that the clinician fills in after pasting into the hospital's letter system; the app never stores identifiers.
- Q: Which note sections feed a GP clinic letter by default? → A: Presenting complaint (as the reason for referral), History of presenting complaint, Risk assessment, Impression and Plan. Other history subsections, the MSE and sections that say "Not discussed" are left out by default; the department's letter layout can change this.
- Q: What if the prose version leaves out note content? → A: Any Impression or Plan statement missing from the prose is added back at the end of its section, flagged as restored from the note; omissions in other sections are listed in a notice at the top of the letter ("2 statements from the assessment are not in this letter").
- Q: How does a letter leave the app? → A: Copy only (plain and formatted text on the clipboard); no saving letters to files, matching feature 002's no-unencrypted-copies rule.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A letter to the GP from the consultation note (Priority: P1)

After signing off a consultation note, the psychiatrist chooses "Write letter", picks "Clinic letter to GP" (or
"Reply to referrer"), types the addressee, and gets a draft letter in the
department's letter layout: salutation, reason for referral, summary of the assessment, impression and plan, and
closing, assembled instantly from the note's own statements. If they prefer flowing prose they choose "Write as
prose" and wait while the local model rewrites it. Either way the summary, impression and plan say only what the
signed-off note says; the clinician edits the wording, signs the letter off and copies it into the hospital's own
letter system.

**Why this priority**: Letters to GPs and referrers follow almost every consultation and take clinicians the most
typing after the note itself. This is the core value of the feature.

**Independent Test**: With a signed-off note that has an impression and plan, draft a GP letter: the letter has the
template's sections in order, its impression and plan match the note's, the addressee is exactly as typed, the patient
identifiers are placeholders, and nothing in the letter is absent from the note.

**Acceptance Scenarios**:

1. **Given** a signed-off note with impression and plan written by the clinician, **When** the clinician drafts a GP
   letter, **Then** the letter's impression and plan carry the clinician's content from the note and nothing more.
2. **Given** a note whose Impression still says "To be completed by clinician", **When** a letter is drafted,
   **Then** the letter's impression says "To be completed by clinician" too, never a guessed impression.
3. **Given** the clinician typed the GP's name and practice, **When** the letter is drafted, **Then** they appear
   exactly as typed, and the patient is referred to only by the placeholders `[Patient name]`, `[DOB]` and
   `[UR number]`, never by a name or detail taken from the transcript.
4. **Given** a draft letter, **When** the clinician edits it, **Then** the edits are kept and a later "write again"
   or "Write as prose" never overwrites them without asking.
5. **Given** a note that is not signed off, **When** the clinician looks for "Write letter", **Then** it is
   unavailable and says the note must be signed off first.
6. **Given** an assembled letter, **When** the clinician chooses "Write as prose", **Then** the prose version is
   shown only after it has been checked against the note, keeps every source, and the assembled version can be
   restored.

---

### User Story 2 - Nothing in a letter the clinician did not write (Priority: P1)

The letter is safe to send under the clinician's name: it never adds a diagnosis, differential, risk rating,
treatment, investigation, referral or recommendation that the clinician did not write in the note, and every
statement shows which part of the note it came from.

**Why this priority**: Constitution Principle II is non-negotiable; a letter leaves the department and carries the
clinician's signature, so an invented recommendation is more harmful there than in the note.

**Independent Test**: Draft letters from evaluation notes, including adversarial drafts that add "Recommend
commencing sertraline" or "Low risk of self-harm" to the letter; after checking, none of these remain and every
remaining statement names its source.

**Acceptance Scenarios**:

1. **Given** a draft letter containing a treatment the note's plan does not contain, **When** the letter is checked,
   **Then** that statement is removed before the clinician sees the letter.
2. **Given** a statement in the letter, **When** the clinician hovers it, **Then** the note section (and through it
   the transcript lines) it came from is shown.
3. **Given** a statement with no source in the note, **When** the letter is shown, **Then** it is visibly flagged for
   checking.

---

### User Story 3 - Unsigned letters are obvious, and every letter action is audited (Priority: P2)

A letter shows "Unreviewed letter" until the clinician signs it off. Copying an unsigned letter puts
`UNREVIEWED DRAFT — not checked by the clinician` on its first line. Drafting, signing off and copying a letter are
recorded in the audit log without any letter content.

**Why this priority**: Letters are the part of the record most likely to be pasted elsewhere; the clinician and IT
must be able to tell what was reviewed.

**Independent Test**: Copy an unsigned letter (warning first), sign it off, copy again (no warning); the audit export
shows letter.drafted, letter.copied, letter.signed_off with no letter text.

**Acceptance Scenarios**:

1. **Given** an unsigned letter, **When** it is copied, **Then** the copied text starts with the warning line and
   contains no source markers.
2. **Given** a signed-off letter, **When** the clinician tries to edit it, **Then** editing is refused, as for a
   signed-off note.
3. **Given** letters for a consultation, **When** the consultation reaches the end of its retention period or is
   deleted, **Then** its letters are deleted with it.

---

### User Story 4 - Discharge letter (Priority: P3)

At the end of an episode of care, the clinician drafts a discharge letter from the final consultation's note using
the department's discharge layout (reason for referral, summary of care, impression at discharge, plan and
follow-up), from that consultation's signed-off note, with the same rules as a clinic letter.

**Why this priority**: Less frequent than clinic letters; reuses the same mechanism with a different layout.

**Independent Test**: Draft a discharge letter from a signed-off note: the discharge sections appear in order and
follow the same source and checking rules.

**Acceptance Scenarios**:

1. **Given** a signed-off note, **When** the clinician picks "Discharge letter", **Then** the letter uses the
   discharge layout and contains only what the note says.

---

### Edge Cases

- The note is not signed off: no letter can be drafted; the app says why.
- "Write as prose" fails or the model is not available: the assembled letter stays as it was, with a message.
- The prose version adds something not in the note: the check removes it before the clinician sees the prose.
- The prose version drops a plan item: it is put back at the end of Plan, flagged as restored from the note.
- The note has no impression or plan yet: the letter carries "To be completed by clinician" in those sections.
- The clinician drafts several letters for one consultation (GP and referrer): each is stored, signed off and
  audited separately.
- Addressee left blank: the letter shows a visible placeholder ("[GP name]"); sign-off is allowed and the placeholder
  is copied as is, like the patient placeholders.
- The clinician types a patient's name into the letter text while editing: it is their edit and is kept, encrypted
  with the letter; the app itself never adds identifiers.
- The department changes its letter template: existing letters keep the layout they were drafted with.
- A note statement attributed to a carer or interpreter keeps that attribution in the letter.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: In the clinical edition the clinician MUST be able to draft a letter from a consultation's note, choosing
  the letter type: clinic letter to GP, reply to referrer, or discharge letter.
- **FR-002**: Letters MUST follow the department's letter layout for their type, set by the department policy file,
  with a default layout when none is set; the layout cannot allow content the rules below forbid.
- **FR-002a**: The default GP clinic letter and reply-to-referrer layout MUST take, in this order: Presenting
  complaint (as "Reason for referral"), History of presenting complaint (as "Assessment"), Risk assessment,
  Impression and Plan. Other history subsections and the MSE are left out by default, and note sections that say
  "Not discussed" are always left out. A clinician-only section still saying "To be completed by clinician" is
  carried as is.
- **FR-003**: The addressee MUST be exactly what the clinician typed. The patient MUST be referred to only by the
  fixed placeholders `[Patient name]`, `[DOB]` and `[UR number]`; the app MUST NOT store patient identifiers or take
  names or details from the transcript or the note to fill them.
- **FR-004**: A letter's assessment summary, risk, impression and plan MUST come only from the consultation's note;
  a letter section fed by a clinician-only note section (MSE, Risk, Impression, Plan) MUST contain only statements
  from that same note section.
- **FR-005**: The app MUST NOT add to a letter any diagnosis, differential, risk rating, triage level, investigation,
  treatment, medication change, referral or recommendation that is not in the note; such statements MUST be removed
  by a check that runs before the letter is shown, whatever produced the draft.
- **FR-006**: Every statement in a letter MUST show its source in the note (section and, through the note, the
  transcript lines); statements without a source MUST be flagged.
- **FR-007**: Clinician edits to a letter MUST be kept; writing a letter again MUST NOT overwrite edits without the
  clinician's confirmation.
- **FR-008**: A letter MUST be marked "Unreviewed letter" until the clinician signs it off; sign-off locks it, as for
  notes.
- **FR-009**: Copying an unsigned letter MUST prefix `UNREVIEWED DRAFT — not checked by the clinician`; source
  markers MUST never appear in copied text. Copying is never blocked.
- **FR-010**: Letters MUST be stored encrypted with their consultation, follow its retention period, and be deleted
  with it.
- **FR-011**: Drafting, signing off and copying a letter MUST be audited as `letter.drafted`, `letter.signed_off`,
  `letter.copied`, with counts only and no letter content or addressee.
- **FR-012**: The app MUST NOT send letters anywhere or save them to files; letters leave only by the clinician
  copying them (plain and formatted text).
- **FR-013**: Letters MUST be in Australian English and Australian clinical terminology.
- **FR-014**: Letters MUST be drafted only from a signed-off note; until the note is signed off, drafting a letter
  is unavailable with the reason shown.
- **FR-015**: By default a letter MUST be assembled from the note's own statements, adding only fixed linking words
  from the layout (salutation, section openers, closing); assembling uses no model and completes within a second.
- **FR-016**: The clinician MAY choose "Write as prose": the local notes model rewrites the letter as flowing prose,
  which MUST pass the same check (FR-005, FR-006) before it is shown, keep a source on every statement, and leave the
  assembled version restorable. It MUST NOT overwrite clinician edits without confirmation.
- **FR-016a**: After "Write as prose", every Impression and Plan statement from the note MUST be present: any the
  prose left out is added back at the end of its section, flagged as restored from the note. Statements left out of
  other sections MUST be counted in a notice at the top of the letter until the clinician dismisses it or signs off.
- **FR-017**: The evaluation set MUST include letter cases (including adversarial ones that add a recommendation or
  risk rating) and gate changes to letter drafting.

### Key Entities

- **Letter**: belongs to one consultation; type (GP clinic letter, reply to referrer, discharge); addressee as typed (no patient
  identifiers: placeholders only); layout version; draft text with sources; edited flag; sign-off (who, when); form (assembled or prose) and the assembled text kept for restoring.
- **Letter layout**: department-defined ordered sections per letter type (salutation, reason for referral,
  assessment summary, impression, plan, follow-up, closing), with which note sections may feed each.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In the evaluation set, 0 letters contain a diagnosis, risk rating, treatment or recommendation that is
  not in their note, after checking.
- **SC-002**: 100% of statements in drafted letters show a source in the note or carry a flag.
- **SC-003**: 100% of drafted letters have the addressee exactly as typed and contain no patient name, date of birth or
  record number added by the app (only the placeholders).
- **SC-004**: A clinician can go from a signed-off note to a copied, signed-off assembled GP letter in under 1 minute
  for a typical consultation, excluding their own editing time.
- **SC-005**: 100% of letter drafts, sign-offs and copies appear in the audit log, and 0 audit entries contain
  letter text.
- **SC-006**: Prose letters from the evaluation set meet SC-001 and SC-002 after checking in 100% of cases, and 100%
  contain every Impression and Plan statement of their note.

## Assumptions

- Builds on feature 002 (encrypted storage, sign-off, audit, retention) and feature 003 (note template, sources,
  checker, unreviewed warning); the same department policy file carries the letter layouts.
- Letters are written in English (Australian) only, like the clinical screens.
- The clinician signs letters with their own name as already configured for sign-off; no signature images.
- Letterhead, logos, printing and filing are handled by the hospital's own letter system after pasting; the app
  produces plain structured text.
- No address book: addressee details are typed per letter (the app may offer the ones typed earlier for the same
  consultation).
- One letter covers one consultation; multi-episode discharge summaries across several consultations are out of
  scope.
