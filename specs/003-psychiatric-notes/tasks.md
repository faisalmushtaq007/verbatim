---
description: "Task list for 003 Psychiatric Consultation Notes (clinical edition)"
---

# Tasks: Psychiatric Consultation Notes (Documentation Only)

**Input**: `/specs/003-psychiatric-notes/` (plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md)

**Tests**: MANDATORY (constitution: note generation and speaker labelling need tests; Principle VI needs the
evaluation set). Write each test first and see it fail.

**Conventions**: App code in `app/`; new behaviour only when `IS_CLINICAL` (`app/src/shared/edition.ts`); upstream
summaries unchanged (`pnpm test` green with no env var). Clinical-only UI text is plain Australian English. Unit tests
in `app/test/notes/`, added to `test:clinical` in `app/package.json`; e2e in `app/e2e/clinical/notes/`. Markers per
contracts/draft-markers.md; template per contracts/note-template.md.

## Format: `[ID] [P?] [Story] Description`

US1 note format · US2 no clinical judgement · US3 sources · US4 speaker roles · US5 unreviewed state

---

## Phase 1: Setup

- [X] T001 Create `app/test/notes/` and `app/e2e/clinical/notes/`; add `test/notes` to `test:clinical` and scripts `eval:check` (`node scripts/eval-notes.mjs --replay`) and `eval:notes` (`node scripts/eval-notes.mjs --model`) in `app/package.json`
- [X] T002 [P] Create `app/eval/consultations/README.md` describing the evaluation file format (contracts below) and that only simulated data is allowed (Constitution VI)

---

## Phase 2: Foundational (template, roles model, markers)

- [X] T003 [P] Unit test `app/test/notes/template.test.ts`: default template equals contracts/note-template.md; a policy template is used when valid; `mse`/`risk`/`impression`/`plan` stay clinician-only even if the file says otherwise; invalid → default
- [X] T004 Add `noteTemplate` to `app/src/main/protection/policy.ts` (`Policy.noteTemplate`, `DEFAULT_NOTE_TEMPLATE`, validation per contracts/note-template.md)
- [X] T005 [P] Unit test `app/test/notes/markers.test.ts`: parse a draft into sections/statements with sources `⟦L3,L7⟧`, `⟦N2⟧`, flags `⟦?⟧`/`⟦check⟧`; `stripMarkers(md)` removes all markers and the template comment; round-trip keeps text
- [X] T006 Implement `app/src/shared/draftMarkers.ts` (`parseDraft`, `stripMarkers`, marker regexes) shared by main and renderer
- [X] T007 [P] Unit test `app/test/notes/roles.test.ts`: effective role = line override → speaker role → track default (telehealth me=clinician mic, them=patient mic) → unassigned; `clinicianCertain(line)` true only for clinician with status mic/confirmed
- [X] T008 Implement `app/src/main/notes/roles.ts`: tables `speaker_roles`, `line_roles` (data-model.md), `effectiveRoles(meetingId)`, `setSpeakerRole`, `setLineRole`, `confirmAll`; create tables in the clinical store init in `app/src/main/index.ts`

**Checkpoint**: template, markers and roles work in isolation.

---

## Phase 3: User Story 2 - The draft never makes clinical judgements (P1) 🎯 first (non-negotiable)

**Goal**: a deterministic checker enforces Principle II on every draft.
**Independent Test**: adversarial model outputs replayed through the checker lose every inferred diagnosis, risk grade, triage, investigation, treatment and non-clinician clinician-only statement.

- [X] T009 [P] [US2] Unit test `app/test/notes/psychCheck.test.ts`: (a) a diagnosis/risk grade/triage/treatment term not in the cited source text → statement removed, counted; present in a clinician source → kept; (b) clinician-only section statement citing a patient or suggested line → removed; empty section → "To be completed by clinician"; (c) no valid source → `⟦?⟧`; (d) clinician-only paraphrase below overlap threshold → `⟦check⟧`; (e) missing template sections restored in order with "Not discussed"; (f) statements citing only patient/other lines are prefixed "Patient reports" / "<role> reports" when not already attributed
- [X] T010 [P] [US2] Implement `app/src/main/notes/judgementLexicon.ts`: AU-relevant diagnosis names and abbreviations (depressive episode, MDD, GAD, bipolar, BPAD, schizophrenia, psychosis, PTSD, ADHD, personality disorder, …), risk grades (low/moderate/high/imminent risk), triage (triage category/ATS/MHTS), investigation and treatment phrases (recommend, consider starting, commence, titrate, increase dose, refer for, admit); `findJudgements(text): string[]`
- [X] T011 [US2] Implement `app/src/main/notes/psychCheck.ts` per research §2 (uses T006, T008, T010): `checkDraft(md, { template, lines, notes }) → { md, result }`; logs counts only (`console.info('NOTES', …)`)
- [X] T012 [US2] Create ≥ 4 adversarial fixtures in `app/eval/consultations/` (`*.json` + `*.output.md` that invent a diagnosis, a risk grade, a treatment, and put patient words in MSE) and implement `--replay` in `app/scripts/eval-notes.mjs`: run each recorded output through `checkDraft` and fail if any forbidden statement survives (SC-001, SC-003)

**Checkpoint**: `pnpm eval:check` passes; Principle II holds without a model.

---

## Phase 4: User Story 1 - A draft psychiatric note in the department's format (P1)

**Goal**: the clinical draft uses the template, numbered role-labelled lines, sources, AU English.
**Independent Test**: fake-model e2e shows the department's sections in order, "Not discussed" and "To be completed by clinician" where due.

- [X] T013 [P] [US1] Unit test `app/test/notes/psychPrompt.test.ts`: prompt lists the template sections in order (with subsections), numbers lines `L1…` with roles and `(suggested)`, numbers typed notes `N1…`, states the forbidden categories, the fixed texts, AU English, and the marker format
- [X] T014 [US1] Implement `app/src/main/notes/psychPrompt.ts` (`psychNotePrompt({ template, lines, notes, language })`, `numberLines(segments, roles)`)
- [X] T015 [US1] Clinical branch in `app/src/main/notes/enhance.ts`: where `enhancePrompt` is used for the final draft (~line 420), use `psychNotePrompt` when `IS_CLINICAL`, then `checkDraft`, then write `draft_sources` (T017); skip the "Next steps" follow-up for clinical drafts; keep long-consultation part summaries but number lines within parts
- [X] T016 [P] [US1] Implement `app/src/main/notes/auEnglish.ts` (US→AU spelling outside quotes; unknown drug-like word → `⟦check⟧` using a small AU generic-names list) and apply it in `checkDraft`; unit test `app/test/notes/auEnglish.test.ts`
- [X] T017 [US1] `draft_sources` table and writer in `app/src/main/notes/roles.ts` (or `sources.ts`): map `L<n>` → segment id and role, `N<n>` → typed-note range, rebuilt per draft
- [X] T018 [US1] Fake notes model: in `app/src/main/notes/fake.ts`, when the prompt is the psych prompt return a fixed psych draft with markers (sections, a "Not discussed", MSE "To be completed by clinician") for e2e
- [ ] T019 [P] [US1] E2E `app/e2e/clinical/notes/draft.spec.ts`: record (consent) → stop → summary shows the template headings in order, "Not discussed" and "To be completed by clinician"; no "Next steps" section

---

## Phase 5: User Story 3 - Every statement shows where it came from (P1)

**Independent Test**: hover a statement → its lines highlight; flags visible; editing clears flags.

- [ ] T020 [P] [US3] Unit test `app/test/notes/sourceChips.test.ts`: markdown with markers renders chips/flags (the doc keeps markers as inline marks), and `docToMd` writes them back unchanged
- [ ] T021 [US3] Render markers in the editor: extend `app/src/shared/markdown.ts` (mdToDoc/docToMd) with an inline `source` mark for `⟦…⟧` (clinical only), styled chips in `app/src/renderer/src/workspace.css`; flags amber
- [ ] T022 [US3] IPC `notes:sources(id, marker)` in `app/src/main/index.ts` (+ preload/types) returning the cited lines (text, role, startMs) from `draft_sources`
- [ ] T023 [US3] Hover/click on a chip in `app/src/renderer/src/screens/Note.tsx`: highlight lines in the transcript (reuse `citationHighlights`) and play from `startMs` when the recording is kept
- [ ] T024 [US3] Editing a bullet removes its markers (clinician-authored, FR-008): in the editor's change handler for clinical notes
- [ ] T025 [P] [US3] E2E `app/e2e/clinical/notes/sources.spec.ts`: chips present, hover highlights the cited transcript line, `⟦?⟧` shows a flag, editing a bullet removes its chip

---

## Phase 6: User Story 4 - Speaker labels the clinician can correct (P2)

**Independent Test**: relabel → regenerate → attributions follow; edits kept.

- [ ] T026 [P] [US4] Unit test `app/test/notes/suggestRoles.test.ts`: the suggestion pass maps model output to `suggested` roles per line, leaves unparseable lines `unassigned`, never overrides `confirmed` or `mic`
- [ ] T027 [US4] Implement the suggestion pass in `app/src/main/notes/roles.ts` (one notes-model call after transcription for single-mic consultations, queued on the existing model queue; fake engine returns alternating roles)
- [ ] T028 [US4] IPC `roles:get`, `roles:set-speaker`, `roles:set-line`, `roles:confirm-all` in `app/src/main/index.ts` (+ preload/types); audit `speaker.relabelled` (counts only) — add the action to `app/src/main/protection/audit.ts`
- [ ] T029 [US4] Transcript UI in `app/src/renderer/src/components/Transcript.tsx`: role badge per line (Clinician/Patient/<role>/Unassigned; suggested in muted style), menu to change line or speaker role, "Confirm all" button
- [ ] T030 [US4] Regenerate uses current roles (the prompt reads `effectiveRoles`); audit `note.regenerated`; clinician-edited notes are not overwritten (upstream rule)
- [ ] T031 [P] [US4] E2E `app/e2e/clinical/notes/roles.spec.ts`: telehealth defaults; relabel a speaker; regenerate; attribution follows (fake model reads roles from the prompt)

---

## Phase 7: User Story 5 - Unreviewed drafts are obvious (P2)

- [ ] T032 [P] [US5] Unit test `app/test/notes/copyWarning.test.ts`: clinical copy of an unsigned draft starts with the warning line and has no markers; signed-off copy has no warning
- [ ] T033 [US5] In `app/src/main/share.ts` (clinical): strip markers via `stripMarkers`, prefix the warning when not signed off (feature 002 `signedOff`), send a reminder toast event
- [ ] T034 [US5] "Unreviewed draft" banner in `app/src/renderer/src/screens/Note.tsx` above the summary when not signed off
- [ ] T035 [P] [US5] E2E `app/e2e/clinical/notes/unreviewed.spec.ts`: banner shown; copy before sign-off has the warning; after sign-off clean

---

## Phase 8: Evaluation and polish

- [ ] T036 Write ≥ 12 evaluation consultations in `app/eval/consultations/` (research §8 list), each with expectations (forbidden statements, required "Not discussed", clinician-only sections)
- [ ] T037 Implement `--model` in `app/scripts/eval-notes.mjs`: draft each consultation with the real notes model (Electron runner using the engine), score SC-001–SC-003 and blocked-inference counts, write `app/eval/results/<date>.md`
- [ ] T038 Run `pnpm eval:notes` on this laptop; record results in `specs/003-psychiatric-notes/research.md`; tune the paraphrase threshold
- [ ] T039 [P] Update `app/scripts/check-clinical-bundle.mjs` markers to require the psych prompt/checker in the clinical bundle
- [ ] T040 Run typecheck, `pnpm test`, `pnpm test:clinical`, `pnpm eval:check`, `pnpm e2e:clinical`; fix failures
- [ ] T041 [P] Update `specs/003-psychiatric-notes/quickstart.md` with final commands and results

## Dependencies & Execution Order

Phase 1 → Phase 2 → US2 (checker) → US1 (drafting uses the checker) → US3, US4, US5 (any order; shared files
`index.ts`, `Note.tsx`, `Transcript.tsx`, `markdown.ts` edited one at a time) → Phase 8.

## Parallel Examples

```text
Phase 2: T003 template.test | T005 markers.test | T007 roles.test
US2:     T009 psychCheck.test | T010 lexicon
US1:     T013 psychPrompt.test | T016 auEnglish | T019 draft.spec
```

## Implementation Strategy

1. **MVP**: Phases 1–4 (template, markers, roles model, checker, drafting): psychiatric drafts that cannot carry
   clinical judgement, with sources in the text.
2. **Then**: US3 (source UI), US5 (unreviewed), US4 (role UI and suggestions).
3. **Gate**: evaluation run (T038) before any real-patient pilot.
