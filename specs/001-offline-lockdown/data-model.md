# Data Model: Hospital Lockdown (Model Downloads Only)

**Feature**: `001-offline-lockdown` | **Date**: 2026-12-01

No clinical data changes. Entities below are configuration and network-policy state only.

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
| `modelDownloads` | `true` | `true` (through `allowlistedFetch` only) |
| `appleSpeechAssets` | Mac 26+ | `false` |
| `externalLinks` | `true` | `false` |
| `recordingCredit` | `true` | `false` |
| `callNames` (local) | per platform | per platform (kept, FR-011) |

Rule: clinical flags are compile-time constants, so disabled modules are tree-shaken.

## Model storage

Unchanged from upstream: `<userData>/models`, `.part` files for resumable downloads, `.ok`
markers holding the verified SHA-256, catalog-driven choice by `SetupController`. The
clinical edition's `<userData>` is its own folder (never the upstream `Yogurt` folder).

## DownloadAllowlist (build-time constant, `shared/downloadHosts.ts`)

| Field | Type | Validation |
|-------|------|-----------|
| `catalogUrls` | `Set<string>` | Every model URL in the bundled catalog; `https:` only |
| `hosts` | `string[]` | Hosts of `catalogUrls` (today `huggingface.co`) + pinned redirect hosts |
| `maxRedirects` | number | 5 |

Rules: CI fails if any catalog URL host is not in `hosts`; changes to `hosts` are code-reviewed.

## DownloadRequest (what `allowlistedFetch` may send)

| Field | Value | Validation |
|-------|-------|-----------|
| `method` | `GET` | Anything else refused |
| `url` | catalog URL, then redirect hops | First hop ∈ `catalogUrls`; every hop `https:` with host ∈ `hosts` |
| `headers` | `Range` only (app-set) | Other app headers stripped; no cookies/credentials |
| `body` | none | Refused if present |
| `redirect` | `manual` | Hops followed by the wrapper, counted |

Failure: `DownloadHostRefused { host, hop }` — logged as host only; setup shows upstream's
download-failed state and retries (FR-006).

## Setup status (upstream, unchanged)

`downloading → ready` (starter model) `→ upgrading (background) → ready`; failures
(`no internet`, `host refused`, `disk space`, `checksum twice`) keep past consultations
readable and retry per upstream schedule (1 min, 5 min, then every 10 min).

## EgressGuardState (runtime, in memory)

| Field | Type | Notes |
|-------|------|-------|
| `blocked` | number | Count of refused attempts since start |
| `allowedHosts` | string[] | Allowlisted hosts contacted since start (tests: empty during a consultation) |
| `lastHosts` | string[] (≤20) | Host names only, for logs/tests; never paths, queries or bodies |
