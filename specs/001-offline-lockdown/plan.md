# Implementation Plan: Offline Hospital Lockdown

**Branch**: `001-offline-lockdown` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/001-offline-lockdown/spec.md`

## Summary

Produce a **clinical edition** of the Yogurt fork that makes no network connection at
runtime. A build-time edition flag (`YOGURT_EDITION=clinical` → `__CLINICAL__`) removes
calendar, Granola import, MCP/AI-app access, iPhone companion, update checks, Apple speech
asset downloads, external links and the recording credit from the bundle and installers.
Model downloads are replaced by an IT-deployed, read-only **model pack** whose files are
verified against SHA-256 values in the app's bundled catalog. A runtime **egress guard**
fails closed on any non-loopback connection, and CI proves zero egress with a bundle scan,
an e2e flow assertion on all OSes, and an OS-level `strace` check on Linux.

## Technical Context

**Language/Version**: TypeScript 5.9 on Electron 44.9 (Node 24, `.nvmrc`); Rust (Win/Linux
helpers); Swift (Mac helpers); C++ (whisper.cpp v1.9.5 servers)
**Primary Dependencies**: electron-vite 6, React 19, node-llama-cpp 3.22.1, whisper.cpp,
electron-builder 26; removed from clinical: electron-updater 6.8, bonjour-service 1.4
**Storage**: Unchanged (`node:sqlite` + files in user data folder); new read-only model pack
folder; verification cache JSON in user data folder
**Testing**: Vitest 5 (unit), Playwright 1.64 (e2e, fake mode), new bundle-scan script,
Linux `unshare`+`strace` CI job
**Target Platform**: Windows 10/11 x64, Ubuntu 22.04+ x64, macOS 14.4+ Apple silicon
**Project Type**: Desktop app (Electron) in a pnpm monorepo (`app/`, `packages/picker`,
`ios/` unused by clinical edition)
**Performance Goals**: First launch with a new pack verifies ~10–20 GB of models once
(target < 3 min on SSD); later launches add < 1 s (stat-based cache)
**Constraints**: Zero outbound connections; listeners loopback-only; no Python/extra
runtime; upstream edition behaviour and tests unchanged
**Scale/Scope**: ~15 touch points in `app/src/main`, ~6 renderer settings sections, 2 build
configs, 1 Swift guard, 3 new scripts, ~1 new e2e project

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] I. Local only: this feature *implements* Principle I — removes all runtime egress,
  adds guard and tests; logs record host names only
- [x] II. Documentation only: no change to note generation
- [x] III. Review & traceability: no change (drafts/citations untouched)
- [x] IV. Consent: not affected (separate feature 002)
- [x] V. At rest: not affected (separate feature 002); verification cache holds hashes and
  paths only, no clinical data
- [x] VI. Evaluation: no model/prompt change; SC-006 regression check uses the same models.
  Model approval is tied to the bundled catalog, reinforcing Principle VI
- [x] VII. Platforms: all three OSes; no new runtime; upstream touch points kept small via
  build flag (see Complexity Tracking for `index.ts` edits)

**Post-design re-check (after Phase 1)**: all gates still pass. One justified gap:
OS-level egress automation on Windows/macOS is manual per release (research §5).

## Project Structure

### Documentation (this feature)

```text
specs/001-offline-lockdown/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── model-pack.md
│   └── edition-build.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks (not yet)
```

### Source Code (repository root)

```text
app/
├── electron.vite.config.ts          # + define __CLINICAL__, __BUILD_ID__ (main/preload/renderer)
├── electron-builder.clinical.yml    # NEW: extends base; publish null; no mcp helpers; own appId/name
├── scripts/
│   ├── model-pack.mjs               # NEW: build/verify a model pack (non-clinical machine)
│   ├── check-clinical-bundle.mjs    # NEW: forbidden-marker scan of out/ and packaged resources
│   └── egress-os.sh                 # NEW: Linux unshare + strace e2e wrapper
├── src/
│   ├── shared/
│   │   ├── edition.ts               # NEW: Edition + FeatureSet (compile-time constants)
│   │   └── platform.ts              # capabilities() consults FeatureSet
│   ├── main/
│   │   ├── egress/guard.ts          # NEW: webRequest + Node socket/DNS/fetch guard, counters
│   │   ├── modelPack/               # NEW: location, manifest parse, verify, cache, resolver
│   │   ├── links.ts                 # NEW: openLink() gate replacing direct shell.openExternal
│   │   ├── index.ts                 # guarded wiring: updates, calendar, granola, mcp, companion,
│   │   │                            #   share credit, proxy switches, Apple speech; install guard first
│   │   ├── setup.ts                 # fetch() → PackResolver in clinical; markers out of models dir
│   │   └── paths.ts                 # modelsFolder() → pack folder in clinical; own data folder
│   └── renderer/src/…               # hide/remove calendar, AI apps, iPhone, Granola, updates sections;
│                                    #   About shows build id + pack version; "Models not installed" screen
├── native/yogurt-audio/main.swift   # skip AssetInventory when launched with --no-asset-download
├── test/                            # NEW unit: edition, modelPack/*, egress/guard, links
└── e2e/clinical/                    # NEW Playwright project: offline flow, pack missing/rejected
.github/workflows/                   # + clinical build, bundle scan, e2e clinical (3 OS), egress-os (Linux)
```

**Structure Decision**: Keep the existing `app/` layout. New behaviour lives in new modules
(`edition`, `egress`, `modelPack`, `links`); upstream files get small guarded call sites only.

## Implementation Phases (for /speckit-tasks)

1. **Edition foundation**: `edition.ts`, vite `define`, builder config, `pnpm build`/
   `dist:clinical` scripts, own app id/data folder. Bundle-scan script (initially failing).
2. **Egress guard** (US1): guard module + unit tests; install first in clinical main; test
   hooks for e2e.
3. **Remove outward features** (US1, US3): guard each wiring in `index.ts`; renderer
   sections; `openLink()`; recording credit off; proxy switches off; Apple speech off; drop
   updater/bonjour/mcp from package. Bundle scan goes green.
4. **Model pack** (US2): location, manifest, verifier with cache, resolver into
   `SetupController`; "Models not installed" screen; `model-pack.mjs` builder/verify.
5. **Telehealth regression** (US4): e2e for two-track recording + call names in clinical.
6. **Verification**: clinical e2e project on 3 OSes; Linux `egress-os` job; quickstart
   manual release checklist; SC-006 transcript/draft diff against upstream on eval clips.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Edits inside upstream `index.ts` (~10 guarded call sites) | Features are wired there; guards are the only way to make them absent at build time | Deleting code creates merge conflicts on every upstream release; runtime toggles leave code shipped (fails FR-002) |
| Manual OS-level egress check on Windows/macOS | Hosted CI runners lack packet-capture permissions | In-process guard + bundle scan run on all OSes in CI; manual step documented per release |
