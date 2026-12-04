# Research: Voice Diarisation for Single-Microphone Consultations

Phase 0 for [plan.md](plan.md). Each item: Decision, Rationale, Alternatives considered.

## R1. Diarisation runtime

**Decision**: A new native helper, `verbatim-diarize`, a small C++ program on the
[sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) C API (Apache-2.0), which runs its models through ONNX Runtime
(MIT). It ships as a binary plus the ONNX Runtime shared library in `resources/bin`, like `parakeet-server` and its
`libggml-*` libraries. The app talks to it the way it talks to `verbatim-audio decode`: a one-shot child process,
16 kHz mono float32 PCM on stdin, JSON lines on stdout (contract: [contracts/diarize-helper.md](contracts/diarize-helper.md)).

**Rationale**:
- sherpa-onnx has a complete offline speaker-diarisation pipeline (segmentation → speaker embeddings → clustering) and
  a speaker-embedding API, in one C library, on Windows x64, Linux x64 and macOS arm64. Enrolment (US5) uses the same
  embedding model, so no second stack is needed.
- No Python or separate runtime on the clinician's computer (Principle VII): ONNX Runtime is a shared library loaded
  by the helper, the same arrangement as the ggml backends.
- A child process, not a Node addon: a crash cannot take down the main process, `nice`/priority can be lowered so
  live transcription keeps priority (FR-009), and it matches every other helper.
- One-shot stdin/stdout, not an HTTP server like `parakeet-server`: grouping runs once per consultation, so there is
  no model to keep warm, and there is no port to bind or check (the egress test stays trivially clean).

**Alternatives considered**:
- *ggml port inside the whisper.cpp tree* (nearest to the existing pipeline): no maintained ggml port of a segmentation
  or speaker-embedding model was found; writing one is a model-port project in its own right.
- *NVIDIA Sortformer (ONNX or community GGUF)*: end-to-end and handles overlap well, but is capped at 4 speakers
  (spec supports 6), community exports only, and has no embedding output for enrolment.
- *pyannote.audio*: Python/PyTorch; ruled out by Principle VII.
- *whisper.cpp `--diarize` / tinydiarize*: stereo-channel heuristic and a speaker-turn token respectively; neither
  separates voices on one channel.
- *Picovoice Falcon*: closed source, licence keyed; ruled out by the licence policy.

## R2. Models

**Decision**: Two models, both downloaded from `huggingface.co` at a pinned commit and checked against a pinned
SHA-256 (Principle I):
1. **Segmentation**: pyannote segmentation-3.0, sherpa-onnx ONNX export (MIT, ~6 MB). Finds speech, speaker changes
   and overlap within 10 s windows (powerset output: up to 3 speakers per window, overlap explicit).
2. **Speaker embedding**: chosen by the benchmark in R6 between **NeMo TitaNet-small** (CC-BY-4.0, ~40 MB) and
   **WeSpeaker ResNet34 VoxCeleb** (CC-BY-4.0, ~26 MB). Default candidate: TitaNet-small, which was the fastest in
   sherpa-onnx's published benchmark (RTF ≈ 0.11 vs ≈ 0.24–0.30 for 3D-Speaker on the same clip).

Both licences are already on the allow-list (`catalog/licenses.json`: MIT, CC-BY-4.0); attribution goes in the
catalog and `resources/licenses` like Parakeet's.

**Rationale**: Segmentation-3.0 handles overlap explicitly, which FR-003 needs (overlap → Unassigned). English
VoxCeleb-trained embeddings suit Australian English speech. Total download ~50 MB, well under the spec's 1 GB
assumption.

**Alternatives considered**: 3D-Speaker ERes2Net / CAM++ (licence not confirmed in research; slower on the published
benchmark); TitaNet-large (better accuracy, ~4× slower and larger — kept as a fallback if R6 fails SC-001).

**Open item (resolved during tasks, not blocking plan)**: confirm the exact Hugging Face repos, commits and licence
files for the chosen exports, and record them in the catalog.

## R3. Clustering and confidence

**Decision**: sherpa-onnx fast clustering with a distance threshold (not a fixed speaker count), capped at 6 voices.
The helper reports, per speech region, the voice number, an **overlap** flag (computed by the helper from regions of
different voices that overlap in time), and a per-region **confidence** in [-1, 1] from sherpa-onnx's
`compute_confidence` (how much closer the region is to its own voice than to any other). Regions shorter than
`minRegionMs` (300 ms) are dropped. A region is *confident* when it is not overlapped and its confidence is at least
`confident` (0.2, provisional). *(Implementation note: an earlier draft computed a centroid-distance "margin" in the
helper; sherpa-onnx v2.0.3 exposes an equivalent per-segment value, so the helper reports that instead.)* Thresholds are tuned on
the evaluation set (R6) and stored in the catalog entry so a model change carries its own thresholds.

**Rationale**: FR-003 forbids guessing; the confidence is a direct measure of "could this be the other voice". A
threshold-based cluster count avoids inventing a second voice when one person speaks (US1 scenario 4).

**Alternatives considered**: a fixed speaker count from the user (extra step for every consultation); per-line
posterior probabilities (not exposed by the C API).

## R4. Mapping voices onto transcript lines, and splitting (FR-001a)

**Decision**: Work at the word level. Each transcript word (start/end ms) takes the voice of the diarisation region
that covers most of it; a word in an overlapped region, in a voice beyond the cap (`voice: 0`), or not covered, is
*unplaced*; a word in a low-confidence region keeps its voice but is not *confident* (FR-008). A line
whose placed words all share one voice takes that voice; *confident* only if ≥ 80% of its words are placed and
confident. Where the voice changes inside a line, the line is split at the word boundary between the last word of one
voice and the first of the next (runs shorter than 2 words are merged into their neighbour and the line is marked not
confident). A line whose words cannot be placed is Unassigned.

To do this the app must keep word times, which it drops today (`store.addSegments` saves only line times). New table
`segment_words` stores them for single-track consultations in the clinical edition (encrypted DB). Consultations
recorded before this feature have no word times: on "Group voices" their lines are placed by line time only and are
never split; a line whose time span crosses a voice change is Unassigned.

**Rationale**: word times already exist (Parakeet tokens and whisper words, `asr/parakeet.ts`); saving them is cheaper
and more accurate than re-transcribing. Splitting at word boundaries keeps text and order exactly (FR-001a).

**Alternatives considered**: re-running ASR per diarised region (doubles CPU time, breaks SC-004); line-level only
(fails the clarified requirement for Q/A lines).

## R5. Pipeline order and the draft

**Decision**: For single-track consultations in the clinical edition, the order after the recording ends (or after an
imported file is transcribed) is: transcription finished → **grouping** → enrolment match → per-voice role suggestion
→ draft. Grouping is awaited inside the existing `transcribed` hook (`hookNotes`, `index.ts`) and the
`savedTranscriptions` success path, so the draft is not queued until grouping is done, failed, cancelled or
unavailable (FR-001a, FR-013). A cap (grouping takes longer than 3 × SC-004's budget) cancels and falls back.

**Rationale**: re-uses the existing "draft waits for transcription" gate; no new queue.

**Alternatives considered**: draft first, regenerate after grouping (wastes a notes-model run, the slowest step, and
risks citing lines that then split).

## R6. Evaluation (Principle VI, FR-017)

**Decision**: Add audio-based diarisation evaluation: `app/eval/diarization/` with simulated consultations recorded by
staff or volunteers reading scripts (no patient data), each with a reference speaker timeline (RTTM-style JSON) and
the eval set's existing line roles. Cases: two-person, three-person with carer, with interpreter, similar voices,
overlapping speech, one voice only, enrolled clinician present/absent. Runner `pnpm eval:diar` runs the real helper and
reports DER, % speech time to the correct voice (SC-001), % Unassigned lines (SC-002), clinician-only leakage after
confirm (SC-003), wall-clock vs audio length (SC-004) and enrolment match rates (SC-008). Results go to
`app/eval/results/<date>/diarization.json`. The embedding-model choice in R2 and the thresholds in R3 are made from this
run on the minimum laptop.

**Rationale**: the existing eval set is text-only; DER cannot be measured without audio. The constitution already
names DER.

**Alternatives considered**: public corpora (AMI, VoxConverse) — useful as a sanity check but not Australian clinical
conversation; may be used in addition, never instead.

## R7. Enrolment storage (FR-011a–d)

**Decision**: The voiceprint is the averaged embedding of 3 × ~10 s read passages (vector of 192–256 floats) plus the
embedding model id and enrolment date. It is stored as `userData/voiceprint.enc`, encrypted with the profile's data
key through the existing `audioCrypt` file encryption (AES-256-GCM, key in the OS keystore). Deletion overwrites the
file with zeros, `fsync`s and unlinks it. Enrolment recordings are held in memory only and never written to disk. A
voiceprint made with a different embedding model than the installed one is treated as absent and the clinician is
asked to enrol again.

Matching: cosine similarity between the voiceprint and each voice's centroid; a voice matches when similarity ≥ the
catalog threshold *and* exceeds every other voice's by the catalog margin. Exactly one match → that voice is labelled
Clinician, confirmed (FR-011c).

**Rationale**: a file outside the database keeps the voiceprint out of DB exports and makes deletion verifiable
(SC-009). Reuses existing encryption instead of a new primitive.

**Alternatives considered**: a table in the encrypted DB (deleted rows linger in free pages until vacuum); OS keystore
directly (size limits on some platforms).

## R8. Imported audio files are single-track

**Decision**: An imported file is saved as track `them` with speaker `AUDIO_SPEAKER`. `isTwoTrack()`
(`notes/roles.ts`) only looks for a `them` line, so today an imported file is treated as telehealth and every line is
labelled Patient, mic-certain, with no suggestions. Replace it with `trackMode(segs)`: `two-track` only when both `me`
lines and non-`AUDIO_SPEAKER` `them` lines exist; otherwise `single-track`. Grouping then runs on the one track that
exists.

**Rationale**: required by FR-001 ("or an imported audio file"); also fixes an existing 003 defect where imported
consultations bypass role suggestion.

## R9. Running without slowing live transcription (FR-009)

**Decision**: With no recording active, the helper runs at below-normal priority with
`threads = max(1, cores − 2)`. While a recording is active it runs with **1 thread at the lowest priority**
(`os.setPriority` idle / `PRIORITY_LOW`); a run already going with more threads when a recording starts is stopped
and restarted with 1 thread. A **lag monitor** reads the live pipeline's existing "final shown N ms after the speech
ended" timings: if the rolling 30 s median exceeds 3 s, the helper is stopped (state `waiting`, reason `asr-lag`) and
restarted from the beginning once the median is back under 1.5 s or the recording ends. The timeout (R5) counts only
time spent running with no recording active. The decrypted audio stream comes from the existing
`plainCopy` → `helperDecode` path (16 kHz float32), piped straight into the helper's stdin; no new plaintext file.

**Rationale**: back-to-back consultations are normal; pausing for the whole next recording would hold the previous
draft for up to an hour. Lag, not recording, is what FR-009 protects against, and the app already measures it.
Restart-from-start is the same recovery path as "App closed during grouping".

**Alternatives considered**: pause for the whole recording (draft delayed up to an hour); write the draft early and
rewrite it after grouping (two notes-model runs, draft changes under the clinician).

## R10. Per-voice role suggestion (US3)

**Decision**: Extend `roleSuggest.ts` with a voice mode: up to 40 lines per voice (evenly sampled, in order), prompt
asks for `V<n>: C|P|O|U` per voice. Fake engine answers by voice number. A prompt change → scored on the eval set
before merge (003 FR-015, Principle VI).

**Rationale**: judging a whole voice is more reliable than one line; one call instead of one per 120 lines.
