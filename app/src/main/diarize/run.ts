// Voice grouping, one consultation at a time (feature 007, data-model "Grouping run lifecycle", research R5/R9).
// Reads the consultation's recording, has the helper (or the fake) find the voices, places the lines and writes them.
// While a recording is going it makes way: one thread at the lowest priority, and it stops while live transcription
// falls behind. Voice prints (centroids) stay in memory; nothing here writes a file. With an enrolled clinician (US5)
// their voice is matched to one of the consultation's voices.
import { trackMode } from '../notes/roles'
import type { AuditAction } from '../protection/audit'
import type { Store } from '../store'
import { applyPlan } from './apply'
import { defaultThreads, DiarizeError, type DiarizeResult, type runDiarize, type Thresholds } from './helper'
import { placeAndNumber, type PlaceLine } from './place'
import { match } from './enrol'
import { setSpeakerRole, speakerKey } from '../notes/roles'
import { voiceOf, VOICE_SPEAKER } from '../../shared/voices'
import { keepsWords, wordsOf, type RunReason, type RunState } from './tables'

export type GroupingEvent = { meetingId: string; state: RunState; progress: number }
export type GroupingDeps = {
  store: Pick<Store, 'db' | 'segments'>
  /** the installed, verified voice models (null: not there yet) */
  models(): { segmentation: string; embedding: string; modelId: string } | null
  thresholds(): Thresholds | null
  /** the consultation's recording of one track, decoded to 16 kHz float32 (null: not kept) */
  audio(meetingId: string, track: 'me' | 'them'): AsyncIterable<Float32Array> | null
  /** whether the recording of that track is kept, without reading it */
  hasAudio?(meetingId: string, track: 'me' | 'them'): boolean
  recording(): boolean
  /** live transcription's recent lag, in ms (null: no lines lately) */
  lagMs(): number | null
  diarize: typeof runDiarize
  audit(action: AuditAction, meetingId: string, counts?: Record<string, number>): void
  send(e: GroupingEvent): void
  /** the enrolled clinician's voiceprint (US5), or null: none, or made with another model. Its voice is matched here */
  voiceprint?(): Promise<number[] | null>
  grouped?(meetingId: string, r: DiarizeResult): void
  cores?(): number
  now?(): number
  tickMs?: number
  /** 3 × SC-004's 5-minute budget, counted only while no recording is going */
  timeoutMs?: number
  log?(msg: string): void
}

/** live transcription behind by more than this (median of 30 s) → grouping stops; back under the second → it goes on */
export const LAG_STOP_MS = 3000
export const LAG_RESUME_MS = 1500
const TIMEOUT_MS = 15 * 60_000

type Final = Exclude<RunState, 'waiting' | 'running'>
type Stop = 'cancelled' | 'timeout' | 'asr-lag' | 'restart'

export function createVoiceGrouping(d: GroupingDeps) {
  const db = d.store.db
  const now = d.now ?? Date.now
  const tick = d.tickMs ?? 2000
  const log = d.log ?? ((m: string) => console.info('DIARIZE', m))
  const jobs = new Map<string, Promise<Final | null>>()
  const cancels = new Map<string, () => void>()
  let chain: Promise<unknown> = Promise.resolve()

  const setRun = (id: string, state: RunState, progress: number, reason: RunReason | null = null) => {
    db.prepare(`INSERT INTO diarization_runs (meeting_id, state, progress, reason, voices, updated_at) VALUES (?, ?, ?, ?, 0, ?)
      ON CONFLICT(meeting_id) DO UPDATE SET state = excluded.state, progress = excluded.progress, reason = excluded.reason, updated_at = excluded.updated_at`)
      .run(id, state, progress, reason, now())
    d.send({ meetingId: id, state, progress })
  }
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

  /** the lines grouping works on, with their word times */
  const linesOf = (id: string) => {
    const segs = d.store.segments(id)
    if (trackMode(segs) === 'two-track') return null
    const lines = segs.filter(keepsWords)
    return { track: lines[0]?.track ?? 'me', grouped: lines.some((s) => voiceOf(s.speaker) !== undefined), lines: lines.map((s): PlaceLine => ({ id: s.id, startMs: s.startMs, endMs: s.endMs, text: s.text, words: wordsOf(db, s.id) })) }
  }

  /**
   * FR-011c: exactly one voice matching the enrolled clinician is labelled Clinician, confirmed. Never over a label the
   * clinician gave that voice; the centroids are the helper's numbers, the transcript's are by first speech (order).
   */
  function matchClinician(id: string, print: number[], result: DiarizeResult, order: Map<number, number>, t: Thresholds) {
    const centroids = result.centroids.flatMap((c) => order.has(c.voice) ? [{ voice: order.get(c.voice)!, vector: c.vector }] : [])
    const voice = match(centroids, print, t)
    if (voice === null) return
    const line = db.prepare('SELECT track FROM segments WHERE meeting_id = ? AND speaker = ? AND hidden = 0 LIMIT 1').get(id, VOICE_SPEAKER(voice)) as { track: 'me' | 'them' } | undefined
    if (!line) return
    const key = speakerKey({ track: line.track, speaker: VOICE_SPEAKER(voice) })
    const cur = db.prepare('SELECT status FROM speaker_roles WHERE meeting_id = ? AND speaker_key = ?').get(id, key) as { status: string } | undefined
    if (cur?.status === 'confirmed') return
    setSpeakerRole(db, id, key, { role: 'clinician', status: 'confirmed' })
    db.prepare('UPDATE diarization_runs SET matched = 1 WHERE meeting_id = ?').run(id)
    d.audit('voice.matched', id, undefined)
    log(`the enrolled clinician is Speaker ${voice}`)
  }

  async function once(id: string, cancelled: { on: boolean }): Promise<Final | null> {
    const first = linesOf(id)
    if (!first || !first.lines.length) return null
    const models = d.models(), thresholds = d.thresholds()
    if (!models || !thresholds) { setRun(id, 'unavailable', 0, 'no-model'); return 'unavailable' }
    const started = now()
    let idleRunMs = 0
    // the enrolled clinician (US5): only then are the voices' centroids asked for; they stay in memory
    const print = (await d.voiceprint?.()) ?? null
    for (;;) {
      const pcm = d.audio(id, first.track)
      if (!pcm) { setRun(id, 'unavailable', 0, 'no-recording'); return 'unavailable' }
      const lowest = d.recording()
      const ac = new AbortController()
      let stop: Stop | undefined
      const halt = (why: Stop) => { if (!stop) { stop = why; ac.abort() } }
      cancels.set(id, () => { cancelled.on = true; halt('cancelled') })
      if (cancelled.on) halt('cancelled')
      setRun(id, 'running', 0)
      let last = now()
      const watch = setInterval(() => {
        const t = now(), rec = d.recording(), lag = d.lagMs()
        if (!rec) idleRunMs += t - last
        last = t
        if (rec && !lowest) halt('restart')
        else if (rec && lag !== null && lag > LAG_STOP_MS) halt('asr-lag')
        else if (idleRunMs > (d.timeoutMs ?? TIMEOUT_MS)) halt('timeout')
      }, tick)
      let result: DiarizeResult | undefined, error: unknown
      try {
        result = await d.diarize({
          pcm, models, thresholds, signal: ac.signal, lowest, threads: lowest ? 1 : defaultThreads(d.cores?.()),
          centroids: !!print,
          onProgress: (p) => { if (!stop) setRun(id, 'running', Math.min(99, p)) },
        })
      } catch (e) { error = e } finally { clearInterval(watch) }
      if (stop === 'restart') { log(`restarting with one thread: a recording started`); continue }
      if (stop === 'asr-lag') {
        setRun(id, 'waiting', 0, 'asr-lag')
        log('waiting: live transcription is behind')
        while (!cancelled.on && d.recording() && (d.lagMs() ?? 0) >= LAG_RESUME_MS) await sleep(tick)
        if (cancelled.on) { setRun(id, 'cancelled', 0, 'cancelled'); return 'cancelled' }
        continue
      }
      if (stop === 'cancelled') { setRun(id, 'cancelled', 0, 'cancelled'); return 'cancelled' }
      if (stop === 'timeout') { setRun(id, 'failed', 0, 'timeout'); return 'failed' }
      if (error || !result) {
        const reason: RunReason = error instanceof DiarizeError ? error.reason : 'helper-failed'
        log(`failed: ${reason}`)
        const state: Final = reason === 'model-unverified' || reason === 'no-recording' ? 'unavailable' : reason === 'cancelled' ? 'cancelled' : 'failed'
        setRun(id, state, 0, reason); return state
      }
      d.grouped?.(id, result)
      // the transcript as it is now: the clinician may have edited while grouping ran
      const now_ = linesOf(id)
      if (!now_) return null
      const { plan, order } = placeAndNumber(now_.lines, result.regions, thresholds)
      const voices = new Set(plan.flatMap((p) => p.kind === 'assign' ? [p.voice] : p.kind === 'split' ? p.pieces.map((x) => x.voice) : [])).size
      const counts = applyPlan(db, id, plan, { voices, modelId: models.modelId }, { now: now(), rerun: now_.grouped })
      if (print) matchClinician(id, print, result, order, thresholds)
      const seconds = Math.round((now() - started) / 1000)
      d.audit('voices.grouped', id, { voices, lines: Math.min(999, counts.lines), unassigned: Math.min(999, counts.unassigned), split: Math.min(999, counts.split), seconds: Math.min(999, seconds) })
      log(`${voices} voices, ${counts.lines} lines (${counts.unassigned} unassigned, ${counts.split} split) in ${seconds} s for ${Math.round(result.audioMs / 1000)} s of audio`)
      d.send({ meetingId: id, state: 'done', progress: 100 })
      return 'done'
    }
  }

  return {
    /** group a consultation (queued behind any other); resolves with how it ended, or null when it is not for grouping */
    group(id: string): Promise<Final | null> {
      const going = jobs.get(id)
      if (going) return going
      // telehealth, or nothing to group: not queued behind anything
      if (!linesOf(id)?.lines.length) return Promise.resolve(null)
      const cancelled = { on: false }
      cancels.set(id, () => { cancelled.on = true })
      const job = chain.then(() => once(id, cancelled)).catch((e) => {
        console.error('voice grouping failed', e)
        try { setRun(id, 'failed', 0, 'helper-failed') } catch { /* the consultation is gone */ }
        return 'failed' as const
      }).finally(() => { jobs.delete(id); cancels.delete(id) })
      jobs.set(id, job)
      chain = job
      return job
    },
    cancel(id: string) { cancels.get(id)?.() },
    /** why "Group voices" cannot start now (null: it can): FR-009a, contracts/ipc.md voices:group */
    cannotGroup(id: string): 'two-track' | 'no-lines' | 'busy' | 'no-model' | 'no-recording' | null {
      const l = linesOf(id)
      if (!l) return 'two-track'
      if (!l.lines.length) return 'no-lines'
      if (jobs.has(id)) return 'busy'
      if (!d.models() || !d.thresholds()) return 'no-model'
      return (d.hasAudio ?? ((x, t) => !!d.audio(x, t)))(id, l.track) ? null : 'no-recording'
    },
    busy: (id: string) => jobs.has(id),
    status(id: string) {
      return db.prepare('SELECT state, progress, reason, voices, matched FROM diarization_runs WHERE meeting_id = ?').get(id) as
        { state: RunState; progress: number; reason: RunReason | null; voices: number; matched: number } | undefined
    },
    /** at start: runs the app closed during are waiting again (they start from the beginning); their ids */
    interrupted(): string[] {
      const ids = (db.prepare("SELECT meeting_id FROM diarization_runs WHERE state IN ('running', 'waiting')").all() as { meeting_id: string }[]).map((r) => r.meeting_id)
      for (const id of ids) db.prepare("UPDATE diarization_runs SET state = 'waiting', progress = 0, updated_at = ? WHERE meeting_id = ?").run(now(), id)
      return ids
    },
  }
}
