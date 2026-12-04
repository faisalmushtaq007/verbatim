---
description: "Task list for 002 Patient Data Protection (clinical edition)"
---

# Tasks: Patient Data Protection

**Input**: Design documents from `/specs/002-patient-data-protection/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/policy-file.md,
contracts/audit-log.md, quickstart.md

**Tests**: MANDATORY. Constitution (Development Workflow) requires tests for storage, encryption,
consent and audit code. Write each test first and see it fail.

**Conventions**: App code in `app/`. Everything new lives in `app/src/main/protection/` and is
active only when `IS_CLINICAL` (`app/src/shared/edition.ts`); upstream behaviour and its tests
stay unchanged (`pnpm test` green with no env var). Clinical-only UI text is plain Australian
English (not in the translation tables), as in feature 001. Unit tests go in
`app/test/protection/` and are added to the `test:clinical` script in `app/package.json`;
e2e specs go in `app/e2e/clinical/protection/`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: parallelizable (different files, no dependency on unfinished tasks)
- **[Story]**: US1 lost laptop, US2 consent, US3 audit, US4 retention (spec.md)

---

## Phase 1: Setup (spike and scaffolding)

- [X] T001 Spike `app/scripts/spike-sqlite-mc.mjs`: build or fetch the pinned SQLite3 Multiple Ciphers amalgamation as a loadable extension for this OS; under Electron (`pnpm exec electron scripts/spike-sqlite-mc.mjs`) check that `node:sqlite` `DatabaseSync` with `allowExtension: true` can `loadExtension()` it, that `new DatabaseSync('file:<path>?vfs=multipleciphers&...')` (URI form) opens through its VFS, that `PRAGMA key` encrypts (file header no longer `SQLite format 3`), that FTS5 and WAL work, and that a plaintext DB converts in place; record results and the decision (extension vs `better-sqlite3-multiple-ciphers` fallback) in `specs/002-patient-data-protection/research.md` §3
- [X] T002 Add `app/native/sqlite-mc/` (pinned amalgamation + licence, `README.md` with source URL and SHA-256) and build it per OS in `app/scripts/native.mjs` only when `VERBATIM_EDITION=clinical` (Windows `.dll`, macOS `.dylib`, Linux `.so` into `app/resources/bin/`); if T001 chose the fallback, instead add `better-sqlite3-multiple-ciphers` to `app/package.json` and skip this task's native build
- [X] T003 [P] Create `app/src/main/protection/index.ts` exporting a `Protection` facade (keys, db open, audioCrypt, audit, consent, retention, purge, policy) wired only when `IS_CLINICAL`; add `app/test/protection/` to `test:clinical` in `app/package.json`
- [X] T004 [P] Add `app/e2e/clinical/protection/harness.ts` extending `app/e2e/clinical/harness.ts` with helpers: `recordConsent(page, persons)`, `withdrawConsent(page)`, `signOff(page)`, `readAudit(userData)`, `scanProfile(userData, words)` (greps every file in the profile, including `.db`, `-wal`, audio, logs, for given words)

---

## Phase 2: Foundational (keys, policy, purge)

- [X] T005 [P] Unit test `app/test/protection/keys.test.ts` (fake safeStorage): key created once, stored only wrapped in `protection.key`/`audit.key`, same key returned after restart; `keystoreStatus()` is `unavailable` when `isEncryptionAvailable()` is false or the Linux backend is `basic_text`/`unknown`
- [X] T006 Implement `app/src/main/protection/keys.ts` per data-model.md ProtectionKeys (`dataKey()`, `auditKey()`, `keystoreStatus()`), using Electron `safeStorage`; never log key material
- [X] T007 [P] Unit test `app/test/protection/policy.test.ts`: defaults when file missing; values over the defaults clamp down (`audioDays` ≤ 30, `transcriptDays` ≤ 365); invalid JSON → defaults + `policy.invalid`; per-OS path per contracts/policy-file.md
- [X] T008 Implement `app/src/main/protection/policy.ts` (read machine-wide `policy.json`, clamp, expose `policy()`), per contracts/policy-file.md
- [X] T009 [P] Unit test `app/test/protection/purge.test.ts` against a real temporary store: after `purgeConsultation(id)` no row for the meeting remains in meetings, segments, notes, chat, transcription drafts, recording speakers, folder links, library chunks/vectors; FTS search finds none of its words; its folder is gone; freed pages reclaimed (`PRAGMA freelist_count` = 0 after vacuum)
- [X] T010 Implement `app/src/main/protection/purge.ts` `purgeConsultation(id, { store, dirOf })` reusing `app/src/main/deleteMeeting.ts` row removal, then deleting the meeting folder and running `VACUUM`; make it bypass Trash

**Checkpoint**: keys, policy and permanent deletion work in isolation.

---

## Phase 3: User Story 1 - A lost or stolen laptop reveals nothing (P1) 🎯 MVP

**Goal**: everything at rest is encrypted; no keystore → nothing stored; old data converted.
**Independent Test**: record 3 consultations, quit, scan the profile for spoken words and audio: nothing readable (SC-001).

### Tests (write first)

- [X] T011 [P] [US1] Unit test `app/test/protection/db.test.ts`: `openProtectedStore(file, key)` creates a file whose first 16 bytes are not `SQLite format 3\0`; reopening with the same key reads rows and FTS search works; a wrong key fails; `-wal` contents are not plaintext (grep for a known word)
- [X] T012 [P] [US1] Unit test `app/test/protection/audioCrypt.test.ts`: encrypt a 1 MB file in 64 KiB chunks per data-model.md EncryptedAudioFile; any byte range decrypts to the same bytes as the original; a flipped byte in any chunk or header fails the tag check; plaintext removed after `fsync`
- [X] T013 [P] [US1] Unit test `app/test/protection/migrate.test.ts`: a plaintext store + plaintext audio converts to encrypted; interrupting after each step (`db`, `audio`) and restarting completes; no plaintext file left in the profile
- [X] T014 [P] [US1] E2E `app/e2e/clinical/protection/atRest.spec.ts`: record 3 fake consultations (with consent recorded), quit, `scanProfile` for the fake transcript's words and names → 0 hits; audio files are `*.enc` and not playable as audio
- [X] T015 [P] [US1] E2E `app/e2e/clinical/protection/noKeystore.spec.ts`: with a fake hook forcing `keystoreStatus() = unavailable`, the app shows the "not set up to protect patient data — contact IT" screen, the record control is disabled, and no `verbatim.db` or meeting folder is created

### Implementation

- [X] T016 [US1] Implement `app/src/main/protection/db.ts` `openProtectedStore(file, key)` per T001's decision (load extension from `resources/bin`, open via VFS URI, `PRAGMA key`, WAL), returning the same `Store` API; in `app/src/main/store.ts` make `openStore()` call it when `IS_CLINICAL` (constructor accepts an opened `DatabaseSync`)
- [X] T017 [US1] Implement `app/src/main/protection/audioCrypt.ts`: `encryptFile(path, dataKey)` → `<path>.enc`, `decryptRange(encPath, start, end, dataKey)`, `plaintextLength(encPath)`
- [X] T018 [US1] Encrypt audio when a recording stops: in `app/src/main/index.ts` after the existing join/inspect on stop (`onMeetingStopSaved` path), call `audioCrypt.encryptFile` for each audio file in the meeting folder (clinical only); at startup, before any window shows content, encrypt plaintext audio in every meeting folder that has no active capture
- [X] T019 [US1] Playback: in `app/src/main/audio.ts` `createAudioHandler`, when `<file>.enc` exists serve range requests via `decryptRange` with the plaintext length as `Content-Length`/`Content-Range` (clinical only)
- [X] T020 [US1] Make `verbatim-audio inspect`/`join` callers in `app/src/main/capture.ts` work before encryption only (they run at stop, before T018's encryption); after encryption, read duration from the store instead of `inspect`
- [X] T021 [US1] Implement `app/src/main/protection/migrate.ts` (research §6): resumable steps `db → audio → done` stored in `protection_meta`; run in `app/src/main/index.ts` before `openStore` returns to callers; write `protection.migrated` audit entry once US3 exists (guard with optional chaining until then)
- [X] T022 [US1] Keystore gate: in `app/src/main/index.ts` (clinical), when `keystoreStatus()` is `unavailable` do not open the store or start capture; send the renderer a `protection:unavailable` state; add `app/src/renderer/src/screens/ProtectionUnavailable.tsx` with the plain-language IT message and route to it from `app/src/renderer/src/App.tsx`
- [X] T023 [US1] Disable backup and Markdown auto-export in clinical: skip `hookBackup`/`hookAutoExport` wiring in `app/src/main/index.ts` and hide their Settings rows in `app/src/renderer/src/screens/Settings.tsx` (`!IS_CLINICAL`); add `backup`, `autoExport` IPC stubs returning "off" so nothing throws
- [X] T024 [US1] Profile sweep: add a unit test `app/test/protection/profileFiles.test.ts` listing every file the clinical app writes under `<userData>` in a fake run (store, wal, shm, keys, audit, logs, settings, window, models, meetings) and failing on any unknown file that is not encrypted or known to hold no clinical data

**Checkpoint**: SC-001 holds; upgrade from a feature-001 profile works.

---

## Phase 4: User Story 2 - Consent is recorded before anything is captured (P1)

**Goal**: no recording without consent; withdrawal purges.
**Independent Test**: every start route opens the consent step; withdrawal stops within 2 s and the consultation is gone (SC-002, SC-003).

### Tests (write first)

- [X] T025 [P] [US2] Unit test `app/test/protection/consent.test.ts`: `startMeeting`, `startPreparedMeeting` and `resumeMeeting` in `app/src/main/meeting.ts` throw `ConsentRequired` without a consent record; succeed with one; any person with `consented: false` blocks; the record stores roles, method, time, clinician (OS user) and `wordingVersion`
- [X] T026 [P] [US2] E2E `app/e2e/clinical/protection/consentGate.spec.ts`: for each start route (record button, keyboard shortcut, tray "Start", recording prompt card from fake call detection) the consent dialog appears and no recording starts until saved; after saving, recording starts
- [X] T027 [P] [US2] E2E `app/e2e/clinical/protection/withdraw.spec.ts`: mid-recording withdrawal stops capture within 2 s (measure via `note-state`), the consultation disappears from Home and search, its folder is gone, and the audit log has `consent.withdrawn` with no text; same after the consultation ended and while a draft is generating

### Implementation

- [X] T028 [US2] Add `consents` table and store methods (`saveConsent`, `consentFor`) in `app/src/main/store.ts` (clinical migration only) per data-model.md ConsentRecord
- [X] T029 [US2] Implement `app/src/main/protection/consent.ts`: `ConsentRequired` error, `requireConsent(meetingId | pending)`, `withdraw(id)` (stop capture via `stopMeeting`, cancel the notes queue job for the meeting, `purgeConsultation`, audit)
- [X] T030 [US2] Gate starts in `app/src/main/meeting.ts`: `startMeeting`, `startPreparedMeeting`, `resumeMeeting` call `requireConsent` when `IS_CLINICAL`; a new meeting gets its consent record saved first (pending consent id → meeting id)
- [X] T031 [US2] IPC `consent:record`, `consent:withdraw`, `consent:wording` in `app/src/main/index.ts` and `app/src/preload/index.ts`; types in `app/src/shared/types.ts`
- [X] T032 [US2] Consent dialog `app/src/renderer/src/components/ConsentDialog.tsx`: wording (from policy), persons list (role select, consented yes/no, method verbal/written), add person, Save; shown whenever a start returns `consent-required` (handle the new `StartResult` in `app/src/renderer/src/screens/Note.tsx` and the recording widget)
- [X] T033 [US2] Route call detection and the recording prompt card (`app/src/main/index.ts` prompt actions, `recordingControls.start`) to open the consent dialog in the main window instead of starting capture (clinical)
- [X] T034 [US2] "Consent withdrawn" action in the note header (`app/src/renderer/src/screens/Note.tsx`) and the recording widget, with a confirm step stating the consultation will be permanently deleted

**Checkpoint**: SC-002 and SC-003 hold.

---

## Phase 5: User Story 3 - Every sensitive action leaves a trace, without clinical content (P2)

**Goal**: tamper-evident, content-free audit log, exportable from Settings.
**Independent Test**: each audited action → one entry, no content; an edited entry is detected (SC-004, SC-005).

### Tests (write first)

- [X] T035 [P] [US3] Unit test `app/test/protection/audit.test.ts`: append computes the HMAC chain; verify passes; editing, deleting, reordering one line, or truncating the tail (checked against `auditTailSeq/Mac` in the store) fails verify; trimming keeps verify passing via `audit.trimmed`; the writer accepts only the enum actions in contracts/audit-log.md and an opaque `ref`
- [X] T036 [P] [US3] Unit test `app/test/protection/auditNoContent.test.ts`: run a fake consultation pipeline with marker words and names through every audited path; the audit file contains none of them and no meeting id
- [X] T037 [P] [US3] E2E `app/e2e/clinical/protection/audit.spec.ts`: perform record, view, copy, sign-off, delete, consent record/withdraw; export from Settings; one entry per action; edit a line in the file and reopen Settings → "audit log was altered" warning

### Implementation

- [X] T038 [US3] Implement `app/src/main/protection/audit.ts` per contracts/audit-log.md (append, verify, trim, export to a chosen path with a summary line); store `auditTailSeq/Mac` in `protection_meta`
- [X] T039 [US3] Hook audit calls (clinical only) at: recording start/stop (`onMeetingStart`/`onMeetingStop` in `app/src/main/index.ts`), consultation viewed (`meetings:get`/note open IPC), copy (`share:copy` in `app/src/main/share.ts`), deletion (`removeForGood` in `app/src/main/index.ts`, Trash empty/purge in `app/src/main/trash.ts`), consent record/withdraw (T029), sign-off (T046), model change (`setup` notes model change), policy load, migration (T021), retention deletions (T047)
- [X] T040 [US3] Verify at startup; on failure append `audit.integrity_failed` and expose `audit:status` to the renderer
- [X] T041 [US3] Settings → Audit log in `app/src/renderer/src/screens/Settings.tsx` (clinical, Storage section): date range, Export button (save dialog), integrity status line; IPC `audit:export`, `audit:status` in main/preload/types

**Checkpoint**: SC-004 and SC-005 hold.

---

## Phase 6: User Story 4 - Data is kept only as long as needed (P2)

**Goal**: sign-off, audio deletion at sign-off or 30 days, transcripts/drafts after 1 year, overdue deletions before display.
**Independent Test**: short test policy + fake clock → right items deleted, each audited (SC-006).

### Tests (write first)

- [X] T042 [P] [US4] Unit test `app/test/protection/retention.test.ts` (fake clock, temp store): audio deleted at sign-off and after `audioDays`; consultations purged after `transcriptDays`; clock moved backwards uses `lastSeenAt`; nothing else deleted; one audit entry per deletion
- [X] T043 [P] [US4] Unit test `app/test/protection/signOff.test.ts`: sign-off sets `signedOffAt/By` once, makes notes read-only (store rejects note edits), triggers audio deletion
- [X] T044 [P] [US4] E2E `app/e2e/clinical/protection/retention.spec.ts`: test `policy.json` via a fake-mode override path (`audioDays: 1`, `transcriptDays: 2`), advance the fake clock, restart: audio and then the consultation disappear before Home shows; sign-off in the UI deletes audio and locks editing

### Implementation

- [X] T045 [US4] Add `signedOffAt`, `signedOffBy` columns and `signOff(id, user)` in `app/src/main/store.ts` (clinical); reject note edits for signed-off meetings in the note save path
- [X] T046 [US4] Sign-off action in the note header (`app/src/renderer/src/screens/Note.tsx`) with confirm text "This note is reviewed and final. Its recording will be deleted."; IPC `note:sign-off`; editor read-only once signed off
- [X] T047 [US4] Implement `app/src/main/protection/retention.ts` (`runRetention(now)`: audio at sign-off/`audioDays`, purge at `transcriptDays`, `lastSeenAt` guard, audit entries); run before the main window shows content and every hour in `app/src/main/index.ts`
- [X] T048 [US4] Show retention info: in the note header, a small line "Recording deleted on <date>" / "Kept until <date>" (clinical), from a `retention:dates` IPC
- [X] T049 [US4] Fake-mode policy override `VERBATIM_POLICY_FILE` honoured only when `isFake()` in `app/src/main/protection/policy.ts` (for T044)

**Checkpoint**: SC-006 holds.

---

## Phase 7: Polish & Cross-Cutting

- [X] T050 [P] Disk-scan release check script `app/scripts/scan-profile.mjs <userData> <words-file>` used by quickstart step 1 and T014
- [X] T051 [P] Update `app/scripts/check-clinical-bundle.mjs`: the clinical bundle must include `protection/` code (marker) and the sqlite-mc artefact (`--dist`)
- [X] T052 Run `pnpm typecheck`, `pnpm test` (upstream unchanged), `pnpm test:clinical`, `pnpm e2e:clinical` locally; fix failures
- [X] T053 [P] Update `specs/002-patient-data-protection/quickstart.md` with any changed commands; note in `specs/001-offline-lockdown/research.md` that backups/export are off in clinical (feature 002)
- [X] T054 Manual quickstart checks 1–7 on one OS (Linux first); record results in `specs/002-patient-data-protection/research.md`

---

## Dependencies & Execution Order

- **T001 spike first**: it decides T002/T016. Then Phase 2 (keys, policy, purge) blocks all stories.
- **US1 (Phase 3)** before US2–US4 in practice: they write into the protected store. US2 can start
  once T016 lands.
- **US2** needs purge (T010). **US3** hooks touch code from US1/US2/US4: do T038 early, then T039
  as each story lands. **US4** needs purge (T010) and audit (T038) for entries.
- Within each story: tests → store/model → protection module → IPC → UI.
- `app/src/main/index.ts`, `meeting.ts`, `store.ts`, `Settings.tsx`, `Note.tsx` are shared: serialize
  edits to them.

## Parallel Examples

```text
Phase 2:  T005 keys.test | T007 policy.test | T009 purge.test
US1 tests: T011 db.test | T012 audioCrypt.test | T013 migrate.test | T014 atRest.spec | T015 noKeystore.spec
US2 tests: T025 consent.test | T026 consentGate.spec | T027 withdraw.spec
US3 tests: T035 audit.test | T036 auditNoContent.test | T037 audit.spec
US4 tests: T042 retention.test | T043 signOff.test | T044 retention.spec
```

## Implementation Strategy

1. **MVP**: Phase 1–2 + US1 + US2 (both P1): encrypted at rest and consent before capture — the
   two things that must hold before any real patient is recorded.
2. **Then**: US3 (audit) and US4 (retention + sign-off).
3. **Release gate**: Polish phase and quickstart manual checks.

## Implementation notes (2026-12-02)

- T016: fallback driver per T001; the whole unit suite also runs on it (`pnpm test:encrypted-store`).
- T021: no separate migrate.ts: the encrypted opener converts a plaintext DB in place (WAL folded in) and the startup
  sweep encrypts leftover audio; `test/protection/migrate.test.ts` scans the whole profile.
- T022: no keystore → plain-language error dialog and the app ends (no separate screen); fake mode logs and exits.
- T024: covered by the whole-profile scans in `migrate.test.ts` and `e2e/clinical/protection/atRest.spec.ts`.
- T026: routes tested: recording card and sidebar Record; all routes share `begin()` plus the `meeting.ts` guard.
- T028: consents table lives in `protection/consent.ts` (FK cascade), not store.ts.
- T036: covered by `test/protection/audit.test.ts` (no text accepted, refs opaque) and the content check in
  `e2e/clinical/protection/audit.spec.ts`. T039: model change not yet audited (needs a hook in setup.ts).
- T043: sign-off logic covered in `retention.test.ts` (kept once, audio deleted) and `signOff.spec.ts` (edits refused).
- T044: done with a fake-mode clock offset (`VERBATIM_FAKE_DAYS_AHEAD`), `e2e/clinical/protection/retention.spec.ts`.
- T045: sign-off lives in `protection/signoff.ts` (own table), not store.ts. Retention runs at startup (not yet
  awaited before the first window shows content) and hourly.
- T052: typecheck clean; upstream 3800 pass; encrypted-store 3772 pass; clinical unit 78/78; clinical e2e 10/12 locally
  (offlineFlow, telehealth: the known hidden-window Stop click; pass on CI).
- T003: `protection/index.ts` facade. T004: consent helpers in `e2e/clinical/harness.ts` (`recordConsent`); disk scan
  inline in specs and `scripts/scan-profile.mjs`.
- T054: Linux, automated equivalents of quickstart steps 1–7 (see quickstart Results); manual passes with the real
  OS keystore on each OS remain a release step.
- Startup: the window now waits for the audio sweep and the first retention run; model upgrades/removals are audited.
