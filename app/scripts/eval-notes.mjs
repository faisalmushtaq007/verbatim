// Psychiatric note evaluation (specs/003-psychiatric-notes research §8, Constitution VI).
//   node scripts/eval-notes.mjs --replay   recorded drafts through the checker (no model; CI)
//   node scripts/eval-notes.mjs --model    drafts every consultation with the real notes model (local; see T037)
import { spawnSync } from 'node:child_process'

const mode = process.argv[2]
if (mode === '--replay') {
  const r = spawnSync('pnpm', ['exec', 'vitest', 'run', 'test/notes/evalReplay.test.ts'], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, YOGURT_EDITION: 'clinical' } })
  process.exit(r.status ?? 1)
} else if (mode === '--model') {
  const r = spawnSync('pnpm', ['exec', 'electron', 'scripts/eval-notes-model.cjs'], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, YOGURT_EDITION: 'clinical' } })
  process.exit(r.status ?? 1)
} else {
  console.error('usage: node scripts/eval-notes.mjs --replay | --model'); process.exit(2)
}
