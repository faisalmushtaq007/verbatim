# Data Model: Voice Diarisation

All tables live in the clinical edition's encrypted database (feature 002) and are deleted with their consultation
(`ON DELETE CASCADE` from `meetings` / `segments`). Created in the clinical store init next to 003's role tables.

## Existing, reused

- **segments** (`store.ts`): `id, meeting_id, track ('me'|'them'), start_ms, end_ms, text, speaker, hidden,
  echo_confident`. This feature writes `speaker` for single-track lines:
  - `'\u001fvoice:N'` (N = 1…6): line placed in voice N.
  - `'\u001fvoice:?'`: grouping ran and could not place the line (Unassigned).
  - unchanged (`'me'`, `AUDIO_SPEAKER`): grouping has not run, or was unavailable.
  The original speaker value is recoverable from the track (`me` → `'me'`, `them` → `AUDIO_SPEAKER`).
- **speaker_roles** (003): `(meeting_id, speaker_key, role, other_role, status)`. A voice's role is the row with
  `speaker_key = '<track>:\u001fvoice:N'`. Status `suggested` (per-voice suggestion), `confirmed` (clinician, Confirm
  all, or enrolment match).
- **line_roles** (003): `(segment_id, role, other_role, status)`. Per-line overrides; always win (FR-006).
- **draft_sources** (003): read to protect cited lines from splitting on re-runs.

## New tables

### segment_words

Word times for single-track clinical lines, saved with the line (research R4).

| Column | Type | Notes |
|---|---|---|
| segment_id | INTEGER FK → segments.id CASCADE | |
| idx | INTEGER | 0-based order within the line |
| start_ms, end_ms | INTEGER | meeting time |
| text | TEXT | word as recognised (part of the transcript, same protection) |

PK `(segment_id, idx)`. Written by `store.addSegments` when the edition is clinical and the consultation is
single-track. Absent for consultations recorded before this feature.

### line_voices

| Column | Type | Notes |
|---|---|---|
| segment_id | INTEGER PK FK → segments.id CASCADE | |
| voice | INTEGER NULL | 1…6; NULL = Unassigned |
| confident | INTEGER 0/1 | FR-003/FR-008: only confident lines are confirmed with their voice |
| split_from | INTEGER NULL | original segment id when this line came from a split (audit/debug only) |

### diarization_runs

One row per consultation (latest run).

| Column | Type | Notes |
|---|---|---|
| meeting_id | TEXT PK FK CASCADE | |
| state | TEXT | `waiting` \| `running` \| `done` \| `failed` \| `cancelled` \| `unavailable` |
| progress | INTEGER | 0–100 |
| reason | TEXT NULL | code, not prose: `no-model`, `model-unverified`, `no-recording`, `helper-failed`, `cancelled`, `timeout`, `asr-lag` |
| voices | INTEGER | voices found |
| model_id | TEXT | embedding model id used |
| matched | INTEGER 0/1 | enrolment matched a voice |
| updated_at | INTEGER | ms |

### Voiceprint (file, not a table)

`userData/voiceprint.enc`, AES-256-GCM via `audioCrypt` with the profile data key. Plaintext is JSON:
`{ version: 1, modelId, dims, vector: number[], enrolledAt, passages: 3 }`. At most one per profile (FR-011a).
Deleted by overwrite + fsync + unlink (FR-011b, SC-009).

## Effective role (extends 003)

For a line *l* in a single-track consultation:

1. `line_roles[l]` if present → that role and status.
2. else if `l.speaker` is a voice key and `speaker_roles[voice]` exists → that role; status = the voice's status,
   **except** `confirmed` becomes `suggested` when `line_voices[l].confident = 0` (FR-008).
3. else → `unassigned`, `suggested`.

Two-track consultations: unchanged (mic-certain). `trackMode(segs)` decides: `two-track` iff the consultation has
`them` lines whose speaker is neither `AUDIO_SPEAKER` nor a voice key (a grouped import keeps voice keys on its
`them` track); otherwise `single-track` (research R8).

`clinicianCertain(line)` is unchanged (clinician with status `mic` or `confirmed`), so step 2's exception keeps
low-confidence lines out of clinician-only sections.

## Grouping run lifecycle

```text
          recording ends / import transcribed / "Group voices"
                              │
        no model / unverified │ no recording kept
          ┌──────────────────┼──────────────────┐
          ▼                  ▼                  ▼
    unavailable          waiting ◄──(live transcription lags: asr-lag)──┐
                             │ (lag recovered or recording ends)        │
                             ▼                                          │
                          running ──────────────────────────────────────┘
                             │  ├─cancel──► cancelled
                             │  ├─helper error / > 15 min running with no recording──► failed
                             ▼
                           done  → enrolment match → per-voice suggestion → draft
```

While a recording is active, `running` uses 1 thread at the lowest priority (research R9).
`unavailable`, `failed`, `cancelled` → 003 per-line suggestion, transcript shows the reason, "Group voices" offered
when possible (FR-013, FR-009a). App restart while `running` → `waiting` (restart from the beginning).

## Apply step (one transaction)

1. **Re-run only**: materialise the clinician's work before replacing voices: for every line whose effective status
   is `confirmed` via its voice (step 2 above, confident), write a `line_roles` override with that role/confirmed;
   then delete `speaker_roles` rows with voice keys and `line_voices` rows for the consultation (FR-009a).
2. For each line plan from `place.ts`:
   - `assign(voice, confident)` → set `speaker`, upsert `line_voices`.
   - `unassigned` → `speaker = '\u001fvoice:?'`, `line_voices.voice = NULL`.
   - `split(pieces)` → only if the line has no confirmed `line_roles` override and (re-run) is not in
     `draft_sources`; otherwise the line becomes `unassigned`. Insert pieces as new segments (same track; times from
     their first/last word; text = words joined), move their `segment_words`, write `line_voices.split_from`, delete
     the original segment.
3. Upsert `diarization_runs` (`done`, voices, model_id).

## Validation rules

- Voice numbers are 1…6, numbered by first speech time (FR-001).
- A consultation with one voice found has exactly voice 1; no empty voices are stored (US1-4).
- Split pieces: concatenated text equals the original line's words in order; piece times are within the original's
  span and non-overlapping (FR-001a).
- `line_voices.confident = 1` implies `voice IS NOT NULL`.
- Voiceprint `modelId` must equal the installed embedding model id, else treated as absent.

## Audit (counts only; keys `^[a-z]{1,20}$`)

| Action | Counts |
|---|---|
| `voices.grouped` | `voices`, `lines`, `unassigned`, `split`, `seconds` |
| `voice.matched` | `voices` |
| `voice.enrolled` | `passages` |
| `voice.enrolment_deleted` | — |
| `speaker.relabelled` (existing, 003) | `lines` — reused for voice and line relabels |
