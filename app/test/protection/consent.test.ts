import { afterEach, describe, expect, it } from 'vitest'
import { clearPending, consentFor, consentTable, everyoneAgreed, hasPending, mayStart, saveConsent, setPending, takePending, validatePersons } from '../../src/main/protection/consent'
import { openStore } from '../../src/main/store'

afterEach(() => clearPending())
const patient = { role: 'patient', consented: true, method: 'verbal' } as const

describe('consent before capture (FR-005–FR-007)', () => {
  it('validates who was asked: a patient, a role, an answer and a method each', () => {
    expect(validatePersons([patient])).toEqual([patient])
    expect(validatePersons([])).toMatch(/everyone/)
    expect(validatePersons([{ role: 'carer', consented: true, method: 'verbal' }])).toMatch(/patient/)
    expect(validatePersons([{ role: 'patient', consented: 'yes', method: 'verbal' }])).toMatch(/role/)
    expect(validatePersons([{ role: 'doctor', consented: true, method: 'verbal' }])).toMatch(/role/)
    expect(everyoneAgreed([patient, { role: 'interpreter', consented: false, method: 'verbal' }])).toBe(false)
  })

  it('a new consultation starts only with pending consent, which is used once and expires', () => {
    const s = openStore(':memory:'); consentTable(s.db)
    expect(mayStart(s.db, 'new')).toBe(false)
    setPending({ persons: [patient], clinician: 'dr', wordingVersion: 'v1' }, 1000)
    expect(mayStart(s.db, 'new', undefined, 2000)).toBe(true)
    expect(hasPending(1000 + 16 * 60_000)).toBe(false)
    expect(takePending(2000)?.persons).toEqual([patient])
    expect(takePending(2000)).toBeUndefined()
  })

  it('an existing consultation resumes only with its own recorded consent', () => {
    const s = openStore(':memory:'); consentTable(s.db)
    const m = s.createMeeting({ title: 'x', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 })
    setPending({ persons: [patient], clinician: 'dr', wordingVersion: 'v1' })
    expect(mayStart(s.db, 'resume', m.id)).toBe(false)
    saveConsent(s.db, { meetingId: m.id, persons: [patient], recordedAt: 5, clinician: 'dr', wordingVersion: 'v1' })
    expect(mayStart(s.db, 'resume', m.id)).toBe(true)
    expect(consentFor(s.db, m.id)).toEqual({ meetingId: m.id, persons: [patient], recordedAt: 5, clinician: 'dr', wordingVersion: 'v1' })
    s.deleteMeeting(m.id)
    expect(consentFor(s.db, m.id)).toBeUndefined()
  })
})
