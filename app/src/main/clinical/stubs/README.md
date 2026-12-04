# Clinical edition stubs

`electron.vite.config.ts` swaps each upstream module below for the stub of the same exports when
`VERBATIM_EDITION=clinical` (specs/001-offline-lockdown, FR-002: absent, not just disabled). Upstream code stays
untouched. Each stub keeps its module's export types (`typeof import(...)`), so `pnpm typecheck` catches drift.

| Upstream module | Stub | Why it is outward-facing |
|---|---|---|
| `updates.ts` | `updates.ts` | electron-updater, daily GitHub check |
| `granola.ts`, `granolaIpc.ts` | `granola.ts`, `granolaIpc.ts` | Granola sign-in and API |
| `mcp/index.ts` | `mcp.ts` | hands clinical data to other AI apps |
| `companion/index.ts`, `ipc.ts`, `gate.ts` | `companion*.ts` | iPhone pairing over the LAN, Bonjour |
| `calendarLink/index.ts`, `get.ts` | `calendarLink*.ts` | fetches calendar feeds |

IPC handlers the renderer may still call answer with "off" values, so a missed renderer path never throws.
