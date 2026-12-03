# Feature Specification: Voice Diarisation for Single-Microphone Consultations

**Feature Branch**: `007-voice-diarization`
**Created**: 2026-12-03
**Status**: Draft
**Input**: User description: "Voice-based speaker diarization for single-microphone consultations. Today an in-person consultation recorded with one microphone (or an imported audio file) arrives as one track; speaker labels come only from the notes model guessing Clinician/Patient/Other from the text (spec 003 US4). Add on-device voice diarization: separate the single track into distinct voices (Speaker 1, Speaker 2, ...) from the audio itself, so each transcript line carries a voice cluster; the clinician maps voices to roles once (Clinician, Patient, Other/carer/interpreter) and every line of that voice follows. Text-based role suggestion then works per voice rather than per line. Must run fully offline on the clinician's computer (clinical edition egress rules, models from the allowed download hosts, installed at first run like the ASR models), work on CPU-only laptops in reasonable time, never send audio anywhere, keep the two-track telehealth behaviour (mic=Clinician, call=Patient) unchanged, and degrade honestly when it can't tell voices apart (overlapping speech, one voice) by leaving lines Unassigned rather than guessing."

## Clarifications

### Session 2026-12-03

- Q: Does confirming a voice as Clinician confirm all of that voice's lines for clinician-only sections? → A: Only lines the app placed in that voice with confidence are confirmed with the voice; lines placed with low confidence stay suggested until the clinician confirms them individually.
- Q: Can the clinician enrol their own voice so the app recognises "Clinician" automatically? → A: Yes, optional: the clinician's own voice only, stored encrypted on their computer, deletable from Settings.
- Q: What happens to a transcript line spoken by two people? → A: The line is split wherever the voice changes, so each piece has one voice; splitting happens before the draft is written, and the draft cites the split lines.
- Q: Can the department turn voice enrolment off? → A: No department setting; each clinician decides for themselves whether to enrol.
- Q: Does the patient's recording consent need to mention voice grouping? → A: Yes: the default consent wording gains one sentence saying voices are told apart on this computer to show who said what and nothing about a voice is kept afterwards; departments can still replace the wording.
- Q: Can grouping be run again, and on consultations recorded before this feature? → A: Yes: a "Group voices" action on any single-track consultation whose recording is kept; re-running replaces the grouping but keeps lines the clinician labelled or confirmed; an unedited draft is rewritten, an edited one is left for the clinician to regenerate.
- Q: What laptop is the speed target measured on? → A: The minimum: a 4-core laptop processor from 2021 or later, 16 GB RAM, no graphics card. Clinicians may have higher-end machines; the target is set at the minimum so it holds on all of them.

## Context

Feature 003 (User Story 4) gives every transcript line a speaker label: Clinician, Patient, Other
(carer, interpreter, …) or Unassigned. Telehealth consultations are certain by microphone. An in-person
consultation recorded with one microphone, or an imported audio file, is a single track: today the notes
model guesses a label for each line from the words alone, and the clinician confirms line by line. A
30-minute consultation has hundreds of lines, text alone often cannot tell a clinician's question from a
patient's statement, and nothing groups the lines of one person together.

This feature groups the lines of a single-track consultation by **voice**, from the sound itself, on the
clinician's computer. The clinician then labels each voice once instead of each line.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Lines are grouped by voice (Priority: P1)

After a single-microphone consultation ends (or an audio file is imported), the transcript shows which
voice said each line: "Speaker 1", "Speaker 2", and so on, numbered in order of first speech. Lines the
app cannot place with confidence show "Unassigned" instead of a guess.

**Why this priority**: Everything else in this feature builds on the grouping. On its own it already
lets the clinician read the transcript as a conversation and see who said what.

**Independent Test**: Record or import a two-person consultation from the evaluation set on a computer
with the network disconnected; confirm every line shows a voice or Unassigned, that the grouping matches
the reference speakers within the accuracy target, and that no network connection is attempted.

**Acceptance Scenarios**:

1. **Given** a single-microphone consultation between two people, **When** the recording ends,
   **Then** each transcript line is grouped as Speaker 1 or Speaker 2 (or Unassigned), with progress
   shown while grouping runs.
2. **Given** an imported audio file with three people speaking, **When** it is transcribed, **Then**
   lines are grouped into three voices.
3. **Given** a stretch where two people talk over each other, **When** the app cannot tell whose line
   it is, **Then** that line is Unassigned, never placed in a voice by guess.
4. **Given** a recording in which only one voice speaks, **When** grouping finishes, **Then** all lines
   are grouped as Speaker 1 and the app does not invent a second speaker.
5. **Given** a telehealth (two-track) consultation, **When** it is transcribed, **Then** no voice
   grouping runs and the existing labels apply unchanged (clinician's microphone = Clinician, call
   audio = Patient).

---

### User Story 2 - Label each voice once (Priority: P1)

The clinician assigns a role to a voice — Clinician, Patient, or Other with a role such as carer or
interpreter — and every line of that voice takes it. They can still change any single line.

**Why this priority**: This is the time saving clinicians feel: one or two choices per consultation
instead of confirming hundreds of lines, and the labels drive which lines feed the clinician-only note
sections (003 FR-010a).

**Independent Test**: In a grouped two-voice consultation, set Speaker 1 to Clinician and Speaker 2 to
Patient; confirm every line follows, change one line back, regenerate the draft, and confirm the note's
attribution follows the labels and the single-line change.

**Acceptance Scenarios**:

1. **Given** a grouped consultation, **When** the clinician sets Speaker 1 to Clinician, **Then** every
   line grouped as Speaker 1 shows Clinician, from one action.
2. **Given** voice labels have been set, **When** the clinician changes a single line to another role,
   **Then** only that line changes and it keeps its own label if the voice is relabelled later.
3. **Given** the clinician relabels a voice, **When** they regenerate the draft, **Then** the new draft
   follows the new labels and the clinician's edits to the note are kept (003 FR-011).
4. **Given** voice labels are set, **When** the draft is written, **Then** clinician-only sections use
   lines of the Clinician voice only as allowed by FR-008 below.

---

### User Story 3 - Role suggestions per voice (Priority: P2)

Before the clinician labels anything, the app suggests a role for each voice from what that voice said
(for example, the voice that asks the questions and conducts the examination is suggested as Clinician).
Suggestions are shown as suggestions, exactly as in 003, until the clinician confirms them.

**Why this priority**: Saves the last few seconds of labelling and makes the suggestion more reliable,
because it judges a whole voice rather than one isolated line. The feature is useful without it.

**Independent Test**: On evaluation consultations, check that suggestions are per voice, shown as
suggestions, never treated as confirmed, and that "Confirm all" confirms them.

**Acceptance Scenarios**:

1. **Given** a grouped consultation with no labels, **When** grouping finishes, **Then** each voice
   shows a suggested role, and lines of that voice show it as a suggestion.
2. **Given** suggested voice roles, **When** the clinician chooses "Confirm all", **Then** the voice
   roles become confirmed; Unassigned lines stay Unassigned.
3. **Given** the suggestion cannot decide a voice's role, **When** it finishes, **Then** that voice is
   left without a suggested role rather than given a guess.

---

### User Story 4 - Voice grouping is set up with the other models (Priority: P2)

The models voice grouping needs are installed by first-run setup alongside the speech and notes models
(feature 006): downloaded once from the approved hosts, verified, resumable, and re-checkable from
Settings. Without them, single-microphone consultations behave exactly as they do today.

**Why this priority**: Required to ship, but it reuses the setup flow that already exists.

**Independent Test**: On a fresh install with only the approved hosts reachable, run setup and confirm
the voice grouping model is downloaded, verified and listed; block the hosts and confirm setup names the
hosts IT must allow; remove the model and confirm consultations fall back to per-line suggestions.

**Acceptance Scenarios**:

1. **Given** a fresh install, **When** setup reaches the models step, **Then** the voice grouping model
   is downloaded from the approved hosts only, shown with its size, and verified.
2. **Given** the voice grouping model is missing or fails verification, **When** a single-microphone
   consultation ends, **Then** the transcript uses 003's per-line suggestions and says voice grouping is
   unavailable and how to restore it.

---

### User Story 5 - The clinician's voice is recognised automatically (Priority: P3)

A clinician may choose to enrol their own voice once, by reading a short passage. From then on, in
every single-microphone consultation, the voice that matches theirs is labelled Clinician without them
doing anything. Enrolment is optional, explained before it starts, and can be deleted at any time.

**Why this priority**: Removes the last manual step for the most common case, but the feature delivers
its value without it, and it stores a voiceprint, so it must stay opt-in.

**Independent Test**: Enrol a clinician's voice; run evaluation consultations with that clinician and
confirm their voice is labelled Clinician automatically; run consultations with a different clinician
and confirm no voice is labelled Clinician automatically; delete the enrolment and confirm it is gone
and no longer used.

**Acceptance Scenarios**:

1. **Given** a clinician who has not enrolled, **When** they open voice enrolment in Settings, **Then**
   they see what will be stored, where, that it never leaves the computer, and how to delete it, and
   must agree before recording.
2. **Given** an enrolled clinician, **When** a single-microphone consultation is grouped and one voice
   matches theirs with confidence, **Then** that voice is labelled Clinician as confirmed, and its
   confident lines follow (FR-008).
3. **Given** an enrolled clinician, **When** no voice matches with confidence, **Then** no voice is
   labelled Clinician automatically and per-voice suggestions apply (User Story 3).
4. **Given** an enrolled clinician, **When** they delete their enrolment, **Then** the stored voiceprint
   is removed from the computer and is not used for any later consultation; labels already set in past
   consultations are unchanged.
5. **Given** a voice was labelled Clinician automatically, **When** the clinician changes it, **Then**
   their choice wins, as for any voice label.

---

### Edge Cases

- **Overlapping speech**: lines where two voices overlap are Unassigned unless one voice clearly
  dominates.
- **Question and answer in one line** ("How have you been sleeping? Not well."): split into a Clinician
  line and a Patient line at the voice change (FR-001a).
- **Voice change in the middle of a word or with no pause**: the split falls on the nearest word
  boundary; if the app cannot tell which words belong to which voice, the whole line is Unassigned.
- **Very short utterances** ("yes", "mm"): placed in a voice only when the app is confident; otherwise
  Unassigned.
- **Similar voices** (e.g. parent and adult child): the app may merge them into one voice; the clinician
  can split a voice by relabelling lines individually. Accuracy targets are measured with such pairs in
  the evaluation set.
- **More people than the app can separate**: beyond the supported number of voices (Assumptions), extra
  speech is Unassigned rather than merged into the wrong person.
- **Interpreter present**: the interpreter is a separate voice; labelling it Other (interpreter) keeps
  003's attribution rules ("patient via interpreter").
- **Clinician steps out and someone else speaks**: a new voice appears; it is not assumed to be anyone.
- **Background noise, TV, a phone on speaker**: grouped as its own voice or Unassigned; never merged
  into the patient or clinician by default.
- **Recording deleted before grouping runs** (retention, sign-off, 002): grouping cannot run and "Group
  voices" is not offered; lines keep 003's per-line suggestions and the transcript says why.
- **Re-grouping after a poor result** (two similar voices merged): "Group voices" runs again; the
  clinician's own labels are kept (FR-009a).
- **Long consultations** (e.g. 90 minutes): grouping still completes, with progress, and can be cancelled
  without losing the transcript.
- **App closed during grouping**: grouping restarts from the beginning the next time the consultation is
  opened, while the recording is still kept.
- **Clinician already confirmed per-line labels before grouping finished**: their confirmed labels are
  kept; voice labels never overwrite a confirmed line, and a confirmed line is never split.
- **Enrolled clinician absent** (a colleague uses the consultation room): no voice matches, so none is
  labelled Clinician automatically.
- **Two enrolled-looking voices** (the match is close for more than one voice): no voice is labelled
  automatically.
- **Enrolment recorded in a noisy room or too short**: enrolment is rejected with a reason and can be
  repeated; a poor enrolment is never saved.
- **Clinician's voice changes** (illness, new microphone): matches may fail; the clinician can re-enrol,
  which replaces the old voiceprint.
- **Low-power laptop or battery**: grouping runs after the consultation, in the background, and never
  slows live transcription during a consultation.
- **Back-to-back consultations**: grouping of the previous consultation continues during the next
  recording at the lowest priority, so its draft is usually ready within minutes; it waits only while live
  transcription is falling behind.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: For single-track consultations (one microphone, or an imported audio file), the app MUST
  group transcript lines by voice from the audio, labelling voices "Speaker 1", "Speaker 2", … in order of
  first speech.
- **FR-001a**: Where the voice changes within a transcript line, the app MUST split the line at the
  change so each resulting line has one voice (or is Unassigned). Splitting MUST keep the words, their
  order and their times, and MUST happen before the draft is written, so the draft's sources (003
  FR-006) point to the split lines. The draft for a single-track consultation MUST be written after
  grouping finishes, or immediately when grouping is unavailable, fails or is cancelled (FR-013).
- **FR-002**: Voice grouping MUST run entirely on the clinician's computer. Audio, transcripts and any
  derived voice characteristics MUST NOT leave the computer (Constitution Principle I; feature 001).
- **FR-003**: A line the app cannot place in one voice with confidence (overlap, too short, unclear)
  MUST be Unassigned. The app MUST NOT assign a line to a voice by guess, and MUST NOT invent voices when
  only one person speaks.
- **FR-004**: Two-track (telehealth) consultations MUST keep 003's behaviour unchanged: the clinician's
  microphone is Clinician and the call audio is Patient, and voice grouping does not run.
- **FR-005**: The clinician MUST be able to assign a role (Clinician, Patient, or Other with a role) to a
  voice in one action, and every line of that voice MUST take the role, except lines the clinician has
  labelled individually.
- **FR-006**: The clinician MUST be able to change the label of any single line; a line's own label
  MUST take precedence over its voice's label and MUST survive later changes to the voice's label.
- **FR-007**: For each voice that has no role yet (including after an enrolment match labels another
  voice), the app MUST suggest a role from what that voice said, shown as a suggestion until confirmed
  (003 FR-010). "Confirm all" MUST confirm suggested voice
  roles. A voice the suggestion cannot judge MUST be left without a suggested role.
- **FR-008**: Clinician-only note sections (003 FR-010a) MUST use a line only when it is confirmed as
  the clinician's. Confirming a voice as Clinician MUST confirm only the lines the app placed in that
  voice with confidence; lines placed with low confidence MUST stay suggested, be visibly marked, and be
  confirmable individually or all at once by the clinician.
- **FR-009**: Grouping MUST start automatically when a single-track consultation's recording ends or an
  imported file has been transcribed, MUST show progress, MUST be cancellable, and MUST NOT slow live
  transcription of a consultation in progress: while a recording is active, grouping uses one thread at
  the lowest priority and stops whenever live transcription falls behind, continuing once it has caught
  up or the recording ends.
- **FR-009a**: Any single-track consultation whose recording is kept — including consultations recorded
  before this feature, and those whose grouping failed, was cancelled or ran without the model — MUST
  offer a "Group voices" action. Re-running MUST replace the voice grouping but MUST keep every line the
  clinician labelled or confirmed. It MUST NOT merge, split or remove any line that a draft cites, so
  the draft's sources stay valid; other lines MAY be split. Afterwards an unedited draft MUST be rewritten; an
  edited draft MUST be left as it is, and the clinician can regenerate it (003 FR-011).
- **FR-010**: Grouping MUST be possible only while the consultation's recording is kept (feature 002);
  when the recording has been deleted the app MUST say grouping is unavailable for that consultation.
- **FR-011**: Voice grouping MUST NOT keep any voice characteristics beyond the consultation they came
  from, except the enrolled clinician's own voiceprint (FR-011a). The app MUST NOT recognise anyone else
  across consultations, and MUST NOT store voiceprints of patients or other speakers.
- **FR-011a**: The clinician MAY enrol their own voice. Enrolment MUST be opt-in, preceded by an
  explanation of what is stored, where, and how to delete it, and an explicit agreement. Only one
  voiceprint, the clinician's own, MAY be stored per clinician profile on the computer. Whether to enrol
  is the clinician's own decision; the department policy file (feature 002) has no enrolment setting.
- **FR-011b**: The enrolled voiceprint MUST be encrypted at rest with the computer's keystore (feature
  002), MUST never leave the computer, MUST NOT be included in exports, letters or copies, and MUST be
  deletable from Settings in one action; deletion MUST remove it from disk.
- **FR-011c**: When an enrolled voiceprint exists and exactly one voice in a consultation matches it
  with confidence, that voice MUST be labelled Clinician as confirmed (subject to FR-008 for its lines).
  When no voice, or more than one voice, matches with confidence, no voice MUST be labelled
  automatically.
- **FR-011d**: Enrolment MUST reject recordings too short or too noisy to be reliable, with a reason,
  and re-enrolment MUST replace the previous voiceprint.
- **FR-012**: The voice grouping model MUST be installed by first-run setup (feature 006): downloaded
  once from the approved hosts, size shown, verified, resumable, and re-checkable from Settings; not
  bundled in installers.
- **FR-013**: When voice grouping is unavailable (model missing or unverified, recording deleted,
  grouping failed or cancelled), the app MUST fall back to 003's per-line suggestions, MUST say that
  voice grouping did not run and why, and MUST offer "Group voices" once grouping becomes possible
  (FR-009a).
- **FR-014**: Voice labels and line labels MUST be stored with the consultation under feature 002's
  protection (encrypted at rest, deleted with the consultation).
- **FR-015**: The audit log MUST record voice grouping run, voice relabelled, line relabelled, voice
  enrolled, enrolment deleted and voice matched automatically, with counts only, never content or names (feature 002).
- **FR-016**: Regenerating a draft MUST use the current voice and line labels and MUST keep clinician
  edits (003 FR-011).
- **FR-017**: The evaluation set MUST include single-microphone consultations with known speakers
  (two-person, three-person with carer or interpreter, similar voices, overlapping speech, an enrolled
  clinician and a non-enrolled clinician) and grouping and matching accuracy MUST be scored on it before
  release (Constitution VI).
- **FR-018**: The default recording consent wording (feature 002) MUST state, in one sentence, that
  voices are told apart on this computer to show who said what and that nothing about a voice is kept
  afterwards. A department's own consent wording in the policy file replaces the default as today.

### Key Entities

- **Voice**: One distinct speaker found in a single-track consultation; a number in order of first
  speech, an optional role (Clinician, Patient, Other with role) with status suggested or confirmed. Exists
  only within its consultation.
- **Line voice**: Which voice a transcript line (after splitting at voice changes) belongs to, or Unassigned, with whether the app was
  confident (only confident lines are confirmed when their voice is confirmed).
- **Clinician voiceprint**: The enrolled clinician's own voice characteristics, one per clinician
  profile; encrypted, local only, deletable; records when it was enrolled. Never created for anyone
  else.
- **Speaker label** (from 003, extended): a line's effective role is its own label if set, else its
  voice's role, else Unassigned; status mic-certain, suggested or confirmed.
- **Grouping run**: For one consultation: state (waiting, running, done, failed, cancelled), progress,
  and the reason when it did not run.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the evaluation set's single-microphone consultations, ≥ 90% of speech time placed in a
  voice is placed in the correct speaker's voice.
- **SC-002**: On the evaluation set, ≤ 10% of lines are Unassigned in two-person consultations without
  overlapping speech.
- **SC-003**: On the evaluation set, 0 lines from a non-clinician speaker reach a clinician-only section
  of the draft after the clinician has labelled voices as suggested by the app and confirmed them.
- **SC-004**: For a 30-minute consultation on the minimum laptop (Assumptions), voice grouping finishes
  within 5 minutes of the recording ending, without a graphics card; higher-end computers finish no
  slower.
- **SC-005**: Clinicians label the speakers of a 30-minute single-microphone consultation in under 30
  seconds, compared with labelling line by line today.
- **SC-006**: With the network disconnected, voice grouping works for 100% of consultations whose
  recording is kept, and 0 network connections are attempted by it.
- **SC-007**: 100% of telehealth consultations keep the microphone-based labels unchanged.
- **SC-008**: On the evaluation set, an enrolled clinician's voice is labelled Clinician automatically in
  ≥ 90% of their consultations, and a voice is labelled Clinician automatically in 0 consultations where
  the enrolled clinician does not speak.
- **SC-009**: After deleting an enrolment, 0 voiceprint data remains on the computer.

## Assumptions

- Grouping runs after the consultation ends (or after an imported file is transcribed), not live; the
  live transcript during a single-microphone consultation shows no voice grouping.
- Up to 6 distinct voices per consultation are supported; typical consultations have 2–3.
- The minimum laptop for the speed target is a 4-core laptop processor from 2021 or later with 16 GB
  RAM and no graphics card. Clinicians may use higher-end computers; grouping needs no graphics card
  but may use one when present.
- The model or models used for grouping come from the existing approved model catalog and hosts; adding
  them to the catalog follows the same approval and checksum process as the speech and notes models.
- Disk space for the grouping model is small relative to the existing models (well under 1 GB); setup's
  disk-space check includes it.
- Voice enrolment is per clinician profile on the computer (the same profile that holds their display
  name for sign-off, feature 006); a shared workstation with several clinician profiles has one
  voiceprint per profile.
- Splitting or merging voices by hand is out of scope for this feature; the clinician corrects grouping
  mistakes by relabelling lines.
- The upstream (non-clinical) edition may later reuse voice grouping, but this feature targets the
  clinical edition.
