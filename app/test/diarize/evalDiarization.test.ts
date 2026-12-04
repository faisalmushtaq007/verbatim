// pnpm eval:diar (feature 007 T057, Constitution VI): the real verbatim-diarize on every case in eval/diarization,
// scored against its reference timeline (src/main/diarize/score.ts). Skipped unless VERBATIM_EVAL_DIAR=1
// (scripts/eval-diarization.mjs). Results: eval/results/<date>/diarization.json.
//   VERBATIM_DIAR_MODELS      folder with <id>.onnx for the catalog's models (default native/.diarize-build/models,
//                           which `node scripts/diarize-smoke.mjs` fills)
//   VERBATIM_DIAR_EMBEDDING   another embedding model to compare (an .onnx path); its id is the file name
//   VERBATIM_DIAR_CASES       another cases folder, e.g. eval/.primock57 (node scripts/primock57.mjs)
//   VERBATIM_DIAR_THRESHOLDS  JSON merged over the catalog's thresholds, to try other values ({"cluster":0.7})
//   VERBATIM_DIAR_LIMIT       score only the first N cases (sweeps)
//   VERBATIM_DIAR_JOBS        cases run at once (default 1; each helper uses VERBATIM_DIAR_THREADS threads, default 2)
//   VERBATIM_DIAR_TAG         added to the result file name, so runs side by side do not replace each other
//   VERBATIM_DIAR_DUMP        a folder to save each case's regions in (<case>.regions.json), to study errors afterwards
//   VERBATIM_DIAR_REGIONS     a DUMP folder to score again instead of running the helper (placement settings only:
//                           confident, edgeMs; seconds and memory are then those of no run)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus, totalmem } from 'node:os'
import { basename, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { averageVectors, match } from '../../src/main/diarize/enrol'
import { runDiarize, runEmbed, type Region, type Thresholds } from '../../src/main/diarize/helper'
import { scoreCase, type CaseScore, type Reference } from '../../src/main/diarize/score'

const on = process.env.VERBATIM_EVAL_DIAR === '1'
const app = join(__dirname, '../..')
const casesDir = process.env.VERBATIM_DIAR_CASES ?? join(app, 'eval', 'diarization')
type Case = Reference & { title: string; enrolled?: string }

/** 16-bit PCM mono 16 kHz wav → float32 chunks, as verbatim-audio decode hands them over */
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
    const thresholds: Thresholds = { ...d.thresholds, ...JSON.parse(process.env.VERBATIM_DIAR_THRESHOLDS ?? '{}') }
    const jobs = Math.max(1, Number(process.env.VERBATIM_DIAR_JOBS ?? 1)), threads = Math.max(1, Number(process.env.VERBATIM_DIAR_THREADS ?? 2))
    const tag = process.env.VERBATIM_DIAR_TAG ? `-${process.env.VERBATIM_DIAR_TAG.replace(/[^\w.-]/g, '_')}` : ''
    const models = process.env.VERBATIM_DIAR_MODELS ?? join(app, 'native', '.diarize-build', 'models')
    const segmentation = join(models, `${d.segmentation.id}.onnx`)
    const embedding = process.env.VERBATIM_DIAR_EMBEDDING ?? join(models, `${d.embedding.id}.onnx`)
    const embeddingId = process.env.VERBATIM_DIAR_EMBEDDING ? basename(embedding, '.onnx') : d.embedding.id
    for (const f of [segmentation, embedding]) expect(existsSync(f), `${f} (run node scripts/diarize-smoke.mjs)`).toBe(true)
    const bin = join(app, 'resources', 'bin', process.platform === 'win32' ? 'verbatim-diarize.exe' : 'verbatim-diarize')
    expect(existsSync(bin), 'verbatim-diarize is not built (pnpm native)').toBe(true)

    const names = existsSync(casesDir) ? readdirSync(casesDir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).filter((n) => existsSync(join(casesDir, `${n}.wav`))).sort().slice(0, Number(process.env.VERBATIM_DIAR_LIMIT ?? Infinity)) : []
    // no result without cases: an empty one would read as a pass
    expect(names.length, `no cases in ${casesDir} yet (each needs <case>.wav and <case>.json; see eval/diarization/README.md)`).toBeGreaterThan(0)
    const rows: Array<{ case: string; title: string; audioSec: number; seconds: number; secondsPer30Min: number; peakMb: number | null; voices: number; speakers: number; enrolment?: 'matched' | 'missed' | 'false-match' | 'no-match' | 'wrong-voice' } & CaseScore> = []
    const one = async (name: string) => {
      const c = JSON.parse(readFileSync(join(casesDir, `${name}.json`), 'utf8')) as Case
      const peak = peakWatcher()
      const t0 = performance.now()
      const saved = process.env.VERBATIM_DIAR_REGIONS && join(process.env.VERBATIM_DIAR_REGIONS, `${name}.regions.json`)
      const result = saved ? ((regions: Region[]) => ({ regions, centroids: [], voices: new Set(regions.filter((x) => x.voice > 0).map((x) => x.voice)).size, audioMs: 0, elapsedMs: 0 }))(JSON.parse(readFileSync(saved, 'utf8'))) : await runDiarize({ bin, pcm: pcmOf(join(casesDir, `${name}.wav`)), models: { segmentation, embedding }, thresholds, centroids: !!c.enrolled, threads, setPriority: peak.setPriority })
      const seconds = (performance.now() - t0) / 1000
      const peakMb = peak.stop()
      const score = scoreCase(c, result.regions, thresholds)
      if (process.env.VERBATIM_DIAR_DUMP) { mkdirSync(process.env.VERBATIM_DIAR_DUMP, { recursive: true }); writeFileSync(join(process.env.VERBATIM_DIAR_DUMP, `${name}.regions.json`), JSON.stringify(result.regions)) }
      let enrolment: (typeof rows)[number]['enrolment']
      if (c.enrolled) {
        const vectors: number[][] = []
        for (const i of [1, 2, 3]) vectors.push((await runEmbed({ bin, pcm: pcmOf(join(casesDir, `${name}.enrol-${i}.wav`)), embedding })).vector)
        const voice = match(result.centroids, averageVectors(vectors), thresholds)
        const present = c.timeline.some((x) => x.speaker === c.enrolled)
        enrolment = voice === null ? (present ? 'missed' : 'no-match') : !present ? 'false-match' : score.mapping[voice] === c.enrolled ? 'matched' : 'wrong-voice'
      }
      const audioSec = result.audioMs / 1000
      const speakers = new Set(c.timeline.map((x) => x.speaker)).size
      rows.push({ case: name, title: c.title, audioSec, seconds, secondsPer30Min: audioSec ? seconds / audioSec * 1800 : 0, peakMb, voices: result.voices, speakers, ...(enrolment ? { enrolment } : {}), ...score })
      console.info('EVAL diar', name, `DER ${(score.der * 100).toFixed(1)}%`, `right ${(score.correctShare * 100).toFixed(1)}%`, `unassigned ${(score.unassignedShare * 100).toFixed(1)}%`, `leaks ${score.clinicianLeaks}`, `voices ${result.voices}/${speakers}`, `${seconds.toFixed(1)} s`, enrolment ?? '')
    }
    // a few at a time: each helper is its own process
    const queue = [...names]
    await Promise.all(Array.from({ length: Math.min(jobs, names.length) }, async () => { for (let n = queue.shift(); n; n = queue.shift()) await one(n) }))
    rows.sort((a, b) => a.case.localeCompare(b.case))
    const speech = rows.reduce((n, r) => n + r.speechMs, 0)
    let patientTurns = 0
    for (const name of names) {
      const c = JSON.parse(readFileSync(join(casesDir, `${name}.json`), 'utf8')) as Case
      const clin = new Set(c.speakers.filter((x) => x.role === 'clinician').map((x) => x.id))
      patientTurns += c.timeline.filter((x) => !clin.has(x.speaker)).length
    }
    const summary = {
      cases: rows.length,
      embeddingModel: embeddingId,
      machine: { cpus: cpus().length, cpu: cpus()[0]?.model, ramGb: Math.round(totalmem() / 1e9), platform: process.platform, arch: process.arch },
      thresholds, set: casesDir === join(app, 'eval', 'diarization') ? 'eval/diarization' : casesDir.replace(app + '/', ''),
      der: speech ? rows.reduce((n, r) => n + r.der * r.speechMs, 0) / speech : null,
      correctShare: speech ? rows.reduce((n, r) => n + r.correctShare * r.speechMs, 0) / speech : null, // SC-001 ≥ 0.90
      unassignedShare: rows.length ? Math.max(...rows.map((r) => r.unassignedShare)) : null, // SC-002 (two-person cases) ≤ 0.10
      unsureShare: rows.length ? rows.reduce((n, r) => n + r.unsureShare, 0) / rows.length : null,
      unsureSpeechShare: rows.length ? rows.reduce((n, r) => n + r.unsureSpeechShare, 0) / rows.length : null,
      clinicianLeaks: rows.reduce((n, r) => n + r.clinicianLeaks, 0), // SC-003 = 0
      overlapLeaks: rows.reduce((n, r) => n + r.overlapLeaks, 0),
      patientTurns: patientTurns,
      // over- and under-splitting: how often the number of voices found is the number of people who spoke
      speakerCountExact: rows.length ? rows.filter((r) => r.voices === r.speakers).length / rows.length : null,
      meanExtraVoices: rows.length ? rows.reduce((n, r) => n + (r.voices - r.speakers), 0) / rows.length : null,
      maxSecondsPer30Min: rows.length ? Math.max(...rows.map((r) => r.secondsPer30Min)) : null, // SC-004
      peakMb: rows.some((r) => r.peakMb !== null) ? Math.max(...rows.map((r) => r.peakMb ?? 0)) : null, // plan: ≤ 1024
      enrolment: Object.fromEntries(['matched', 'missed', 'false-match', 'no-match', 'wrong-voice'].map((k) => [k, rows.filter((r) => r.enrolment === k).length])), // SC-008
    }
    const out = join(app, 'eval', 'results', new Date().toISOString().slice(0, 10))
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, `${embeddingId === d.embedding.id ? 'diarization' : `diarization-${embeddingId}`}${tag}.json`), JSON.stringify({ summary, cases: rows }, null, 2) + '\n')
    console.info('EVAL diar summary', JSON.stringify(summary))
  })
})
