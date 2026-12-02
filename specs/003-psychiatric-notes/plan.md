# Implementation Plan: Psychiatric Consultation Notes (Documentation Only)

**Branch**: `003-psychiatric-notes` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/003-psychiatric-notes/spec.md`

## Summary

In the clinical edition the meeting summary becomes a psychiatric consultation note in the department's template.
The local notes model drafts from numbered, role-labelled transcript lines and typed notes, citing sources per
statement; a deterministic checker then enforces Principle II before anything is saved (removes unsourced
clinician-only content, removes inferred diagnoses, risk grades, triage, investigations and treatments, flags loose
paraphrase). Speaker roles (Clinician / Patient / Other / Unassigned, mic-certain / suggested / confirmed) are
editable and feed regeneration. Drafts show "Unreviewed draft" until sign-off, and copying an unsigned draft adds a
warning line. An evaluation set with CI replay and a local model run gates prompt changes.

## Technical Context

**Language/Version**: TypeScript 5.9, Electron 44.9 (Node 24)
**Primary Dependencies**: existing notes engine (`node-llama-cpp`), `main/notes/*`, store (encrypted in clinical),
feature 002 policy and sign-off; no new runtime dependencies
**Storage**: Markdown draft in `notes.enhanced` with inline source/flag markers; new tables `draft_sources`,
`speaker_roles`, `line_roles` (encrypted DB)
**Testing**: Vitest (checker, template, roles, copy warning), Playwright clinical e2e (fake notes model fixtures),
`pnpm eval:check` (CI replay), `pnpm eval:notes` (local real model)
**Target Platform**: Windows, Ubuntu, macOS — clinical edition only
**Project Type**: Desktop app (Electron), existing `app/` layout
**Performance Goals**: Draft time within 20% of upstream summary time for the same model; checker < 100 ms per draft;
role suggestion pass < 30 s for a 60-minute consultation on the laptop tier
**Constraints**: Principle II enforced in code, not only in the prompt; upstream edition unchanged; Australian English
**Scale/Scope**: One draft per consultation, regenerations on demand; evaluation set ≥ 12 consultations

## Constitution Check

- [x] I. Local only: all drafting local; no new network use
- [x] II. Documentation only: prompt + deterministic checker remove inferred diagnoses, risk grades, triage,
  investigations, treatments and non-clinician content in clinician-only sections; template cannot relax this
- [x] III. Review & traceability: per-statement sources, unsourced flags, editable speaker labels feeding drafts,
  unreviewed banner and copy warning
- [x] IV. Consent: unchanged (feature 002)
- [x] V. At rest / audited: new tables live in the encrypted DB; draft regeneration and role changes audited as
  `note.regenerated` / `speaker.relabelled` (new audit actions, no content)
- [x] VI. Evaluation: evaluation set and runners ship with the feature; prompt changes scored before merge
- [x] VII. Platforms: no new native code or runtime

**Post-design re-check**: all gates pass.

## Project Structure

### Documentation (this feature)

```text
specs/003-psychiatric-notes/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── note-template.md
│   └── draft-markers.md
├── checklists/requirements.md
└── tasks.md            # /speckit-tasks
```

### Source Code

```text
app/
├── src/main/notes/
│   ├── psychPrompt.ts        # NEW: prompt from template + numbered role-labelled lines + typed notes
│   ├── psychCheck.ts         # NEW: deterministic Principle II checker (sources, clinician-only, lexicon, paraphrase)
│   ├── judgementLexicon.ts   # NEW: diagnosis / risk-grade / triage / investigation / treatment terms (AU)
│   ├── auEnglish.ts          # NEW: US→AU spelling map outside quotes; unknown drug-like word flagging
│   ├── roles.ts              # NEW: speaker roles + line overrides, defaults, suggestion pass
│   └── enhance.ts / index.ts # clinical branch: psych prompt + checker instead of meeting notes
├── src/main/protection/policy.ts   # + noteTemplate (validated; clinician-only sections fixed)
├── src/main/protection/audit.ts    # + note.regenerated, speaker.relabelled
├── src/main/share.ts               # clinical: unreviewed warning line on copy; markers stripped
├── src/main/index.ts               # IPC: roles get/set/confirm-all; draft sources lookup
├── src/renderer/src/…              # source chips + hover/play, flag styling, unreviewed banner,
│                                   #   speaker role badges/menu + "Confirm all" in Transcript
├── eval/consultations/*.json       # NEW: simulated consultations + expectations (+ recorded outputs)
├── scripts/eval-notes.mjs          # NEW: eval:check (replay) and eval:notes (real model)
└── test/notes/psych*.test.ts, e2e/clinical/notes/*.spec.ts
```

**Structure Decision**: New clinical logic in new modules under `main/notes/`; upstream `enhancePrompt` and summary
behaviour untouched for the upstream edition.

## Implementation Phases (for /speckit-tasks)

1. **Template + checker first** (US2, the non-negotiable): template in policy, lexicon, checker with unit tests and
   adversarial fixtures; `eval:check` replay in CI.
2. **Prompt + drafting** (US1): psych prompt, clinical branch in the notes pipeline, AU English pass, "Not discussed".
3. **Sources UI** (US3): markers → chips, hover/highlight/play, flags, clinician-edit clears flags.
4. **Speaker roles** (US4): tables, defaults, suggestion pass, transcript UI, regeneration with roles.
5. **Unreviewed state** (US5): banner, copy warning.
6. **Evaluation**: ≥ 12 consultations, `eval:notes` run on the laptop tier, results recorded.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Deterministic lexicon checker alongside the prompt | Principle II must hold even when the model drifts | Prompt-only rules are not testable and fail silently |
| Inline markers in Markdown | Keeps upstream editor, autosave and copy working | Structured JSON note would rewrite the editor and copy paths |
