# Implementation Plan: Patient Data Protection

**Branch**: `002-patient-data-protection` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/002-patient-data-protection/spec.md`

## Summary

In the clinical edition, everything stored about consultations is encrypted with a per-profile
data key held by the OS keystore (Electron `safeStorage`); the app refuses to store data when no
secure keystore exists. The database (including full-text search) is encrypted as a whole with
SQLite3 Multiple Ciphers; audio files are encrypted when a recording stops and decrypted per range
for playback. Recording cannot start until the clinician records consent; withdrawal stops
capture and purges the consultation. A tamper-evident, content-free audit log records sensitive
actions and can be exported from Settings. A retention job deletes audio at sign-off or after 30
days and transcripts/drafts after 1 year (department-adjustable, shorter only). Existing
unprotected data is converted on first start. No app lock (clarified).

## Technical Context

**Language/Version**: TypeScript 5.9 on Electron 44.9 (Node 24); C (SQLite3 Multiple Ciphers
extension, built per OS in `scripts/native.mjs`)
**Primary Dependencies**: `node:sqlite` (existing) + SQLite3 Multiple Ciphers loadable extension
(new, MIT); Electron `safeStorage`; Node `crypto` (AES-256-GCM, HMAC-SHA256). Fallback if the
extension cannot load: `better-sqlite3-multiple-ciphers`
**Storage**: Encrypted `verbatim.db` (+ WAL); `meetings/<id>/*.enc` audio; `protection.key`,
`audit.key` (safeStorage-wrapped); `audit/audit.log` (HMAC-chained JSON lines); machine-wide
`policy.json` (IT)
**Testing**: Vitest (unit: crypto, audit chain, retention, consent gate, purge), Playwright
clinical e2e (consent flow, withdrawal, sign-off, retention with fake clock, disk scan)
**Target Platform**: Windows 10/11, Ubuntu 22.04+, macOS 14.4+ (clinical edition only)
**Project Type**: Desktop app (Electron), existing `app/` layout
**Performance Goals**: Opening the encrypted DB adds < 200 ms at start; audio encryption at stop
< 5 s for a 60-min consultation; playback seek latency unchanged to the eye; one-time migration
of 1 GB of data < 2 min
**Constraints**: Upstream edition unchanged (all new behaviour behind the clinical edition
flag); no new runtime on the clinician's computer; no plaintext consultation data at rest except
audio during an active recording (justified below)
**Scale/Scope**: Hundreds of consultations per clinician per year; audio up to ~60 MB per hour

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] I. Local only: no network; audit export is a local file; keys never leave the computer
- [x] II. Documentation only: no change to note content generation
- [x] III. Review & traceability: adds the minimal sign-off III needs; drafts unchanged otherwise
- [x] IV. Consent: implemented (gate at the single start chokepoint, withdrawal purges, configurable wording)
- [x] V. At rest / audited / time-limited (v3.0.0): encryption with OS-keystore keys, audit log,
  retention; access via the OS login, no app lock (amended 2026-12-01)
- [x] VI. Evaluation: no model/prompt change
- [x] VII. Platforms: all three OSes; one new native artefact built in the existing native
  pipeline (C, no extra runtime)

**Post-design re-check**: all gates pass (constitution v3.0.0); remaining deviations below.

## Project Structure

### Documentation (this feature)

```text
specs/002-patient-data-protection/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── policy-file.md
│   └── audit-log.md
├── checklists/requirements.md
└── tasks.md            # /speckit-tasks
```

### Source Code

```text
app/
├── native/sqlite-mc/                 # NEW: SQLite3 Multiple Ciphers amalgamation (pinned) + build glue
├── scripts/native.mjs                # + build sqlite-mc extension per OS (clinical builds)
├── src/main/protection/              # NEW (clinical only)
│   ├── keys.ts                       # data/audit keys via safeStorage; keystore availability check
│   ├── db.ts                         # open encrypted DB (extension + VFS + PRAGMA key); plaintext migration
│   ├── audioCrypt.ts                 # chunked AES-256-GCM file format; encrypt-at-stop; ranged decrypt
│   ├── audit.ts                      # append, HMAC chain, verify, trim, export
│   ├── consent.ts                    # consent records, gate, withdrawal
│   ├── retention.ts                  # retention job, clock-rollback guard
│   ├── purge.ts                      # permanent deletion of a consultation
│   ├── policy.ts                     # machine-wide policy.json read + clamp
│   └── migrate.ts                    # first-start conversion, resumable
├── src/main/store.ts                 # openStore() → protection/db.ts in clinical; consent + sign-off columns
├── src/main/meeting.ts               # startMeeting/startPreparedMeeting/resume: consent gate
├── src/main/audio.ts                 # playback via audioCrypt for *.enc
├── src/main/capture.ts / index.ts    # encrypt at stop; startup recovery; audit hooks; disable backup/export
├── src/renderer/src/…                # consent dialog, withdraw action, sign-off action, audit export in Settings,
│                                     #   "computer not set up to protect data" screen, retention info
├── test/protection/*.test.ts         # NEW unit tests
└── e2e/clinical/protection/*.spec.ts # NEW e2e
```

**Structure Decision**: All new behaviour in `src/main/protection/` and small guarded call sites
(clinical edition flag), matching feature 001's approach; upstream code paths unchanged.

## Implementation Phases (for /speckit-tasks)

1. **Spike**: sqlite-mc extension loads in Electron's `node:sqlite`, opens via VFS, FTS5 + WAL
   encrypted, in-place conversion; decide extension vs. fallback driver.
2. **Keys + encrypted DB + migration** (US1): keystore check screen, `openStore` switch, migration.
3. **Audio encryption** (US1): file format, encrypt at stop, startup recovery, ranged playback.
4. **Consent** (US2): records, gate, dialog, withdrawal + purge.
5. **Audit log** (US3): writer, hooks on every audited action, verify, export in Settings.
6. **Retention + sign-off + policy** (US4): policy file, sign-off, retention job, purge reuse.
7. **Verification**: disk-scan test (SC-001), all-start-routes consent test (SC-002), withdrawal
   timing (SC-003), audit coverage + tamper tests (SC-004/005), retention with fake clock (SC-006).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Plaintext audio on disk during an active recording | Native recorders (Swift, Rust) write the audio files themselves; encryption happens at stop | Changing three native recorders now delays all protection; follow-up feature moves encryption into the recorders |
| New native artefact (sqlite-mc extension) | Whole-DB encryption keeps FTS5 search and every query unchanged | Field-level encryption breaks search and touches every query |
| Backups and Markdown export disabled in clinical | Exported copies escape retention and consent withdrawal | Encrypted export would need key handling outside the app; EMR copy is the record |
