# Data Model: Patient Data Protection

**Feature**: `002-patient-data-protection` | **Date**: 2026-12-01

All entities live in the clinical edition only. "Encrypted DB" = `verbatim.db` opened through
SQLite3 Multiple Ciphers with the data key.

## ProtectionKeys (files in the profile)

| Field | Where | Notes |
|-------|-------|-------|
| `dataKey` | `protection.key` (safeStorage-wrapped) | 256-bit random; keys the DB and wraps per-file audio keys |
| `auditKey` | `audit.key` (safeStorage-wrapped) | 256-bit random; HMACs the audit chain and consultation refs |
| `keystore` | runtime | `ok` \| `unavailable` (no safeStorage, or Linux `basic_text`/`unknown`) |

Rule: `keystore = unavailable` → no consultation data is created or opened; the
"not set up to protect patient data" screen is shown (FR-002).

## ProtectionState (encrypted DB, table `protection_meta`)

| Field | Type | Notes |
|-------|------|-------|
| `migrated` | step marker | `none → db → audio → done`; resumable (FR-003) |
| `lastSeenAt` | epoch ms | max time seen, against clock rollback (retention) |
| `auditTailSeq`, `auditTailMac` | int, hex | detects truncated audit log |

## ConsentRecord (encrypted DB, table `consents`)

| Field | Type | Validation |
|-------|------|-----------|
| `meetingId` | text FK | one per consultation |
| `persons` | JSON `[{ role, consented, method }]` | ≥1; role ∈ patient, carer/family, interpreter, student, other; method ∈ verbal, written; any `consented=false` blocks recording |
| `recordedAt` | epoch ms | |
| `clinician` | text | OS account name |
| `wordingVersion` | text | from policy |
| `withdrawnAt` | — | never stored: withdrawal purges the consultation (only an audit entry remains) |

## SignOff (encrypted DB, columns on `meetings`)

| Field | Type | Notes |
|-------|------|-------|
| `signedOffAt` | epoch ms \| null | set once; notes read-only after |
| `signedOffBy` | text | OS account name |

## EncryptedAudioFile (`meetings/<id>/<track>.<ext>.enc`)

| Part | Content |
|------|---------|
| header | magic `PSA1`, version, file id (random 16 B), wrapped file key (AES-GCM under dataKey), chunk size (64 KiB), plaintext length, original extension |
| chunks | `nonce(12) ‖ ciphertext ‖ tag(16)`; nonce = file id prefix ‖ chunk index; AAD = header hash ‖ chunk index |

State: `recording (plaintext, recorder-owned) → stopped → encrypted (.enc, plaintext removed)`;
at startup any meeting folder with plaintext audio and no active capture is encrypted first.

## AuditEntry (`audit/audit.log`, one JSON line)

| Field | Type | Notes |
|-------|------|-------|
| `seq` | int | strictly +1 |
| `at` | ISO time | |
| `user` | text | OS account name |
| `action` | enum | see contracts/audit-log.md |
| `ref` | hex \| null | HMAC(auditKey, meetingId) truncated to 16 hex; never the id itself |
| `mac` | hex | HMAC-SHA256(auditKey, prevMac ‖ canonical entry without mac) |

## Policy (`policy.json`, machine-wide, IT)

| Field | Default | Rule |
|-------|---------|------|
| `audioDays` | 30 | 1–30 (cannot exceed default) |
| `transcriptDays` | 365 | 1–365 |
| `auditYears` | 7 | 1–25 |
| `consentWording` | shipped text | non-empty |
| `consentWordingVersion` | `"default-1"` | non-empty |

## Retention (derived)

- Audio due: `signedOffAt` set, or `endedAt + audioDays` ≤ `max(now, lastSeenAt)`.
- Transcript/draft due: `endedAt + transcriptDays` ≤ `max(now, lastSeenAt)` → purge consultation.
