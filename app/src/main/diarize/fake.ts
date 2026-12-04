// Fake mode (VERBATIM_FAKE=1): no verbatim-diarize. Scripted voices keyed to the fake fixture's timings (asr/fake.ts:
// the first speaker 0.5–4 s and 10.5–12.4 s, the second 5.2–8.7 s and 13.3–14.8 s). The script has what the e2e
// tests need: a line that crosses a voice change (the second voice starts at 3 s, inside the first line), an
// overlapped stretch (8.4–8.9 s), two voices, and a last stretch it could not place (voice 0: that line is
// Unassigned). __fake__.diarize changes it: fail(reason), slow(ms), oneVoice(on), unplaced(on).
import type { DiarizeResult, Embedding, runDiarize, runEmbed } from './helper'
import { DiarizeError } from './helper'
import type { RunReason } from './tables'

export const FAKE_DIMS = 8
const unit = (i: number) => Array.from({ length: FAKE_DIMS }, (_, j) => (j === i ? 1 : 0))

const SCRIPT = [
  { startMs: 300, endMs: 3000, voice: 1, overlap: false, confidence: 0.9 },
  { startMs: 3000, endMs: 4200, voice: 2, overlap: false, confidence: 0.8 },
  { startMs: 5000, endMs: 8900, voice: 2, overlap: false, confidence: 0.9 },
  { startMs: 8400, endMs: 8900, voice: 1, overlap: true, confidence: 0.1 },
  { startMs: 10_300, endMs: 12_600, voice: 1, overlap: false, confidence: 0.9 },
  // a third person the grouping could not separate (beyond the cap): their line stays Unassigned
  { startMs: 13_100, endMs: 15_000, voice: 0, overlap: false, confidence: 0.9 },
]

export const fakeDiarizeState: { fail?: RunReason; slowMs: number; oneVoice: boolean; unplaced: boolean; runs: number } = { slowMs: 0, oneVoice: false, unplaced: false, runs: 0 }
export const fakeDiarizeHooks = {
  fail: (reason: RunReason | null) => { fakeDiarizeState.fail = reason ?? undefined },
  slow: (ms: number) => { fakeDiarizeState.slowMs = ms },
  oneVoice: (on: boolean) => { fakeDiarizeState.oneVoice = on },
  /** more people than it can separate: every stretch beyond the cap (voice 0), so every line stays Unassigned */
  unplaced: (on: boolean) => { fakeDiarizeState.unplaced = on },
  runs: () => fakeDiarizeState.runs,
  reset: () => Object.assign(fakeDiarizeState, { fail: undefined, slowMs: 0, oneVoice: false, unplaced: false, runs: 0 }),
}

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(new DiarizeError('cancelled', 'cancelled'))
  const t = setTimeout(resolve, ms)
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DiarizeError('cancelled', 'cancelled')) }, { once: true })
})

/** reads the audio like the helper would, so the app's pipe is exercised; then answers from the script */
export const fakeDiarize: typeof runDiarize = async (o) => {
  fakeDiarizeState.runs++
  let samples = 0
  for await (const f of o.pcm) { if (o.signal?.aborted) break; samples += f.length }
  const audioMs = Math.round(samples / 16)
  for (const p of [25, 50, 75, 100]) { await wait(fakeDiarizeState.slowMs / 4, o.signal); o.onProgress?.(p) }
  if (fakeDiarizeState.fail) throw new DiarizeError(fakeDiarizeState.fail, 'fake failure')
  const regions = fakeDiarizeState.unplaced ? SCRIPT.map((r) => ({ ...r, voice: 0 }))
    : fakeDiarizeState.oneVoice
    ? SCRIPT.filter((r) => !r.overlap).map((r) => ({ ...r, voice: 1 }))
    : SCRIPT.map((r) => ({ ...r }))
  const found = [...new Set(regions.map((r) => r.voice).filter((v) => v > 0))]
  const result: DiarizeResult = { regions, centroids: o.centroids ? found.map((v) => ({ voice: v, vector: unit(v - 1) })) : [], voices: found.length, audioMs, elapsedMs: fakeDiarizeState.slowMs }
  return result
}

/** the clinician's enrolment passage is always the first voice */
export const fakeEmbed: typeof runEmbed = async (o) => {
  let samples = 0
  for await (const f of o.pcm) samples += f.length
  if (fakeDiarizeState.fail) throw new DiarizeError(fakeDiarizeState.fail, 'fake failure')
  const e: Embedding = { dims: FAKE_DIMS, vector: unit(0), speechMs: Math.round(samples / 16), snr: 25 }
  return e
}
