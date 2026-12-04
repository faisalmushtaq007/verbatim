<p align="center"><img src="app/build-clinical/icons/128x128.png" width="96" height="96" alt="Verbatim" /></p>

<div align="center"><strong>Verbatim</strong></div>
<div align="center">A local-only scribe for psychiatric consultations.<br />It writes down what was said. The clinician decides what it means.</div>
<br />

## What it is

Verbatim records a psychiatric consultation (in person or by telehealth), transcribes it and drafts the note and
letters on the clinician's own computer. Nothing is sent anywhere: no cloud, no account, no telemetry. It is built for
an Australian psychiatry department, in Australian English.

## What it does

- **Transcript** of the consultation, with who said each line (clinician, patient, carer, interpreter…), which the
  clinician can correct.
- **Voices told apart** on one microphone or an imported recording: lines are grouped as Speaker 1, Speaker 2… on this
  computer, each voice is labelled once (a role is suggested from what it said), and lines it cannot place stay
  Unassigned rather than guessed. Telehealth keeps its microphone/call labels. Optionally, the clinician can save their
  own voice (Settings → Your voice) so it is labelled Clinician automatically; it is stored encrypted on the computer and
  can be deleted at any time. No one else's voice is ever kept.
- **Consultation note** in the department's template: presenting complaint, history, mental state examination, risk,
  impression and plan. Every statement links to the transcript lines it came from; anything without a source is flagged.
- **Letters** to the GP or referrer, and discharge letters, assembled from the signed-off note. They can optionally
  be rewritten as prose, and the result is checked before it is shown.
- **Sign-off**: drafts and letters stay "unreviewed" until the clinician signs them off. Copying an unreviewed one puts
  a warning on its first line.

## What it never does

- It never suggests a diagnosis, differential, risk rating, triage level, investigation or treatment. The mental state
  examination, risk, impression and plan contain only the clinician's own words, or stay empty for the clinician to
  complete. A deterministic checker enforces this on every draft and letter, whatever the model wrote.
- It never sends a recording, transcript or note over the network. The only network use is downloading the approved
  models, from an allowlist.
- It never puts the patient's name, date of birth or record number into a letter. Letters use placeholders.

## Patient data

Consent is recorded before recording starts. Consultations are encrypted at rest with a key in the computer's keystore.
Recordings are deleted at sign-off or after 30 days, and consultations after a year (the department's policy file can
shorten these). An audit log records actions with counts only, never content. See
[specs/002-patient-data-protection](specs/002-patient-data-protection/spec.md).

## For IT

- **[Deployment guide](docs/it-deployment.md)**: installers (MSI, pkg, deb), silent install, upgrade and removal,
  the hosts to allow, prerequisites, and what each clinician's first-run setup checks.
- Department settings (retention, consent wording, note template, letter layouts) live in a machine-wide policy file:
  `%ProgramData%\Verbatim\policy.json` (Windows), `/Library/Application Support/Verbatim/policy.json` (macOS),
  `/etc/verbatim/policy.json` (Linux). See
  [the policy file contract](specs/002-patient-data-protection/contracts/policy-file.md).
- Updates come only from IT redeploying the installer; the app never updates itself.

## Development

This repository holds two editions of one app: **Verbatim**, the clinical edition (`VERBATIM_EDITION=clinical`), and
upstream Yogurt, which it is built from. The clinical edition leaves out every outward-facing feature at build time.

```sh
cd app
pnpm install
pnpm typecheck
pnpm test:clinical      # clinical unit tests
pnpm eval:check         # recorded drafts and letters through the checkers
pnpm e2e:clinical       # clinical end-to-end tests
```

Each feature is specified with Spec Kit under [specs/](specs/), governed by the
[constitution](.specify/memory/constitution.md). Building and running locally: [docs/building.md](docs/building.md).
The app icons are drawn by `app/scripts/clinical-icons.py`.

## Credits

Verbatim is a fork of [Yogurt](https://github.com/FrigadeHQ/yogurt) by Frigade (MIT licence). Speech and language
models are credited in the app (Settings → About) and under `app/resources/licenses`.
