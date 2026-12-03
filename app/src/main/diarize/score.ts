/**
 * Scoring voice grouping against a reference timeline (feature 007 T057, `pnpm eval:diar`; Constitution VI). Used by
 * the evaluation only, never by the app.
 *
 * - DER: (missed + false alarm + confusion) / reference speech, in 10 ms frames, with the helper's voices mapped one to
 *   one onto the reference speakers so that the most speech agrees. Overlapping speech counts once per speaker.
 * - correctShare (SC-001): reference speech that the mapped voice got right.
 * - unassignedShare (SC-002): reference turns, placed as transcript lines without word times, that stay Unassigned.
 * - unsureShare: reference turns placed in a voice but not confidently (only suggested): the clinician checks them.
 * - clinicianLeaks (SC-003): turns by someone other than the clinician placed confidently under the clinician's voice,
 *   so that confirming that voice would label them Clinician. A turn the clinician talks over for most of its length
 *   (a patient's "mm" while the clinician speaks) is counted apart as overlapLeaks: one microphone cannot separate it.
 */
import type { Region, Thresholds } from './helper'
import { placeAndNumber } from './place'

export type Reference = {
  speakers: Array<{ id: string; role: 'clinician' | 'patient' | 'other'; otherRole?: string }>
  timeline: Array<{ speaker: string; startMs: number; endMs: number }>
}
export type CaseScore = {
  der: number; correctShare: number; unassignedShare: number; unsureShare: number; unsureSpeechShare: number; clinicianLeaks: number; overlapLeaks: number
  missMs: number; falseAlarmMs: number; confusionMs: number; speechMs: number
  /** helper's voice → reference speaker */
  mapping: Record<number, string>
}

const FRAME = 10

function permutations<T>(xs: T[], k: number): T[][] {
  if (k === 0) return [[]]
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)], k - 1).map((p) => [x, ...p]))
}

/** the one-to-one mapping with the most agreeing speech: every assignment when small, greedy beyond */
function bestMapping(overlap: Map<number, Map<string, number>>, voices: number[], speakers: string[]): Map<number, string> {
  const score = (m: Map<number, string>) => [...m].reduce((n, [v, s]) => n + (overlap.get(v)?.get(s) ?? 0), 0)
  if (voices.length <= 6 && speakers.length <= 6) {
    let best = new Map<number, string>(), top = -1
    const k = Math.min(voices.length, speakers.length)
    // which voices take a speaker, and which speaker each takes
    for (const vs of permutations(voices, k)) for (const ss of permutations(speakers, k)) {
      const m = new Map(vs.map((v, i) => [v, ss[i]]))
      const n = score(m)
      if (n > top) { top = n; best = m }
    }
    return best
  }
  const pairs = voices.flatMap((v) => speakers.map((s) => ({ v, s, n: overlap.get(v)?.get(s) ?? 0 }))).sort((a, b) => b.n - a.n)
  const m = new Map<number, string>(), taken = new Set<string>()
  for (const p of pairs) if (!m.has(p.v) && !taken.has(p.s)) { m.set(p.v, p.s); taken.add(p.s) }
  return m
}

export function scoreCase(ref: Reference, regions: Region[], t: Pick<Thresholds, 'confident' | 'edgeMs' | 'edgeLineMs'>): CaseScore {
  const end = Math.max(0, ...ref.timeline.map((x) => x.endMs), ...regions.map((r) => r.endMs))
  const frames = Math.ceil(end / FRAME)
  const at = (ms: number) => Math.floor(ms / FRAME)
  const refAt: Array<Set<string>> = Array.from({ length: frames }, () => new Set())
  const hypAt: Array<Set<number>> = Array.from({ length: frames }, () => new Set())
  for (const x of ref.timeline) for (let f = at(x.startMs); f < at(x.endMs); f++) refAt[f].add(x.speaker)
  for (const r of regions) for (let f = at(r.startMs); f < at(r.endMs); f++) hypAt[f].add(r.voice)

  const overlap = new Map<number, Map<string, number>>()
  for (let f = 0; f < frames; f++) for (const v of hypAt[f]) if (v > 0) for (const s of refAt[f]) {
    const m = overlap.get(v) ?? new Map<string, number>(); overlap.set(v, m); m.set(s, (m.get(s) ?? 0) + FRAME)
  }
  const voices = [...new Set(regions.map((r) => r.voice).filter((v) => v > 0))]
  const map = bestMapping(overlap, voices, ref.speakers.map((s) => s.id))

  let miss = 0, fa = 0, conf = 0, speech = 0, correct = 0
  for (let f = 0; f < frames; f++) {
    const R = refAt[f], H = hypAt[f]
    const ok = [...H].filter((v) => { const s = map.get(v); return s !== undefined && R.has(s) }).length
    speech += R.size * FRAME
    correct += ok * FRAME
    miss += Math.max(0, R.size - H.size) * FRAME
    fa += Math.max(0, H.size - R.size) * FRAME
    conf += (Math.min(R.size, H.size) - ok) * FRAME
  }

  // the reference turns as transcript lines (no word times), placed as the app places them
  const turns = ref.timeline.map((x, i) => ({ id: i, startMs: x.startMs, endMs: x.endMs, text: '' }))
  const { plan, order } = placeAndNumber(turns, regions, t)
  const helperVoice = new Map([...order].map(([h, p]) => [p, h]))
  const clinician = new Set(ref.speakers.filter((s) => s.role === 'clinician').map((s) => s.id))
  const clinicianVoices = new Set([...map].filter(([, s]) => clinician.has(s)).map(([v]) => v))
  const clinicianTurns = ref.timeline.filter((x) => clinician.has(x.speaker))
  const overClinician = (x: { startMs: number; endMs: number }) =>
    clinicianTurns.reduce((n, c) => n + Math.max(0, Math.min(x.endMs, c.endMs) - Math.max(x.startMs, c.startMs)), 0) * 2 > x.endMs - x.startMs
  let unassigned = 0, unsure = 0, unsureMs = 0, leaks = 0, overlapLeaks = 0
  for (const p of plan) {
    const turn = ref.timeline[p.id]
    if (p.kind === 'unassigned') { unassigned++; continue }
    const placed = p.kind === 'assign' ? [{ voice: p.voice, confident: p.confident }] : p.pieces
    if (!placed.some((x) => x.confident)) { unsure++; unsureMs += turn.endMs - turn.startMs }
    if (!clinician.has(turn.speaker) && placed.some((x) => x.confident && clinicianVoices.has(helperVoice.get(x.voice)!))) {
      if (overClinician(turn)) overlapLeaks++
      else leaks++
    }
  }

  return {
    der: speech ? (miss + fa + conf) / speech : 0,
    correctShare: speech ? correct / speech : 0,
    unassignedShare: turns.length ? unassigned / turns.length : 0,
    unsureShare: turns.length ? unsure / turns.length : 0,
    unsureSpeechShare: unsureMs / Math.max(1, ref.timeline.reduce((n, x) => n + x.endMs - x.startMs, 0)),
    clinicianLeaks: leaks, overlapLeaks,
    missMs: miss, falseAlarmMs: fa, confusionMs: conf, speechMs: speech,
    mapping: Object.fromEntries(map),
  }
}
