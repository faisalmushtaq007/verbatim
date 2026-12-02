// specs/004-clinical-letters T008: letter storage, sign-off lock, cascade with the consultation (FR-010)
import { describe, expect, it } from 'vitest'
import { createLetter, deleteLetter, dismissOmitted, getLetter, letterSources, lettersTables, listLetters, replaceBody, setBody, signLetter } from '../../src/main/letters/store'
import { openStore } from '../../src/main/store'

function setup() {
  const store = openStore(':memory:')
  lettersTables(store.db)
  const m = store.createMeeting({ title: 'c', endedAt: 2000, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1000 })
  const make = (body = 'Dear [GP name],\n\n### Plan\n- Review in two weeks ⟦S1⟧') => createLetter(store.db, {
    meetingId: m.id, kind: 'gp', addressee: '', layoutVersion: 'gp-1', body,
    sources: [{ marker: 'S1', sectionId: 'plan', text: 'Review in two weeks', noteMarkers: ['L4'] }, { marker: 'S2', sectionId: 'pc', text: 'Low mood', noteMarkers: [] }],
  })
  return { store, m, make }
}

describe('letter storage', () => {
  it('creates, lists and reads a letter with its frozen sources', () => {
    const s = setup()
    const l = s.make()
    expect(l).toMatchObject({ kind: 'gp', form: 'assembled', edited: false, omitted: 0, signedAt: null, revision: 1, layoutVersion: 'gp-1' })
    expect(l.assembled).toBe(l.body)
    expect(listLetters(s.store.db, s.m.id).map((x) => x.id)).toEqual([l.id])
    expect(letterSources(s.store.db, l.id)).toEqual([
      { marker: 'S1', sectionId: 'plan', text: 'Review in two weeks', noteMarkers: ['L4'] },
      { marker: 'S2', sectionId: 'pc', text: 'Low mood', noteMarkers: [] }])
  })

  it('an edit is kept and marks the letter edited; a stale revision is refused', () => {
    const s = setup()
    const l = s.make()
    expect(setBody(s.store.db, l.id, 'Dear Dr A,', 1)).toEqual({ revision: 2, status: 'saved' })
    expect(getLetter(s.store.db, l.id)).toMatchObject({ body: 'Dear Dr A,', edited: true })
    expect(setBody(s.store.db, l.id, 'older', 1)).toEqual({ revision: 2, status: 'stale' })
    // a new version from the app keeps the assembled one and is not an edit
    expect(replaceBody(s.store.db, l.id, { body: 'Prose. ⟦S1⟧', form: 'prose', omitted: 2 })).toMatchObject({ form: 'prose', edited: false, omitted: 2, assembled: l.body })
    expect(dismissOmitted(s.store.db, l.id)?.omitted).toBe(0)
  })

  it('a signed-off letter refuses edits, new versions and deletion; sign-off is kept once', () => {
    const s = setup()
    const l = s.make()
    const signed = signLetter(s.store.db, l.id, 'dr', 5000)!
    expect(signed).toMatchObject({ signedAt: 5000, signedBy: 'dr' })
    expect(signLetter(s.store.db, l.id, 'someone else', 6000)).toMatchObject({ signedAt: 5000, signedBy: 'dr' })
    expect(setBody(s.store.db, l.id, 'changed', signed.revision).status).toBe('signed')
    replaceBody(s.store.db, l.id, { body: 'prose', form: 'prose', omitted: 0 })
    expect(getLetter(s.store.db, l.id)?.body).toBe(l.body)
    expect(deleteLetter(s.store.db, l.id)).toBe(false)
  })

  it('an unsigned letter can be deleted, with its sources', () => {
    const s = setup()
    const l = s.make()
    expect(deleteLetter(s.store.db, l.id)).toBe(true)
    expect(getLetter(s.store.db, l.id)).toBeUndefined()
    expect(s.store.db.prepare('SELECT COUNT(*) AS n FROM letter_sources').get()).toEqual({ n: 0 })
  })

  it('deleting the consultation removes its letters and their sources (retention and delete, FR-010)', () => {
    const s = setup()
    const a = s.make(), b = s.make()
    signLetter(s.store.db, b.id, 'dr')
    s.store.deleteMeeting(s.m.id)
    expect(getLetter(s.store.db, a.id)).toBeUndefined()
    expect(getLetter(s.store.db, b.id)).toBeUndefined()
    expect(s.store.db.prepare('SELECT COUNT(*) AS n FROM letter_sources').get()).toEqual({ n: 0 })
  })
})
