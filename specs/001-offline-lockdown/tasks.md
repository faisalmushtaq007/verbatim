---
description: "Task list for 001 Hospital Lockdown: clinical edition, allowlisted model downloads"
---

# Tasks: Hospital Lockdown (Model Downloads Only)

**Input**: Design documents from `/specs/001-offline-lockdown/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/model-downloads.md,
contracts/edition-build.md, quickstart.md

**Tests**: MANDATORY. Constitution (Development Workflow) requires tests for code touching
network access; FR-012 requires an automated egress check. Write each test first and see it
fail before implementing.

**Organization**: Grouped by user story. All paths are relative to the repo root; app code
lives in `app/`. Run commands from `app/` unless stated.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1–US4 from spec.md
- Conventions: clinical-only code is guarded by the compile-time constant `__CLINICAL__`
  so Rollup drops upstream-only modules; upstream edition behaviour and existing tests must
  stay unchanged (`pnpm test`, `pnpm e2e` green with no env var set).

---

## Phase 1: Setup (Edition foundation)

**Purpose**: A buildable clinical edition that is identical to upstream except for its identity.

- [X] T001 Create `app/src/shared/edition.ts` exporting `EDITION: 'upstream' | 'clinical'` (from `__CLINICAL__`), `BUILD_ID` (from `__BUILD_ID__`) and `FEATURES` per the FeatureSet table in `specs/001-offline-lockdown/data-model.md` (clinical: calendar, calendarLink, granolaImport, aiAppAccess, phoneCompanion, updates, appleSpeechAssets, externalLinks, recordingCredit = false; modelDownloads = true; callNames per platform)
- [X] T002 Add `define: { __CLINICAL__: JSON.stringify(process.env.VERBATIM_EDITION === 'clinical'), __BUILD_ID__: JSON.stringify(<git short sha>-<edition>) }` to the `main`, `preload` and `renderer` sections of `app/electron.vite.config.ts` (git sha via `execSync('git rev-parse --short HEAD')`, fallback `'dev'`)
- [X] T003 [P] Declare `__CLINICAL__: boolean` and `__BUILD_ID__: string` globals in `app/src/renderer/src/env.d.ts` and a new `app/src/main/globals.d.ts` (include in `app/tsconfig*.json` if needed so `pnpm typecheck` passes)
- [X] T004 [P] Create `app/electron-builder.clinical.yml` extending `electron-builder.yml`: `appId: au.psychscribe.app`, `productName: PsychScribe`, `publish: null`, and per-OS `files`/`extraResources` that exclude `verbatim-mcp*` helper binaries and the `electron-updater`, `bonjour-service` packages (contracts/edition-build.md)
- [X] T005 [P] Add scripts to `app/package.json`: `build:clinical` (`VERBATIM_EDITION=clinical` + `build`, via `cross-env` or a small `scripts/clinical.mjs` wrapper so it works on Windows), `dist:clinical` (`electron-builder --config electron-builder.clinical.yml`), `check:clinical-bundle`, `check:download-hosts`, `e2e:clinical`
- [X] T006 In `app/src/main/paths.ts` make `userDataDir()` use folder `PsychScribe` when `__CLINICAL__` (still honouring `VERBATIM_USER_DATA`), and in `app/src/main/index.ts` call `app.setName('PsychScribe')` and `setAppUserModelId('au.psychscribe.app')` when `__CLINICAL__` (spec edge case: never read the upstream `upstream` folder)
- [X] T007 [P] Unit test `app/test/edition.test.ts`: FEATURES table matches data-model.md for both editions; `userDataDir()` differs between editions

**Checkpoint**: `pnpm build:clinical` produces `out/`; app launches with its own data folder.

---

## Phase 2: Foundational (Download allowlist + egress guard)

**Purpose**: The single network door and the guard every story relies on. Blocks all stories.

- [X] T008 Create `app/scripts/trace-download-hosts.mjs`: for every URL in `catalog/catalog.json`, issue `HEAD`/`GET` with `redirect: 'manual'` and `Range: bytes=0-0`, follow up to 5 hops, print each hop host; run it once on a networked dev machine and record the output in `specs/001-offline-lockdown/research.md` §3
- [X] T009 Create `app/src/shared/downloadHosts.ts` exporting `CATALOG_URLS: ReadonlySet<string>` (built from the bundled catalog import), `DOWNLOAD_HOSTS: readonly string[]` (catalog URL hosts + the pinned redirect hosts from T008), `MAX_REDIRECTS = 5` and `isDownloadHost(host: string): boolean` (exact match only, lowercase, no wildcard beyond the pinned list)
- [X] T010 [P] Create `app/scripts/check-download-hosts.mjs`: fails (exit 1) if any catalog URL is not `https:` or its host is not in `DOWNLOAD_HOSTS`; wire to `check:download-hosts`
- [X] T011 [P] Unit test `app/test/downloadHosts.test.ts`: every catalog URL host passes `isDownloadHost`; `evil.huggingface.co.attacker.com`, `huggingface.co.evil`, `http`-style and IP inputs fail
- [X] T012 Unit tests first in `app/test/egress/guard.test.ts`: with guard installed, `fetch`/`http.request`/`https.request`/`net.connect`/`dns.lookup` to `example.com` reject and increment `blocked()`; to `127.0.0.1`/`::1`/`localhost` and local pipe paths succeed; to a `DOWNLOAD_HOSTS` entry succeed **only** inside `withDownloadPermit()` and reject outside it; `lastHosts()` records host only (no path/query); listening on `0.0.0.0` is refused, on `127.0.0.1` allowed
- [X] T013 Implement `app/src/main/egress/guard.ts`: `installEgressGuard()` wrapping `net.Socket.prototype.connect`, `net.Server.prototype.listen`, `dns.lookup`, `http(s).request/get`, `globalThis.fetch`, Electron `net.request`/`net.fetch`, plus `session.defaultSession.webRequest.onBeforeRequest` (allow `file:`, app custom schemes such as `verbatim-audio:`, `devtools:` in dev, `http://127.0.0.1:*`; allow allowlisted `https:` only when the request carries the internal permit header, which is stripped in `onBeforeSendHeaders`); `withDownloadPermit(fn)` using `AsyncLocalStorage`; counters `blocked()`, `lastHosts()` (≤20), `allowedHosts()`; log line `egress blocked host=<host>` only (contracts/edition-build.md)
- [X] T014 Spike test `app/test/egress/permitPropagation.test.ts`: with the guard installed and a local HTTPS server registered as allowlisted (test-only override of `DOWNLOAD_HOSTS`), real Node `fetch` succeeds inside `withDownloadPermit` and fails outside it, including a second request outside the permit that would reuse a pooled keep-alive socket. If `AsyncLocalStorage` does not reach undici's connect, switch the permit to a dedicated `undici.Agent` whose `connect` checks the host (used only by `allowlistedFetch`) and have the guard allow allowlisted hosts only from sockets that agent created; update `app/src/main/egress/guard.ts` and research.md §4 accordingly. Must pass before the allowlistedFetch implementation
- [X] T015 Install the guard as the first statement after imports in `app/src/main/index.ts` when `__CLINICAL__` (before `trustSystemCertificates()` and any helper start), and append Chromium switches `disable-background-networking`, `disable-component-update`, `disable-domain-reliability` in clinical
- [X] T016 Expose `egress.blocked()`, `egress.lastHosts()`, `egress.allowedHosts()` to the Playwright harness only through the existing fake-mode hooks in `app/src/main/fake.ts` (`installFakeHooks`), never through `app/src/preload/index.ts`
- [X] T017 Create `app/scripts/check-clinical-bundle.mjs`: scan `out/**` (and `dist/**/resources` when present, including native helper binaries as bytes) for the forbidden markers in contracts/edition-build.md; `huggingface.co`/`hf.co` allowed only in the catalog JSON and the compiled `downloadHosts` chunk; keep an explicit allow-list array for licence/attribution text; exit 1 with file + marker list (expected to FAIL until Phase 3 is done)

**Checkpoint**: Guard and allowlist unit tests pass; bundle scan runs (red).

---

## Phase 3: User Story 1 - Consultations never leave the clinician's computer (P1) 🎯 MVP

**Goal**: Every outward feature except model downloads is absent from the clinical build; a
consultation makes zero connections.

**Independent Test**: With models present, `pnpm e2e:clinical` runs record → transcribe →
draft → copy and asserts `egress.blocked() === 0` and `egress.allowedHosts()` empty;
Settings has no calendar, AI apps, iPhone, import or update controls; listeners are loopback.

### Tests for User Story 1 (write first)

- [X] T018 [P] [US1] Add Playwright project `clinical` in `app/playwright.config.ts` (env `VERBATIM_EDITION=clinical` build output, `VERBATIM_FAKE=1`, models pre-seeded via fake setup) with test dir `app/e2e/clinical/`
- [X] T019 [P] [US1] E2E `app/e2e/clinical/offlineFlow.spec.ts`: record (fake audio) → transcribe → draft → copy; assert `egress.blocked() === 0`, `egress.allowedHosts()` is `[]`, no renderer request outside `file:`/app schemes/`127.0.0.1` (Playwright `page.on('request')`)
- [X] T020 [P] [US1] E2E `app/e2e/clinical/noOutwardFeatures.spec.ts`: walk every Settings section and the corner/tray menus; assert absence of test ids for calendar settings, calendar link form, AI apps (`ai-apps*`), iPhone/phone settings, Granola import, updates toggle/check/restart, and any external-link anchors; agenda shows no calendar events
- [X] T021 [P] [US1] Unit test `app/test/links.test.ts`: in clinical `openLink('https://…')` never calls `shell.openExternal` and returns `{ opened: false }`; `x-apple.systempreferences:` and `ms-settings:` system-settings URIs still open (permission pages are local)
- [X] T022 [P] [US1] Unit test `app/test/asr/serverBind.test.ts`: `whisper-server`/`parakeet-server` launch args in `app/src/main/asr/server.ts` bind `127.0.0.1` only
- [X] T023 [P] [US1] Unit test `app/test/logPrivacy.test.ts`: run the fake consultation pipeline with a fixture transcript containing marker strings (`ZZPATIENT`, `ZZNOTE`, a fake Medicare number `2123 45670 1`); assert `<userData>/logs/main.log` and captured console output contain none of them (FR-010, Constitution I)

### Implementation for User Story 1

- [X] T024 [US1] Create `app/src/main/links.ts` with `openLink(url)`: upstream → current `openExternally` behaviour; clinical → only OS settings schemes (`x-apple.systempreferences:`, `ms-settings:`) allowed, everything else logged (`link suppressed host=<host>`) and dropped; replace `openExternally` and `shell.openExternal` call sites in `app/src/main/index.ts` (lines ~162, 204, 209, 300, 568), `app/src/main/companion/ipc.ts:12`, `app/src/main/granolaIpc.ts:141`
- [X] T025 [US1] List every link that `openLink()` now suppresses (renderer copy, `app/src/shared/project.ts`, help/permission texts); for each needed for clinical use (permissions help, troubleshooting) add the text in-app via `app/src/renderer/src/components/SettingsGuide.tsx` in clinical, remove link-only UI otherwise; record the list in `specs/001-offline-lockdown/research.md` §1 row 9 (FR-009)
- [X] T026 [US1] In `app/src/shared/platform.ts` make `capabilities()` AND each flag with `FEATURES` (calendar, calendarLink false in clinical; callNames unchanged) so `setCalendarSupported(caps.calendar)` and `supportedKinds()` drop calendar permission
- [X] T027 [US1] Guard calendar wiring in `app/src/main/index.ts`: skip `createCalendarLinks`/`setCalendarLinkSource` (~line 659), make `readCalendar` return `[]` and agenda/tray calendar paths no-ops when `!FEATURES.calendar`; move `./calendarLink` and `./calendarLink/get` imports behind `if (!__CLINICAL__) await import(...)` so they are tree-shaken
- [X] T028 [US1] Guard Granola import: wrap `hookGranola(...)` (~line 1078) and `granolaUsed()` (~line 663) in `if (!__CLINICAL__)` with dynamic imports of `./granola`, `./granolaIpc`; in `app/src/renderer/src/screens/Settings.tsx` render `ImportSettings` only when `!__CLINICAL__`; make `sectionFor('import')` fall back to `storage` without the import row (`app/src/renderer/src/settingsSections.ts`)
- [X] T029 [US1] Guard MCP / AI-app access: wrap `hookMcp(...)` (~line 1084) and `meetingImporter` usage in `if (!__CLINICAL__)` with dynamic import of `./mcp`; in `app/src/renderer/src/screens/Settings.tsx` hide the AI-apps group (~lines 600–660) when `__CLINICAL__`; make `window.verbatim.mcp` optional in `app/src/preload/index.ts` (absent in clinical)
- [X] T030 [US1] Guard iPhone companion: set `companionOn` false and skip `createCompanion`/`hookCompanion` (~lines 1328, 1365) and phone import in clinical with dynamic imports of `./companion*`; hide `<PhoneSettings />` (~line 372 Settings.tsx) when `__CLINICAL__`
- [X] T031 [US1] Recording credit off: pass `includeRecordingCredit: () => false` to `hookShare` (~line 1036 `index.ts`) in clinical and hide the credit toggle in Settings; remove `verbatim.so` strings from clinical output via `app/src/shared/project.ts` guarded constants
- [X] T032 [US1] Apple speech assets off: in `app/src/main/asr/appleSpeech.ts` never select SpeechAnalyzer in clinical (Mac uses Parakeet/Whisper path) and pass `--no-asset-download` to `verbatim-audio`; in `app/native/verbatim-audio/main.swift` (~line 1284) skip `AssetInventory.assetInstallationRequest`/`downloadAndInstall` and `reserve` when that flag is present
- [X] T033 [US1] Spellchecker: in clinical, call `session.defaultSession.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:1/')` in `app/src/main/index.ts` (Linux Hunspell download) and keep `spellcheck` in `app/src/renderer/src/components/Editor.tsx` working with OS dictionaries on Win/Mac
- [X] T034 [US1] Settings "Connections" section: in `app/src/renderer/src/settingsSections.ts` drop `connections` when it has no remaining rows in clinical; `sectionFor('calendar')` → `general`
- [X] T035 [US1] Remove `bonjour-service`, `electron-updater`, `ical.js` from the clinical package: mark them as excluded in `app/electron-builder.clinical.yml` `files` (`!node_modules/bonjour-service/**`, etc.) and verify no clinical chunk imports them
- [X] T036 [US1] In clinical, add a privacy gate to `logToFile()` in `app/src/main/log.ts`: drop or truncate lines longer than 500 characters and lines from transcript/note/summary code paths (tagged prefixes), never log prompt or model output text; fix any call site the logPrivacy test catches (FR-010)
- [X] T037 [US1] Add `crashReporter`, `sentry`, `metrics.` markers to the forbidden list in `app/scripts/check-clinical-bundle.mjs`; in clinical append Chromium switch `disable-crash-reporter` in `app/src/main/index.ts` and assert `crashReporter.start` is never called (FR-010)
- [X] T038 [US1] Run `pnpm build:clinical && pnpm check:clinical-bundle`; fix remaining markers until green; record any justified allow-list entries in `app/scripts/check-clinical-bundle.mjs` with a comment each

**Checkpoint**: T019–T023 pass; bundle scan green; upstream `pnpm test`/`pnpm e2e` unchanged.

---

## Phase 4: User Story 2 - Models download automatically on first launch, as in upstream (P1)

**Goal**: Upstream model setup works unchanged, but only through `allowlistedFetch`.

**Independent Test**: Unit tests prove the wrapper refuses non-catalog URLs and off-list
redirects; fake-download e2e completes setup in clinical; Linux CI real download sees DNS
names only from `DOWNLOAD_HOSTS`.

### Tests for User Story 2 (write first)

- [X] T039 [P] [US2] Unit test `app/test/egress/allowlistedFetch.test.ts` with a stub inner fetch: (a) non-catalog URL → `DownloadHostRefused`, inner never called; (b) 302 to allowlisted host followed, request has `redirect: 'manual'`; (c) 302 to `evil.com` or to `http:` → refused; (d) >5 hops → refused; (e) method ≠ GET or any body → refused; (f) outgoing headers are only `Range` (+ permit header) and `cache: 'no-store'`; (g) runs inside `withDownloadPermit`
- [X] T040 [US2] Verify `electron` `net.fetch` honours `redirect: 'manual'` on all three OSes; if not, route proxied downloads through `net.request` with `redirect: 'manual'` inside `app/src/main/egress/allowlistedFetch.ts` and add a unit test case
- [X] T041 [P] [US2] E2E `app/e2e/clinical/setupDownload.spec.ts`: in fake mode with `VERBATIM_FAKE_REAL_FETCH=1`, `app/src/main/index.ts` uses `downloadDeps(allowlistedFetch(fakeInnerFetch))` (instead of `fakeDownloadDeps`), where `fakeInnerFetch` in `app/src/main/fake.ts` serves tiny files for the URLs of a test catalog `app/e2e/fixtures/catalog.test.json` (matching SHA-256 values), returns a 302 to an allowlisted host for one model and a 302 to `evil.example` for another; assert setup reaches ready, the evil-redirect model shows "Download blocked…" naming it, and the background upgrade switches model without interaction (US2 scenarios 1, 3, 4; exercises the real wrapper)
- [X] T042 [P] [US2] E2E `app/e2e/clinical/setupBlocked.spec.ts`: fake download fails with `DownloadHostRefused` / no network → setup shows the model name and reason, keeps retrying, past consultations open (US2 scenario 3, FR-006)
- [X] T043 [P] [US2] Unit test in `app/test/downloader.test.ts` (extend existing): checksum mismatch twice → `ChecksumError` naming the file; mismatch is deleted and never marked `.ok` (US2 scenario 2, SC-005)

### Implementation for User Story 2

- [X] T044 [US2] Implement `app/src/main/egress/allowlistedFetch.ts`: `allowlistedFetch(inner: Fetch): Fetch` per contracts/model-downloads.md and data-model.md `DownloadRequest` (first URL ∈ `CATALOG_URLS`, manual redirects ≤ `MAX_REDIRECTS`, each hop `https:` + `isDownloadHost`, strip app headers except `Range`, add permit header, run inner inside `withDownloadPermit`); export `DownloadHostRefused`
- [X] T045 [US2] In `app/src/main/index.ts` (~line 243) wrap the real fetch in clinical: `downloadDeps(allowlistedFetch(proxyAwareFetch({...})))`; keep `proxySwitches` and `trustSystemCertificates` as upstream; set a generic User-Agent on the `net.fetch` path in clinical
- [X] T046 [US2] Map `DownloadHostRefused` in `app/src/main/setup.ts` error classification (~line 89) to a plain-language state "Download blocked by network settings — ask IT to allow model downloads" naming the model; strings via `app/src/shared/i18n` (FR-006)
- [X] T047 [US2] Show installed models (catalog id + version) in About: extend `app/src/renderer/src/components/AboutVerbatim.tsx` and the IPC it uses to list verified models from `<userData>/models` `.ok` markers — done in Settings → General instead (About is hidden in clinical): `setup:models` IPC, `src/shared/installedModels.ts`

**Checkpoint**: T039–T043 pass; setup in clinical behaves like upstream.

---

## Phase 5: User Story 3 - App updates only through hospital IT (P2)

**Goal**: No update checks; version and build id visible.

**Independent Test**: Clinical e2e finds no update controls and shows version + build id; bundle
scan has no `latest.yml`/`electron-updater`; reinstall keeps data.

- [X] T048 [P] [US3] E2E `app/e2e/clinical/version.spec.ts`: Settings → General shows `Version x.y.z` and build id `<sha>-clinical`; no `updates-toggle`/`updates-check`/`updates-restart`
- [X] T049 [US3] Guard updates in `app/src/main/index.ts`: skip `hookUpdates(...)` (~line 1483) and import `./updates` dynamically only when `!__CLINICAL__`; replace `finishQuit`/`isPreviewBuild`/`updatesOn` uses with clinical-safe stubs
- [X] T050 [US3] In `app/src/renderer/src/screens/Settings.tsx` (~lines 668–710) render only the version line plus `BUILD_ID` in clinical (no `window.verbatim.updates` calls); make `window.verbatim.updates` absent from `app/src/preload/index.ts` in clinical and serve version via an existing app-info IPC
- [X] T051 [US3] Add manual check to `specs/001-offline-lockdown/quickstart.md` release list: install older clinical build, create a consultation, install newer over it, confirm consultations, notes, settings and downloaded models preserved (US3 scenario 2)

**Checkpoint**: T048 passes; no update traffic possible.

---

## Phase 6: User Story 4 - Telehealth still works with no outside connections (P2)

**Goal**: Two-track recording and on-screen call names keep working in clinical.

**Independent Test**: Clinical e2e telehealth flow transcribes two speakers, uses call names,
and records zero egress.

- [X] T052 [P] [US4] E2E `app/e2e/clinical/telehealth.spec.ts` (fake mic + fake system audio + fake call-names helper, reuse fixtures from existing telehealth/callNames e2e specs in `app/e2e/`): two separate speakers; remote speaker named from call app; `egress.blocked() === 0`, `allowedHosts()` empty
- [X] T053 [US4] Confirm `callNames` permission flow (Accessibility on Mac) still appears in clinical onboarding in `app/src/renderer/src/screens/Onboarding.tsx`; fix any branch that depended on calendar capability

**Checkpoint**: T052 passes on all three OS runners.

---

## Phase 7: Polish & Cross-Cutting (Verification, CI, docs)

- [X] T054 [P] Create `app/scripts/egress-os.sh` (Linux): (a) seed models into a temp `VERBATIM_USER_DATA`, run `pnpm e2e:clinical --grep offlineFlow` under `unshare -rn` + `strace -f -e trace=connect,bind,listen -o trace.log`, fail on non-loopback `AF_INET/AF_INET6` connect or non-loopback bind/listen; (b) run real clinical setup for the smallest catalog models with `dnsmasq --log-queries` as resolver, fail on any queried name not in `DOWNLOAD_HOSTS`
- [X] T055 Add `--soak <hours>` mode to `app/scripts/egress-os.sh`: clinical app with models seeded, network through the allowlist-only `dnsmasq` resolver, idle plus one fake consultation every 4 h for 48 h under `strace`; fail on any non-allowlisted connect or DNS name or any update host; schedule weekly (and manual dispatch) in `.github/workflows/clinical.yml` (SC-002)
- [X] T056 [P] Add `.github/workflows/clinical.yml`: matrix Windows/Ubuntu/macOS → `pnpm install`, `pnpm build:clinical`, `pnpm check:clinical-bundle`, `pnpm check:download-hosts`, `pnpm test`, `pnpm e2e:clinical`; Ubuntu-only job runs `app/scripts/egress-os.sh` (part b on a schedule/manual dispatch to limit download volume)
- [X] T057 [P] Ensure existing `.github/workflows/ci.yml` still runs upstream edition unchanged (no `VERBATIM_EDITION`); add a step asserting `pnpm build` output has `__CLINICAL__` false
- [ ] T058 SC-006 regression: run eval clips through upstream and clinical builds with identical models; diff transcripts and drafts; record result in `specs/001-offline-lockdown/research.md` (Principle VI)
- [X] T059 [P] Update `specs/001-offline-lockdown/contracts/model-downloads.md` and `quickstart.md` with the final pinned host list from T008 (FR-014)
- [ ] T060 Run full `specs/001-offline-lockdown/quickstart.md` release check on Windows, Ubuntu and macOS; attach captures summary to the PR
- [ ] T061 [P] `pnpm typecheck`, `pnpm test`, `pnpm e2e` (upstream) and `pnpm e2e:clinical` all green; no new runtime dependency added (Constitution VII)

---

## Dependencies & Execution Order

- **Phase 1 → Phase 2 → stories.** Phase 2 (allowlist + guard) blocks everything: without it
  a clinical build either blocks downloads or allows everything.
- **US1 (Phase 3)** and **US2 (Phase 4)** can run in parallel after Phase 2 (different files,
  except `index.ts` edits: serialize T024–T037 and T045 on that file).
- **US3 (Phase 5)** independent after Phase 2; touches `index.ts`/`Settings.tsx`, so serialize
  with US1 edits to those files.
- **US4 (Phase 6)** after US1 (needs calendar/companion removal not to break onboarding).
- **Polish** after all stories; T054–T056 can start once T019 exists. T014 (permit spike) must pass before T044; T040 (`net.fetch` redirect check) must finish before T044.

Within stories: tests (T018–T022, T039–T043, T048, T052) first and failing → implementation.

## Parallel Examples

```text
# Phase 2
T010 check-download-hosts.mjs   |  T011 downloadHosts.test.ts   |  T017 check-clinical-bundle.mjs

# US1 tests
T018 playwright project  |  T019 offlineFlow.spec  |  T020 noOutwardFeatures.spec  |  T021 links.test  |  T022 serverBind.test  |  T023 logPrivacy.test

# US2 tests
T039 allowlistedFetch.test  |  T041 setupDownload.spec  |  T042 setupBlocked.spec  |  T043 downloader.test
```

## Implementation Strategy

1. **MVP**: Phase 1 + Phase 2 + US1 + US2 (both P1). Together they give a clinical build
   that sets itself up like upstream and otherwise makes no connection; usable for a supervised
   pilot with network capture.
2. **Increment 2**: US3 (no updates, version visible) and US4 (telehealth regression).
3. **Release gate**: Polish phase, especially T054–T056 automated egress checks (incl. 48 h soak) and T060
   manual per-OS check, before any real-patient use.
