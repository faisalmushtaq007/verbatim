# Quickstart: Voice Diarisation (feature 007)

## Build

```sh
pnpm install --frozen-lockfile
pnpm -C app native          # now also builds verbatim-diarize + copies libonnxruntime into resources/bin
ls app/resources/bin | grep -E 'verbatim-diarize|onnxruntime'
app/resources/bin/verbatim-diarize --version
```

## Run with fake engines (seconds, no models)

```sh
VERBATIM_EDITION=clinical VERBATIM_FAKE=1 VERBATIM_USER_DATA=/tmp/verbatim-dev pnpm dev
```

Start an in-person (single-microphone) consultation and stop it. The fake diariser groups the fake lines into
Speaker 1 / Speaker 2, with one split line and one Unassigned line. Check:

1. Turn headers read "Speaker 1" / "Speaker 2"; a progress bar showed while grouping.
2. Set Speaker 1 → Clinician: every confident Speaker 1 line shows Clinician; the low-confidence one shows
   "Clinician?" (suggested).
3. Regenerate: MSE/Risk/Impression/Plan cite only confirmed Clinician lines.
4. Transcript menu → "Group voices": runs again; your line-level labels stay.

## Run with real models

```sh
VERBATIM_EDITION=clinical VERBATIM_USER_DATA=/tmp/verbatim-real pnpm dev
```

Setup downloads the two voice models (~50 MB) with the others (Settings → Models lists them under **Voices**).
Import a two-person recording: the transcript is grouped after transcription, before the draft. The log shows
`DIARIZE grouped: voices=2 lines=… unassigned=… split=… seconds=…` (counts only).

Enrolment: Settings → Your voice → read the explanation, agree, read three passages, finish. Record a consultation:
your voice is labelled Clinician automatically. Settings → Your voice → Delete: `userData/voiceprint.enc` is gone.

## Tests

```sh
pnpm -C app test test/diarize test/notes/roles.test.ts test/notes/suggestRoles.test.ts
pnpm -C app test:clinical
pnpm -C app e2e:clinical -- diarize
pnpm -C app eval:diar          # real helper + models on app/eval/diarization; writes app/eval/results/<date>/diarization.json
```

`eval:diar` reports DER, % speech to the correct voice (SC-001 ≥ 90%), % Unassigned lines (SC-002 ≤ 10%),
clinician-only leakage (SC-003 = 0), seconds per 30 min of audio (SC-004 ≤ 300 on the minimum laptop) and enrolment
match rates (SC-008). Run it on the minimum laptop (4-core 2021+, 16 GB, no GPU); results must be in the PR before merge (Principle VI).

## Egress

The existing egress test must still show no connections other than catalog model downloads; the helper opens none.
