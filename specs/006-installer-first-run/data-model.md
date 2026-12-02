# Data Model: Installer and First-Run Setup

None of these entities contains patient data. They live in each user's settings file, except `BUILD_KIND`, which is
fixed at build time, and the audit lines.

## SetupStepId

`'keystore' | 'permissions' | 'models' | 'name' | 'policy' | 'test'`, in this order (FR-008).

## StepResult

| Field | Type | Rules |
|---|---|---|
| `status` | `'pending' \| 'passed' \| 'failed' \| 'skipped' \| 'stale'` | `skipped` only for `test`. `stale` when the app or catalog version changed since the step was checked (`models` only) |
| `checkedAt` | number (ms) | set on every check |
| `reason` | `ReasonCode` or absent | set when `failed` |
| `telehealth` | boolean or absent | `permissions` only: whether call audio was granted (not required to pass) |

## SetupRecord (settings `setup`)

| Field | Type | Rules |
|---|---|---|
| `steps` | `Record<SetupStepId, StepResult>` | missing step = `pending` |
| `displayName` | string or absent | 2–100 chars after cleaning (control chars, `⟦⟧<>` removed, whitespace collapsed) |
| `appVersion` | string | version the steps were last checked with |
| `catalogVersion` | number | `catalog.version` the models step was checked with |
| `completedAt` | number or absent | set once every required step has passed (and `test` has passed or been skipped) |
| `testSkipped` | boolean | true while `test` is `skipped`; Settings offers the test |

**Derived**:

- `nextStep(record)`: the first step not in `passed`, or `skipped` for `test`. When there is none, setup is complete.
- `canFinish`: `keystore`, `permissions` (microphone), `models`, `name` and `policy` have all passed, and `test` has
  passed or been skipped.
- `recordingAllowed`: `keystore` and `models` are not failed at the launch check, and the microphone is granted.
  The existing launch-time blocks are unchanged.

**State transitions** (per step):

```text
pending ──check ok──▶ passed ──launch/re-check fails──▶ failed
   │                    │  ▲                               │
   └──check fails──▶ failed ──check ok─────────────────────┘
passed ──app/catalog version change (models)──▶ stale ──check──▶ passed | failed
test: pending ──skip──▶ skipped ──run from Settings──▶ passed | failed
```

## ReasonCode

The fixed set used by the step UI and the IT summary (contracts/it-summary.md):

- `keystore`: `KEYSTORE_UNAVAILABLE`, `KEYSTORE_BASIC_TEXT`, `KEYSTORE_ROUNDTRIP`
- `permissions`: `MIC_DENIED`, `MIC_BLOCKED_BY_ORG`, `MIC_NONE`, `CALL_AUDIO_DENIED` (warning only)
- `models`: `HOSTS_BLOCKED`, `TLS_FAILED`, `DISK_SPACE`, `CHECKSUM`, `DOWNLOAD_STALLED`
- `name`: `NAME_INVALID`
- `policy`: `POLICY_INVALID` (warning: the step still passes using the defaults, and IT is told what to fix)
- `test`: `NO_SPEECH`, `TEST_BUSY` (a consultation is recording), `TEST_UNCONFIRMED` (the clinician has not
  confirmed they are alone)

## PolicyView (shown in the policy step, not stored)

| Field | Type |
|---|---|
| `path` | where the policy file was looked for (the machine-wide path for this platform) |
| `found`, `valid` | booleans; `problems` lists the problems when the file is invalid |
| `settings[]` | `{ key, label, value, source: 'department' \| 'default' }` for retention (recording, consultation), consent wording, note template (name, version), letter layouts (names, versions) |

## BuildKind (build-time constant)

`'pilot' | 'release'`, set by `VERBATIM_BUILD`. A pilot build adds the pilot label to the product name, window title,
Settings and the IT summary. A release build must be signed (research §2).

## Audit actions (added to `AUDIT_ACTIONS`)

| Action | id | counts |
|---|---|---|
| `setup.completed` | `''` | `{ steps: 6, skipped: 0 \| 1 }` |
| `setup.step_failed` | step id | `{ attempt: n }` |
| `setup.test_confirmed` | `''` | `{}` |
