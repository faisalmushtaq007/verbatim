# Research: Offline Hospital Lockdown

**Feature**: `001-offline-lockdown` | **Date**: 2026-12-01

## 1. Inventory of outward-facing code in upstream Yogurt (0.3.98)

Found by searching `app/src`, `app/native` and build config for fetch/net/listen/openExternal,
hosts and helper programs.

| # | Surface | Where | Network behaviour | Clinical action |
|---|---------|-------|-------------------|-----------------|
| 1 | Model downloads (ASR, Parakeet, LLMs, embedding) | `main/setup.ts` (`fetch` → `ensureFile`), `main/downloader.ts`, `main/proxyFetch.ts`, `catalog/catalog.json` | HTTPS to huggingface.co at setup and background "upgrade" | Replace with model-pack resolver (§3) |
| 2 | App updates | `main/updates.ts` (`electron-updater`, daily `latest*.yml` from GitHub), `electron-builder.yml publish: github` | HTTPS to github.com daily | Not wired; dependency excluded; `publish: null` |
| 3 | Calendar link (ICS feed) | `main/calendarLink/*`, `CalendarLinkForm.tsx` | HTTPS to Google/Outlook/any ICS host | Removed (capability off) |
| 4 | System calendar reading | `main/calendar.ts` via helpers | Local, but brings attendee names/emails into records | Removed (not needed; less PII) |
| 5 | Granola import | `main/granola*.ts`, `mcp/importMeeting.ts` | OAuth + HTTPS to granola.ai | Removed |
| 6 | MCP server for AI apps | `main/mcp/*`, `native/yogurt-mcp`, `native/yogurt-mcp-relay` | Local socket/pipe, but hands clinical data to other apps that may upload it | Removed, helper binaries not shipped |
| 7 | iPhone companion | `main/companion/*` (`net.createServer`, `bonjour-service` mDNS) | Listens on LAN, advertises via mDNS | Removed, `bonjour-service` excluded |
| 8 | Apple SpeechAnalyzer assets | `native/yogurt-audio/main.swift:1284` (`AssetInventory…downloadAndInstall`) | Downloads Apple speech assets | Off in clinical; Mac uses Parakeet/Whisper live path like Win/Linux |
| 9 | External links | `shell.openExternal` (9 call sites), `shared/project.ts` (yogurt.so, GitHub), calendar help URLs | Opens browser | Single `openLink()` gate; no-op + in-app help in clinical |
| 10 | Share / "recording credit" links | `main/share.ts` | Adds yogurt.so link to copied text | Credit off in clinical |
| 11 | Local ASR servers | `main/asr/server.ts` | `whisper-server`/`parakeet-server` on `127.0.0.1` random port | Keep; assert loopback in tests |
| 12 | Notes model | `engine/llm.ts` (`node-llama-cpp getLlama`) | In-process, no downloads (models passed as paths) | Keep; guard prevents any fallback download |
| 13 | Chromium spellchecker | `Editor.tsx` `spellcheck: 'true'` | On Linux, Chromium downloads Hunspell dictionaries from Google CDN | Set dictionary download URL to unreachable local value; guard blocks |
| 14 | Proxy handling | `main/proxyFetch.ts`, `index.ts:120` command-line switches | Only for downloads | Not used in clinical |

Renderer already ships a strict CSP (`connect-src 'self'`), so renderer-originated egress is
limited to app resources; the main process and helpers are the real risk.

## 2. How to make features "absent, not just disabled"

- **Decision**: A build-time edition flag. `YOGURT_EDITION=clinical` at build sets a
  compile-time constant (`__CLINICAL__`) through electron-vite `define` in main, preload and
  renderer. Outward-facing modules are reached only through guarded dynamic imports or a
  feature registry, so Rollup drops them from the clinical bundle. A separate
  `electron-builder.clinical.yml` (extends the base) drops `yogurt-mcp`/`yogurt-mcp-relay`,
  sets `publish: null`, changes app id, product name and data folder.
- **Rationale**: Satisfies FR-002 (code absent from the shipped bundle) while keeping upstream
  files mostly untouched (Constitution VII), so upstream merges stay cheap. Absence is
  verifiable by scanning the built bundle for forbidden strings and module names.
- **Alternatives considered**: (a) Delete code from the fork — simplest absence guarantee but
  every upstream merge conflicts in `index.ts` (1,494 lines) and Settings UI. (b) Runtime
  setting/env toggle — code still shipped; fails FR-002 and is reversible by a user.

## 3. Model pack instead of downloads

- **Decision**: Hospital IT deploys a read-only, machine-wide model folder:
  - Windows `%ProgramData%\PsychScribe\models`
  - macOS `/Library/Application Support/PsychScribe/models`
  - Ubuntu `/opt/psychscribe/models`

  containing a `pack.json` manifest (see `contracts/model-pack.md`) and the model files.
  The app accepts a model only if its SHA-256 equals the value in the **app's bundled
  catalog** (`catalog/catalog.json` already carries `sha256` per model) and in the manifest.
  Verification results are cached in the user's data folder keyed by path, size and mtime,
  so the multi-GB hash runs once per pack change, not every launch.
- **Integration point**: `SetupController.fetch(item)` is the single choke point for every
  model. In the clinical edition it is backed by a `PackResolver` that maps an `Item` to a
  pack file, verifies it, and throws `ModelMissingError`/`ModelRejectedError` instead of
  downloading. `isVerified` markers move out of the (read-only) models folder.
- **Rationale**: Bundled hashes mean a tampered pack cannot introduce an unapproved model;
  model approval is tied to an app release, which matches Principle VI (evaluation-gated
  models). Reusing the existing hardware-fit selection keeps FR-007 for free.
- **Alternatives considered**: (a) Ship models inside the installer — 5–20 GB per platform
  installer, painful IT redeploys for app-only fixes. (b) Signed manifest with a project key
  — allows model changes without an app release but adds key management; revisit if model
  cadence outpaces app releases. (c) User-chosen folder import — violates "clinicians cannot
  add models".

## 4. Runtime egress guard (defence in depth)

- **Decision**: In the clinical edition, install at the very start of the main process:
  - `session.defaultSession.webRequest.onBeforeRequest` allowing only app protocols
    (`file:`, internal custom schemes such as `yogurt-audio:`, devtools in dev) and
    `http://127.0.0.1:*`; everything else is cancelled and counted.
  - Node-level guard wrapping `net.Socket.prototype.connect`, `dns.lookup`, `http(s).request`,
    `globalThis.fetch` and Electron `net.request`: refuse non-loopback, non-local-socket
    targets; count and log host only (never content).
  - Chromium switches to minimise background networking (component updates off, spellcheck
    dictionary download URL set to an unreachable local URL).
  - Exposed to tests through an internal counter (`egress.blocked()`), never to the UI.
- **Rationale**: Even after removing features, a missed code path or dependency default must
  fail closed. Counting blocked attempts gives tests a precise signal.
- **Alternatives considered**: Rely on OS firewall only — not portable, needs admin, and
  hides bugs instead of surfacing them.

## 5. Verifying zero egress (FR-012, SC-001/002)

- **Decision**: Three layers:
  1. **Bundle scan** (all OS, CI): build clinical edition and fail if `out/` or packaged
     resources contain forbidden markers (`huggingface.co`, `granola.ai`, `latest.yml`,
     `bonjour`, `electron-updater`, `yogurt-mcp`, `calendar.google.com`, `yogurt.so`).
  2. **In-app e2e** (all OS, CI, Playwright fake mode and one real-model smoke on Linux):
     full record → transcribe → draft → copy flow; assert `egress.blocked() === 0` and no
     non-local renderer requests.
  3. **OS-level** (Linux CI): run the same flow inside a network namespace without
     connectivity (`unshare -rn`) under `strace -f -e trace=connect,bind,listen`; fail on
     any `connect` to non-loopback `AF_INET/AF_INET6` or any listen on a non-loopback
     address. Windows (`pktmon`) and macOS (`nettop`/Little Snitch) OS-level checks are a
     documented per-release manual step in `quickstart.md`.
- **Rationale**: Layers 1–2 are portable and catch regressions on every PR; layer 3 catches
  native helpers the in-process guard cannot see.
- **Gap (justified)**: OS-level automation on Windows and macOS CI is not available on
  standard hosted runners without admin capture tools; manual release checklist covers it.

## 6. Coexistence with upstream installs

- **Decision**: Clinical edition uses its own app id, product name and data folder
  (working name `PsychScribe`; `TODO(PRODUCT_NAME)` in the constitution). It never reads the
  upstream `Yogurt` folder.
- **Rationale**: Edge case in spec: avoid inheriting calendar links, AI-app access or
  imported meetings from a personal Yogurt install.

## 7. Apple SpeechAnalyzer on macOS

- **Decision**: Disabled in the clinical edition (no `AssetInventory` call). Macs use the
  same Parakeet/Whisper live path as Windows and Linux.
- **Rationale**: Asset download goes to Apple's servers. **Follow-up**: if a managed Mac
  fleet pre-installs the assets via MDM, a later amendment could allow use when assets are
  already present and no download is requested.

## 8. Version and build identifier (FR-003)

- **Decision**: Inject `__BUILD_ID__` (git short SHA + edition) at build; Settings → About
  shows app version, build id and model pack version.

## 9. Testing stack

- Unit: Vitest (`app/test`), existing.
- E2E: Playwright (`app/e2e`, 103 specs) in fake mode, existing; add clinical-edition project.
- No new runtime dependencies on the clinician's computer.
