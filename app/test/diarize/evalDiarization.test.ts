// pnpm eval:diar (feature 007 T057, Constitution VI): the real yogurt-diarize on every case in eval/diarization,
// scored against its reference timeline (src/main/diarize/score.ts). Skipped unless YOGURT_EVAL_DIAR=1
// (scripts/eval-diarization.mjs). Results: eval/results/<date>/diarization.json.
//   YOGURT_DIAR_MODELS      folder with <id>.onnx for the catalog's models (default native/.diarize-build/models,
//                           which `node scripts/diarize-smoke.mjs` fills)
//   YOGURT_DIAR_EMBEDDING   another embedding model to compare (an .onnx path); its id is the file name
//   YOGURT_DIAR_CASES       another cases folder (trying the runner out; results still go to eval/results)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus, totalmem } from 'node:os'
import { basename, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { averageVectors, match } from '../../src/main/diarize/enrol'
import { runDiarize, runEmbed, type Thresholds } from '../../src/main/diarize/helper'
import { scoreCase, type CaseScore, type Reference } from '../../src/main/diarize/score'

const on = process.env.YOGURT_EVAL_DIAR === '1'
const app = join(__dirname, '../..')
const casesDir = process.env.YOGURT_DIAR_CASES ?? join(app, 'eval', 'diarization')
type Case = Reference & { title: string; enrolled?: string }

/** 16-bit PCM mono 16 kHz wav → float32 chunks, as yogurt-audio decode hands them over */
async function* pcmOf(file: string): AsyncGenerator<Float32Array> {
  const b = readFileSync(file)
  const data = b.indexOf('data', 12)
  const n = b.readUInt32LE(data + 4) / 2
  for (let i = 0; i < n; i += 16_000) {
    const out = new Float32Array(Math.min(16_000, n - i))
    for (let j = 0; j < out.length; j++) out[j] = b.readInt16LE(data + 8 + (i + j) * 2) / 32768
    yield out
  }
}

/** the helper's peak resident memory, read while it runs (Linux; elsewhere not measured) */
function peakWatcher() {
  let peakKb = 0, timer: ReturnType<typeof setInterval> | undefined
  const read = (pid: number) => { try { const m = /VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8')); if (m) peakKb = Math.max(peakKb, Number(m[1])) } catch { /* ended */ } }
  return {
    setPriority: (pid: number) => { if (process.platform === 'linux') { read(pid); timer = setInterval(() => read(pid), 100) } },
    stop: () => { clearInterval(timer); return process.platform === 'linux' ? Math.round(peakKb / 1024) : null },
  }
}

describe.skipIf(!on)('voice grouping with the real helper (eval:diar)', () => {
  it('scores every case', { timeout: 6 * 60 * 60_000 }, async () => {
    const catalog = JSON.parse(readFileSync(join(app, '..', 'catalog', 'catalog.json'), 'utf8'))
    const d = catalog.diarization
    const thresholds: Thresholds = d.thresholds
    const models = process.env.YOGURT_DIAR_MODELS ?? join(app, 'native', '.diarize-build', 'models')
    const segmentation = join(models, `${d.segmentation.id}.onnx`)
    const embedding = process.env.YOGURT_DIAR_EMBEDDING ?? join(models, `${d.embedding.id}.onnx`)
    const embeddingId = process.env.YOGURT_DIAR_EMBEDDING ? basename(embedding, '.onnx') : d.embedding.id
    for (const f of [segmentation, embedding]) expect(existsSync(f), `${f} (run node scripts/diarize-smoke.mjs)`).toBe(true)
    const bin = join(app, 'resources', 'bin', process.platform === 'win32' ? 'yogurt-diarize.exe' : 'yogurt-diarize')
    expect(existsSync(bin), 'yogurt-diarize is not built (pnpm native)').toBe(true)

    const names = existsSync(casesDir) ? readdirSync(casesDir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).filter((n) => existsSync(join(casesDir, `${n}.wav`))).sort() : []
    // no result without cases: an empty one would read as a pass
    expect(names.length, `no cases in ${casesDir} yet (each needs <case>.wav and <case>.json; see eval/diarization/README.md)`).toBeGreaterThan(0)
    const rows: Array<{ case: string; title: string; audioSec: number; seconds: number; secondsPer30Min: number; peakMb: number | null; voices: number; enrolment?: 'matched' | 'missed' | 'false-match' | 'no-match' | 'wrong-voice' } & CaseScore> = []
    for (const name of names) {
      const c = JSON.parse(readFileSync(join(casesDir, `${name}.json`), 'utf8')) as Case
      const peak = peakWatcher()
      const t0 = performance.now()
      const result = await runDiarize({ bin, pcm: pcmOf(join(casesDir, `${name}.wav`)), models: { segmentation, embedding }, thresholds, centroids: !!c.enrolled, setPriority: peak.setPriority })
      const seconds = (performance.now() - t0) / 1000
      const peakMb = peak.stop()
      const score = scoreCase(c, result.regions, thresholds)
      let enrolment: (typeof rows)[number]['enrolment']
      if (c.enrolled) {
        const vectors: number[][] = []
        for (const i of [1, 2, 3]) vectors.push((await runEmbed({ bin, pcm: pcmOf(join(casesDir, `${name}.enrol-${i}.wav`)), embedding })).vector)
        const voice = match(result.centroids, averageVectors(vectors), thresholds)
        const present = c.timeline.some((x) => x.speaker === c.enrolled)
        enrolment = voice === null ? (present ? 'missed' : 'no-match') : !present ? 'false-match' : score.mapping[voice] === c.enrolled ? 'matched' : 'wrong-voice'
      }
      const audioSec = result.audioMs / 1000
      rows.push({ case: name, title: c.title, audioSec, seconds, secondsPer30Min: audioSec ? seconds / audioSec * 1800 : 0, peakMb, voices: result.voices, ...(enrolment ? { enrolment } : {}), ...score })
      console.info('EVAL diar', name, `DER ${(score.der * 100).toFixed(1)}%`, `right ${(score.correctShare * 100).toFixed(1)}%`, `unassigned ${(score.unassignedShare * 100).toFixed(1)}%`, `leaks ${score.clinicianLeaks}`, `${seconds.toFixed(1)} s`, enrolment ?? '')
    }
    const speech = rows.reduce((n, r) => n + r.speechMs, 0)
    const summary = {
      cases: rows.length,
      embeddingModel: embeddingId,
      machine: { cpus: cpus().length, cpu: cpus()[0]?.model, ramGb: Math.round(totalmem() / 1e9), platform: process.platform, arch: process.arch },
      thresholds,
      der: speech ? rows.reduce((n, r) => n + r.der * r.speechMs, 0) / speech : null,
      correctShare: speech ? rows.reduce((n, r) => n + r.correctShare * r.speechMs, 0) / speech : null, // SC-001 ≥ 0.90
      unassignedShare: rows.length ? Math.max(...rows.map((r) => r.unassignedShare)) : null, // SC-002 (two-person cases) ≤ 0.10
      clinicianLeaks: rows.reduce((n, r) => n + r.clinicianLeaks, 0), // SC-003 = 0
      maxSecondsPer30Min: rows.length ? Math.max(...rows.map((r) => r.secondsPer30Min)) : null, // SC-004
      peakMb: rows.some((r) => r.peakMb !== null) ? Math.max(...rows.map((r) => r.peakMb ?? 0)) : null, // plan: ≤ 1024
      enrolment: Object.fromEntries(['matched', 'missed', 'false-match', 'no-match', 'wrong-voice'].map((k) => [k, rows.filter((r) => r.enrolment === k).length])), // SC-008
    }
    const out = join(app, 'eval', 'results', new Date().toISOString().slice(0, 10))
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, embeddingId === d.embedding.id ? 'diarization.json' : `diarization-${embeddingId}.json`), JSON.stringify({ summary, cases: rows }, null, 2) + '\n')
    console.info('EVAL diar summary', JSON.stringify(summary))
  })
})
