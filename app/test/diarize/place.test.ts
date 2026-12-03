import { describe, expect, it } from 'vitest'
import { placeLines, type PlaceLine } from '../../src/main/diarize/place'
import type { Region } from '../../src/main/diarize/helper'

const T = { confident: 0.2 }
const r = (startMs: number, endMs: number, voice: number, o: Partial<Region> = {}): Region => ({ startMs, endMs, voice, overlap: false, confidence: 0.9, ...o })
/** a line of words, 400 ms each from `at`, 100 ms apart */
function line(id: number, at: number, text: string, o: { noWords?: boolean } = {}): PlaceLine {
  const ws = text.split(' ').map((t, i) => ({ text: ` ${t}`, startMs: at + i * 500, endMs: at + i * 500 + 400 }))
  return { id, startMs: at, endMs: ws.at(-1)!.endMs, text, ...(o.noWords ? {} : { words: ws }) }
}

describe('placing lines in voices (research R4, FR-001a, FR-003)', () => {
  it('a word takes the voice of the region covering most of it; a line of one voice takes it, confidently', () => {
    const plan = placeLines([line(1, 0, 'How are you today'), line(2, 3000, 'Not too bad thanks')], [r(0, 2100, 1), r(2900, 5000, 2)], T)
    expect(plan).toEqual([{ id: 1, kind: 'assign', voice: 1, confident: true }, { id: 2, kind: 'assign', voice: 2, confident: true }])
  })

  it('voices are numbered by first speech among the lines, with no empty voice', () => {
    // voice 1 speaks only in overlap: it has no line of its own, so the voice that has lines is Speaker 1
    const plan = placeLines([line(1, 1000, 'Hello there')], [r(0, 900, 1, { overlap: true }), r(900, 2000, 2)], T)
    expect(plan).toEqual([{ id: 1, kind: 'assign', voice: 1, confident: true }])
  })

  it('words in overlap, in an unplaced voice (beyond the cap) or outside every region are unplaced; too few placed → not confident', () => {
    const plan = placeLines([line(1, 0, 'one two three four five')], [r(0, 900, 1), r(900, 2500, 1, { overlap: true })], T)
    expect(plan).toEqual([{ id: 1, kind: 'assign', voice: 1, confident: false }])
    expect(placeLines([line(2, 0, 'one two')], [r(0, 1000, 0)], T)).toEqual([{ id: 2, kind: 'unassigned' }])
    expect(placeLines([line(3, 10_000, 'one two')], [r(0, 1000, 1)], T)).toEqual([{ id: 3, kind: 'unassigned' }])
  })

  it('a low-confidence region still gives its voice, but never a confident one (FR-008)', () => {
    expect(placeLines([line(1, 0, 'one two three')], [r(0, 1500, 1, { confidence: 0.05 })], T)).toEqual([{ id: 1, kind: 'assign', voice: 1, confident: false }])
    expect(placeLines([line(1, 0, 'one two three')], [r(0, 1500, 1, { confidence: -2 })], T)).toEqual([{ id: 1, kind: 'assign', voice: 1, confident: false }])
  })

  it('four of five words placed is enough for a confident line; three is not', () => {
    expect(placeLines([line(1, 0, 'a b c d e')], [r(0, 1950, 1)], T)[0]).toMatchObject({ confident: true })
    expect(placeLines([line(1, 0, 'a b c d e')], [r(0, 1450, 1)], T)[0]).toMatchObject({ confident: false })
  })

  it('a question and its answer in one line are split at the word boundary, text and order kept', () => {
    const plan = placeLines([line(7, 0, 'Are you sleeping? Not really')], [r(0, 1450, 1), r(1450, 3000, 2)], T)
    expect(plan).toHaveLength(1)
    expect(plan[0]).toMatchObject({ id: 7, kind: 'split' })
    const pieces = (plan[0] as Extract<typeof plan[0], { kind: 'split' }>).pieces
    expect(pieces.map((p) => [p.voice, p.text, p.startMs, p.endMs, p.confident])).toEqual([[1, 'Are you sleeping?', 0, 1400, true], [2, 'Not really', 1500, 2400, true]])
    expect(pieces.flatMap((p) => p.words.map((w) => w.text.trim())).join(' ')).toBe('Are you sleeping? Not really')
  })

  it('a run of one word is merged into its neighbour, and that line is not confident', () => {
    const plan = placeLines([line(1, 0, 'one two three four')], [r(0, 1450, 1), r(1450, 1950, 2), r(1950, 3000, 1)], T)
    expect(plan).toEqual([{ id: 1, kind: 'assign', voice: 1, confident: false }])
    const two = placeLines([line(2, 0, 'Okay yes and then I left')], [r(0, 450, 2), r(450, 3000, 1)], T)
    expect(two).toEqual([{ id: 2, kind: 'assign', voice: 1, confident: false }])
  })

  it('an unplaced word between two voices stays with the words before it', () => {
    const plan = placeLines([line(1, 0, 'a b c d e')], [r(0, 950, 1), r(1100, 1350, 1, { overlap: true }), r(1450, 2500, 2)], T)
    const pieces = (plan[0] as Extract<typeof plan[0], { kind: 'split' }>).pieces
    expect(pieces.map((p) => p.text)).toEqual(['a b c', 'd e'])
  })

  it('a line without word times (recorded before this feature) is placed by its time and never split', () => {
    expect(placeLines([line(1, 0, 'one two three', { noWords: true })], [r(0, 2000, 1)], T)).toEqual([{ id: 1, kind: 'assign', voice: 1, confident: true }])
    expect(placeLines([line(2, 0, 'one two three', { noWords: true })], [r(0, 700, 1), r(700, 2000, 2)], T)).toEqual([{ id: 2, kind: 'unassigned' }])
    expect(placeLines([line(3, 0, 'one two three', { noWords: true })], [r(0, 2000, 1, { confidence: 0 })], T)).toEqual([{ id: 3, kind: 'assign', voice: 1, confident: false }])
  })

  it('one voice found: every line is Speaker 1, there is no Speaker 2', () => {
    const plan = placeLines([line(1, 0, 'a b'), line(2, 2000, 'c d')], [r(0, 3000, 1)], T)
    expect(plan.map((p) => p.kind === 'assign' && p.voice)).toEqual([1, 1])
  })

  it('a short reply at the edge of another voice\'s region is placed there, but not confidently (edgeMs)', () => {
    // the doctor's region runs on over the patient's quick "Yes please": the segmentation found no patient region there
    const E = { ...T, edgeMs: 800, edgeLineMs: 2000 }
    const lines = [line(1, 1000, 'Shall I go on'), line(2, 3000, 'Yes please')]
    expect(placeLines(lines, [r(0, 3900, 1)], E)).toEqual([{ id: 1, kind: 'assign', voice: 1, confident: true }, { id: 2, kind: 'assign', voice: 1, confident: false }])
    // without edgeMs, as before: both confident
    expect(placeLines(lines, [r(0, 3900, 1)], T)).toEqual([{ id: 1, kind: 'assign', voice: 1, confident: true }, { id: 2, kind: 'assign', voice: 1, confident: true }])
  })

  it('only short lines lose confidence at a region\'s edge: a whole turn filling its region stays confident', () => {
    const E = { ...T, edgeMs: 500, edgeLineMs: 2000 }
    expect(placeLines([line(1, 0, 'one two three four five six')], [r(0, 2900, 1)], E)).toEqual([{ id: 1, kind: 'assign', voice: 1, confident: true }])
    expect(placeLines([line(2, 0, 'one two three four five six', { noWords: true })], [r(0, 2900, 1)], E)).toEqual([{ id: 2, kind: 'assign', voice: 1, confident: true }])
    expect(placeLines([line(3, 0, 'yes mm', { noWords: true })], [r(0, 900, 1)], E)).toEqual([{ id: 3, kind: 'assign', voice: 1, confident: false }])
    // a short line well inside its region is confident
    expect(placeLines([line(4, 2000, 'yes mm', { noWords: true })], [r(0, 6000, 1)], E)).toEqual([{ id: 4, kind: 'assign', voice: 1, confident: true }])
  })
})
