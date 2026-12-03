# Voice grouping evaluation set (feature 007)

Audio consultations for scoring voice grouping (Constitution VI: diarisation error rate before merge). Run with
`pnpm -C app eval:diar`; results go to `app/eval/results/<date>/diarization.json`.

**Simulated data only.** Every recording is staff or volunteers reading a script, with their written agreement to
the recording being kept in this repository. No patient, no real consultation, no identifying details in scripts.

## Files

Each case is a pair with the same name:

- `<case>.wav` — 16 kHz, mono, 16-bit PCM, recorded on one microphone in a consultation-room setting.
- `<case>.json`:

```json
{
  "title": "Two-person review, quiet room",
  "speakers": [
    { "id": "A", "role": "clinician" },
    { "id": "B", "role": "patient" },
    { "id": "C", "role": "other", "otherRole": "interpreter" }
  ],
  "timeline": [
    { "speaker": "A", "startMs": 0, "endMs": 4200 },
    { "speaker": "B", "startMs": 4300, "endMs": 9100 }
  ],
  "enrolled": "A"
}
```

`timeline` is the reference: who spoke when, overlaps allowed (two entries covering the same time). `enrolled` is
optional and names the speaker whose enrolment passages are in `<case>.enrol-1.wav` … `<case>.enrol-3.wav` (each
~10 s, the same speaker reading the enrolment passages). A case with `enrolled` naming a speaker who does **not**
speak in the consultation tests the false-match rule (SC-008).

## Cases the set must cover (research R6, FR-017)

1. Two people, quiet room (several, different voices and accents, Australian English).
2. Three people: clinician, patient, carer.
3. With an interpreter (some speech in another language).
4. Similar voices (e.g. parent and adult child).
5. Overlapping speech (interruptions, talking over).
6. One voice only (a dictated note).
7. Enrolled clinician present.
8. Enrolled clinician absent (a colleague consults).
9. Background noise (fan, corridor) and a phone on speaker.
10. A long consultation (≥ 30 minutes) for the speed target (SC-004).
