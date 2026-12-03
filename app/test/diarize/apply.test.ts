import { describe, expect, it } from 'vitest'
import { applyPlan } from '../../src/main/diarize/apply'
import { diarizeTables, wordsOf } from '../../src/main/diarize/tables'
import type { LinePlan } from '../../src/main/diarize/place'
import { effectiveRoles, rolesTables, setLineRole, setSpeakerRole, speakerKey } from '../../src/main/notes/roles'
import { sourcesTable } from '../../src/main/notes/sources'
import { openStore } from '../../src/main/store'
import { VOICE_SPEAKER, VOICE_UNASSIGNED } from '../../src/shared/voices'

const w = (text: string, startMs: number) => ({ text: ` ${text}`, startMs, endMs: startMs + 400 })
function consult() {
  const store = openStore(':memory:'); rolesTables(store.db); diarizeTables(store); sourcesTable(store.db)
  const m = store.createMeeting({ title: 'c', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 })
  store.addSegments([
    { meetingId: m.id, track: 'me', startMs: 0, endMs: 900, text: 'Hello there', speaker: 'me', words: [w('Hello', 0), w('there', 500)] },
    { meetingId: m.id, track: 'me', startMs: 1000, endMs: 3400, text: 'Are you sleeping? Not really', speaker: 'me',
      words: [w('Are', 1000), w('you', 1500), w('sleeping?', 2000), w('Not', 2500), w('really', 3000)] },
    { meetingId: m.id, track: 'me', startMs: 4000, endMs: 4400, text: 'Hmm', speaker: 'me', words: [w('Hmm', 4000)] },
  ])
  return { store, id: m.id, segs: store.segments(m.id) }
}
const split = (id: number, words: ReturnType<typeof w>[][]): LinePlan => ({ id, kind: 'split', pieces: words.map((ws, i) => ({ voice: i + 1, confident: true, startMs: ws[0].startMs, endMs: ws.at(-1)!.endMs, text: ws.map((x) => x.text).join('').trim(), words: ws })) })
const run = { voices: 2, modelId: 'nemo-titanet-small' }
const lineVoices = (store: ReturnType<typeof openStore>) => store.db.prepare('SELECT segment_id, voice, confident, split_from FROM line_voices ORDER BY segment_id').all()
const search = (store: ReturnType<typeof openStore>, q: string) => (store.db.prepare('SELECT rowid FROM segments_fts WHERE segments_fts MATCH ?').all(q) as { rowid: number }[]).map((r) => Number(r.rowid))

describe('applying a grouping plan (data-model "Apply step")', () => {
  it('writes each line its voice or Unassigned, and records the run', () => {
    const { store, id, segs } = consult()
    const counts = applyPlan(store.db, id, [
      { id: segs[0].id, kind: 'assign', voice: 1, confident: true },
      { id: segs[1].id, kind: 'assign', voice: 2, confident: false },
      { id: segs[2].id, kind: 'unassigned' },
    ], run, { now: 5 })
    expect(store.segments(id).map((s) => s.speaker)).toEqual([VOICE_SPEAKER(1), VOICE_SPEAKER(2), VOICE_UNASSIGNED])
    expect(lineVoices(store)).toEqual([
      { segment_id: segs[0].id, voice: 1, confident: 1, split_from: null },
      { segment_id: segs[1].id, voice: 2, confident: 0, split_from: null },
      { segment_id: segs[2].id, voice: null, confident: 0, split_from: null },
    ])
    expect(store.db.prepare('SELECT state, progress, reason, voices, model_id, matched, updated_at FROM diarization_runs WHERE meeting_id = ?').get(id))
      .toEqual({ state: 'done', progress: 100, reason: null, voices: 2, model_id: 'nemo-titanet-small', matched: 0, updated_at: 5 })
    expect(counts).toEqual({ lines: 3, unassigned: 1, split: 0 })
  })

  it('a split line becomes its pieces: text and order kept, times and words from the pieces, still found by search', () => {
    const { store, id, segs } = consult()
    const orig = segs[1]
    const counts = applyPlan(store.db, id, [split(orig.id, [[w('Are', 1000), w('you', 1500), w('sleeping?', 2000)], [w('Not', 2500), w('really', 3000)]])], run)
    const after = store.segments(id)
    expect(after.map((s) => [s.text, s.startMs, s.endMs, s.speaker, s.track])).toEqual([
      ['Hello there', 0, 900, 'me', 'me'],
      ['Are you sleeping?', 1000, 2400, VOICE_SPEAKER(1), 'me'],
      ['Not really', 2500, 3400, VOICE_SPEAKER(2), 'me'],
      ['Hmm', 4000, 4400, 'me', 'me'],
    ])
    expect(after.some((s) => s.id === orig.id)).toBe(false)
    expect(wordsOf(store.db, after[2].id).map((x) => x.text.trim())).toEqual(['Not', 'really'])
    expect(wordsOf(store.db, orig.id)).toEqual([])
    expect((lineVoices(store) as Array<{ split_from: number }>).map((r) => r.split_from)).toEqual([orig.id, orig.id])
    expect(search(store, 'really')).toEqual([after[2].id])
    expect(search(store, 'sleeping')).toEqual([after[1].id])
    expect(counts).toMatchObject({ split: 1, lines: 2 })
  })

  it('a line the clinician already labelled, or one a draft cites, is never split: it becomes Unassigned', () => {
    const { store, id, segs } = consult()
    setLineRole(store.db, segs[1].id, { role: 'patient', status: 'confirmed' })
    applyPlan(store.db, id, [split(segs[1].id, [[w('Are', 1000)], [w('Not', 2500)]]), split(segs[0].id, [[w('Hello', 0)], [w('there', 500)]])], run, { keep: new Set([segs[0].id]) })
    const after = store.segments(id)
    expect(after).toHaveLength(3)
    expect(after.slice(0, 2).map((s) => s.speaker)).toEqual([VOICE_UNASSIGNED, VOICE_UNASSIGNED])
    expect(store.db.prepare('SELECT role FROM line_roles WHERE segment_id = ?').get(segs[1].id)).toEqual({ role: 'patient' })
  })

  it('all or nothing: an error leaves the transcript as it was', () => {
    const { store, id, segs } = consult()
    const before = store.segments(id)
    expect(() => applyPlan(store.db, id, [{ id: segs[0].id, kind: 'assign', voice: 1, confident: true }, { id: segs[1].id, kind: 'assign', voice: 99, confident: true }], run)).toThrow()
    expect(store.segments(id)).toEqual(before)
    expect(lineVoices(store)).toEqual([])
    expect(store.db.prepare('SELECT COUNT(*) AS n FROM diarization_runs').get()).toEqual({ n: 0 })
  })

  it('grouping again (FR-009a): the clinician\'s confirmed labels stay on their lines; old voices and their labels go', () => {
    const { store, id, segs } = consult()
    applyPlan(store.db, id, [
      { id: segs[0].id, kind: 'assign', voice: 1, confident: true },
      { id: segs[1].id, kind: 'assign', voice: 1, confident: false },
      { id: segs[2].id, kind: 'assign', voice: 2, confident: true },
    ], run)
    const key = (n: number) => speakerKey({ track: 'me', speaker: VOICE_SPEAKER(n) })
    setSpeakerRole(store.db, id, key(1), { role: 'clinician', status: 'confirmed' })
    setSpeakerRole(store.db, id, key(2), { role: 'patient', status: 'suggested' })
    // now the voices come out the other way round
    const again = store.segments(id)
    applyPlan(store.db, id, [
      { id: again[0].id, kind: 'assign', voice: 2, confident: true },
      { id: again[1].id, kind: 'assign', voice: 2, confident: true },
      { id: again[2].id, kind: 'assign', voice: 1, confident: true },
    ], run, { rerun: true })
    const roles = effectiveRoles(store.db, id, store.segments(id))
    // line 0 was confirmed through its voice and placed with confidence: it keeps Clinician, now on its own
    expect(roles.get(again[0].id)).toEqual({ role: 'clinician', status: 'confirmed' })
    // line 1 was only suggested (placed without confidence), line 2's voice only suggested: both start again
    expect(roles.get(again[1].id)).toEqual({ role: 'unassigned', status: 'suggested' })
    expect(roles.get(again[2].id)).toEqual({ role: 'unassigned', status: 'suggested' })
    expect(store.db.prepare('SELECT COUNT(*) AS n FROM speaker_roles WHERE meeting_id = ?').get(id)).toEqual({ n: 0 })
  })

  it('grouping again never splits a line the draft cites', () => {
    const { store, id, segs } = consult()
    store.db.prepare("INSERT INTO draft_sources (meeting_id, marker, segment_id, role) VALUES (?, 'L2', ?, 'patient')").run(id, segs[1].id)
    applyPlan(store.db, id, [split(segs[1].id, [[w('Are', 1000)], [w('Not', 2500)]])], run, { rerun: true })
    expect(store.segments(id).map((s) => s.id)).toContain(segs[1].id)
    expect(store.segments(id).find((s) => s.id === segs[1].id)!.speaker).toBe(VOICE_UNASSIGNED)
  })
})
