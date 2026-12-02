# Research: Referral and Discharge Letters

**Feature**: `004-clinical-letters` | **Date**: 2026-12-02

## 1. What exists (features 002, 003)

- The signed-off note is Markdown in `notes.enhanced`: template sections (`##`/`###`), one bullet per statement, each
  ending with markers `⟦L3,N1⟧` (sources), `⟦?⟧` / `⟦check⟧` (flags); `<!-- template:v -->` at the end.
  `parseDraft()` / `serializeDraft()` / `stripMarkers()` in `shared/draftMarkers.ts`.
- `draft_sources` maps `L<n>` → segment, `N<n>` → typed-note range per consultation; `notes:sources` shows them.
- Sign-off (`signoffs` table) locks the note; retention deletes the consultation row and everything that cascades
  from it; the audit log takes fixed actions with counts only.
- The checker (`psychCheck.ts`) and judgement lexicon (`judgementLexicon.ts`) already decide whether a statement adds
  a diagnosis, risk grade, triage, investigation, treatment or recommendation not present in its source text.
- Share: `share:copy` builds clipboard text and HTML in the main process; clinical copies use `outgoingDraft()`
  (warning line + markers stripped). The clinical edition has no file export for notes (feature 002).

## 2. Assembling a letter (default, no model)

- **Decision**: `assembleLetter(note, layout, addressee, meta)` is a pure function. It parses the signed-off note,
  takes each layout section's note sections in order (FR-002a), drops "Not discussed" statements and sections left
  empty by that, keeps "To be completed by clinician", and writes the letter with only the layout's fixed linking
  text (salutation, opening sentence with the placeholders, section headings, closing with the signing clinician's
  name). Each letter statement is a note statement verbatim, marked with a letter source `⟦S4⟧` that points to that
  note statement.
- **Rationale**: Principle II holds by construction; instant (SC-004 < 1 minute); fully testable without a model.
- **Alternatives**: copying note markers (`⟦L3⟧`) straight into the letter — loses which note section a statement
  came from and breaks when the note's line numbering is not the letter's; a model-only letter — slow and needs
  checking for every letter.

## 3. Letter sources and markers

- **Decision**: Every letter has a frozen snapshot of the note statements it may cite, numbered `S1…Sn` in note
  order: section id, statement text, the note's own markers. Stored in `letter_sources`. Letter markers are
  `⟦S4⟧`, `⟦S4,S5⟧`; flags `⟦?⟧`, `⟦check⟧`, and new `⟦restored⟧` (prose left out an Impression/Plan statement that
  was put back). Hover on a letter chip shows the note section and statement, and through its `L`/`N` markers the
  transcript lines (existing `draft:sources`).
- A note statement the clinician edited before sign-off has no transcript markers; its chip says "Written by the
  clinician in the note" (its source is the signed note itself).
- The editor's marker grammar (`shared/markdown.ts` `MARKER_AT`) is extended with `S<n>` and `restored`.
- **Rationale**: The note is locked (Q1), so the snapshot never goes stale; the chain letter → note → transcript is
  explicit (FR-006).

## 4. "Write as prose" (optional, model)

- **Decision**: A letter prompt lists the snapshot statements numbered `S1…`, grouped by the layout's sections, and
  asks for flowing prose per section, each sentence ending with the `⟦S…⟧` it came from; same forbidden categories
  as the note prompt; patient referred to only as "[Patient name]"; no greeting/closing (the layout adds them). The
  model's output goes through `checkLetter()`:
  1. Parse paragraphs per section into sentence units ending with a marker; unknown sections dropped; layout order
     restored.
  2. Resolve `S` refs; non-existent refs dropped; no ref → `⟦?⟧`.
  3. Judgement lexicon against the cited statements' text: an unsupported diagnosis, risk grade, triage,
     investigation, treatment or recommendation → sentence removed (count only in logs).
  4. A sentence in a clinician-only letter section (one fed by MSE, Risk, Impression or Plan) may cite only
     statements of that same note section; otherwise removed (Constitution II: risk and MSE wording stays the
     clinician's).
  5. Paraphrase distance against cited statements (threshold from 003, 0.6) → `⟦check⟧`.
  6. Identifier guard: a capitalised name, date-of-birth pattern or record-number pattern that is not in the cited
     statements' text, the addressee, the signing clinician's name or the placeholders → sentence removed (so
     "Dr Nguyen" as addressee or a suburb already in the note stays).
  7. Completeness (FR-016a): every Impression and Plan snapshot statement not cited by any kept sentence is appended
     to its section verbatim with `⟦S…,restored⟧`; missing statements of other sections are counted for the notice.
- Runs on the notes model queue like drafting, with the letter's stored `layout_version`; the assembled text is kept
  for "Restore assembled". Both "Write as prose" and "Restore assembled" ask before replacing a letter the
  clinician has edited (FR-007).
- **Rationale**: Same deterministic safety net as 003; omissions of what the GP acts on are fixed, not just reported.

## 5. Storage

- **Decision**: New tables in the encrypted DB (feature 002): `letters` (id, meeting_id → meetings ON DELETE CASCADE,
  kind, addressee, layout_version, form, body, assembled, edited, omitted, created_at, signed_at, signed_by) and
  `letter_sources` (letter_id → letters ON DELETE CASCADE, marker, section_id, text, note_markers). Retention and
  "delete consultation" therefore remove letters (FR-010) with no new purge code; a test proves it.
- No patient identifiers are stored by the app (Q1); a clinician's own edits are kept as typed.

## 6. Copy only

- **Decision**: `share:copy-letter(letterId)` in the main process: `outgoingDraft(body, signed)` (warning first when
  unsigned, markers stripped) → clipboard text + HTML; audit `letter.copied`. No save-to-file path exists (Q4).

## 7. Letter layouts in policy

- **Decision**: `policy.json` gains `letterLayouts: { gp, referrer, discharge }`, each `{ version, salutation,
  opening, closing, sections: [{ id, heading, from: [noteSectionIds] }] }`. Validation: `from` ids must exist in the
  note template; linking text may contain only the placeholders and `{addressee}`, `{date}`, `{clinician}`; a layout
  that fails falls back to the default (and `policy.invalid` is audited, as in 002). Defaults: GP and referrer per
  FR-002a; discharge = Reason for referral (pc), Summary of care (hpc, history), Impression at discharge (impression),
  Plan and follow-up (plan), Risk (risk).

## 8. Evaluation

- `app/eval/letters/*.json`: a signed-off note (Markdown with markers), the layout kind, and expectations (forbidden
  phrases, required Impression/Plan statements). Recorded prose outputs (`*.output.md`, including adversarial ones
  that add "Recommend commencing…", a risk grade, a patient name, or drop a plan item) are replayed through
  `checkLetter()` by `pnpm eval:check`; `pnpm eval:notes` also drafts prose letters with the real model and scores
  SC-001, SC-002, SC-003 and SC-006.

## 9. Results (2026-12-02, this laptop)

Real notes model (`gemma-4-E4B_q4_0-it.gguf`, CPU), all 9 letter cases written as prose and checked
(`app/eval/results/2026-12-02/letters/`):

- SC-001, SC-002, SC-003, SC-006: 9/9 after checking. No added judgement, every sentence sourced, addressee as typed and
  no identifiers, every Impression/Plan statement present.
- About 205 s per prose letter on CPU (188–231 s). Assembled letters are instant (no model).
- The model faithfully followed the statements in all 9 cases. The adversarial cases test the checker through their
  recorded outputs (`pnpm eval:check`), not through what the model wrote.

Checker gaps found and fixed (with tests):

1. The model puts the full stop after the marker ("…a week ⟦S1⟧."). The stray full stops became unsourced units: flagged
   `?` in open sections, and counted as cross-section removals in clinician-only ones. Punctuation after a marker run
   now moves before it. The same answers, scored again: 0 unsourced, 0 cross-section removals (`--rescore`).
2. The lexicon missed "risk is assessed as low". Added the assessed/rated/judged pattern (it applies to notes as well).
3. The sign-off identity is an OS login ("bsmith"), so it should not appear as the clinician's name. A sign-off name
   without a space leaves `[Clinician name]`.

A known false positive in the safe direction: "the sertraline dose should be increased" (for the note's "Increase
sertraline to 50 after a week") matches the lexicon's "should be". The sentence is removed and the note's own wording
is restored, flagged `restored`.
