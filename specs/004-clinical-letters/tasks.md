# Tasks: Referral and Discharge Letters (Documentation Only)

**Input**: Design documents from `/specs/004-clinical-letters/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/letter-layout.md, contracts/letter-markers.md

**Tests**: Included. Principle II (spec FR-005, SC-001, SC-006) and Constitution VI require checker tests,
adversarial replays and an evaluation run.

**Organization**: by user story (spec priorities: US1 P1, US2 P1, US3 P2, US4 P3). All work is clinical-edition
only; the upstream edition is unchanged.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Create `app/src/main/letters/`, `app/test/letters/`, `app/e2e/clinical/letters/`, `app/eval/letters/` (with a README describing the case format from research.md §8)
- [X] T002 [P] Add `test/letters` to the `test:clinical` script and the letter replay to `eval:check` in `app/package.json` / `app/scripts/eval-notes.mjs`

---

## Phase 2: Foundational (blocking all stories)

- [X] T003 [P] Letter layouts in `app/src/main/letters/layout.ts`: `LetterKind` (`gp`|`referrer`|`discharge`), `LetterLayout`, `DEFAULT_LETTER_LAYOUTS` (contracts/letter-layout.md; FR-002a), `parseLetterLayouts(x, noteTemplate)` (unknown `from` ids, a clinician-only section — mse, risk, impression, plan — mixed with other ids, disallowed linking text → default + invalid flag; a parent id includes its subsections)
- [X] T004 [P] Unit test `app/test/letters/layout.test.ts`: defaults match FR-002a; each validation rule falls back to the default
- [X] T005 `app/src/main/protection/policy.ts`: Policy gains `letterLayouts` (parsed with the note template; invalid → default and `policy.invalid` audited as in 002)
- [X] T006 [P] Extend the marker grammar in `app/src/shared/markdown.ts` (`MARKER_AT`) with `S<n>` refs and the `restored` flag, and a hidden `<!-- letter:v -->` comment like the template one; extend `app/src/shared/draftMarkers.ts` (`readMarkers`, `stripMarkers`, `Flag`) the same way; tests in `app/test/notes/sourceChips.test.ts` and `app/test/notes/markers.test.ts`
- [X] T007 Storage in `app/src/main/letters/store.ts`: `lettersTables(db)` (`letters`, `letter_sources`, FK cascade per data-model.md), `createLetter`, `getLetter`, `listLetters`, `setBody` (refused when signed off), `signLetter`, `deleteLetter` (unsigned only), `letterSources`; call `lettersTables` from `app/src/main/index.ts` after `rolesTables` in the clinical branch
- [X] T008 [P] Unit test `app/test/letters/store.test.ts`: create/list/update; signed-off letter refuses `setBody`; deleting the meeting removes letters and sources (cascade, FR-010)
- [X] T009 Audit actions `letter.drafted`, `letter.signed_off`, `letter.copied` in `app/src/main/protection/audit.ts`

**Checkpoint**: layouts, markers, storage and audit ready.

---

## Phase 3: User Story 1 - A letter to the GP from the consultation note (P1) 🎯 MVP

**Goal**: from a signed-off note, an assembled GP or referrer letter, edited, copied.
**Independent Test**: sign off a note, write a GP letter: layout sections in order, addressee as typed, placeholders
for the patient, every statement a note statement with an `S` chip.

- [X] T010 [P] [US1] Unit test `app/test/letters/assemble.test.ts`: snapshot numbers note statements S1…Sn with section ids and note markers; GP layout takes pc, hpc, risk, impression, plan in order; "Not discussed" dropped and empty sections omitted; "To be completed by clinician" kept; salutation/opening/closing filled with addressee, date, clinician; blank addressee → `[GP name]`; placeholders present; no text outside the note and layout
- [X] T011 [US1] Implement `app/src/main/letters/assemble.ts`: `snapshot(noteMd, template)` and `assembleLetter({ note, layout, addressee, date, clinician })` → `{ md, sources }` (contracts/letter-markers.md)
- [X] T012 [US1] IPC in `app/src/main/letters/index.ts` (`hookLetters`): `letters:list`, `letters:create` (refuses unless the note is signed off, FR-014; audits `letter.drafted`), `letters:set-body` (marks edited), `letters:sources` (snapshot + transcript lines via `readSources`), `letters:delete`; wire from `app/src/main/index.ts` (clinical only); types in `app/src/shared/types.ts`, preload in `app/src/preload/index.ts`
- [X] T013 [US1] `share:copy-letter` in `app/src/main/share.ts` (or letters/index.ts): `outgoingDraft(body, signed)` → clipboard text + HTML; audit `letter.copied`; no file save path (FR-012)
- [X] T014 [US1] Letters panel `app/src/renderer/src/components/Letters.tsx`: list of the consultation's letters; "Write letter" (kind + addressee) available only when the note is signed off, otherwise the reason; editor with chips (`markers`) and the chip hover card showing note section, statement and transcript lines (or "Written by the clinician in the note" when the note statement has no transcript markers); Copy; Delete (unsigned)
- [X] T015 [US1] Entry in `app/src/renderer/src/screens/Note.tsx`: a "Letters" view for clinical consultations; styles in `app/src/renderer/src/workspace.css`
- [X] T016 [US1] Editing a statement clears its markers (reuse the editor's `markers` behaviour from 003); edits saved through `letters:set-body` with revision checks like notes
- [X] T017 [P] [US1] E2E `app/e2e/clinical/letters/assembled.spec.ts`: unsigned note → Write letter unavailable with reason; sign off → GP letter with sections in order, addressee as typed, `[Patient name]` placeholders, S chips; hover shows the note statement; copy returns text without markers

**Checkpoint**: MVP — assembled letters end to end.

---

## Phase 4: User Story 2 - Nothing in a letter the clinician did not write (P1)

**Goal**: optional prose, checked; dropped Impression/Plan restored.
**Independent Test**: adversarial prose outputs replayed through `checkLetter` leave no added judgement or identifier
and contain every Impression/Plan statement.

- [X] T018 [P] [US2] Unit test `app/test/letters/letterCheck.test.ts`: added treatment / risk grade / recommendation removed; a sentence in Risk, MSE, Impression or Plan citing a statement of another note section removed (Constitution II); unknown `S` ref dropped and unsourced flagged `?`; loose paraphrase flagged `check`; a patient name / DOB / UR-like number not in sources removed while the addressee's and clinician's names and names already in the cited statements are kept; missing Plan statement appended with `restored`; omitted history statements counted; layout order restored; greeting and closing re-added from the layout
- [X] T019 [US2] Implement `app/src/main/letters/letterCheck.ts` `checkLetter(md, { snapshot, layout, meta })` → `{ md, result: { removedInference, removedCrossSection, removedIdentifier, unsourced, check, restored, omitted } }` (research.md §4), reusing `unsupportedJudgements`, `overlap`, `auSpelling`
- [X] T020 [P] [US2] Prose prompt `app/src/main/letters/letterPrompt.ts` (`LETTER_PROMPT_MARK`, numbered snapshot grouped by layout section, rules as research.md §4) + test `app/test/letters/letterPrompt.test.ts`
- [X] T021 [US2] `letters:prose` job on the notes model queue in `app/src/main/letters/index.ts`: refuses with `edited` unless confirmed; runs prompt → model → `checkLetter`; stores body, form `prose`, `omitted`; audits `letter.drafted` with `{ prose: 1 }`; `letters:restore-assembled` (also asks before replacing an edited letter, FR-007); prose uses the letter's stored `layout_version`; `letters:dismiss-omitted`; model failure keeps the letter as it was with an error
- [X] T022 [US2] Fake engine: in `app/src/main/notes/fake.ts`, a prose answer for the letter prompt that cites S refs, adds one invented recommendation and leaves out one Plan statement (so e2e sees removal and restore)
- [X] T023 [US2] UI in `Letters.tsx`: "Write as prose" (progress, confirm overwrite when edited), "Restore assembled", omitted notice with dismiss; `restored` flag styled amber with "restored from the note"
- [X] T024 [P] [US2] Adversarial letter cases in `app/eval/letters/` (≥ 4: invented treatment, risk grade, patient name, dropped plan item) with `*.output.md`, and replay test `app/test/letters/evalReplay.test.ts` (SC-001, SC-002, SC-006)
- [X] T025 [P] [US2] E2E `app/e2e/clinical/letters/prose.spec.ts`: Write as prose → invented recommendation absent, dropped plan item present with restored flag; Restore assembled brings back the first version

---

## Phase 5: User Story 3 - Unsigned letters are obvious, and every action is audited (P2)

**Goal**: letter sign-off lock, unreviewed banner and copy warning, audit, cascade.
**Independent Test**: copy unsigned (warning), sign off, copy (clean), edit refused; audit shows the three actions
with no content; deleting the consultation removes letters.

- [X] T026 [US3] `letters:sign-off` in `app/src/main/letters/index.ts` (name from the 002 sign-off identity; audits `letter.signed_off`); signed letters refuse `set-body`, `prose`, `restore`, `delete`
- [X] T027 [US3] "Unreviewed letter" banner and copy reminder in `Letters.tsx` (reuse `UnreviewedBanner` pattern), Sign-off button with confirmation
- [X] T028 [P] [US3] Unit test `app/test/letters/copyAudit.test.ts`: copied unsigned letter starts with the warning, no markers; signed copy clean; audit entries carry no letter text, addressee or placeholders
- [X] T029 [P] [US3] E2E `app/e2e/clinical/letters/signoff.spec.ts`: banner; copy with warning; sign off; copy clean; edit refused; audit log has `letter.drafted`, `letter.copied`, `letter.signed_off` and no letter words; delete consultation → letters gone; the time from opening Letters on a signed-off note to a copied, signed-off assembled letter is under 60 s (SC-004)

---

## Phase 6: User Story 4 - Discharge letter (P3)

**Goal**: discharge layout with the same rules.
**Independent Test**: discharge letter from a signed-off note has the discharge sections in order.

- [X] T030 [P] [US4] Unit test in `app/test/letters/assemble.test.ts`: discharge layout sections and opening/closing
- [X] T031 [US4] Discharge kind in the create dialog in `Letters.tsx` (layout already in `DEFAULT_LETTER_LAYOUTS`)

---

## Phase 7: Evaluation and polish

- [X] T032 Letter cases from notes: ≥ 4 non-adversarial letter cases in `app/eval/letters/` built from the 003 evaluation consultations' checked drafts (GP, referrer, discharge, a note with "To be completed" impression)
- [X] T033 Extend `app/test/notes/evalModel.test.ts` (or a sibling `app/test/letters/evalModel.test.ts`) and `app/scripts/eval-notes.mjs` so `pnpm eval:notes` also writes prose letters with the real model and scores SC-001, SC-002, SC-003, SC-006 into `app/eval/results/<date>/`
- [X] T034 Run `pnpm eval:notes` on this laptop; record results in `specs/004-clinical-letters/research.md`; fix checker gaps found (with tests)
- [X] T035 [P] `app/scripts/check-clinical-bundle.mjs`: require letter markers (`letters:create`, `letter.signed_off`, the letter prompt mark) in the clinical bundle
- [X] T036 Run typecheck, `pnpm test`, `pnpm test:clinical`, `pnpm eval:check`, clinical bundle check, `e2e:clinical`; fix failures
- [X] T037 [P] Update `specs/004-clinical-letters/quickstart.md` with final commands and results

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → stories. US1 (Phase 3) before US2 (prose builds on stored letters and UI) and US3 (sign-off
  on letters). US4 needs only T003 + T011 + T014. Phase 7 last.
- Within US2: T018 → T019; T020 before T021; T022 before T025.

## Parallel Examples

```text
Phase 2:  T003 layout.ts | T006 markers | T008 store test (after T007)
US1:      T010 assemble test | T017 e2e (after UI)
US2:      T018 checker test | T020 prompt | T024 adversarial cases
US3:      T028 copy/audit test | T029 e2e
```

## Implementation Strategy

1. MVP = Phases 1–3: assembled GP/referrer letters from signed-off notes, copy with warning (no model needed).
2. Add US2 (prose + checker) with adversarial replays, then US3 sign-off/audit, then US4 discharge.
3. Evaluation with the real model before merge (Constitution VI).
