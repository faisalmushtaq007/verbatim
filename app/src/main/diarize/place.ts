// Placing transcript lines in voices (feature 007, research R4, data-model validation rules). Pure: lines and the
// helper's regions in, a plan out; apply.ts writes it.
//
// Each word takes the voice of the region covering most of it. A word in overlapped speech, in a voice beyond the
// cap (voice 0) or outside every region is unplaced; one in a low-confidence region keeps its voice but is not
// confident. A line is confident only when at least 80% of its words are placed and confident (FR-003, FR-008).
// Where the voice changes inside a line, it is split at the word boundary (FR-001a); a run of fewer than two placed
// words is merged into its neighbour and the line is then not confident. Lines without word times (recorded before
// this feature) are placed by their own time and never split.
//
// With `edgeMs`, a line shorter than `edgeLineMs` within edgeMs of a region's start or end is not confident: the
// segmentation often runs one voice's region on over the other person's quick reply ("yes", "mm"), so such a line is
// only suggested for the clinician to check, never confidently given to the wrong voice (SC-003). Longer lines are
// placed as before, edges included.
import type { SegmentWord } from '../store'
import type { Region, Thresholds } from './helper'

export type PlaceLine = { id: number; startMs: number; endMs: number; text: string; words?: SegmentWord[] }
export type Piece = { voice: number; confident: boolean; startMs: number; endMs: number; text: string; words: SegmentWord[] }
export type LinePlan =
  | { id: number; kind: 'assign'; voice: number; confident: boolean }
  | { id: number; kind: 'unassigned' }
  | { id: number; kind: 'split'; pieces: Piece[] }

const CONFIDENT_SHARE = 0.8
const MIN_RUN_WORDS = 2
/** a neighbouring voice's region that only grazes a line (no word times) is not a voice change */
const GRAZE_MS = 200

type T = Pick<Thresholds, 'confident' | 'edgeMs' | 'edgeLineMs'>

/** each region with its first and last `edgeMs` cut off as pieces that are never confident */
export function unsureEdges(regions: Region[], edgeMs: number | undefined): Region[] {
  if (!edgeMs) return regions
  return regions.flatMap((r) => {
    const a = Math.min(r.endMs, r.startMs + edgeMs), b = Math.max(a, r.endMs - edgeMs)
    const unsure = (startMs: number, endMs: number) => ({ ...r, startMs, endMs, confidence: -2 })
    return [unsure(r.startMs, a), ...(b > a ? [{ ...r, startMs: a, endMs: b }] : []), ...(r.endMs > b ? [unsure(b, r.endMs)] : [])].filter((x) => x.endMs > x.startMs)
  })
}

const overlapMs = (a: { startMs: number; endMs: number }, b: { startMs: number; endMs: number }) => Math.max(0, Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs))

type Placed = { voice: number | null; confident: boolean }

function placeWord(w: SegmentWord, regions: Region[], t: Pick<Thresholds, 'confident'>): Placed {
  // a word with no length is placed by its instant
  const span = w.endMs > w.startMs ? w : { startMs: w.startMs - 1, endMs: w.startMs + 1 }
  let best: Region | undefined, most = 0
  for (const r of regions) { const o = overlapMs(span, r); if (o > most) { most = o; best = r } }
  if (!best || most * 2 < span.endMs - span.startMs || best.overlap || best.voice < 1) return { voice: null, confident: false }
  return { voice: best.voice, confident: best.confidence >= t.confident }
}

const joinWords = (ws: SegmentWord[]) => ws.map((w) => w.text).join('').replace(/\s+/g, ' ').trim()
const share = (ps: Placed[]) => ps.filter((p) => p.voice !== null && p.confident).length / Math.max(1, ps.length)

function byWords(l: PlaceLine & { words: SegmentWord[] }, regions: Region[], t: Pick<Thresholds, 'confident'>): LinePlan {
  const placed = l.words.map((w) => placeWord(w, regions, t))
  if (!placed.some((p) => p.voice !== null)) return { id: l.id, kind: 'unassigned' }
  // runs of one voice; an unplaced word goes with the words before it (or the first run, at the start)
  type Run = { voice: number; from: number; to: number; placedCount: number; merged: boolean }
  let runs: Run[] = []
  placed.forEach((p, i) => {
    const last = runs.at(-1)
    if (p.voice === null) { if (last) last.to = i; return }
    if (last && last.voice === p.voice) { last.to = i; last.placedCount++; return }
    runs.push({ voice: p.voice, from: last ? i : 0, to: i, placedCount: 1, merged: false })
  })
  // runs too short to trust are merged into a neighbour, repeatedly, shortest first
  for (;;) {
    if (runs.length < 2) break
    const i = runs.findIndex((r) => r.placedCount < MIN_RUN_WORDS)
    if (i < 0) break
    const r = runs[i]
    const into = i > 0 ? i - 1 : 1
    const n = runs[into]
    runs[into] = { voice: n.voice, from: Math.min(n.from, r.from), to: Math.max(n.to, r.to), placedCount: n.placedCount + r.placedCount, merged: true }
    runs.splice(i, 1)
    // neighbours of the same voice become one run
    runs = runs.reduce<Run[]>((acc, x) => {
      const prev = acc.at(-1)
      if (prev && prev.voice === x.voice) acc[acc.length - 1] = { ...prev, to: x.to, placedCount: prev.placedCount + x.placedCount, merged: prev.merged || x.merged }
      else acc.push(x)
      return acc
    }, [])
  }
  const confidentRun = (r: Run) => !r.merged && share(placed.slice(r.from, r.to + 1)) >= CONFIDENT_SHARE
  if (runs.length === 1) return { id: l.id, kind: 'assign', voice: runs[0].voice, confident: confidentRun(runs[0]) }
  return {
    id: l.id, kind: 'split',
    pieces: runs.map((r) => {
      const words = l.words.slice(r.from, r.to + 1)
      return { voice: r.voice, confident: confidentRun(r), startMs: words[0].startMs, endMs: words.at(-1)!.endMs, text: joinWords(words), words }
    }),
  }
}

function byTime(l: PlaceLine, regions: Region[], t: Pick<Thresholds, 'confident'>): LinePlan {
  const span = l.endMs - l.startMs
  const touching = regions.filter((r) => overlapMs(l, r) > Math.min(GRAZE_MS, span / 2))
  const voices = new Set(touching.map((r) => r.voice))
  if (voices.size !== 1 || voices.has(0)) return { id: l.id, kind: 'unassigned' }
  const voice = touching[0].voice
  const covered = touching.reduce((n, r) => n + overlapMs(l, r), 0)
  if (covered * 2 < span) return { id: l.id, kind: 'unassigned' }
  const sure = touching.filter((r) => !r.overlap && r.confidence >= t.confident).reduce((n, r) => n + overlapMs(l, r), 0)
  return { id: l.id, kind: 'assign', voice, confident: !touching.some((r) => r.overlap) && sure >= CONFIDENT_SHARE * span }
}

/** the plan for every line, in the order given; voices renumbered 1… by first speech among the lines, none empty */
export function placeLines(lines: PlaceLine[], regions: Region[], t: T): LinePlan[] {
  return placeAndNumber(lines, regions, t).plan
}

/** placeLines, with how the helper's voice numbers became the plan's (helper's → plan's) */
export function placeAndNumber(lines: PlaceLine[], all: Region[], t: T): { plan: LinePlan[]; order: Map<number, number> } {
  const edged = unsureEdges(all, t.edgeMs)
  const plan = lines.map((l) => {
    const regions = t.edgeMs && l.endMs - l.startMs < (t.edgeLineMs ?? 0) ? edged : all
    return l.words?.length ? byWords(l as PlaceLine & { words: SegmentWord[] }, regions, t) : byTime(l, regions, t)
  })
  const order = new Map<number, number>()
  const see = (v: number) => { if (!order.has(v)) order.set(v, order.size + 1) }
  const startOf = new Map(lines.map((l) => [l.id, l.startMs]))
  for (const p of [...plan].sort((a, b) => startOf.get(a.id)! - startOf.get(b.id)!)) {
    if (p.kind === 'assign') see(p.voice)
    else if (p.kind === 'split') p.pieces.forEach((x) => see(x.voice))
  }
  return {
    order,
    plan: plan.map((p) => p.kind === 'assign' ? { ...p, voice: order.get(p.voice)! }
      : p.kind === 'split' ? { ...p, pieces: p.pieces.map((x) => ({ ...x, voice: order.get(x.voice)! })) } : p),
  }
}
