# Data Model: Offline Hospital Lockdown

**Feature**: `001-offline-lockdown` | **Date**: 2026-12-01

No clinical data changes. Entities below are configuration and verification state only.

## Edition

Compile-time identity of the build.

| Field | Type | Notes |
|-------|------|-------|
| `id` | `'upstream' \| 'clinical'` | From `YOGURT_EDITION` at build; default `upstream` |
| `productName` | string | Clinical: working name `PsychScribe` (TODO product name) |
| `appId` | string | Distinct per edition so installs coexist |
| `dataFolderName` | string | Clinical never reads upstream `Yogurt` folder |
| `buildId` | string | `<git short sha>-<edition>`, shown in Settings → About |

## FeatureSet

Derived from `Edition` (extends existing `Capabilities` in `shared/platform.ts`).

| Flag | upstream | clinical |
|------|----------|----------|
| `calendar`, `calendarLink` | per platform | `false` |
| `granolaImport` | `true` | `false` |
| `aiAppAccess` (MCP) | `true` | `false` |
| `phoneCompanion` | `true` | `false` |
| `updates` | `true` | `false` |
| `modelDownloads` | `true` | `false` (model pack only) |
| `appleSpeechAssets` | Mac 26+ | `false` |
| `externalLinks` | `true` | `false` |
| `recordingCredit` | `true` | `false` |
| `callNames` (local) | per platform | per platform (kept, FR-011) |

Rule: clinical flags are compile-time constants, so disabled modules are tree-shaken.

## ModelPack

| Field | Type | Validation |
|-------|------|-----------|
| `root` | path | Fixed per OS (see research §3); read-only to clinicians |
| `manifest` | `PackManifest` | Must parse against `contracts/model-pack.md` schema |
| `status` | `PackStatus` | See state machine |

## PackManifest (`pack.json`)

| Field | Type | Validation |
|-------|------|-----------|
| `format` | `1` | Exact |
| `packVersion` | string | Non-empty; shown in About |
| `createdAt` | ISO date | Valid date |
| `models[]` | `PackModel[]` | ≥1; ids unique |

## PackModel

| Field | Type | Validation |
|-------|------|-----------|
| `id` | string | Must exist in the app's bundled catalog (asr, parakeet, models, embedding, vad/lid) |
| `kind` | `'asr' \| 'parakeet' \| 'llm' \| 'embedding' \| 'aux'` | Matches catalog section |
| `file` | relative path | Safe relative path (reuse `safeRelPath`); no `..`, no absolute |
| `sha256` | hex(64) | Must equal manifest value **and** bundled catalog value |
| `bytes` | integer | Must equal file size |
| `license` | string | Copied from catalog for IT review |

## VerificationRecord (cache, user data folder)

| Field | Type | Notes |
|-------|------|-------|
| `path` | string | Absolute model file path |
| `size`, `mtimeMs` | number | Re-verify when either changes |
| `sha256` | hex(64) | Value confirmed by hashing |
| `verifiedAt` | ISO date | Diagnostics only |

## PackStatus state machine

```
absent ──(pack.json found)──► checking ──(all required ok)──► ready
   ▲                              │
   │                              ├──(some optional bad/missing)──► degraded (ready with fewer models; names listed)
   │                              └──(no usable ASR or no usable LLM)──► unusable
   └──────────(pack removed)──────────────────────────────────────────────┘
```

- `ready`/`degraded`: setup proceeds with the hardware-fit choice among usable models.
- `unusable`/`absent`: "Models not installed — contact IT" screen naming missing/rejected
  models; past consultations remain readable (FR-006).
- Rejection reasons: `missing`, `size-mismatch`, `hash-mismatch`, `not-in-catalog`,
  `unsafe-path`.

## EgressGuardState (runtime, in memory)

| Field | Type | Notes |
|-------|------|-------|
| `blocked` | number | Count of refused attempts since start |
| `lastHosts` | string[] (≤20) | Host names only, for logs/tests; never paths, queries or bodies |
