import { describe, expect, it } from 'vitest'
import { applySuggestions, clinicianCertain, confirmAll, effectiveRoles, isTwoTrack, rolesTables, setLineRole, setSpeakerRole, speakerKey, trackMode } from '../../src/main/notes/roles'
import { AUDIO_SPEAKER } from '../../src/shared/audioUpload'
import { applyPlan } from '../../src/main/diarize/apply'
import { diarizeTables } from '../../src/main/diarize/tables'
import { VOICE_SPEAKER, VOICE_UNASSIGNED } from '../../src/shared/voices'
import { openStore } from '../../src/main/store'

function consult(tracks: Array<'me' | 'them'>) {
  const store = openStore(':memory:'); rolesTables(store.db)
  const m = store.createMeeting({ title: 'c', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 })
  store.addSegments(tracks.map((track, i) => ({ meetingId: m.id, track, startMs: i * 1000, endMs: i * 1000 + 900, text: `line ${i}`, speaker: null })))
  return { store, id: m.id, segs: store.segments(m.id) }
}

describe('speaker roles (FR-009–FR-011)', () => {
  it('telehealth: microphone is the clinician, the call is the patient, both certain', () => {
    const { store, id, segs } = consult(['me', 'them'])
    const r = effectiveRoles(store.db, id, segs)
    expect([...r.values()]).toEqual([{ role: 'clinician', status: 'mic' }, { role: 'patient', status: 'mic' }])
    expect(clinicianCertain(r.get(segs[0].id))).toBe(true)
  })

  it('one microphone: lines start unassigned; suggestions are not certain until confirmed', () => {
    const { store, id, segs } = consult(['me', 'me', 'me'])
    expect([...effectiveRoles(store.db, id, segs).values()].every((r) => r.role === 'unassigned')).toBe(true)
    applySuggestions(store.db, id, segs, new Map([[segs[0].id, 'clinician'], [segs[1].id, 'patient']]))
    let r = effectiveRoles(store.db, id, segs)
    expect(r.get(segs[0].id)).toEqual({ role: 'clinician', status: 'suggested' })
    expect(clinicianCertain(r.get(segs[0].id))).toBe(false)
    expect(confirmAll(store.db, id, segs)).toBe(2)
    r = effectiveRoles(store.db, id, segs)
    expect(clinicianCertain(r.get(segs[0].id))).toBe(true)
    expect(r.get(segs[2].id)?.role).toBe('unassigned')
  })

  it('a line override beats the speaker role; suggestions never replace a confirmed role', () => {
    const { store, id, segs } = consult(['me', 'them'])
    setSpeakerRole(store.db, id, speakerKey(segs[1]), { role: 'other', otherRole: 'carer', status: 'confirmed' })
    expect(effectiveRoles(store.db, id, segs).get(segs[1].id)).toEqual({ role: 'other', otherRole: 'carer', status: 'confirmed' })
    setLineRole(store.db, segs[1].id, { role: 'patient', status: 'confirmed' })
    expect(effectiveRoles(store.db, id, segs).get(segs[1].id)?.role).toBe('patient')
    expect(applySuggestions(store.db, id, segs, new Map([[segs[1].id, 'clinician']]))).toBe(0)
    expect(() => setLineRole(store.db, segs[0].id, { role: 'doctor' as never, status: 'confirmed' })).toThrow()
  })
})

describe('track mode (feature 007, research R8)', () => {
  const line = (track: 'me' | 'them', speaker: string | null = null) => ({ track, speaker })
  it('one microphone, or an imported file, is a single track; a call heard on the other side is two', () => {
    expect(trackMode([line('me'), line('me')])).toBe('single')
    expect(trackMode([line('them', AUDIO_SPEAKER), line('them', AUDIO_SPEAKER)])).toBe('single')
    expect(trackMode([line('me'), line('them')])).toBe('two-track')
    expect(trackMode([line('me'), line('them', 'Dr Ade')])).toBe('two-track')
    expect(trackMode([])).toBe('single')
    expect(isTwoTrack([line('them', AUDIO_SPEAKER)])).toBe(false)
    // an imported file after grouping: its lines carry voices, still one track
    expect(trackMode([line('them', VOICE_SPEAKER(1)), line('them', VOICE_UNASSIGNED)])).toBe('single')
    expect(trackMode([line('me', VOICE_SPEAKER(2)), line('them')])).toBe('two-track')
  })

  it('lines of an imported file are no longer taken for the patient on a call: they start unassigned', () => {
    const store = openStore(':memory:'); rolesTables(store.db)
    const m = store.createMeeting({ title: 'c', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 })
    store.addSegments([0, 1].map((i) => ({ meetingId: m.id, track: 'them' as const, startMs: i * 1000, endMs: i * 1000 + 900, text: `line ${i}`, speaker: AUDIO_SPEAKER })))
    const segs = store.segments(m.id)
    expect([...effectiveRoles(store.db, m.id, segs).values()].map((r) => r.role)).toEqual(['unassigned', 'unassigned'])
  })
})

describe('voice roles (feature 007 US2, FR-005–FR-008)', () => {
  /** a grouped one-microphone consultation: lines 0, 1 Speaker 1 (line 1 not confident), line 2 Speaker 2, line 3 Unassigned */
  function grouped() {
    const store = openStore(':memory:'); rolesTables(store.db); diarizeTables(store)
    const m = store.createMeeting({ title: 'c', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 })
    store.addSegments([0, 1, 2, 3].map((i) => ({ meetingId: m.id, track: 'me' as const, startMs: i * 1000, endMs: i * 1000 + 900, text: `line ${i}`, speaker: 'me' })))
    const ids = store.segments(m.id).map((s) => s.id)
    applyPlan(store.db, m.id, [
      { id: ids[0], kind: 'assign', voice: 1, confident: true }, { id: ids[1], kind: 'assign', voice: 1, confident: false },
      { id: ids[2], kind: 'assign', voice: 2, confident: true }, { id: ids[3], kind: 'unassigned' },
    ], { voices: 2, modelId: 'm' })
    const segs = store.segments(m.id)
    const roles = () => [...effectiveRoles(store.db, m.id, store.segments(m.id)).values()]
    return { store, id: m.id, segs, roles, key: (n: number) => speakerKey({ track: 'me', speaker: VOICE_SPEAKER(n) }) }
  }

  it('a voice labelled once labels its lines; a line placed without confidence stays suggested and is not certain', () => {
    const { store, id, roles, key } = grouped()
    setSpeakerRole(store.db, id, key(1), { role: 'clinician', status: 'confirmed' })
    setSpeakerRole(store.db, id, key(2), { role: 'patient', status: 'confirmed' })
    expect(roles()).toEqual([
      { role: 'clinician', status: 'confirmed' }, { role: 'clinician', status: 'suggested' },
      { role: 'patient', status: 'confirmed' }, { role: 'unassigned', status: 'suggested' },
    ])
    expect(roles().map(clinicianCertain)).toEqual([true, false, false, false])
  })

  it('a line changed on its own keeps its label when the voice is relabelled', () => {
    const { store, id, segs, roles, key } = grouped()
    setSpeakerRole(store.db, id, key(1), { role: 'clinician', status: 'confirmed' })
    setLineRole(store.db, segs[0].id, { role: 'other', otherRole: 'carer', status: 'confirmed' })
    setSpeakerRole(store.db, id, key(1), { role: 'patient', status: 'confirmed' })
    expect(roles().slice(0, 2)).toEqual([{ role: 'other', otherRole: 'carer', status: 'confirmed' }, { role: 'patient', status: 'suggested' }])
  })

  it('Unassigned is not a voice: it cannot be given a role', () => {
    const { store, id } = grouped()
    expect(() => setSpeakerRole(store.db, id, speakerKey({ track: 'me', speaker: VOICE_UNASSIGNED }), { role: 'patient', status: 'confirmed' })).toThrow()
  })

  it('Confirm all confirms the suggested voices, and the lines placed without confidence that have a role', () => {
    const { store, id, segs, roles, key } = grouped()
    setSpeakerRole(store.db, id, key(1), { role: 'clinician', status: 'suggested' })
    setSpeakerRole(store.db, id, key(2), { role: 'patient', status: 'suggested' })
    expect(confirmAll(store.db, id, segs)).toBe(3)
    expect(roles().map((r) => r.status)).toEqual(['confirmed', 'confirmed', 'confirmed', 'suggested'])
    expect(store.db.prepare('SELECT status FROM speaker_roles WHERE meeting_id = ? ORDER BY speaker_key').all(id)).toEqual([{ status: 'confirmed' }, { status: 'confirmed' }])
    // the voice still decides for its confident lines: relabelling it moves them, not the line confirmed on its own
    setSpeakerRole(store.db, id, key(1), { role: 'patient', status: 'confirmed' })
    expect(roles().slice(0, 2).map((r) => r.role)).toEqual(['patient', 'clinician'])
  })
})
