# Contract: Clinical Edition Build and Egress Guarantees

**Consumers**: CI, release engineers, hospital IT and privacy reviewers.

## Build

| Command (from `app/`) | Result |
|-----------------------|--------|
| `pnpm build` | Upstream edition (unchanged behaviour) |
| `VERBATIM_EDITION=clinical pnpm build` | Clinical bundle in `out/` |
| `pnpm dist:clinical` *(new script)* | Installers via `electron-builder --config electron-builder.clinical.yml` |
| `pnpm check:clinical-bundle` *(new script)* | Fails if forbidden markers appear in clinical output |

Clinical packaging: `publish: null`; no `verbatim-mcp`, `verbatim-mcp-relay`; no
`electron-updater` or `bonjour-service` in the packaged `node_modules`; distinct `appId`,
`productName` and data folder.

## Forbidden markers in clinical output

`granola.ai`, `latest.yml`, `latest-mac.yml`, `electron-updater`,
`bonjour`, `verbatim-mcp`, `calendar.google.com`, `outlook.office.com`, `verbatim.so`,
`github.com/FrigadeHQ`, `AssetInventory` (in shipped helper binaries).

`huggingface.co` / `hf.co` may appear only in the bundled catalog and
`shared/downloadHosts.ts` output; anywhere else fails the scan.

Allow-list for legitimate occurrences (licence texts, attribution strings) is kept in the
check script and reviewed in code review.

## Runtime egress guarantees (clinical edition)

| Allowed | Refused |
|---------|---------|
| `file:` and app custom schemes | Any `http:`/`https:`/`ws:` to other non-loopback hosts |
| `http://127.0.0.1:<port>` to own helper servers | DNS lookups for names outside the allowlist |
| Local sockets/pipes between app and its helpers | Listening on non-loopback interfaces |
| `https:` `GET` to download-allowlist hosts via `allowlistedFetch` (see `model-downloads.md`) | Allowlisted hosts from any other code path |

Refused attempts: cancelled, counted in `egress.blocked()`, logged as
`egress blocked host=<hostname>` (no path, query or body).

## Test hooks

- `egress.blocked()`, `egress.lastHosts()` and `egress.allowedHosts()` exposed only to the test harness (fake mode
  IPC), absent from production renderer API.
- Linux CI job `egress-os`: (a) consultation flow with models pre-seeded under
  `unshare -rn` + `strace`, fails on non-loopback `connect`/`listen`; (b) real setup
  download of the smallest catalog models with DNS capture, fails on any name outside the
  allowlist.
