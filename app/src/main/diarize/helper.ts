// The app's side of yogurt-diarize (feature 007, contracts/diarize-helper.md): a one-shot child process that reads
// 16 kHz float32 audio on stdin and answers in JSON lines. Nothing it says is trusted until checked here.
import { spawn as nodeSpawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { constants, cpus, setPriority as osSetPriority } from 'node:os'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import type { CatalogDiarization } from '@yogurt/picker'
import { MAX_VOICES } from '../../shared/voices'
import type { RunReason } from './tables'
import { shippedName } from '../../shared/edition'

export type Region = { startMs: number; endMs: number; voice: number; overlap: boolean; confidence: number }
export type Centroid = { voice: number; vector: number[] }
export type DiarizeResult = { regions: Region[]; centroids: Centroid[]; voices: number; audioMs: number; elapsedMs: number }
export type Embedding = { dims: number; vector: number[]; speechMs: number; snr: number }
export type Thresholds = CatalogDiarization['thresholds']
export type DiarModels = { segmentation: string; embedding: string }

export class DiarizeError extends Error {
  constructor(readonly reason: RunReason, message: string) { super(message) }
}

type Proc = { stdin: Writable; stdout: Readable; stderr: Readable; pid?: number; kill(signal?: NodeJS.Signals): boolean
  on(e: 'exit', f: (code: number | null, signal: NodeJS.Signals | null) => void): unknown; on(e: 'error', f: (err: Error) => void): unknown }
export type SpawnLike = (cmd: string, args: string[]) => Proc

export function diarizerPath(): string {
  const file = process.platform === 'win32' ? 'yogurt-diarize.exe' : 'yogurt-diarize'
  const candidates = [
    process.resourcesPath && join(process.resourcesPath, 'bin', shippedName(file)),
    join(__dirname, '../../resources/bin', file),
    join(__dirname, '../../../resources/bin', file),
  ].filter((x): x is string => !!x)
  return candidates.find((c) => existsSync(c)) ?? candidates.at(-1)!
}

/** leave two cores for live transcription and the rest of the computer (plan: 4-core minimum laptop → 2 threads) */
export const defaultThreads = (cores = cpus().length) => Math.max(1, cores - 2)

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const int = (x: unknown): x is number => Number.isInteger(x)

/** JSON lines, chunk by chunk; anything that is not a well-formed line of a known type is dropped */
export function lineParser() {
  let rest = ''
  const regions: Region[] = [], centroids: Centroid[] = [], progress: number[] = []
  let done: { voices: number; audioMs: number; elapsedMs: number } | undefined
  let embedding: Embedding | undefined
  const take = (line: string) => {
    let o: Record<string, unknown>
    try { o = JSON.parse(line) } catch { return }
    if (!o || typeof o !== 'object') return
    switch (o.type) {
      case 'progress': if (num(o.percent)) progress.push(Math.max(0, Math.min(100, Math.round(o.percent)))); break
      case 'region':
        if (int(o.startMs) && int(o.endMs) && o.startMs >= 0 && o.endMs > o.startMs && int(o.voice) && o.voice >= 0 && o.voice <= MAX_VOICES && typeof o.overlap === 'boolean')
          regions.push({ startMs: o.startMs, endMs: o.endMs, voice: o.voice, overlap: o.overlap, confidence: num(o.confidence) ? o.confidence : -2 })
        break
      case 'centroid':
        if (int(o.voice) && o.voice >= 1 && o.voice <= MAX_VOICES && Array.isArray(o.vector) && o.vector.length && o.vector.every(num)) centroids.push({ voice: o.voice, vector: o.vector as number[] })
        break
      case 'embedding':
        if (int(o.dims) && Array.isArray(o.vector) && o.vector.length === o.dims && o.vector.every(num) && num(o.speechMs) && num(o.snr))
          embedding = { dims: o.dims, vector: o.vector as number[], speechMs: o.speechMs, snr: o.snr }
        break
      case 'done': if (int(o.voices) && int(o.audioMs) && int(o.elapsedMs)) done = { voices: o.voices, audioMs: o.audioMs, elapsedMs: o.elapsedMs }; break
    }
  }
  return {
    /** returns the progress values new in this chunk */
    push(chunk: string): number[] {
      const before = progress.length
      const parts = (rest + chunk).split('\n')
      rest = parts.pop() ?? ''
      for (const l of parts) if (l.trim()) take(l)
      return progress.slice(before)
    },
    end() { if (rest.trim()) take(rest); rest = ''; return { regions, centroids, progress, done, embedding } },
  }
}

const reasonOf = (code: number | null): RunReason => code === 3 ? 'model-unverified' : code === 4 ? 'no-recording' : 'helper-failed'

type RunOpts = {
  bin?: string; pcm: AsyncIterable<Float32Array>; threads?: number; signal?: AbortSignal
  /** during a recording: lowest priority, so live transcription always comes first (FR-001a) */
  lowest?: boolean
  spawn?: SpawnLike; setPriority?: (pid: number, priority: number) => void
}

async function run(args: string[], o: RunOpts, onProgress?: (percent: number) => void) {
  const spawn = o.spawn ?? ((cmd, a) => nodeSpawn(cmd, a, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }) as Proc)
  if (o.signal?.aborted) throw new DiarizeError('cancelled', 'cancelled before start')
  const child = spawn(o.bin ?? diarizerPath(), args)
  if (child.pid) {
    try { (o.setPriority ?? osSetPriority)(child.pid, o.lowest ? constants.priority.PRIORITY_LOW : constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* not allowed: run anyway */ }
  }
  const parser = lineParser()
  let stderr = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (c: string) => { for (const p of parser.push(c)) onProgress?.(p) })
  child.stderr.on('data', (c: Buffer) => { stderr = (stderr + c.toString()).slice(-500) })
  let aborted = false
  const abort = () => { aborted = true; child.kill('SIGTERM') }
  o.signal?.addEventListener('abort', abort, { once: true })
  // the helper may exit early (bad model, too short): a broken pipe is then expected, not an error of its own
  child.stdin.on('error', () => {})
  const exited = new Promise<{ code: number | null; spawnError?: Error }>((resolve) => {
    child.on('error', (e) => resolve({ code: null, spawnError: e }))
    child.on('exit', (code) => resolve({ code }))
  })
  const feed = (async () => {
    try {
      for await (const f of o.pcm) {
        if (aborted) break
        if (!child.stdin.write(Buffer.from(f.buffer, f.byteOffset, f.byteLength))) {
          await Promise.race([new Promise((r) => child.stdin.once('drain', r)), exited])
        }
      }
    } finally { child.stdin.end() }
  })()
  try {
    const [{ code, spawnError }] = await Promise.all([exited, feed.catch((e) => { child.kill('SIGTERM'); throw e })])
    if (aborted) throw new DiarizeError('cancelled', 'cancelled')
    if (spawnError) throw new DiarizeError('helper-failed', `yogurt-diarize did not start: ${spawnError.message}`)
    const r = parser.end()
    if (code !== 0) throw new DiarizeError(reasonOf(code), `yogurt-diarize exited ${code}: ${stderr.trim()}`)
    return r
  } finally { o.signal?.removeEventListener('abort', abort) }
}

export async function runDiarize(o: RunOpts & { models: DiarModels; thresholds: Thresholds; centroids?: boolean; onProgress?: (percent: number) => void }): Promise<DiarizeResult> {
  const args = ['diarize', '--segmentation', o.models.segmentation, '--embedding', o.models.embedding, '--threads', String(o.threads ?? defaultThreads()),
    '--cluster-threshold', String(o.thresholds.cluster), '--min-region-ms', String(o.thresholds.minRegionMs), '--max-voices', String(MAX_VOICES),
    ...(o.centroids ? ['--centroids'] : []),
    // one voice split into several clusters is merged back (native/yogurt-diarize/merge.h); off without these
    ...(o.thresholds.merge !== undefined ? ['--merge-threshold', String(o.thresholds.merge)] : []),
    ...(o.thresholds.fold !== undefined ? ['--fold-threshold', String(o.thresholds.fold), '--min-voice-ms', String(o.thresholds.minVoiceMs ?? 0)] : [])]
  const r = await run(args, o, o.onProgress)
  if (!r.done) throw new DiarizeError('helper-failed', 'yogurt-diarize stopped without finishing')
  return { regions: r.regions.sort((a, b) => a.startMs - b.startMs), centroids: r.centroids, voices: r.done.voices, audioMs: r.done.audioMs, elapsedMs: r.done.elapsedMs }
}

/** one voice print of a passage (US5 enrolment); the caller checks speechMs and snr */
export async function runEmbed(o: RunOpts & { embedding: string }): Promise<Embedding> {
  const r = await run(['embed', '--embedding', o.embedding, '--threads', String(o.threads ?? defaultThreads())], o)
  if (!r.embedding) throw new DiarizeError('helper-failed', 'yogurt-diarize gave no embedding')
  return r.embedding
}
