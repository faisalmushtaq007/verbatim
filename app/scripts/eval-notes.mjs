// Psychiatric note evaluation (specs/003-psychiatric-notes research §8, Constitution VI).
//   node scripts/eval-notes.mjs --replay   recorded drafts (and prose letters) through the checkers (no model; CI)
//   node scripts/eval-notes.mjs --model    drafts every consultation with the real notes model (local); results in
//                                          eval/results/<date>/. VERBATIM_EVAL_MODEL=<gguf> picks the model,
//                                          otherwise the one the app downloaded. --record keeps the drafts for replay.
//                                          Letter cases (eval/letters) are written as prose too: results/<date>/letters/.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const run = (file, env = {}) => spawnSync('pnpm', ['exec', 'vitest', 'run', ...[file].flat()], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, VERBATIM_EDITION: 'clinical', ...env } }).status ?? 1

/** the notes model the app downloaded (Verbatim's first, then an older PsychScribe profile's, then upstream Yogurt's) */
function downloaded() {
  const base = process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support') : process.platform === 'win32' ? process.env.APPDATA ?? '' : join(homedir(), '.config')
  for (const app of ['Verbatim', 'PsychScribe', 'Yogurt']) {
    const dir = join(base, app, 'models', 'llm')
    if (!existsSync(dir)) continue
    const gguf = readdirSync(dir).filter((f) => f.endsWith('.gguf')).sort()
    if (gguf.length) return join(dir, gguf.at(-1))
  }
}

const mode = process.argv[2]
// letters (specs/004): recorded prose letters through checkLetter, next to the notes
if (mode === '--replay') process.exit(run(['test/notes/evalReplay.test.ts', 'test/letters/evalReplay.test.ts']))
else if (mode === '--model') {
  const model = process.env.VERBATIM_EVAL_MODEL || downloaded()
  if (!model) { console.error('No notes model found: open the app once so it downloads one, or set VERBATIM_EVAL_MODEL'); process.exit(2) }
  console.info(`notes model: ${model}`)
  process.exit(run(['test/notes/evalModel.test.ts', 'test/notes/evalVoices.test.ts', 'test/letters/evalModel.test.ts'], { VERBATIM_EVAL_MODEL: model, ...(process.argv.includes('--record') ? { VERBATIM_EVAL_RECORD: '1' } : {}) }))
} else if (mode === '--rescore') {
  // a results folder's saved raw drafts through the current checker, without the model
  const folder = process.argv[3]
  if (!folder || !existsSync(folder)) { console.error('usage: node scripts/eval-notes.mjs --rescore eval/results/<date>'); process.exit(2) }
  process.exit(run(['test/notes/evalModel.test.ts', 'test/letters/evalModel.test.ts'], { VERBATIM_EVAL_RESCORE: join(process.cwd(), folder) }))
} else { console.error('usage: node scripts/eval-notes.mjs --replay | --model [--record] | --rescore <results folder>'); process.exit(2) }
