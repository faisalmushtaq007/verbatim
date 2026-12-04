# Implementation Plan: Voice Diarisation for Single-Microphone Consultations

**Branch**: `007-voice-diarization` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/007-voice-diarization/spec.md`

## Summary

Single-track consultations (one microphone, or an imported audio file) get their transcript lines grouped by voice
on the clinician's computer. A new native helper, `verbatim-diarize` (sherpa-onnx + ONNX Runtime, research R1), reads
the decrypted 16 kHz stream on stdin and returns voice regions with overlap and confidence. The app maps them onto
saved word times, splits lines at voice changes before the draft is written, stores voices as speaker keys so the
existing 003 role machinery (speaker roles, line overrides, Confirm all, regeneration) works per voice, and only
confirms confidently placed lines when a voice is confirmed. Per-voice role suggestion replaces per-line suggestion
for grouped consultations. An optional, encrypted voiceprint of the clinician's own voice labels them automatically.
Models come through the catalog and first-run setup; an audio-based evaluation set measures DER and speed.

The feature also fixes an existing defect: imported audio files are treated as telehealth today (research R8).

## Technical Context

**Language/Version**: TypeScript 5.9, Electron 44.9 (Node 24); C++17 for the new helper
**Primary Dependencies**: sherpa-onnx C API (Apache-2.0, pinned release) and ONNX Runtime (MIT, pinned prebuilt), new
in the native pipeline; models: pyannote segmentation-3.0 (MIT) + TitaNet-small or WeSpeaker ResNet34 (CC-BY-4.0),
choice made by the R6 benchmark. Existing: `verbatim-audio decode`, `audioCrypt`, `notes/roles.ts`, `roleSuggest.ts`,
`setup.ts`, `@verbatim/picker` catalog schema
**Storage**: encrypted DB: new tables `segment_words`, `line_voices`, `diarization_runs`; voices reuse
`speaker_roles` (speaker key `me:\u001fvoice:N` / `them:\u001fvoice:N`); voiceprint in `userData/voiceprint.enc`
(AES-256-GCM via `audioCrypt`); models in `<models>/diar/`
**Testing**: Vitest (word→voice mapping, splitting, effective roles with confidence, enrolment match, helper protocol
parser, catalog, setup), helper smoke test on each OS in the native build, Playwright clinical e2e with a fake
diariser, `pnpm eval:diar` on real audio (DER, speed, enrolment)
**Target Platform**: Windows 10/11 x64, Ubuntu 22.04+ x64, macOS arm64 — clinical edition only
**Project Type**: Desktop app (Electron), existing `app/` layout plus one native helper under `app/native/`
**Performance Goals**: 30-minute consultation grouped in ≤ 5 min on the minimum laptop (4-core 2021+, 16 GB, no GPU)
(SC-004); helper peak memory ≤ 1 GB; line mapping and splitting ≤ 1 s for 1,000 lines
**Constraints**: no network use beyond catalog downloads; no plaintext audio file written beyond the existing
`plainCopy`; voice characteristics kept only in memory except the clinician's voiceprint; live transcription never
slowed (during a recording: 1 thread, lowest priority, stops while live transcription lags — research R9);
upstream edition unchanged
**Scale/Scope**: up to 6 voices, consultations up to 2 h, one grouping run per consultation plus manual re-runs;
evaluation set ≥ 10 audio consultations

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] I. Local only: grouping and enrolment run in a local child process with no network access; models only from
  the catalog's host (`huggingface.co`) with pinned SHA-256; `check-download-hosts` covers the new URLs; logs carry
  counts and timings only, never text or voice data
- [x] II. Documentation only: grouping says *who* spoke, never interprets *what* was said; clinician-only sections
  still use only confirmed lines (FR-008 tightens this for low-confidence lines)
- [x] III. Review & traceability: voices are editable labels feeding regeneration (003 FR-011); splitting happens
  before the draft so every source points to an existing line; re-runs never remove cited lines
- [x] IV. Consent: default consent wording gains the voice sentence (FR-018); grouping needs a kept recording, so
  withdrawal (which deletes audio) also removes the possibility; enrolment has its own explicit agreement
- [x] V. At rest / audited: new tables in the encrypted DB; voiceprint encrypted with the keystore-held data key and
  securely deleted; new audit actions `voices.grouped`, `voice.enrolled`, `voice.enrolment_deleted`, `voice.matched`
  (counts only); grouping honours audio retention (no recording → no grouping)
- [x] VI. Evaluation: audio evaluation set and `pnpm eval:diar` (DER, speed, enrolment) ship with the feature; the
  per-voice suggestion prompt is scored on the notes eval set before merge
- [x] VII. Platforms: helper builds in `native.mjs` / `native.sh` on all three OSes; ONNX Runtime is a shared library,
  not a separate runtime; no Python; upstream touch points listed below are small and marked

**Post-design re-check** (after data-model and contracts): all gates still pass. Note for VII: sherpa-onnx and ONNX
Runtime are new native dependencies (a second inference runtime beside ggml). This is within the principle (builds in
the existing pipeline, no separate runtime) and justified in research R1; no Complexity Tracking entry needed.

## Project Structure

### Documentation (this feature)

```text
specs/007-voice-diarization/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── diarize-helper.md      # verbatim-diarize CLI protocol (stdin PCM, stdout JSON lines)
│   ├── catalog-diarization.md # catalog.json `diarization` key and schema
│   └── ipc.md                 # voices:* / enrolment:* IPC and roles:get additions
├── checklists/requirements.md
└── tasks.md                   # /speckit-tasks
```

### Source Code (repository root)

```text
catalog/
└── catalog.json                         # + "diarization": { segmentation, embedding, thresholds }
packages/picker/src/
├── catalog-schema.ts                    # + Diarization schema (closed object → new key)
└── types.ts

app/native/verbatim-diarize/               # NEW helper (C++17, sherpa-onnx C API)
├── main.cpp                             # `diarize` and `embed` modes, stdin PCM, stdout JSON lines
└── CMakeLists.txt
app/scripts/
├── native.mjs / native.sh               # build + copy verbatim-diarize and libonnxruntime to resources/bin
├── diarize-build.mjs                    # NEW: fetch pinned sherpa-onnx/onnxruntime (sha-checked), cmake build
└── eval-diarization.mjs                 # NEW: pnpm eval:diar
app/eval/diarization/                    # NEW: scripted simulated consultations (audio + reference timelines)

app/src/main/diarize/                    # NEW module (clinical only)
├── helper.ts                            # spawn verbatim-diarize, stream PCM, parse JSON lines, cancel, priority
├── place.ts                             # words → voices, confidence, split plan (pure)
├── apply.ts                             # transaction: split segments, write line_voices, speaker keys, run state
├── run.ts                               # orchestration: queue, recording-active pause, fallback reasons
├── enrol.ts                             # voiceprint create/load/delete/match (audioCrypt)
└── fake.ts                              # fake diariser for VERBATIM_FAKE

app/src/main/
├── store.ts                             # touch: save words for single-track clinical lines (segment_words)
├── notes/roles.ts                       # touch: trackMode(), confidence-aware effectiveRoles
├── notes/roleSuggest.ts                 # touch: per-voice mode
├── index.ts                             # touch: await grouping in `transcribed` + savedTranscriptions; IPC
├── setup.ts, shared/installedModels.ts  # touch: diar models (dir `diar`, role "Voices")
├── protection/audit.ts                  # touch: 4 new actions
└── protection/policy.ts                 # touch: consent wording default-2 (FR-018)

app/src/renderer/src/components/
├── Transcript.tsx                       # touch: "Speaker N" turn header, grouping progress/cancel, Group voices
├── RoleBadge.tsx                        # touch: low-confidence marker, voice-level control
└── settings/VoiceEnrolment.tsx          # NEW: explanation, agreement, 3 passages, quality check, delete

app/test/diarize/                        # NEW unit tests
app/e2e/clinical/diarize/                # NEW e2e (fake diariser)
```

**Structure Decision**: Additive clinical-only module `app/src/main/diarize/` plus one native helper, matching how
features 002–006 added `protection/`, `notes/`, `firstRun/`. Upstream touch points are the eight files marked
"touch", each a small guarded change (`IS_CLINICAL` / single-track only).

## Terminology

UI and spec say **voice grouping**; code and file names say `diarize`; prose in design documents says
**diarisation** (Australian spelling). The branch name `007-voice-diarization` is kept as created.

## Key Design Points

1. **Voices as speaker keys.** Placed lines get `segments.speaker = '\u001fvoice:N'` (sentinel like
   `AUDIO_SPEAKER`). The 003 machinery then works unchanged: `speakerKey` groups lines by voice, `roles:set-speaker`
   labels a voice, `turns()` starts a new turn at a voice change, line overrides in `line_roles` win (FR-005/006).
   Unassigned lines keep `speaker = '\u001fvoice:?'`, which never takes a role at voice level.
2. **Confidence-aware roles (FR-008).** `effectiveRoles` gains one rule: if a line's role comes from its voice and
   `line_voices.confident = 0`, its status is `suggested` even when the voice is `confirmed`. So `clinicianCertain`
   (unchanged) excludes it from clinician-only sections. "Confirm all" and per-line confirm write a `line_roles`
   override as today.
3. **Splitting (FR-001a).** `place.ts` is pure: input words + regions, output per-line plans
   (`keep | assign | split[] | unassigned`). `apply.ts` runs one transaction: delete the split segment, insert the
   pieces (same track, word-derived times, text joined from words), copy words, write `line_voices`. Never split: lines
   with a `line_roles` confirmed override, and on re-runs any line cited in `draft_sources` (FR-009a).
4. **Order.** Grouping is awaited before the draft (research R5); fallback on any failure leaves 003 per-line
   suggestion (FR-013). `diarization_runs.reason` drives the transcript message.
5. **Enrolment.** `embed` mode of the same helper; voiceprint file per profile; match after grouping, before
   suggestion (FR-011c).
6. **Imported files.** `trackMode()` makes them single-track (research R8).

## Risks

- **SC-004 on the minimum laptop**: published RTF numbers are on unknown hardware. Mitigation: R6 benchmark picks the
  embedding model; TitaNet-small at int8; segmentation step size raised if needed; budget measured in CI-independent
  eval runs on a real minimum laptop, recorded in the PR before merge.
- **ONNX Runtime packaging/signing on macOS** (notarisation of a second dylib): handled the same way as the ggml
  dylibs; verified in the first native-build task.
- **Accents and similar voices**: SC-001 measured on Australian-accented scripted audio; similar-voice cases may fall
  below target — accepted as edge case (relabel lines), tracked in eval results.

## Complexity Tracking

No constitution violations to justify.
