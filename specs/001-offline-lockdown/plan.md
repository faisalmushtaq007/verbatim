# Implementation Plan: Hospital Lockdown (Model Downloads Only)

**Branch**: `001-offline-lockdown` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/001-offline-lockdown/spec.md`
(revised after clarify session 2026-12-01 and constitution v2.0.0)

## Summary

Produce a **clinical edition** of the Yogurt fork whose only network traffic is model
downloads, exactly as upstream Yogurt does them (first-launch setup, background upgrades,
retries). A build-time edition flag (`YOGURT_EDITION=clinical` → `__CLINICAL__`) removes
calendar, Granola import, MCP/AI-app access, iPhone companion, update checks, Apple speech
asset downloads, external links and the recording credit from the bundle and installers.
Upstream model setup is kept unchanged but its fetch is wrapped by `allowlistedFetch`:
catalog URLs only, redirects only to pinned Hugging Face hosts, bodyless `GET`s. A runtime
**egress guard** fails closed on anything else, and CI proves it with a bundle scan, unit
tests, an e2e flow assertion on all OSes, and OS-level `strace`/DNS checks on Linux.

## Technical Context

**Language/Version**: TypeScript 5.9 on Electron 44.9 (Node 24, `.nvmrc`); Rust (Win/Linux
helpers); Swift (Mac helpers); C++ (whisper.cpp v1.9.5 servers)
**Primary Dependencies**: electron-vite 6, React 19, node-llama-cpp 3.22.1, whisper.cpp,
electron-builder 26; removed from clinical: electron-updater 6.8, bonjour-service 1.4
**Storage**: Unchanged (`node:sqlite` + files in user data folder); models in
`<userData>/models` as upstream, under the clinical edition's own data folder
**Testing**: Vitest 5 (unit), Playwright 1.64 (e2e, fake mode), new bundle-scan script,
Linux `unshare`+`strace` and DNS-capture CI jobs
**Target Platform**: Windows 10/11 x64, Ubuntu 22.04+ x64, macOS 14.4+ Apple silicon
**Project Type**: Desktop app (Electron) in a pnpm monorepo (`app/`, `packages/picker`,
`ios/` unused by clinical edition)
**Performance Goals**: Setup time and download sizes unchanged from upstream; the allowlist
wrapper adds no measurable overhead (one host check per redirect hop)
**Constraints**: Outbound connections only to download-allowlist hosts, only from the
model downloader, never carrying clinical data; zero connections during a consultation;
listeners loopback-only; no Python/extra runtime; upstream edition behaviour unchanged
**Scale/Scope**: ~15 touch points in `app/src/main`, ~6 renderer settings sections, 2 build
configs, 1 Swift guard, 3 new scripts, 1 new e2e project

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] I. Local only (v2.0.0): only catalog model downloads from catalog hosts, SHA-256
  pinned, enforced by `allowlistedFetch` + egress guard; no clinical data sent; every
  other outward feature removed at build time; logs record host names only
- [x] II. Documentation only: no change to note generation
- [x] III. Review & traceability: no change (drafts/citations untouched)
- [x] IV. Consent: not affected (separate feature 002)
- [x] V. At rest: not affected (separate feature 002); models are not clinical data
- [x] VI. Evaluation: no model/prompt change; SC-006 regression uses the same models; new
  models only through a catalog change in an app release
- [x] VII. Platforms: all three OSes; no new runtime; model setup code reused as-is, upstream
  touch points kept small via build flag (see Complexity Tracking)

**Post-design re-check (after Phase 1)**: all gates pass. Justified gaps: OS-level egress
automation on Windows/macOS is manual per release (research §5); Hugging Face sees IP and
model names during downloads (research §3, accepted exposure for privacy review).

## Project Structure

### Documentation (this feature)

```text
specs/001-offline-lockdown/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── model-downloads.md
│   └── edition-build.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks (not yet)
```

### Source Code (repository root)

```text
app/
├── electron.vite.config.ts          # + define __CLINICAL__, __BUILD_ID__, download hosts (main/preload/renderer)
├── electron-builder.clinical.yml    # NEW: extends base; publish null; no mcp helpers; own appId/name
├── scripts/
│   ├── check-clinical-bundle.mjs    # NEW: forbidden-marker scan of out/ and packaged resources
│   ├── check-download-hosts.mjs     # NEW: every catalog URL host is in the allowlist
│   └── egress-os.sh                 # NEW: Linux unshare + strace (consultation) and DNS capture (setup)
├── src/
│   ├── shared/
│   │   ├── edition.ts               # NEW: Edition + FeatureSet (compile-time constants)
│   │   ├── downloadHosts.ts         # NEW: catalog hosts + pinned redirect hosts
│   │   └── platform.ts              # capabilities() consults FeatureSet
│   ├── main/
│   │   ├── egress/guard.ts          # NEW: webRequest + Node socket/DNS/fetch guard, allowlist, counters
│   │   ├── egress/allowlistedFetch.ts # NEW: catalog-URL check, manual redirects, bodyless GET
│   │   ├── links.ts                 # NEW: openLink() gate replacing direct shell.openExternal
│   │   ├── index.ts                 # guarded wiring: updates, calendar, granola, mcp, companion,
│   │   │                            #   share credit, Apple speech; install guard first; wrap download fetch
│   │   └── paths.ts                 # own data folder for clinical edition
│   └── renderer/src/…               # hide/remove calendar, AI apps, iPhone, Granola, updates sections;
│                                    #   About shows build id + installed models
├── native/yogurt-audio/main.swift   # skip AssetInventory when launched with --no-asset-download
├── test/                            # NEW unit: edition, egress/guard, allowlistedFetch, downloadHosts, links
└── e2e/clinical/                    # NEW Playwright project: offline consultation flow, setup via wrapped fetch
.github/workflows/                   # + clinical build, bundle scan, host check, e2e clinical (3 OS), egress-os (Linux)
```

**Structure Decision**: Keep the existing `app/` layout. New behaviour lives in new modules
(`edition`, `egress`, `downloadHosts`, `links`); `setup.ts` and `downloader.ts` are not
changed, only the `fetchFn` passed to them in `index.ts`.

## Implementation Phases (for /speckit-tasks)

1. **Edition foundation**: `edition.ts`, vite `define`, builder config, `pnpm build`/
   `dist:clinical` scripts, own app id/data folder. Bundle-scan script (initially failing).
2. **Download allowlist** (US2): trace one download per catalog URL to pin redirect hosts;
   `downloadHosts.ts`, `check-download-hosts.mjs`; `allowlistedFetch` + unit tests; wire
   into `downloadDeps(...)` in clinical `index.ts`.
3. **Egress guard** (US1): guard module + unit tests with the allowlist; install first in
   clinical main; test hooks for e2e.
4. **Remove outward features** (US1, US3): guard each wiring in `index.ts`; renderer
   sections; `openLink()`; recording credit off; Apple speech off; drop updater/bonjour/mcp
   from package. Bundle scan goes green.
5. **Telehealth regression** (US4): e2e for two-track recording + call names in clinical.
6. **Verification**: clinical e2e on 3 OSes; Linux `egress-os` (offline consultation +
   setup DNS check); quickstart manual release checklist; SC-006 transcript/draft diff
   against upstream on eval clips; IT host list in quickstart (FR-014).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Edits inside upstream `index.ts` (~10 guarded call sites) | Features are wired there; guards are the only way to make them absent at build time | Deleting code creates merge conflicts on every upstream release; runtime toggles leave code shipped (fails FR-002) |
| Manual OS-level egress check on Windows/macOS | Hosted CI runners lack packet-capture permissions | In-process guard, unit tests and bundle scan run on all OSes in CI; manual step documented per release |
| Pinned redirect-host list maintained by hand | Hugging Face redirects to CDN/Xet hosts not named in catalog URLs | Allowing any host would make the guard meaningless; a project mirror needs hosting (research §3c) |
