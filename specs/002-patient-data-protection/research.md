# Research: Patient Data Protection

**Feature**: `002-patient-data-protection` | **Date**: 2026-12-01

## 1. What is stored today (clinical edition, from feature 001)

| Data | Where | Written by | Read by |
|------|-------|-----------|---------|
| Meetings, segments (transcript), notes, chat, people, folders, library chunks + vectors, drafts | `<userData>/verbatim.db` (one `node:sqlite` file) incl. FTS5 tables `segments_fts`, `notes_fts`, WAL/SHM files | main process (`store.ts`, `library/store.ts`) | main process |
| Audio `me.m4a`/`them.m4a` (Mac) or `me.ogg`/`them.ogg` (Win/Linux), crash parts | `<userData>/meetings/<id>/` | native recorder `verbatim-audio` (Swift/Rust) writes the files itself | `audio.ts` protocol handler (playback, range reads), `verbatim-audio join/inspect` |
| Live transcription audio | stdout PCM stream from the recorder | recorder | main → whisper/parakeet over loopback (in memory) |
| Backups (zip), Markdown auto-export | user-chosen folders | `backup.ts`, `autoExport.ts` | the clinician |
| Logs | `<userData>/logs/main.log` | `log.ts` (clinical: content redacted, feature 001) | IT |
| Settings | `<userData>/settings.json` | `settings.ts` | main |

Recording start has one chokepoint: `meeting.ts startMeeting()` / `startPreparedMeeting()` (called from
`index.ts`, used by the record button, shortcut, tray, prompt card and call detection).
Deletion: `deleteMeeting.ts`, `deleteRecording.ts`, `trash.ts` (Trash keeps meetings until emptied/purged).

## 2. Key storage and the "no secure keystore" rule (FR-002)

- **Decision**: One random 256-bit data key per profile, generated on first use, stored only
  wrapped by Electron `safeStorage` (`<userData>/protection.key`). `safeStorage` uses DPAPI on
  Windows, Keychain on macOS, and Secret Service/KWallet on Linux. The app refuses to store
  consultation data when `safeStorage.isEncryptionAvailable()` is false, or on Linux when
  `getSelectedStorageBackend()` is `basic_text` or `unknown` (the check the Granola code already used).
- **Rationale**: Ties every read to the clinician's own OS login (spec US1), no new password
  (SC-007), no new native dependency for key handling.
- **Alternatives considered**: Key derived from a user passphrase (extra password; rejected by
  spec); OS full-disk encryption only (does not protect a copied data folder or other local users).

## 3. Encrypting the database (FR-001), including search

- **Decision**: Whole-database encryption with **SQLite3 Multiple Ciphers** (ChaCha20-Poly1305 by
  default) built as a loadable extension per OS in the existing native pipeline, loaded into
  `node:sqlite` (`enableLoadExtension` + `loadExtension`, both present), with the database opened
  through its VFS and keyed with the data key (`PRAGMA key`). FTS5 tables, WAL and journal are
  encrypted with it, so word search keeps working unchanged.
- **Spike first (tasks)**: confirm in Electron 44's `node:sqlite` that (a) the extension loads,
  (b) a URI filename with `vfs=` opens through it, (c) FTS5 and WAL work encrypted, (d) a
  plaintext DB converts in place. **Fallback** if (a–b) fail: switch `store.ts` to
  `better-sqlite3-multiple-ciphers` (same synchronous API shape, prebuilt binaries), keeping the
  change inside `openStore()`.
- **Spike result (T001, 2026-12-01)**: the SQLite3 Multiple Ciphers release (v2.7.1) is a full
  SQLite replacement with no loadable-extension entry point, so it cannot be loaded into Electron's
  built-in `node:sqlite`. **Fallback chosen**: `better-sqlite3-multiple-ciphers` 13.2.0, whose
  Node-API prebuilt binaries (win32-x64, darwin-arm64/x64, linux-x64/arm64) load in Electron 44.9.1
  without compiling. Checked inside Electron (`app/scripts/spike-sqlite-mc.cjs`): ChaCha20 cipher
  via `PRAGMA key`, FTS5 search, WAL without plaintext, header not `SQLite format 3`, wrong key
  rejected, plaintext DB converted in place with `PRAGMA rekey`. The store uses only `prepare`,
  `exec`, `close`; a small adapter (`protection/db.ts`) maps the driver to the `DatabaseSync` shape,
  including node:sqlite's leniency (`get/all` on a non-reader, `run` on a reader). No native build
  step is added (T002 reduced to the dependency).
- **Rationale**: Encrypts everything in the database with one choke point (`openStore`), no
  change to queries; field-level encryption would break FTS5 search and touch every query.
- **Alternatives considered**: field-level AES-GCM on text columns (breaks search, large diff);
  in-memory DB with encrypted snapshot (data loss on crash, memory use); SQLCipher builds
  (licence/build friction on Windows).

## 4. Encrypting audio (FR-001)

- **Decision**: Files at rest are `*.enc`: AES-256-GCM in 64 KiB chunks (per-chunk nonce and tag,
  header with file id and chunk count), keyed by a per-file key wrapped with the data key. When a
  recording stops (and at startup for any recording that ended in a crash), the app runs the
  recorder's `join`/`inspect` as today, then encrypts each audio file and removes the plaintext.
  Playback decrypts the needed chunks for each range request in `audio.ts`.
- **Accepted gap (Complexity Tracking)**: while a recording is in progress the recorder writes
  plaintext audio into the meeting folder (the native recorders on three systems write the files
  themselves). Window: the length of the consultation; a crash leaves it until next start, where
  it is encrypted before anything is shown. Follow-up: recorders write the encrypted format
  directly (Rust and Swift changes).
- **"Removes the plaintext"**: delete after `fsync` of the encrypted file; no overwrite pass (SSDs
  remap blocks; overwriting gives no guarantee). Stated honestly in quickstart for IT, who should
  also keep OS full-disk encryption on.
- **Alternatives considered**: recorder streams audio to the app over a pipe for encryption (large
  native change now); keep audio unencrypted with full-disk encryption only (fails US1 scenario 1).

## 5. Other files (FR-001)

- Backups (`backup.ts`) and Markdown export (`autoExport.ts`): disabled in the clinical edition;
  the note copy to the EMR is the record (spec Assumptions). The audit log export (FR-011) is the
  only file export.
- Logs already carry no content (feature 001). `settings.json`, `window.json`: no clinical data.
- Temporary files: chunk audio for transcription stays in memory; the notes model reads prompts in
  memory. Audit task in tasks.md checks the profile for any other plaintext after a test run.

## 6. Migrating existing unprotected data (FR-003)

- **Decision**: On first start of the protected build: back up nothing, convert the database in
  place (open plaintext, `ATTACH` an encrypted copy, export, swap, delete plaintext), encrypt all
  audio, then mark the profile protected. Runs before any window shows content; resumable if
  interrupted (a marker per step).

## 7. Consent (FR-005–FR-007)

- **Decision**: `startMeeting()`/`startPreparedMeeting()`/resume throw `ConsentRequired` unless a
  consent record exists for the consultation being started. Every start route therefore opens the
  consent step instead. The clinician records persons by role (patient, carer/family, interpreter,
  student, other), each consented yes/no and method (verbal/written); any "no" blocks recording.
  Call detection and the prompt card open the consent step; they never start capture directly.
- **Withdrawal**: one action in the note header and the recording widget: stops capture, stops
  any drafting job, deletes the meeting through the permanent-deletion path (§9), and writes an
  audit entry `consent.withdrawn` with the opaque reference only.
- **Wording**: department text + version from the policy file (§10); default text shipped.

## 8. Audit log (FR-008–FR-011)

- **Decision**: Separate append-only file `<userData>/audit/audit.log`, one JSON line per entry,
  each with `seq`, `at`, `user` (OS account name), `action`, `ref` (opaque consultation reference
  = HMAC of the meeting id with an audit key), and `mac` = HMAC-SHA256(audit key, previous mac ‖
  entry). The audit key is wrapped by `safeStorage` like the data key. Lines are not encrypted (no
  clinical content by construction) so IT can read an export.
- **Tamper detection**: verify the chain at startup and on export; a break is reported in the app
  and recorded as `audit.integrity_failed`. Removing the tail is caught by also keeping the last
  `seq` and `mac` inside the encrypted database.
- **Retention**: older than the audit period (default 7 years) is trimmed with an
  `audit.trimmed` entry carrying the last trimmed `mac`, so the chain still verifies.
- **No content by construction**: the writer takes an enum action and an opaque ref only; there is
  no free-text field. A unit test feeds consultation text through every audited path and greps the
  log.

## 9. Permanent deletion (FR-006, FR-012–FR-016)

- **Decision**: One `purgeConsultation(id)` used by consent withdrawal, retention and Trash: delete
  rows (meeting, segments, notes, drafts, chat, library chunks/vectors, people links), rebuild the
  affected FTS rows, delete the audio files and folder, then `VACUUM` (or `incremental_vacuum`)
  so freed pages are not left in the encrypted file. Trash keeps nothing for withdrawn consent.
- **Retention job**: at startup (before showing content) and hourly; uses
  `max(now, last time seen)` against clock rollback; deletes audio at sign-off or after the audio
  period (default 30 days), transcripts/drafts after the transcript period (default 1 year).

## 10. Department policy (FR-007, FR-014)

- **Decision**: A machine-wide, admin-writable JSON policy file IT deploys (same folders pattern
  as an MDM/GPO-managed file): Windows `%ProgramData%\PsychScribe\policy.json`, macOS
  `/Library/Application Support/PsychScribe/policy.json`, Linux `/etc/psychscribe/policy.json`.
  Fields: retention periods (audio, transcripts/drafts, audit), consent wording + version. Missing
  file → shipped defaults. Values are clamped: a clinician cannot lengthen them (there is no UI to).

## 11. Sign-off (FR-017)

- **Decision**: A "Sign off" action on the note: records time and the OS user, makes notes
  read-only in the app, triggers immediate audio deletion, writes `note.signed_off`. Minimal:
  unreviewed-draft warnings and citations stay with constitution III's separate feature.

## 12. App lock — not built (clarification D2)

- No app lock and no screen-lock requirement. Constitution amended to v3.0.0 (Principle V: access
  via the OS login only).
