<!--
Sync Impact Report
- Version change: 1.0.0 → 2.0.0 (MAJOR: Principle I redefined)
- Modified principles:
  I. Patient Data Stays on the Device (NON-NEGOTIABLE): runtime model downloads from
     the bundled catalog's hosts are now allowed (upstream Yogurt behaviour, including
     background upgrades); the IT-only offline model bundle requirement is removed.
     All other outbound traffic remains banned. App updates still via IT only.
- Modified sections: Development Workflow and Quality Gates (egress test now allows
  catalog download hosts only)
- Added sections: none
- Removed sections: none
- Templates:
  ✅ .specify/templates/plan-template.md (Constitution Check I wording)
  ✅ .specify/templates/tasks-template.md (no change: network tests still mandatory)
  ✅ .specify/templates/spec-template.md (no change needed)
  ✅ .specify/templates/checklist-template.md (no change needed)
  ⚠ specs/001-offline-lockdown/plan.md, research.md, data-model.md, quickstart.md,
    contracts/model-pack.md, checklists/ still describe the IT model pack; rerun /speckit-plan
  ⚠ README.md still describes upstream Yogurt; rewrite when the fork is renamed
- Deferred TODOs (unchanged from 1.0.0):
  TODO(PRODUCT_NAME): working name "Psychiatric Consultation Scribe" until the department names it
  TODO(JURISDICTIONS): which states/territories the department operates in (recording-consent law)
  TODO(RETENTION): audio and transcript retention periods, set with the health service's records policy
-->

# Psychiatric Consultation Scribe Constitution

A local-only ambient scribe for an Australian psychiatry department, forked from Yogurt
(MIT). It records clinician–patient consultations, transcribes and separates speakers,
and drafts psychiatric notes and letters with a local language model for the clinician
to review and copy into the EMR.

## Core Principles

### I. Patient Data Stays on the Device (NON-NEGOTIABLE)

- Audio, transcripts, drafts, notes, logs and derived data MUST be stored and processed
  only on the clinician's computer.
- The only permitted runtime network connections are model downloads, as in upstream
  Yogurt (first-launch setup, background upgrades, retries): only models listed in the
  app's bundled catalog, only from the catalog's download hosts (and their redirects),
  each verified against the catalog's pinned SHA-256 before use. Model downloads MUST
  NOT send any consultation, patient or user data.
- Every other connection is forbidden: no update checks, calendar links, telemetry,
  crash reporting, MCP server, phone pairing or third-party imports. Upstream Yogurt
  features that connect out (other than model downloads) MUST be removed or disabled at
  build time, not only hidden in Settings.
- App updates MUST be installed through the health service's IT process. Adding or
  changing an approved model requires a new app release (catalog change).
- Logs MUST NOT contain transcript text, note text or patient identifiers.

Rationale: psychiatric records are among the most sensitive health information;
keeping every byte of clinical data on the device is the product's core promise.
Model downloads carry no clinical data and keep setup as simple as upstream Yogurt;
pinned catalog checksums stop unapproved or tampered models from loading.

### II. Documentation Only, Never Clinical Judgement (NON-NEGOTIABLE)

- Generated output MUST record only what was said or explicitly stated by the clinician.
- The app MUST NOT suggest diagnoses, differential diagnoses, risk ratings, triage
  levels, investigations or treatments, and MUST NOT add findings (e.g. mental state
  observations) that are not in the transcript or the clinician's own notes.
- Risk assessment, mental state examination and formulation sections MUST either quote or
  closely paraphrase the clinician's spoken or typed words, or be left for the clinician
  to complete. Empty is preferred to inferred.
- Any feature that would interpret clinical information requires a constitution
  amendment and a TGA medical-device assessment first.

Rationale: a scribe limited to recording and structuring is generally outside the TGA
definition of a medical device; interpretive features likely bring ARTG obligations.

### III. Clinician Review and Traceability

- Every draft MUST be marked as unreviewed until the clinician signs it off; copy and
  export of unreviewed drafts MUST carry a visible warning.
- Each statement in a generated note or letter MUST link to the transcript lines it came
  from; statements with no source MUST be flagged for the clinician.
- Speaker labels (Clinician / Patient / Other) MUST be editable, and edits MUST flow into
  regenerated drafts.

Rationale: Ahpra holds the clinician responsible for record accuracy; traceability makes
review fast and catches hallucinations and wrong speaker attribution.

### IV. Consent Before Capture

- Recording MUST NOT start until consent from everyone present is recorded in the app
  (who consented, how, when, by which clinician).
- Withdrawal of consent MUST stop recording immediately and permanently delete that
  consultation's audio, transcript and drafts, leaving only a non-clinical audit entry.
- The consent wording MUST be configurable by the department.

Rationale: Ahpra and the Australian Commission on Safety and Quality in Health Care
expect informed consent; state surveillance-devices laws differ, and all-party consent
satisfies every jurisdiction.

### V. Protected at Rest, Audited, Time-Limited

- All stored data (database, audio, exports cache) MUST be encrypted at rest with keys
  held in the OS keystore (Keychain, DPAPI/Credential Manager, Secret Service); the app
  MUST refuse to store data if no secure keystore is available.
- Access MUST require the clinician's OS login plus an app lock after inactivity.
- Security-relevant actions (record, view, sign-off, copy/export, delete, consent
  withdrawal, model change) MUST be written to an append-only local audit log without
  clinical content.
- Audio MUST be deleted automatically after sign-off or after a configurable retention
  period; transcripts and drafts follow the department's configured retention.

Rationale: laptops get lost; Australian Privacy Principle 11 requires reasonable security
and destruction of information no longer needed.

### VI. Evaluation-Gated Models

- The project MUST maintain a fixed evaluation set of simulated or de-identified
  consultations (Australian accents, in-person single-mic and telehealth), with reference
  transcripts, speaker labels and reference notes.
- Any change to ASR, diarization or LLM models, quantisation or prompts MUST be scored
  on that set before merge: word error rate, diarization error rate, and note omissions
  and hallucinations; results MUST be recorded in the change.
- A change that increases hallucinated findings MUST NOT ship.

Rationale: no public benchmark covers local psychiatric note generation; omissions remain
common even as hallucinations fall, so both are measured.

### VII. Cross-Platform Fork, Close to Upstream

- The app MUST run on Windows 10/11 x64, Ubuntu 22.04+ and macOS on Apple silicon, on
  laptops with 32 GB RAM recommended and 16 GB minimum (with documented quality limits).
- Changes SHOULD be additive modules with small, well-marked touch points in upstream
  code so Yogurt fixes can be merged; diverging from upstream structure requires a
  documented reason.
- New native dependencies MUST build in the existing per-OS native pipeline and MUST NOT
  require Python or a separate runtime on the clinician's computer.

Rationale: the department uses mixed hardware; staying near upstream keeps audio capture,
ASR and llama.cpp integration maintained for free.

## Clinical, Legal and Regulatory Constraints

- Applicable rules: Privacy Act 1988 and the Australian Privacy Principles (including
  automated-decision disclosure from 2026-12-10), state/territory health-records and
  surveillance-devices laws, TGA software-as-a-medical-device guidance for digital scribes,
  and Ahpra guidance on using AI in healthcare.
- Model and library licences MUST permit use in a health service and MUST be recorded in
  the catalog with attribution (e.g. Parakeet CC BY 4.0; Gemma, MedGemma and OpenMDW
  terms checked before adoption).
- Outputs MUST be in Australian English with Australian clinical terminology and drug
  names; the custom vocabulary MUST be manageable by the department.
- Output targets are copy/paste or file export into the EMR; direct EMR integration is
  out of scope until amended.

## Development Workflow and Quality Gates

- Work follows Spec Kit: specify → clarify → plan → tasks → implement, one feature per
  branch, with the plan's Constitution Check passed before implementation.
- Tests are mandatory (not optional) for code touching storage, encryption, consent,
  audit, network access, speaker labelling and note generation; the existing Vitest and
  Playwright suites MUST stay green.
- A network-egress test MUST verify that a full record → transcribe → draft → sign-off
  run makes no outbound connections other than model downloads to the catalog's hosts,
  and that no request carries clinical data.
- Test fixtures and the evaluation set MUST contain no real patient data.

## Governance

- This constitution supersedes other project practices. Every spec, plan and review MUST
  check compliance; violations need a written justification in the plan's Complexity
  Tracking table, and Principles I and II cannot be waived.
- Amendments require a pull request that updates this file, the Sync Impact Report and
  affected templates. Versioning: MAJOR for removing or redefining a principle, MINOR for
  a new principle or section, PATCH for wording.
- Compliance is reviewed at each release and whenever TGA, Ahpra or Privacy Act guidance
  changes.
- Runtime guidance for agents lives in `CLAUDE.md`.

**Version**: 2.0.0 | **Ratified**: 2026-12-01 | **Last Amended**: 2026-12-01
