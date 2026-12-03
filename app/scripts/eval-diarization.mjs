// Voice grouping evaluation (feature 007 T057, Constitution VI): the real yogurt-diarize on eval/diarization, scored
// against each case's reference timeline. Results in eval/results/<date>/diarization.json.
//   node scripts/eval-diarization.mjs                          the catalog's models
//   node scripts/eval-diarization.mjs --embedding <model.onnx> another embedding model, to compare (research R2)
// Needs the helper (pnpm native) and the catalog's voice models (node scripts/diarize-smoke.mjs downloads them).
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const i = process.argv.indexOf('--embedding')
const embedding = i > 0 ? process.argv[i + 1] : undefined
if (i > 0 && !embedding) { console.error('usage: node scripts/eval-diarization.mjs [--embedding <model.onnx>]'); process.exit(2) }
const env = { ...process.env, YOGURT_EDITION: 'clinical', YOGURT_EVAL_DIAR: '1', ...(embedding ? { YOGURT_DIAR_EMBEDDING: resolve(embedding) } : {}) }
process.exit(spawnSync('pnpm', ['exec', 'vitest', 'run', 'test/diarize/evalDiarization.test.ts'], { stdio: 'inherit', shell: process.platform === 'win32', env }).status ?? 1)
