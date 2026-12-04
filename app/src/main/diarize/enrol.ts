/**
 * The clinician's own voice (feature 007 US5, FR-011a–d, research R7). Optional: after an explanation and an explicit
 * agreement, the clinician reads three short passages; each is recorded into memory, turned into a speaker embedding
 * by verbatim-diarize, checked, and wiped. Their normalised mean is the voiceprint: one per profile, encrypted with the
 * profile data key (never in plaintext on disk), outside the database and the meetings folder so no export, letter or
 * copy can carry it. Deleting it overwrites the file and removes it. A voiceprint made with another embedding model is
 * stale: never used, and the clinician is asked to enrol again.
 *
 * Grouping (run.ts) asks `voiceprint()` and `match()`es it against the consultation's voices: exactly one voice that
 * matches with confidence is the clinician (FR-011c). No other voice is ever remembered (FR-011).
 */
import { open, rm, stat } from 'node:fs/promises'
import { decryptAll, encryptBuffer } from '../protection/audioCrypt'
import type { AuditAction } from '../protection/audit'
import { DiarizeError, type Embedding } from './helper'

/** read aloud, about 10 s each: ordinary words with a spread of sounds, nothing clinical */
export const PASSAGES = [
  'The morning train was late again, so I walked along the river and watched the boats come in while the sun rose slowly over the bridge.',
  'My neighbour keeps a small garden with tomatoes, beans and a lemon tree, and every summer she shares a basket of fruit with the whole street.',
  'When the weather turns cold I like to make a big pot of soup, put on some quiet music, and read a good book by the window until late.',
]
/** each passage is recorded for this long */
export const PASSAGE_MS = 12_000
/** less speech than this in a passage is too little to know a voice by */
export const MIN_SPEECH_MS = 6_000
/** a room noisier than this (speech over background, dB) blurs the voice */
export const MIN_SNR_DB = 12
const NO_SPEECH_MS = 1_000

export type PassageReason = 'too-short' | 'too-noisy' | 'no-speech'
export type Voiceprint = { version: 1; modelId: string; dims: number; vector: number[]; enrolledAt: number; passages: number }
export type EnrolStatus = { enrolled: boolean; enrolledAt?: number; stale?: boolean }
type Loaded = { state: 'enrolled'; print: Voiceprint } | { state: 'stale'; enrolledAt: number } | { state: 'absent' }

export function judgePassage(e: Embedding): PassageReason | null {
  if (e.speechMs < NO_SPEECH_MS) return 'no-speech'
  if (e.speechMs < MIN_SPEECH_MS) return 'too-short'
  if (e.snr < MIN_SNR_DB) return 'too-noisy'
  return null
}

const normalise = (v: number[]) => { const l = Math.hypot(...v); return l > 0 ? v.map((x) => x / l) : v }

/** the passages' mean, L2-normalised (each embedding is normalised first, so no passage outweighs another) */
export function averageVectors(vs: number[][]): number[] {
  const dims = vs[0]?.length ?? 0
  const sum = new Array<number>(dims).fill(0)
  for (const v of vs.map(normalise)) for (let i = 0; i < dims; i++) sum[i] += v[i]
  return normalise(sum.map((x) => x / vs.length))
}

const cosine = (a: number[], b: number[]) => {
  let dot = 0
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i]
  return dot / ((Math.hypot(...a) * Math.hypot(...b)) || 1)
}

/**
 * The one voice that is the enrolled clinician: similarity at least `enrolMatch`, and ahead of every other voice by
 * `enrolMargin`. None, or two close ones: null, never a guess (FR-011c).
 */
export function match(centroids: Array<{ voice: number; vector: number[] }>, print: number[], t: { enrolMatch: number; enrolMargin: number }): number | null {
  const scored = centroids.filter((c) => c.vector.length === print.length).map((c) => ({ voice: c.voice, s: cosine(c.vector, print) })).sort((a, b) => b.s - a.s)
  const [best, next] = scored
  if (!best || best.s < t.enrolMatch) return null
  if (next && best.s - next.s < t.enrolMargin) return null
  return best.voice
}

export async function saveVoiceprint(path: string, print: Voiceprint, dataKey: Buffer): Promise<void> {
  const plain = Buffer.from(JSON.stringify(print), 'utf8')
  try { await encryptBuffer(plain, path, dataKey) } finally { plain.fill(0) }
}

export async function loadVoiceprint(path: string, dataKey: Buffer, modelId: string | null): Promise<Loaded> {
  try { await stat(path) } catch { return { state: 'absent' } }
  const plain = await decryptAll(path, dataKey)
  try {
    const p = JSON.parse(plain.toString('utf8')) as Voiceprint
    if (p.version !== 1 || !Array.isArray(p.vector) || p.vector.length !== p.dims) return { state: 'absent' }
    if (p.modelId !== modelId) return { state: 'stale', enrolledAt: p.enrolledAt }
    return { state: 'enrolled', print: p }
  } finally { plain.fill(0) }
}

/** overwrites the file with zeros, flushes, then removes it (SC-009); nothing there is fine */
export async function deleteVoiceprint(path: string): Promise<void> {
  let size: number
  try { size = (await stat(path)).size } catch { return }
  const fh = await open(path, 'r+')
  try { await fh.write(Buffer.alloc(size), 0, size, 0); await fh.sync() } finally { await fh.close() }
  await rm(path, { force: true })
  await rm(`${path}.part`, { force: true })
}

export type EnrolDeps = {
  /** userData/voiceprint.enc */
  path: string
  /** the profile data key (feature 002) */
  dataKey(): Buffer
  /** the installed embedding model's id; null while the voice models are not in */
  modelId(): string | null
  /** the microphone for `ms`, into memory only (the recorder's working folder is removed when it stops) */
  record(ms: number): Promise<Float32Array>
  /** verbatim-diarize embed */
  embed(pcm: AsyncIterable<Float32Array>): Promise<Embedding>
  /** a consultation is recording now */
  busy(): boolean
  audit(action: Extract<AuditAction, 'voice.enrolled' | 'voice.enrolment_deleted'>, counts?: Record<string, number>): void
  now?: () => number
}

export type Enrolment = ReturnType<typeof createEnrolment>

export function createEnrolment(d: EnrolDeps) {
  const now = d.now ?? Date.now
  /** accepted passages' embeddings, by index; only between start and finish, in memory */
  let taken: Array<number[] | undefined> | undefined
  let working = false

  const load = async () => loadVoiceprint(d.path, d.dataKey(), d.modelId())

  return {
    async status(): Promise<EnrolStatus> {
      const l = await load()
      return l.state === 'enrolled' ? { enrolled: true, enrolledAt: l.print.enrolledAt } : l.state === 'stale' ? { enrolled: false, enrolledAt: l.enrolledAt, stale: true } : { enrolled: false }
    },

    async start(o: unknown): Promise<{ ok: true; passages: string[] } | { ok: false; reason: 'not-agreed' | 'busy' | 'no-model' }> {
      if (!o || typeof o !== 'object' || (o as { agreed?: unknown }).agreed !== true) return { ok: false, reason: 'not-agreed' }
      if (d.busy()) return { ok: false, reason: 'busy' }
      if (!d.modelId()) return { ok: false, reason: 'no-model' }
      taken = PASSAGES.map(() => undefined)
      return { ok: true, passages: PASSAGES }
    },

    /** records passage `index` from the microphone, embeds it in memory, and keeps it only if it is good enough */
    async passage(index: unknown): Promise<{ ok: true } | { ok: false; reason: PassageReason | 'not-started' | 'busy' }> {
      if (!taken || typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= PASSAGES.length) return { ok: false, reason: 'not-started' }
      if (working || d.busy()) return { ok: false, reason: 'busy' }
      working = true
      let samples: Float32Array | undefined
      try {
        samples = await d.record(PASSAGE_MS)
        const s = samples
        let e: Embedding
        try { e = await d.embed((async function* () { yield s })()) } catch (err) {
          // under a second of sound, or nothing the model could make a voice of
          if (err instanceof DiarizeError && (err.reason === 'no-recording' || /exited 5\b/.test(err.message))) return { ok: false, reason: 'no-speech' }
          throw err
        }
        const why = judgePassage(e)
        if (why) return { ok: false, reason: why }
        if (taken) taken[index] = e.vector
        return { ok: true }
      } finally {
        samples?.fill(0)
        working = false
      }
    },

    /** all three passages in: the voiceprint replaces any earlier one */
    async finish(): Promise<{ ok: true } | { ok: false; reason: 'not-started' | 'passages' | 'no-model' }> {
      if (!taken) return { ok: false, reason: 'not-started' }
      if (taken.some((v) => !v)) return { ok: false, reason: 'passages' }
      const modelId = d.modelId()
      if (!modelId) return { ok: false, reason: 'no-model' }
      const vector = averageVectors(taken as number[][])
      taken = undefined
      await saveVoiceprint(d.path, { version: 1, modelId, dims: vector.length, vector, enrolledAt: now(), passages: PASSAGES.length }, d.dataKey())
      d.audit('voice.enrolled', { passages: PASSAGES.length })
      return { ok: true }
    },

    /** leaving enrolment part-way: what was recorded goes */
    cancel() { taken = undefined },

    async delete(): Promise<{ ok: true }> {
      taken = undefined
      await deleteVoiceprint(d.path)
      d.audit('voice.enrolment_deleted', undefined)
      return { ok: true }
    },

    /** the voiceprint to match against, or null (none, or made with another model) */
    async voiceprint(): Promise<number[] | null> {
      try {
        const l = await load()
        return l.state === 'enrolled' ? l.print.vector : null
      } catch (e) {
        // a voiceprint this key cannot open is as good as none: grouping goes on without it
        console.warn('DIARIZE', 'the voiceprint could not be read', e instanceof Error ? e.message : e)
        return null
      }
    },
  }
}
