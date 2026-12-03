# Voice role suggestion: evaluation cases (feature 007 US3, research R10)

`pnpm eval:notes` also scores the per-voice role suggestion (`suggestVoiceRoles`) with the real notes model:
`test/notes/evalVoices.test.ts`. Its cases are

- every consultation in `../consultations/` turned into voices: its lines grouped by role (Other by kind), voices
  numbered by first speech, the expected answer being the role; and
- the hand-written cases here (`*.json`), for what the derived ones lack: a clinician who mostly listens, a patient
  who asks the questions, a carer who answers for the patient.

Case format: `{ "title", "voices": [{ "role": "clinician" | "patient" | "other", "lines": ["…"] }] }`, voices in
order of first speech.

Scored per voice: right, wrong, or no suggestion (U). A wrong Clinician ↔ Patient answer is the error that matters:
the clinician sees it as a suggestion only (FR-008), but it costs them a correction. Results go to
`eval/results/<date>/voices.md`.
