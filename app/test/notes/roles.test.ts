import { describe, expect, it } from 'vitest'
import { applySuggestions, clinicianCertain, confirmAll, effectiveRoles, rolesTables, setLineRole, setSpeakerRole, speakerKey } from '../../src/main/notes/roles'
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
