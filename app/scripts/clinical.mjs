// Runs a package script for the clinical edition (specs/001-offline-lockdown): VERBATIM_EDITION=clinical on every OS,
// without cross-env. `node scripts/clinical.mjs build` → the clinical bundle in out/.
import { spawnSync } from 'node:child_process'

const [script, ...rest] = process.argv.slice(2)
if (!script) { console.error('usage: node scripts/clinical.mjs <package script> [args…]'); process.exit(2) }
const r = spawnSync('pnpm', ['run', script, ...rest], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, VERBATIM_EDITION: 'clinical' } })
process.exit(r.status ?? 1)
