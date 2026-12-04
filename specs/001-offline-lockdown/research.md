# Research: Hospital Lockdown (Model Downloads Only)

**Feature**: `001-offline-lockdown` | **Date**: 2026-12-01 (revised after clarify session and
constitution v2.0.0: model downloads kept as in upstream)

## 1. Inventory of outward-facing code in upstream (0.3.98)

Found by searching `app/src`, `app/native` and build config for fetch/net/listen/openExternal,
hosts and helper programs.

| # | Surface | Where | Network behaviour | Clinical action |
|---|---------|-------|-------------------|-----------------|
| 1 | Model downloads (ASR, Parakeet, LLMs, embedding) | `main/setup.ts` (`fetch` → `ensureFile`), `main/downloader.ts`, `main/proxyFetch.ts`, `catalog/catalog.json` | HTTPS to huggingface.co (+ CDN redirects) at setup, background upgrades and retries | **Keep**, behind the download allowlist (§3) |
| 2 | App updates | `main/updates.ts` (`electron-updater`, daily `latest*.yml` from GitHub), `electron-builder.yml publish: github` | HTTPS to github.com daily | Not wired; dependency excluded; `publish: null` |
| 3 | Calendar link (ICS feed) | `main/calendarLink/*`, `CalendarLinkForm.tsx` | HTTPS to Google/Outlook/any ICS host | Removed (capability off) |
| 4 | System calendar reading | `main/calendar.ts` via helpers | Local, but brings attendee names/emails into records | Removed (not needed; less PII) |
| 5 | Granola import | `main/granola*.ts`, `mcp/importMeeting.ts` | OAuth + HTTPS to granola.ai | Removed |
| 6 | MCP server for AI apps | `main/mcp/*`, `native/verbatim-mcp`, `native/verbatim-mcp-relay` | Local socket/pipe, but hands clinical data to other apps that may upload it | Removed, helper binaries not shipped |
| 7 | iPhone companion | `main/companion/*` (`net.createServer`, `bonjour-service` mDNS) | Listens on LAN, advertises via mDNS | Removed, `bonjour-service` excluded |
| 8 | Apple SpeechAnalyzer assets | `native/verbatim-audio/main.swift:1284` (`AssetInventory…downloadAndInstall`) | Downloads Apple speech assets | Off in clinical; Mac uses Parakeet/Whisper live path like Win/Linux |
| 9 | External links | `shell.openExternal` (9 call sites), `shared/project.ts` (verbatim.so, GitHub), calendar help URLs | Opens browser | Single `openLink()` gate (`main/links.ts`): only OS settings pages open in clinical. Suppressed (T025): corner menu News, GitHub, Discord, Feedback (rows removed); About upstream (section hidden); calendar provider help pages and event join links (calendar absent); Granola sign-in (absent); links inside notes (clicks do nothing). None is needed for clinical use: permission help opens the system's own settings page, so no in-app help text was added |
| 10 | Share / "recording credit" links | `main/share.ts` | Adds verbatim.so link to copied text | Credit off in clinical |
| 11 | Local ASR servers | `main/asr/server.ts` | `whisper-server`/`parakeet-server` on `127.0.0.1` random port | Keep; assert loopback in tests |
| 12 | Notes model | `engine/llm.ts` (`node-llama-cpp getLlama`) | In-process, no downloads (models passed as paths) | Keep; guard prevents any fallback download |
| 13 | Chromium spellchecker | `Editor.tsx` `spellcheck: 'true'` | On Linux, Chromium downloads Hunspell dictionaries from Google CDN | Set dictionary download URL to unreachable local value; guard blocks |
| 14 | Proxy handling | `main/proxyFetch.ts`, `index.ts:120` command-line switches | Only for downloads | **Keep** (hospital proxies); `trustSystemCertificates()` kept for TLS-inspecting proxies |

Renderer already ships a strict CSP (`connect-src 'self'`), so renderer-originated egress is
limited to app resources; the main process and helpers are the real risk.

## 2. How to make features "absent, not just disabled"

- **As implemented**: rather than guarded call sites in `index.ts`, the clinical build swaps each
  outward-facing module for a stub with the same exports at build time (`electron.vite.config.ts`,
  `clinicalStubs`; stubs in `src/main/clinical/stubs` and `src/renderer/src/clinical/stubs`). Upstream files
  keep their imports; `index.ts` changes shrink to the guard, link gate and download wrapper. Stub types
  are `typeof import(<real module>)`, so `pnpm typecheck` flags drift when upstream changes an export.

- **Decision**: A build-time edition flag. `VERBATIM_EDITION=clinical` at build sets a
  compile-time constant (`__CLINICAL__`) through electron-vite `define` in main, preload and
  renderer. Outward-facing modules are reached only through guarded dynamic imports or a
  feature registry, so Rollup drops them from the clinical bundle. A separate
  `electron-builder.clinical.yml` (extends the base) drops `verbatim-mcp`/`verbatim-mcp-relay`,
  sets `publish: null`, changes app id, product name and data folder.
- **Rationale**: Satisfies FR-002 (code absent from the shipped bundle) while keeping upstream
  files mostly untouched (Constitution VII), so upstream merges stay cheap. Absence is
  verifiable by scanning the built bundle for forbidden strings and module names.
- **Alternatives considered**: (a) Delete code from the fork — simplest absence guarantee but
  every upstream merge conflicts in `index.ts` (1,494 lines) and Settings UI. (b) Runtime
  setting/env toggle — code still shipped; fails FR-002 and is reversible by a user.

## 3. Model downloads kept, behind an allowlist

- **Decision**: Keep upstream setup unchanged: `SetupController` picks models for the
  hardware, `ensureFile` downloads (resumable `.part`, stall retry), checks SHA-256 against
  the bundled catalog and writes `.ok` markers in `<userData>/models`; background upgrades,
  the speed check and retries stay as they are. In the clinical edition the `fetchFn`
  passed to `downloadDeps()` is wrapped by a new `allowlistedFetch`:
  - the URL must equal a URL in the bundled catalog (exact match, `https:` only);
  - redirects are followed manually (`redirect: 'manual'`, max 5 hops); every hop must be
    `https:` and its host must be in the download allowlist, otherwise the download fails
    with `DownloadHostRefused` (logged as host only);
  - the request is a bodyless `GET` whose only app-set header is `Range`; no cookies, no
    auth, `cache: 'no-store'`; a generic User-Agent on the Electron `net.fetch` path (no
    product name, edition or machine details).
- **Download allowlist**: generated at build time from the hosts of every catalog URL
  (today only `huggingface.co`) plus a reviewed, pinned list of redirect hosts
  (Hugging Face CDN/Xet storage hosts, exact names only, no wildcards; candidates such as
  `cdn-lfs.hf.co`, `cas-bridge.xethub.hf.co`). The exact redirect list is confirmed in implementation by
  tracing one download of every catalog URL and is stored in
  `app/src/shared/downloadHosts.ts`; CI fails if a catalog URL's host is not allowed.
- **Rationale**: Meets the clarified spec (FR-004: exactly like upstream) and constitution
  v2.0.0 (downloads only from catalog hosts, pinned SHA-256). The allowlist turns "only
  model downloads" into something the egress guard can enforce and tests can assert.
  Requests are fixed catalog GETs, so no clinical data can ride on them (FR-001).
- **Accepted exposure**: Hugging Face (and its CDN) sees the computer's public IP, the time
  and which catalog models were fetched. No consultation, patient or user data. Recorded
  for the privacy approval.
- **Alternatives considered**: (a) IT-deployed read-only model pack — previous plan;
  rejected in clarify (clinician setup must be as simple as upstream). (b) First-launch only,
  no background upgrades — rejected in clarify ("exactly like upstream"). (c) Project-run
  mirror instead of Hugging Face — fewer third parties but needs hosting; revisit if the
  privacy review objects to Hugging Face.

## 4. Runtime egress guard (defence in depth)

- **Decision**: In the clinical edition, install at the very start of the main process:
  - `session.defaultSession.webRequest.onBeforeRequest` allowing app protocols
    (`file:`, internal custom schemes such as `verbatim-audio:`, devtools in dev),
    `http://127.0.0.1:*`, and `https:` to download-allowlist hosts **only for requests made
    by `allowlistedFetch`** (tagged by an internal header or session partition that the
    guard strips); everything else is cancelled and counted.
  - Node-level guard wrapping `net.Socket.prototype.connect`, `dns.lookup`, `http(s).request`,
    `globalThis.fetch` and Electron `net.request`: allow loopback and local sockets/pipes;
    allow download-allowlist hosts **only inside `withDownloadPermit()`** (the context
    `allowlistedFetch` runs in); refuse everything else; count and log host only. If the
    permit spike (tasks T014) shows `AsyncLocalStorage` does not reach undici's pooled
    connects, the permit becomes a dedicated `undici.Agent` used only by
    `allowlistedFetch`, and the guard allows allowlisted hosts only from its sockets.
  - **Spike result (T014, implemented)**: the permit is checked at the request layer (fetch,
    http(s).request, the session) when the call is made, which `AsyncLocalStorage` handles reliably;
    a later request outside the permit is refused before it can reuse a pooled keep-alive socket. The
    socket/DNS layer allows allowlisted hosts without the permit (library internals and pooled sockets
    lose the caller's context). No dedicated agent needed. Tests: `test/egress/permitPropagation.test.ts`.
  - **Electron path**: `net.fetch` with `redirect: 'manual'` returns an opaque redirect (browser rule), which
    hides the Location. Proxied downloads therefore use `net.request` with `redirect: 'manual'`
    (`main/egress/netRequestFetch.ts`), which reports each hop; it adds the permit header the session guard
    checks and strips, and a generic User-Agent (T040).
  - Chromium switches to minimise background networking (component updates off, spellcheck
    dictionary download URL set to an unreachable local URL).
  - Counters `egress.blocked()` and `egress.allowedHosts()` exposed only to tests.
- **Rationale**: Even after removing features, a missed code path or dependency default must
  fail closed; the allowlist is the only door, and it opens only to model hosts.
- **Alternatives considered**: Rely on OS firewall only — not portable, needs admin, hides
  bugs. Loopback-only guard (previous plan) — would block the downloads the spec now needs.

## 5. Verifying egress (FR-012, SC-001/002)

- **Decision**: Four layers:
  1. **Bundle scan** (all OS, CI): build clinical edition and fail if `out/` or packaged
     resources contain forbidden markers (`granola.ai`, `latest.yml`, `bonjour`,
     `electron-updater`, `verbatim-mcp`, `calendar.google.com`, `verbatim.so`, …). Hugging Face
     hosts are allowed only in the catalog and `downloadHosts.ts`.
  2. **Unit** (all OS): `allowlistedFetch` refuses non-catalog URLs, non-https hops,
     off-list redirect hosts; requests carry no body and only the `Range` header.
  3. **In-app e2e** (all OS, CI, Playwright fake mode): full record → transcribe → draft →
     copy flow with models present; assert `egress.blocked() === 0` and
     `egress.allowedHosts()` empty (a consultation itself makes no connection). A setup
     e2e runs the real `allowlistedFetch` over a fake inner fetch serving a test catalog
     (upstream `fakeDownloadDeps` bypasses fetch, so it cannot test the wrapper), including
     one redirect to an off-list host that must be refused.
  4. **OS-level** (Linux CI): (a) consultation flow with models pre-seeded inside
     `unshare -rn` under `strace -f -e trace=connect,bind,listen`; fail on any non-loopback
     `connect` or listen. (b) One real setup download of the smallest catalog models with
     network, capturing DNS queries (`strace` on `sendto` to the resolver, or a local
     `dnsmasq` log); fail on any name outside the allowlist. (c) Weekly 48 h soak
     (SC-002) with the same capture. Windows/macOS OS-level checks
     stay a per-release manual step in `quickstart.md`.
- **Finding (first CI run, 2026-12-01)**: under strace, Chromium's network service connects a UDP socket to
  `2001:4860:4860::8888:443` (its IPv6 reachability probe) and never sends on it: a route lookup, no packet.
  `--host-resolver-rules` does not stop it, and would break downloads behind a named proxy, so it is not used.
  `scripts/egress-trace-check.mjs` therefore fails on any TCP connect or any data sent off loopback, and only
  reports a UDP connect that sends nothing. Planted TCP and UDP attempts both fail the check.
- **Rationale**: Consultation traffic must be exactly zero; setup traffic must be only
  allowlisted names. Separating the two keeps both assertions strict.
- **Gap (justified)**: OS-level automation on Windows/macOS hosted runners is not
  available without admin capture tools; manual release checklist covers it.

## 5b. Backups and export (changed by feature 002)

Backups and Markdown auto-export are switched off in the clinical edition by feature 002 (patient data
protection): copies outside the app would escape retention and consent withdrawal.

## 6. Coexistence with upstream installs

- **Decision**: Clinical edition uses its own app id, product name and data folder
  (working name `PsychScribe`; `TODO(PRODUCT_NAME)` in the constitution). It never reads the
  upstream `upstream` folder.
- **Rationale**: Edge case in spec: avoid inheriting calendar links, AI-app access or
  imported meetings from a personal upstream install.

## 7. Apple SpeechAnalyzer on macOS

- **Decision**: Disabled in the clinical edition (no `AssetInventory` call). Macs use the
  same Parakeet/Whisper live path as Windows and Linux.
- **Rationale**: Asset download goes to Apple's servers, which are not catalog hosts
  (constitution v2.0.0 allows catalog model downloads only). **Follow-up**: if a managed Mac
  fleet pre-installs the assets via MDM, a later amendment could allow use when assets are
  already present and no download is requested.

## 8. Version and build identifier (FR-003)

- **Decision**: Inject `__BUILD_ID__` (git short SHA + edition) at build; Settings → About
  shows app version, build id and the installed models (catalog id + version).

## 9. Testing stack

- Unit: Vitest (`app/test`), existing.
- E2E: Playwright (`app/e2e`, 103 specs) in fake mode, existing; add clinical-edition project.
- No new runtime dependencies on the clinician's computer.

## 10. Firewalled hospitals

- **Decision**: Downloads use the system proxy and system certificates as upstream. If the
  allowlisted hosts are blocked, setup shows upstream's "can't download" state and retries;
  past consultations stay readable (FR-006). `quickstart.md` lists the hosts for IT
  (FR-014).
- **Alternatives considered**: Bundled offline fallback (model pack) — dropped with the
  clarify decision; can return as a separate feature if a site cannot open the hosts.

