import { describe, expect, it } from 'vitest'
import { diarizeTables, wordsOf } from '../../src/main/diarize/tables'
import { rolesTables } from '../../src/main/notes/roles'
import { openStore } from '../../src/main/store'
import { AUDIO_SPEAKER } from '../../src/shared/audioUpload'

const words = [{ text: 'How', startMs: 0, endMs: 200 }, { text: 'are', startMs: 210, endMs: 300 }, { text: 'you?', startMs: 310, endMs: 600 }]

function store(clinical = true) {
  const s = openStore(':memory:')
  if (clinical) { rolesTables(s.db); diarizeTables(s) }
  const m = s.createMeeting({ title: 'c', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 })
  return { s, id: m.id }
}
const tables = (s: ReturnType<typeof openStore>) => (s.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name)

describe('voice grouping storage (feature 007, data-model.md)', () => {
  it('the clinical store has segment_words, line_voices and diarization_runs; upstream has none of them', () => {
    expect(tables(store().s)).toEqual(expect.arrayContaining(['segment_words', 'line_voices', 'diarization_runs']))
    expect(tables(store(false).s)).not.toContain('segment_words')
  })

  it('keeps word times for microphone and imported-file lines, not for the call side of a telehealth consultation', () => {
    const { s, id } = store()
    s.addSegments([
      { meetingId: id, track: 'me', startMs: 0, endMs: 600, text: 'How are you?', speaker: 'me', words },
      { meetingId: id, track: 'them', startMs: 700, endMs: 900, text: 'Fine', speaker: AUDIO_SPEAKER, words: [{ text: 'Fine', startMs: 700, endMs: 900 }] },
      { meetingId: id, track: 'them', startMs: 1000, endMs: 1200, text: 'Hello', speaker: null, words: [{ text: 'Hello', startMs: 1000, endMs: 1200 }] },
    ])
    const [me, file, call] = s.segments(id)
    expect(wordsOf(s.db, me.id)).toEqual(words)
    expect(wordsOf(s.db, file.id)).toHaveLength(1)
    expect(wordsOf(s.db, call.id)).toEqual([])
  })

  it('upstream keeps no words at all', () => {
    const { s, id } = store(false)
    s.addSegments([{ meetingId: id, track: 'me', startMs: 0, endMs: 600, text: 'How are you?', speaker: 'me', words }])
    expect(s.segments(id)).toHaveLength(1)
  })

  it('words come along when a re-transcription draft is committed', () => {
    const { s, id } = store()
    s.addTranscriptionDraft(id, [{ meetingId: id, track: 'me', startMs: 0, endMs: 600, text: 'How are you?', speaker: 'me', words }])
    s.commitTranscriptionDraft(id)
    expect(wordsOf(s.db, s.segments(id)[0].id)).toEqual(words)
  })

  it('everything goes with its line and its consultation', () => {
    const { s, id } = store()
    s.addSegments([{ meetingId: id, track: 'me', startMs: 0, endMs: 600, text: 'How are you?', speaker: 'me', words }])
    const seg = s.segments(id)[0]
    s.db.prepare('INSERT INTO line_voices (segment_id, voice, confident) VALUES (?, 1, 1)').run(seg.id)
    s.db.prepare("INSERT INTO diarization_runs (meeting_id, state, progress, voices, updated_at) VALUES (?, 'done', 100, 1, 0)").run(id)
    s.deleteMeeting(id)
    for (const t of ['segment_words', 'line_voices', 'diarization_runs']) expect((s.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n).toBe(0)
  })
})
