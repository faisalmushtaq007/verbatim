---
description: "Task list for 007 Voice Diarisation for Single-Microphone Consultations (clinical edition)"
---

# Tasks: Voice Diarisation for Single-Microphone Consultations

**Input**: `/specs/007-voice-diarization/` (plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md)

**Tests**: MANDATORY (constitution: storage, encryption, consent, audit, network access and speaker labelling need
tests; Principle VI needs the evaluation set). Write each test first and see it fail.

**Conventions**: App code in `app/`; new behaviour only when `IS_CLINICAL` (`app/src/shared/edition.ts`) and only for
single-track consultations; upstream edition unchanged (`pnpm test` green with no env var). New main-process code in
`app/src/main/diarize/`. Unit tests in `app/test/diarize/`, added to `test:clinical` in `app/package.json`; e2e in
`app/e2e/clinical/diarize/` using the fake diariser. Voice speaker values: `'\u001fvoice:N'` (placed),
`'\u001fvoice:?'` (Unassigned) — define once as `VOICE_SPEAKER(n)` / `VOICE_UNASSIGNED` in
`app/src/shared/voices.ts`. Helper protocol per contracts/diarize-helper.md; catalog per
contracts/catalog-diarization.md; IPC per contracts/ipc.md; tables per data-model.md. Logs carry counts and timings
only (prefix `DIARIZE`). Plain Australian English in UI text.

## Format: `[ID] [P?] [Story] Description`

US1 group by voice · US2 label each voice once · US3 per-voice suggestions · US4 models in setup · US5 clinician
voice enrolment

---

## Phase 1: Setup

- [X] T001 Create `app/src/main/diarize/`, `app/test/diarize/`, `app/e2e/clinical/diarize/`, `app/native/verbatim-diarize/`, `app/eval/diarization/`; add `test/diarize` to `test:clinical` and script `eval:diar` (`node scripts/eval-diarization.mjs`) in `app/package.json`
- [X] T002 [P] Add `app/src/shared/voices.ts` with `VOICE_SPEAKER(n)`, `VOICE_UNASSIGNED`, `voiceOf(speaker): number | null | undefined` (undefined = not a voice key) and `isVoiceKey`; unit test in `app/test/diarize/voices.test.ts`
- [X] T003 [P] Create `app/eval/diarization/README.md`: file format (audio `*.wav` 16 kHz mono + `*.json` with `{title, speakers:[{id, role, otherRole?}], timeline:[{speaker, startMs, endMs}], enrolled?: speakerId}`), simulated data only (Constitution VI), and the case list from research R6

---

## Phase 2: Foundational (helper, catalog, storage, track mode)

**⚠️ No user story work starts until this phase is complete.**

### Native helper

- [X] T004 Write `app/scripts/diarize-build.mjs`: download the pinned sherpa-onnx v2.0.3 prebuilt shared-library release (includes ONNX Runtime) and C header for the host OS/arch (URLs + SHA-256 constants, fail on mismatch), cmake-build `app/native/verbatim-diarize`, copy `verbatim-diarize[.exe]` and the sherpa-onnx C API and ONNX Runtime shared libraries to `app/resources/bin`; skip with `VERBATIM_NO_DIARIZE=1`
- [X] T005 Write `app/native/verbatim-diarize/CMakeLists.txt` (C++17, link the sherpa-onnx C API shared library, rpath `$ORIGIN` / `@loader_path`) and `app/native/verbatim-diarize/main.cpp` implementing `--version` and `diarize` mode per contracts/diarize-helper.md: read float32 16 kHz stdin to EOF, run sherpa-onnx offline speaker diarisation (threshold clustering, `--max-voices`; voices beyond the cap, least-speaking first → `voice: 0`), emit `progress`, `region` (voice numbered by first speech, `overlap`, `confidence`), `centroid` (with `--centroids`), `done`; exit codes 2/3/4/5
- [X] T006 Call `diarize-build.mjs` from `app/scripts/native.mjs` (Windows/Linux) and `app/scripts/native.sh` (macOS arm64) after the whisper build; add `verbatim-diarize` and ONNX Runtime to the macOS signing list and `app/electron-builder.clinical.yml` `extraResources` check
- [X] T007 [P] Add native smoke fixture `app/test/fixtures/diarize/two-voices-20s.wav` (simulated, two readers) and `app/scripts/diarize-smoke.mjs` run at the end of `diarize-build.mjs`: `--version`, then `diarize` on the fixture → exactly 2 voices, exit 0

### Catalog and models

- [X] T008 Add `Diarization` zod schema (`segmentation`, `embedding` with `dims`, `thresholds` object) to `packages/picker/src/catalog-schema.ts` and type to `packages/picker/src/types.ts`; licence check in `validateCatalog`; test in `packages/picker` (reject unknown licence, require pinned commit URL)
- [X] T009 Add the `diarization` entry to `catalog/catalog.json` (pyannote segmentation-3.0 and NeMo TitaNet-small sherpa-onnx exports on `huggingface.co`, pinned commits, real `sha256`/`bytes`, initial thresholds from contracts/catalog-diarization.md); add attributions to `app/resources/licenses` and `THIRD_PARTY_NOTICES.md` (sherpa-onnx Apache-2.0, ONNX Runtime MIT, models); run `pnpm -C app check:download-hosts` and extend `app/test/catalog.test.ts`
- [X] T010 Extend `app/src/main/setup.ts`: `dirs.diar = modelsDir/diar`, download items for both models, `Installed.diar = { segmentation, embedding } | undefined` (verified via `.ok` marker); add `diar` to `ModelPaths` in `app/src/shared/installedModels.ts` with role label "Voices"; tests in `app/test/setup.test.ts` and `app/test/installedModels.test.ts`

### Storage and track mode

- [X] T011 Write failing tests `app/test/diarize/store.test.ts`: tables `segment_words`, `line_voices`, `diarization_runs` created in the clinical store; cascade delete with meeting and segment; `addSegments` saves words for single-track clinical lines and not for two-track or upstream
- [X] T012 Create the three tables (data-model.md) in the clinical store init next to `rolesTables` in `app/src/main/index.ts` (helper `diarizeTables(db)` in `app/src/main/diarize/tables.ts`); extend `store.addSegments` in `app/src/main/store.ts` to accept optional `words` and insert `segment_words` when clinical and single-track (guarded, upstream path unchanged); pass `words` from `app/src/main/asr/pipeline.ts` and the saved-transcription path
- [X] T013 Write failing tests in `app/test/notes/roles.test.ts` for `trackMode(segs)`: `me` only → single; `them` with `AUDIO_SPEAKER` only → single; `me` + call-named/null `them` → two-track; imported file lines no longer get patient/mic (research R8)
- [X] T014 Replace `isTwoTrack` with `trackMode` in `app/src/main/notes/roles.ts` and its callers (`effectiveRoles`, `clinical.suggest` in `app/src/main/index.ts`); keep `isTwoTrack(segs) = trackMode(segs) === 'two-track'` as a wrapper for upstream call sites
- [X] T015 [P] Add audit actions `voices.grouped`, `voice.matched`, `voice.enrolled`, `voice.enrolment_deleted` to `AUDIT_ACTIONS` in `app/src/main/protection/audit.ts`; extend `app/test/protection/audit.test.ts` (count keys accepted, no content)

### Helper client and fake

- [X] T016 Write failing tests `app/test/diarize/helper.test.ts` for the JSON-lines parser (all line types, unknown type ignored, partial last line, missing `done` → failed, exit codes → reasons) using a stub process
- [X] T017 Implement `app/src/main/diarize/helper.ts`: `diarizerPath()` (resources/bin), `runDiarize({ pcm: AsyncIterable<Float32Array>, models, thresholds, threads, signal, onProgress })` → `{ regions, centroids, voices, audioMs }`; spawn with below-normal priority (`os.setPriority`), `threads = max(1, cores − 2)`, write PCM to stdin with backpressure, kill on abort; `runEmbed(pcm)` stub for US5
- [X] T018 [P] Implement `app/src/main/diarize/fake.ts`: scripted regions for the fake in-person fixture (two voices, one line spanning a voice change, one overlapped stretch) keyed to `app/src/main/asr/fake.ts` timings; selected when `isFake()`; expose `__fake__.diarize` hooks (fail, slow, one voice) in `app/src/main/fake.ts`

**Checkpoint**: helper builds and passes its smoke test on all three OSes; models download; words are saved; imported files are single-track.

---

## Phase 3: User Story 1 - Lines are grouped by voice (Priority: P1) 🎯 MVP

**Goal**: After a single-track consultation ends or an import is transcribed, every line shows Speaker N or
Unassigned, mixed lines are split, telehealth unchanged.

**Independent Test**: Import a two-person evaluation recording with the network disconnected; every line shows a
voice or Unassigned, grouping matches the reference within SC-001, no connection attempted; telehealth fixture
unchanged.

### Tests for User Story 1 ⚠️

- [X] T019 [P] [US1] Failing tests `app/test/diarize/place.test.ts` for `placeLines(lines, words, regions, thresholds)`: word takes majority-covering region's voice; overlap/voice 0/uncovered → unplaced, low-confidence → placed but not confident; line confident only if ≥ 80% words placed and confident; split at voice change on word boundary; runs < 2 words merged and marked not confident; no words (legacy) → line-time placement, never split, crossing line → unassigned; one voice → all voice 1, no voice 2; region with `voice: 0` → its words unplaced, line Unassigned
- [X] T020 [P] [US1] Failing tests `app/test/diarize/apply.test.ts` for `applyPlan(db, meetingId, plan)` in one transaction: speaker values written; split pieces replace the original (text and order kept, times from words, words moved, `split_from` set, FTS updated); line with confirmed `line_roles` never split → unassigned; `diarization_runs` upserted; rollback on error leaves transcript untouched
- [X] T021 [P] [US1] Failing tests `app/test/diarize/run.test.ts` for the orchestrator: during an active recording runs with 1 thread at lowest priority (a run with more threads is restarted with 1); stops with reason `asr-lag` when the live-transcription lag median > 3 s and restarts when < 1.5 s or the recording ends; timeout counts only time running with no recording; `unavailable` reasons (`no-model`, `model-unverified`, `no-recording`); `failed` on helper error; timeout at 3 × SC-004 budget → `failed`/`timeout`; cancel → `cancelled`; app restart with `running` → `waiting`; two-track consultations never run; `voices.grouped` audited with counts only; after a run no table, file or log holds voice vectors or centroids (only `voiceprint.enc` may exist) (FR-011)
- [X] T022 [P] [US1] E2E `app/e2e/clinical/diarize/grouping.spec.ts` (fake): in-person consultation → progress shown → `voice-header` Speaker 1/2, one split line, one Unassigned; imported file grouped; telehealth fixture shows no voice headers and keeps mic labels; fake failure → `voices-unavailable` with reason

### Implementation for User Story 1

- [X] T023 [US1] Implement `app/src/main/diarize/place.ts` (pure, per research R4 and data-model validation rules)
- [X] T024 [US1] Implement `app/src/main/diarize/apply.ts` (data-model "Apply step", steps 2–3; re-run step 1 left for T035)
- [X] T025 [US1] Implement `app/src/main/diarize/run.ts`: queue per consultation; obtain PCM via existing `trackFile` → `plainCopy`/`fromPlainCopy` → `helperDecode` (no new plaintext file); call helper (or fake), `placeLines`, `applyPlan`; maintain `diarization_runs` state/progress/reason; thread/priority choice and lag monitor fed by the live pipeline's existing final-line timings (research R9); send `voices:changed`; log `DIARIZE` counts/timings only
- [X] T026 [US1] Wire ordering in `app/src/main/index.ts`: await grouping inside the `transcribed` hook for single-track clinical consultations and in the `savedTranscriptions` success path before `summarize`, so the draft waits (FR-001a, research R5); on any non-`done` state continue to the existing 003 per-line suggestion
- [X] T027 [US1] IPC `voices:status`, `voices:cancel`, event `voices:changed` in `app/src/main/index.ts`, `app/src/preload/index.ts`, `app/src/shared/types.ts` (contracts/ipc.md)
- [X] T028 [US1] Transcript UI in `app/src/renderer/src/components/Transcript.tsx`: turn header `Speaker N` for voice keys (`data-testid="voice-header"`), "Unassigned" for `VOICE_UNASSIGNED`; `transcriptSpeaker` in `app/src/shared/transcript.ts` maps voice keys; grouping progress bar with Cancel (`voices-progress`); unavailable/failed message with reason text and what to do (`voices-unavailable`)

**Checkpoint**: US1 independently testable with the fake diariser and with real models on an imported file.

---

## Phase 4: User Story 2 - Label each voice once (Priority: P1)

**Goal**: One action labels every line of a voice; line labels win; low-confidence lines stay suggested; draft follows.

**Independent Test**: Grouped two-voice consultation: Speaker 1 → Clinician, Speaker 2 → Patient; all lines follow;
one line changed back; regenerate; attribution follows; clinician-only sections cite no low-confidence or patient line.

### Tests for User Story 2 ⚠️

- [X] T029 [P] [US2] Failing tests in `app/test/notes/roles.test.ts`: voice role applies to its lines; line override wins and survives voice relabel; confirmed voice + `confident = 0` line → status `suggested`; `clinicianCertain` false for it; `VOICE_UNASSIGNED` key cannot take a voice role; Confirm all confirms suggested voice roles and low-confidence lines with a role
- [X] T030 [P] [US2] Failing test `app/test/notes/psychCheck.test.ts` (extend): a patient line wrongly in the Clinician voice with `confident = 0` cannot source MSE/Risk/Impression/Plan (SC-003)
- [X] T031 [P] [US2] E2E `app/e2e/clinical/diarize/voiceRoles.spec.ts` (fake): label voices, change one line, regenerate, attribution follows, clinician edits kept, `data-confident="false"` badge shown as suggested; labelling both voices takes ≤ 2 actions and completes in < 30 s of test time (SC-005)

### Implementation for User Story 2

- [X] T032 [US2] Extend `effectiveRoles` in `app/src/main/notes/roles.ts` with the confidence rule (data-model "Effective role"); read `line_voices`; reject voice-level labels on `VOICE_UNASSIGNED` in `setSpeakerRole`
- [X] T033 [US2] Extend `roles:get` to return `voice` and `confident` (`LineRoleView` in `app/src/shared/types.ts`, handler in `app/src/main/index.ts`); `roles:set-speaker` audits `speaker.relabelled` with line count as today
- [X] T034 [US2] UI: voice role control in the turn header (`voice-role`) using `roles.setSpeaker`, and low-confidence marker in `app/src/renderer/src/components/RoleBadge.tsx` (`data-confident`, "?" suffix, tooltip "Not sure this line is Speaker N — check it"); `ConfirmRoles` counts low-confidence lines too
- [X] T035 [US2] "Group voices" re-run (FR-009a): `voices:group` IPC; in `apply.ts` implement re-run step 1 (materialise voice-confirmed confident lines into `line_roles`, clear voice keys and `line_voices`), never split lines cited in `draft_sources`; afterwards rewrite an unedited draft, leave an edited one; menu action `voices-group` in `Transcript.tsx` shown only when a recording is kept and models are installed; tests added to `app/test/diarize/apply.test.ts` and `app/e2e/clinical/diarize/regroup.spec.ts`

**Checkpoint**: US1 + US2 give the full MVP: grouped transcript, one-click voice labels, safe clinician-only sections.

---

## Phase 5: User Story 3 - Role suggestions per voice (Priority: P2)

**Goal**: Each voice gets a suggested role from what it said; undecidable voices get none.

**Independent Test**: On eval consultations, suggestions are per voice, shown as suggested, never confirmed until
Confirm all.

### Tests for User Story 3 ⚠️

- [X] T036 [P] [US3] Failing tests in `app/test/notes/suggestRoles.test.ts`: voice mode samples ≤ 40 lines per voice in order, parses `V<n>: C|P|O|U`, `U`/unparseable → no suggestion, never overrides confirmed voices or line overrides; per-line mode still used when grouping did not run

### Implementation for User Story 3

- [X] T037 [US3] Add voice mode to `app/src/main/notes/roleSuggest.ts` (prompt with `SUGGEST_MARK`, Australian English) and `applyVoiceSuggestions` in `app/src/main/notes/roles.ts` writing `speaker_roles` status `suggested`
- [X] T038 [US3] Switch `clinical.suggest` in `app/src/main/index.ts` to voice mode when `diarization_runs.state = done`, per-line otherwise; send `roles:changed`
- [X] T039 [US3] Fake engine in `app/src/main/notes/fake.ts` answers voice-mode prompts (`V1: C`, `V2: P`); extend `app/e2e/clinical/diarize/grouping.spec.ts` to assert suggested voice roles then Confirm all
- [X] T040 [US3] Score the prompt change: add single-mic voice-labelled cases to `app/eval/consultations/`, run `pnpm -C app eval:check` and `pnpm -C app eval:notes`, record results in `app/eval/results/<date>/` (003 FR-015, Principle VI)

---

## Phase 6: User Story 4 - Voice models set up with the others (Priority: P2)

**Goal**: First-run setup downloads, verifies and lists the voice models; missing models fall back honestly.

**Independent Test**: Fresh install with only approved hosts: models downloaded, verified, listed under Voices; hosts
blocked → setup names them; models removed → per-line suggestions with "voice grouping unavailable" message.

### Tests for User Story 4 ⚠️

- [X] T041 [P] [US4] Failing tests in `app/test/firstRun/` : `modelsResult` requires `diar` verified with `asr` and `llm`; size shown includes voice models; disk-space check includes them; blocked host error names `huggingface.co`
- [X] T042 [P] [US4] Failing test in `app/test/setup.test.ts`: existing install without `diar` downloads it in the background after the notes model (like the embedding model) and resumes after interruption

### Implementation for User Story 4

- [X] T043 [US4] Update `modelsResult` in `app/src/main/firstRun/checks.ts` and the models step progress/size in the first-run UI (`app/src/renderer/src/components/` first-run models step) to include the voice models
- [X] T044 [US4] Background download for existing installs in `app/src/main/setup.ts` (after notes model, like embedding); on verification failure mark `model-unverified`
- [X] T045 [US4] Settings → Models lists "Voices" entries via `ModelPaths.diar` (`app/src/renderer/src/components/settings/`), with re-check; `voices-unavailable` message for `no-model`/`model-unverified` says "Voice grouping isn't installed — open Settings → Models to finish setup"
- [X] T046 [US4] Update `docs/it-deployment.md`: voice models (~50 MB) downloaded from the same approved host; nothing new to allow

---

## Phase 7: User Story 5 - The clinician's voice is recognised automatically (Priority: P3)

**Goal**: Optional, encrypted, deletable clinician voiceprint labels their voice Clinician automatically.

**Independent Test**: Enrol; enrolled clinician's consultations auto-labelled; another clinician's not; delete →
file gone, no further matches.

### Tests for User Story 5 ⚠️

- [X] T047 [P] [US5] Failing tests `app/test/diarize/enrol.test.ts`: voiceprint written encrypted (no plaintext vector on disk), loaded only with matching `modelId` (else `stale`), one per profile, re-enrol replaces, delete overwrites + unlinks (file absent, SC-009); voiceprint never appears in audit export, DB export, letters or copied text (FR-011b); passage rejection `too-short` / `too-noisy` / `no-speech`; audits `voice.enrolled` / `voice.enrolment_deleted` with counts only
- [X] T048 [P] [US5] Failing tests `app/test/diarize/match.test.ts`: exactly one centroid ≥ `enrolMatch` and ahead of others by `enrolMargin` → that voice Clinician confirmed (confident lines only, FR-008); none or two candidates → no label; clinician's existing labels never overwritten; `voice.matched` audited
- [X] T049 [P] [US5] E2E `app/e2e/clinical/diarize/enrolment.spec.ts` (fake embed): explanation and agreement required before recording; three passages; finish; next consultation auto-labels Speaker 1 Clinician; delete; next consultation not auto-labelled

### Implementation for User Story 5

- [X] T050 [US5] Add `embed` mode to `app/native/verbatim-diarize/main.cpp` (sherpa-onnx speaker embedding extractor; output `embedding` with `dims`, `speechMs`, `snr`) and extend the smoke test in `app/scripts/diarize-smoke.mjs`; implement `runEmbed` in `app/src/main/diarize/helper.ts` and fake embeddings in `app/src/main/diarize/fake.ts`
- [X] T051 [US5] Implement `app/src/main/diarize/enrol.ts`: in-memory passage capture from the microphone (reuse 006 test-recording capture), quality checks, average + normalise, write `userData/voiceprint.enc` via `audioCrypt` `encryptFile`/`decryptToFile` with the profile data key, secure delete, `match(centroids, voiceprint, thresholds)`
- [X] T052 [US5] Call `match` in `app/src/main/diarize/run.ts` after `applyPlan` and before suggestion; write the matched voice's `speaker_roles` as clinician/confirmed; set `diarization_runs.matched`
- [X] T053 [US5] IPC `enrolment:status|start|passage|finish|delete` in `app/src/main/index.ts`, `app/src/preload/index.ts`, `app/src/shared/types.ts` (contracts/ipc.md; no audio over IPC)
- [X] T054 [US5] Settings page `app/src/renderer/src/components/settings/VoiceEnrolment.tsx` ("Your voice"): what is stored, where, that it never leaves the computer, how to delete; explicit agreement checkbox; three passages with level meter and per-passage result; enrolled state with date and Delete; stale-model prompt to enrol again

---

## Phase 8: Polish & Cross-Cutting

- [X] T055 [P] Consent wording (FR-018): update `DEFAULT_POLICY.consentWording` in `app/src/main/protection/policy.ts` with the voice sentence, bump `consentWordingVersion` to `default-2`; test in `app/test/protection/policy.test.ts`; update `specs/002-patient-data-protection/contracts/policy-file.md` default text
- [ ] T056 Record the audio evaluation set in `app/eval/diarization/` (≥ 10 simulated consultations covering two-person, carer, interpreter, similar voices, overlap, one voice, enrolled present/absent; Australian accents) with reference timelines
- [X] T057 Implement `app/scripts/eval-diarization.mjs`: run the real helper and `placeLines` on each case; report DER, % speech to correct voice (SC-001), % Unassigned lines (SC-002), clinician-only leakage after confirm (SC-003), seconds per 30 min audio (SC-004), enrolment match/false-match (SC-008), helper peak memory (plan goal ≤ 1 GB); write `app/eval/results/<date>/diarization.json`
- [ ] T058 Run `pnpm -C app eval:diar` on the minimum laptop (4-core 2021+, 16 GB, no GPU) for TitaNet-small and WeSpeaker ResNet34; pick the embedding model and tune thresholds (research R2/R3/R6); update `catalog/catalog.json` and record results in the PR — merge is blocked until they are present (Principle VI)
  - 2026-12-03 (dev machine, not the minimum laptop): thresholds tuned on PriMock57 and 3-person cases built from it; cluster 0.9 + centroid merge 0.6 + fold 0.5/15 s → DER 14.7 % (from ~64 %), voice count right in 91 %, third person kept in 10/10. Open: minimum-laptop timing, embedding comparison, short patient replies under the clinician's voice (~7.6 % of non-overlapped patient pieces).
  - 2026-12-04: embedding comparison done (TitaNet-small kept; TitaNet-large equal but 2.5× slower; WeSpeaker ResNet34/CAM++ fail in sherpa-onnx v2.0.3). Short replies: edge rule (300 ms, lines < 1.5 s) → 379 → 103 confident leaks of 4967 patient turns, speech to check 9.1 → 14.7 %. Speed proxy: 263 s per 30 min on 4 efficiency cores (target 300 s), 572 MB. Open: a real minimum laptop.
- [X] T059 [P] Extend the egress test (`app/test/egress/`) to run a full record → group → draft cycle with the real helper and the real voice models (~50 MB, cached for CI; fake ASR and notes engines) and assert no connections besides catalog downloads and no listening sockets from `verbatim-diarize` — done at helper level (`app/test/egress/diarizeHelper.test.ts`: no socket imports in the helper or its libraries; no socket held while grouping/embedding the fixture with the real models); the app's egress guard covers the rest
- [X] T060 [P] Extend `app/test/logPrivacy.test.ts`: `DIARIZE` log lines and helper stderr contain no transcript text, voice vectors or names
- [X] T061 [P] Update `docs/building.md` (diarize build prerequisites, `VERBATIM_NO_DIARIZE`) and `README.md` (voice grouping, enrolment, Settings → Your voice)
- [ ] T062 Run quickstart.md end to end on Linux, Windows and macOS (fake and real models); `pnpm -C app typecheck`, `pnpm -C app test`, `pnpm -C app test:clinical`, `pnpm -C app e2e:clinical` all green

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (1)** → **Foundational (2)** → user stories → **Polish (8)**.
- Foundational blocks everything: helper (T004–T007), catalog/models (T008–T010), storage/track mode (T011–T015),
  helper client/fake (T016–T018).

### User story dependencies

- **US1 (P1)**: after Foundational. MVP core.
- **US2 (P1)**: after US1 (needs voice keys and `line_voices`). US1 + US2 = MVP.
- **US3 (P2)**: after US1 (needs `diarization_runs.state`); independent of US2.
- **US4 (P2)**: after Foundational (T010); independent of US1–US3 except the fallback message in T028.
- **US5 (P3)**: after US1 (needs centroids from runs) and US2 (confidence rule for matched voices).
- **T058** (model choice) needs T056–T057 and MUST finish before the PR that adds the `diarization` catalog entry is
  merged (Principle VI). T009 may be developed earlier but must not merge without T058's results in the PR.

### Within each story

Tests first (fail) → pure logic → storage/orchestration → IPC → UI → e2e green.

### Parallel opportunities

- Phase 1: T002, T003.
- Phase 2: T007 with T008–T010; T015 and T018 with anything after T012; T013/T014 alongside the helper tasks.
- US1: T019–T022 together; then T023 and T027 in parallel.
- US2: T029–T031 together.
- US4 can run fully in parallel with US2/US3.
- US5: T047–T049 together; T050 (C++) in parallel with T051 (TS).
- Polish: T055, T059, T060, T061 together; T056 can start as soon as Phase 1 is done.

## Parallel Example: User Story 1

```text
Task: "T019 place.test.ts"   Task: "T020 apply.test.ts"   Task: "T021 run.test.ts"   Task: "T022 grouping.spec.ts"
then
Task: "T023 place.ts"        Task: "T027 voices:* IPC"
```

## Implementation Strategy

1. **MVP** = Phases 1–2 + US1 + US2: grouped transcripts, split Q/A lines, one-click voice labels, safe
   clinician-only sections, imported files fixed. Validate with the fake diariser and one real imported recording.
2. **Then** US4 (setup polish for existing installs) and US3 (per-voice suggestion, eval-scored prompt).
3. **Then** US5 (enrolment) — privacy-sensitive; consent wording reviewed by governance before release.
4. **Merge gate**: T056–T058 eval on the minimum laptop meets SC-001, SC-002, SC-004, SC-008, results recorded in the
   PR; egress and log
   privacy tests green.
