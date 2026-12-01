# Contract: Clinical Edition Build and Egress Guarantees

**Consumers**: CI, release engineers, hospital IT and privacy reviewers.

## Build

| Command (from `app/`) | Result |
|-----------------------|--------|
| `pnpm build` | Upstream edition (unchanged behaviour) |
| `YOGURT_EDITION=clinical pnpm build` | Clinical bundle in `out/` |
| `pnpm dist:clinical` *(new script)* | Installers via `electron-builder --config electron-builder.clinical.yml` |
| `pnpm check:clinical-bundle` *(new script)* | Fails if forbidden markers appear in clinical output |

Clinical packaging: `publish: null`; no `yogurt-mcp`, `yogurt-mcp-relay`; no
`electron-updater` or `bonjour-service` in the packaged `node_modules`; distinct `appId`,
`productName` and data folder.

## Forbidden markers in clinical output

`huggingface.co`, `granola.ai`, `latest.yml`, `latest-mac.yml`, `electron-updater`,
`bonjour`, `yogurt-mcp`, `calendar.google.com`, `outlook.office.com`, `yogurt.so`,
`github.com/FrigadeHQ`, `AssetInventory` (in shipped helper binaries).

Allow-list for legitimate occurrences (licence texts, attribution strings) is kept in the
check script and reviewed in code review.

## Runtime egress guarantees (clinical edition)

| Allowed | Refused |
|---------|---------|
| `file:` and app custom schemes | Any `http:`/`https:`/`ws:` to non-loopback hosts |
| `http://127.0.0.1:<port>` to own helper servers | DNS lookups for non-localhost names |
| Local sockets/pipes between app and its helpers | Listening on non-loopback interfaces |

Refused attempts: cancelled, counted in `egress.blocked()`, logged as
`egress blocked host=<hostname>` (no path, query or body).

## Test hooks

- `egress.blocked()` and `egress.lastHosts()` exposed only to the test harness (fake mode
  IPC), absent from production renderer API.
- Linux CI job `egress-os`: runs the e2e consultation flow under `unshare -rn` + `strace`
  and fails on non-loopback `connect`/`listen`.
