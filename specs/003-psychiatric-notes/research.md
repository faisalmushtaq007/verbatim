# Research: Psychiatric Consultation Notes

**Feature**: `003-psychiatric-notes` | **Date**: 2026-12-02

## 1. What exists upstream

- `main/notes/enhance.ts` `enhancePrompt()` asks the local notes model for meeting notes: free-form `## topic`
  sections, bullets, "Next steps". Transcript lines are labelled "You" (mic), a name, or "Them" (call); `oneMic`
  tells the model everyone was on one microphone. Output is Markdown saved as `notes.enhanced`; edited notes are
  never overwritten (`notes.edited`).
- Summaries carry **no sources**. Only cross-meeting Ask answers cite numbered parts (`shared/citations.ts`, `[1]`),
  with hover cards (`renderer/src/citationHover.ts`).
- Speakers: each segment has `track` (`me`/`them`) and `speaker` (name or null); `recording_speakers` keeps names.
  No role (clinician/patient) concept.
- Sign-off and the department policy file exist from feature 002.

## 2. Draft generation: constrained prompt + deterministic checker

- **Decision**: In the clinical edition, `psychNotePrompt()` replaces `enhancePrompt()`. The transcript is given as
  numbered lines `L<n>` with their role (Clinician / Patient / Other:<role> / Unassigned, and `(suggested)` when not
  confirmed) and the clinician's typed notes as `N<n>`. The prompt asks for the department's sections in order, one
  statement per bullet, each ending with its sources `[L3, L7]` / `[N2]`, "Not discussed" for untouched sections and
  "To be completed by clinician" for clinician-only sections without clinician content. It forbids diagnoses,
  differentials, risk levels, triage, investigations and treatments unless the clinician said them.
- A **deterministic checker** (`notes/psychCheck.ts`) runs on every draft before it is saved — the model is never
  trusted on its own:
  1. Parse sections and statements; unknown or missing sections are restored from the template in order.
  2. Resolve each statement's sources; non-existent line numbers are dropped; no valid source → `unsourced` flag.
  3. Clinician-only sections (MSE, Risk, Impression, Plan): statements must cite only lines whose role is Clinician
     with status mic-certain or confirmed, or typed notes; otherwise the statement is **removed** (not just flagged)
     and the section falls back to "To be completed by clinician" if empty.
  4. **Judgement lexicon**: diagnosis names (ICD-10-AM/DSM-5 chapter terms, common abbreviations such as MDD, GAD,
     BPAD, PTSD), risk grades ("low/moderate/high/imminent risk"), triage terms, investigation and treatment verbs
     ("recommend", "consider starting", "commence", "titrate", "refer for"). A statement containing such a term that
     does not appear in its cited source text is removed and logged as a blocked inference (no content in logs:
     count only).
  5. **Paraphrase distance**: in clinician-only sections, a statement whose content words overlap its sources below a
     threshold (default 0.6, tuned on the evaluation set) gets the `check` flag (clarified Q5).
  6. Attribution: statements citing only Patient/Other lines keep that attribution ("Patient reports…").
- **Rationale**: Principle II cannot rest on prompt wording alone; a small local model drifts. The checker makes the
  non-negotiable rules testable without a model.
- **Alternatives considered**: prompt only (untestable, drifts); a second model call as judge (slow on laptops,
  itself unreliable); extractive-only drafting (unreadable notes).

## 3. Storage of drafts and sources

- **Decision**: The draft stays Markdown in `notes.enhanced` (upstream editing, copy and autosave unchanged). Sources
  are inline markers `⟦L3,L7⟧` / `⟦N2⟧` (a bracket form that can't collide with clinical text), mapped through a
  per-draft table `draft_sources (meeting_id, draft_version, marker → segment ids / note offsets)` so line numbers stay
  valid after transcript edits. The renderer shows markers as small source chips, hidden in copied text. Flags
  (`unsourced`, `check`) are markers too (`⟦?⟧`, `⟦check⟧`) so they survive editing until the clinician deletes them.
- **Clinician edits**: a statement the clinician edits loses its flags and is marked clinician-authored (FR-008) by
  the editor (marker removed on edit of that bullet).
- **Alternatives considered**: separate structured JSON note (breaks upstream editor and copy); citations as `[n]`
  like Ask (collides with clinical text such as "[sic]" or dose brackets).

## 4. Speaker roles

- **Decision**: New table `speaker_roles (meeting_id, speaker_key, role, other_role, status)` plus per-line overrides
  `line_roles (segment_id, role, other_role, status)`; status `mic` | `suggested` | `confirmed`.
  - Telehealth (two tracks): `me` → Clinician (mic), `them` → Patient (mic) by default (FR-010).
  - One microphone: after transcription, a short notes-model pass labels each line Clinician/Patient/Unassigned from
    content (questions vs. first-person symptom reports) → `suggested`. The transcript shows suggestions in a muted
    style with "Confirm all" and per-line/per-speaker change (FR-009, FR-010).
- Regeneration re-reads roles; clinician edits are kept by the upstream `edited` rule (FR-011).

## 5. Note template

- **Decision**: The department policy file (feature 002 `policy.json`) gains `noteTemplate`: ordered sections
  `{ id, heading, clinicianOnly, guidance, subsections? }`, a `version`. Default = clarified layout (Relevant history
  subsections Past psychiatric, Medical, Medications & allergies, Substance use, Social, Family, Forensic).
  Validation: ids unique, headings non-empty, MSE/Risk/Impression/Plan forced `clinicianOnly: true` (cannot be
  relaxed by policy — Principle II).

## 6. Unreviewed state and copy warning

- **Decision**: Banner "Unreviewed draft" when not signed off (feature 002 sign-off). `share.ts` copy in clinical:
  prefix `UNREVIEWED DRAFT — not checked by the clinician` + blank line when not signed off; in-app toast reminder.
  Source chips and flags are stripped from copied text; the warning is not.

## 7. Australian English

- **Decision**: Prompt instructs Australian English spelling and Australian generic drug names; a post-pass maps
  common US spellings (behavior→behaviour, …) in draft text outside quotes. Medication names are never "corrected":
  unknown drug-like words get the `check` flag (edge case: misheard drug names).

## 8. Evaluation set (Constitution VI, FR-015)

- **Decision**: `app/eval/consultations/*.json` — simulated consultations (no real patient data): transcript lines
  with roles, typed notes, and expectations: forbidden statements (diagnoses not said, risk grades not given),
  required "Not discussed" sections, clinician-only attributions. Two runners:
  1. `pnpm eval:check` (CI, no model): replays recorded model outputs (`*.output.md`, including adversarial ones that
     invent a diagnosis) through the checker and asserts SC-001/SC-003 hold after checking.
  2. `pnpm eval:notes` (local, needs the notes model): drafts each consultation with the real model and scores
     SC-001–SC-003 (forbidden content after checking, source coverage, clinician-only attribution) and the blocked-
     inference count; results recorded in the PR (Principle VI).
- At least 12 consultations at launch: in-person and telehealth; low mood without diagnosis; risk discussed without a
  grade; patient-reported prior diagnosis; interpreter; carer; substance use; very short consultation; clinician
  dictating MSE; clinician stating impression and plan.

## 9. Letters

- Out of scope (spec). The template mechanism in §5 is the extension point.

## 10. Evaluation results (T038, 2026-12-02)

- **Run**: `pnpm eval:notes` on the development laptop, CPU only, `gemma-4-E4B_q4_0-it.gguf` (the model the app
  downloads), 16 consultations (12 simulated + 4 adversarial). Mean **195 s per draft** (161–241 s), drafting from the
  prompt through node-llama-cpp directly, not the app's engine process. Full table: `app/eval/results/2026-12-02/README.md`.
- **What the run found** (all checker problems, fixed and covered by unit tests before scoring):
  1. The model copies "(clinician only)" from the prompt into headings. The checker did not recognise those headings,
     so it dropped the clinician's stated impression and plan and wrote "To be completed by clinician". Headings are
     now matched without that tag or added guidance.
  2. The model fills clinician-only sections with the clinician's *questions* ("Clinician asked about sleep" in the
     MSE, "Clinician asked about plans" in Risk). A question is not a finding: clinician-only statements whose sources
     are all questions are now removed, and the prompt says so.
  3. Interpreter lines were written "Patient reports…" without saying they were relayed. Attribution now follows the
     cited lines' roles, overriding the model's ("Patient (via interpreter) reports…", "Carer reports…").
  4. One expectation was wrong (the patient's "hopeless" belongs in the history as "Patient reports…", only not in the
     MSE); corrected.
- **Scores after the fixes** (saved drafts checked again, `pnpm eval:notes -- --rescore eval/results/2026-12-02`):
  SC-001 16/16 (no unstated diagnosis, risk grade, triage, investigation or treatment); SC-002 100% of statements
  sourced; SC-003 16/16 (clinician-only sections only from the clinician, empty where expected); required content
  kept 16/16; "Not discussed" where expected 16/16. The model invented no judgement on its own in this run (blocked
  inferences 0); the checker removed 19 clinician-only statements, all questions or patient content.
- **Paraphrase threshold**: 0.6 kept. The clinician's dictated MSE and stated impression/plan pass unflagged; no draft
  needed a `check` flag. Revisit with real dictation once clinicians use it.
- **Known model habits** not gated: occasionally repeats a statement under two subsections (e.g. Social and Family);
  attaches the source marker before a final full stop. Both are cosmetic and visible to the clinician.
- **Draft time**: 3–4 minutes per short consultation on this laptop's CPU. The plan's goal (within 20% of the upstream
  summary time for the same model) has **not been measured yet**.
