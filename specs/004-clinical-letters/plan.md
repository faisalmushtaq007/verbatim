# Implementation Plan: Referral and Discharge Letters (Documentation Only)

**Branch**: `004-clinical-letters` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/004-clinical-letters/spec.md`

## Summary

In the clinical edition a signed-off consultation note can be turned into a GP clinic letter, a reply to the
referrer, or a discharge letter. By default the letter is assembled instantly from the note's own statements in the
department's letter layout, with fixed linking text and patient placeholders only. "Write as prose" asks the local
notes model for flowing text, which a deterministic letter checker (built on 003's lexicon) cleans before it is
shown: added judgements, identifiers and cross-section content removed, unsourced sentences flagged, and any
Impression/Plan statement the prose dropped put back. Letters are stored encrypted with the consultation, signed off
separately, copied only (with the unreviewed warning until sign-off), audited, and deleted with the consultation.

## Technical Context

**Language/Version**: TypeScript 5.9, Electron 44.9 (Node 24)
**Primary Dependencies**: existing notes engine and queue (`main/notes/*`), 003 checker pieces (`judgementLexicon`,
`overlap`, `auSpelling`, `draftMarkers`), 002 store/sign-off/audit/policy; no new runtime dependencies
**Storage**: new tables `letters`, `letter_sources` in the encrypted DB (FK cascade from `meetings`)
**Testing**: Vitest (assemble, check, layout validation, storage/cascade, copy), Playwright clinical e2e (fake notes
model returns prose letters), `pnpm eval:check` (letter replays), `pnpm eval:notes` (real-model prose letters)
**Target Platform**: Windows, Ubuntu, macOS — clinical edition only
**Project Type**: Desktop app (Electron), existing `app/` layout
**Performance Goals**: assembling < 1 s; prose within the notes model's usual time (minutes on CPU); letter check
< 100 ms
**Constraints**: Principle II enforced in code; no patient identifiers stored by the app; copy only, no files; upstream
edition unchanged; Australian English
**Scale/Scope**: a few letters per consultation; evaluation set ≥ 8 letter cases (incl. adversarial)

## Constitution Check

- [x] I. Local only: no new network use; prose uses the local notes model; letters never sent or saved to files
- [x] II. Documentation only: assembled letters are the note's own statements; prose passes a checker that removes
  added diagnoses, risk grades, treatments, recommendations and identifiers; Impression/Plan only from the note's
  Impression/Plan; layouts cannot add free text
- [x] III. Review & traceability: every letter statement has an `S` source chained to note section and transcript
  lines; flags for unsourced/reworded/restored; letter sign-off; unreviewed warning on copy
- [x] IV. Consent: unchanged (letters exist only for consented, signed-off consultations)
- [x] V. At rest / audited / time-limited: tables in the encrypted DB, cascade on retention and deletion; audit
  `letter.drafted`, `letter.signed_off`, `letter.copied` (counts only)
- [x] VI. Evaluation: letter cases in the eval set; replay in CI; real-model prose run before merge
- [x] VII. Platforms: no new native code; upstream untouched outside clinical branches

**Post-design re-check**: all gates pass.

## Project Structure

### Documentation (this feature)

```text
specs/004-clinical-letters/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── letter-layout.md
│   └── letter-markers.md
├── checklists/requirements.md
└── tasks.md            # /speckit-tasks
```

### Source Code

```text
app/
├── src/main/letters/
│   ├── layout.ts          # NEW: LetterLayout types, defaults, parseLetterLayouts (policy validation)
│   ├── assemble.ts        # NEW: assembleLetter(note, layout, addressee, meta) + snapshot (S1…Sn)
│   ├── letterPrompt.ts    # NEW: prose prompt from the snapshot and layout
│   ├── letterCheck.ts     # NEW: checkLetter(md, snapshot, layout) — Principle II for letters, restore, notice
│   ├── store.ts           # NEW: letters + letter_sources tables, CRUD, sign-off lock
│   └── index.ts           # NEW: IPC letters:*, share:copy-letter, prose job on the notes queue, audit
├── src/main/protection/policy.ts   # + letterLayouts
├── src/main/protection/audit.ts    # + letter.drafted, letter.signed_off, letter.copied
├── src/main/notes/fake.ts          # + prose letter answer for e2e
├── src/shared/markdown.ts          # marker grammar + S<n>, restored
├── src/shared/types.ts, src/preload/index.ts   # letters API
├── src/renderer/src/components/Letters.tsx      # NEW: list/create, editor with chips, prose, restore, sign-off, copy
├── src/renderer/src/screens/Note.tsx             # "Letters" entry (signed-off notes only)
├── eval/letters/*.json + *.output.md            # NEW: letter cases and recorded prose (incl. adversarial)
└── test/letters/*.test.ts, e2e/clinical/letters/*.spec.ts
```

**Structure Decision**: Letters get their own `main/letters/` module (separate lifecycle from note drafting); shared
checking primitives are imported from `main/notes/`.

## Implementation Phases (for /speckit-tasks)

1. **Layout + assembly** (US1 core): layout types/defaults/validation, `assembleLetter`, snapshot, unit tests.
2. **Storage + IPC + UI** (US1): tables with cascade, IPC, Letters panel, copy; e2e for assembled GP letter.
3. **Checker + prose** (US2): `checkLetter`, prompt, prose job, restore assembled, fake engine; adversarial replays.
4. **Unreviewed + audit** (US3): letter sign-off lock, copy warning, audit actions, retention cascade test.
5. **Discharge layout** (US4).
6. **Evaluation**: ≥ 8 letter cases, real-model prose run, results recorded.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Second checker (`checkLetter`) next to `checkDraft` | Letters cite note statements (`S`), not transcript lines, and must restore dropped Impression/Plan | Reusing `checkDraft` would need fake transcript lines and cannot restore omissions |
| Snapshot table `letter_sources` | Traceability letter → note → transcript stays exact | Re-parsing the note at hover time would break once the letter's markers were renumbered by edits |
