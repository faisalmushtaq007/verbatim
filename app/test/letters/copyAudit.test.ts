// specs/004-clinical-letters T028 (and the letters service): sign-off gate, copy warning, audit with counts only
import { describe, expect, it } from 'vitest'
import { createLetters } from '../../src/main/letters'
import { DEFAULT_LETTER_LAYOUTS } from '../../src/main/letters/layout'
import { lettersTables } from '../../src/main/letters/store'
import { FakeEngine } from '../../src/main/notes/fake'
import { DEFAULT_NOTE_TEMPLATE } from '../../src/main/notes/noteTemplate'
import { signOff, signOffTable } from '../../src/main/protection/signoff'
import { openStore } from '../../src/main/store'
import { NOTE } from './fixtures'

function setup(answer?: (prompt: string) => Promise<string>) {
  const store = openStore(':memory:')
  signOffTable(store.db); lettersTables(store.db)
  const m = store.createMeeting({ title: 'c', endedAt: Date.parse('2026-12-02T03:00:00Z'), eventId: null, app: null, attendees: [], state: 'done', startedAt: Date.parse('2026-12-02T02:00:00Z') })
  const audit: Array<{ action: string; id: string; counts?: Record<string, number> }> = []
  const clip: Array<{ text: string; html: string }> = []
  const letters = createLetters({
    db: store.db, meeting: (id) => store.meeting(id), note: () => NOTE, signedOff: (id) => {
      const r = store.db.prepare('SELECT signed_at, signed_by FROM signoffs WHERE meeting_id = ?').get(id) as { signed_at: number; signed_by: string } | undefined
      return r ? { at: r.signed_at, by: r.signed_by } : undefined
    },
    policy: () => ({ noteTemplate: DEFAULT_NOTE_TEMPLATE, letterLayouts: DEFAULT_LETTER_LAYOUTS }), user: () => 'Dr B. Smith',
    audit: (action, id, counts) => audit.push({ action, id, ...(counts ? { counts } : {}) }),
    draftSources: () => [{ marker: 'L2', text: 'I have been feeling low for about two months', role: 'patient', startMs: 4000 }],
    run: async (_id, job) => job({ contextSize: 8192, count: async (t: string[]) => t.map(() => 1), chat: async (p: string) => (answer ? answer(p) : fakeAnswer(p)) } as never, new AbortController().signal),
    write: async (d) => { clip.push(d) },
  })
  return { store, m, letters, audit, clip }
}

/** the fake notes engine's prose letter (as e2e sees it) */
async function fakeAnswer(prompt: string): Promise<string> {
  process.env.VERBATIM_FAKE_LLM_MS = '0'
  return new FakeEngine().chat({ messages: [{ role: 'user', content: prompt }] } as never, () => {})
}

describe('letters service', () => {
  it('no letter until the note is signed off (FR-014)', () => {
    const s = setup()
    expect(s.letters.create(s.m.id, 'gp', 'Dr A. Nguyen')).toEqual({ error: 'not-signed-off' })
    expect(s.audit).toEqual([])
  })

  it('an unsigned letter copies with the warning first and no markers; signed copies clean (FR-009)', async () => {
    const s = setup()
    signOff(s.store.db, s.m.id, 'Dr B. Smith')
    const l = s.letters.create(s.m.id, 'gp', 'Dr A. Nguyen') as { id: string; body: string }
    expect(l.body).toContain('whom I saw on 2 December 2026')
    expect(await s.letters.copy(l.id)).toBe('copied')
    expect(s.clip[0].text.startsWith('UNREVIEWED DRAFT — not checked by the clinician\n\nDear Dr A. Nguyen,')).toBe(true)
    expect(s.clip[0].text).not.toMatch(/⟦|⟧|letter:/)
    expect(s.clip[0].html).toContain('UNREVIEWED DRAFT')
    s.letters.signOff(l.id)
    expect(await s.letters.copy(l.id)).toBe('copied')
    expect(s.clip[1].text.startsWith('Dear Dr A. Nguyen,')).toBe(true)
    expect(s.clip[1].text).not.toMatch(/⟦|UNREVIEWED/)
  })

  it('audits drafted, copied and signed off with counts only: no letter words, addressee or placeholders (FR-011, SC-005)', async () => {
    const s = setup()
    signOff(s.store.db, s.m.id, 'Dr B. Smith')
    const l = s.letters.create(s.m.id, 'gp', 'Dr A. Nguyen') as { id: string }
    await s.letters.prose(l.id)
    await s.letters.copy(l.id)
    s.letters.signOff(l.id)
    s.letters.signOff(l.id)
    expect(s.audit.map((a) => a.action)).toEqual(['letter.drafted', 'letter.drafted', 'letter.copied', 'letter.signed_off'])
    expect(s.audit.map((a) => a.counts)).toEqual([{ prose: 0 }, { prose: 1 }, { unreviewed: 1 }, undefined])
    const text = JSON.stringify(s.audit)
    for (const w of ['Nguyen', 'Smith', 'Patient', 'sertraline', 'low', 'CBT', 'GP']) expect(text).not.toContain(w)
  })

  it('prose: invented recommendation removed, dropped Plan item restored, assembled restorable (FR-016, FR-016a)', async () => {
    const s = setup()
    signOff(s.store.db, s.m.id, 'Dr B. Smith')
    const l = s.letters.create(s.m.id, 'gp', 'Dr A. Nguyen') as { id: string; body: string }
    const p = await s.letters.prose(l.id) as { body: string; form: string }
    expect(p.form).toBe('prose')
    expect(p.body).not.toMatch(/lithium|recommend|Dear Doctor|Kind regards/i)
    expect(p.body).toContain('Review in four weeks ⟦S8,restored⟧')
    expect(p.body.startsWith('Dear Dr A. Nguyen,')).toBe(true)
    const back = s.letters.restoreAssembled(l.id) as { body: string; form: string }
    expect(back).toMatchObject({ body: l.body, form: 'assembled' })
  })

  it('prose and restore ask before replacing the clinician\'s edits (FR-007)', async () => {
    const s = setup()
    signOff(s.store.db, s.m.id, 'Dr B. Smith')
    const l = s.letters.create(s.m.id, 'gp', 'Dr A. Nguyen') as { id: string; body: string; revision: number }
    s.letters.setBody(l.id, `${l.body}\n\nMy own words.`, l.revision)
    expect(await s.letters.prose(l.id)).toEqual({ error: 'edited' })
    expect(s.letters.restoreAssembled(l.id)).toEqual({ error: 'edited' })
    expect((await s.letters.prose(l.id, true) as { form: string }).form).toBe('prose')
  })

  it('a model failure keeps the letter as it was', async () => {
    const s = setup(async () => { throw new Error('out of memory') })
    signOff(s.store.db, s.m.id, 'Dr B. Smith')
    const l = s.letters.create(s.m.id, 'gp', '') as { id: string; body: string }
    expect(await s.letters.prose(l.id)).toEqual({ error: 'model' })
    expect(s.letters.list(s.m.id)[0]).toMatchObject({ body: l.body, form: 'assembled', writing: false })
  })

  it('a signed-off letter refuses edits, prose, restore and delete', async () => {
    const s = setup()
    signOff(s.store.db, s.m.id, 'Dr B. Smith')
    const l = s.letters.create(s.m.id, 'referrer', 'Dr A. Nguyen') as { id: string; revision: number }
    const signed = s.letters.signOff(l.id)!
    expect(signed).toMatchObject({ signedBy: 'Dr B. Smith' })
    expect(s.letters.setBody(l.id, 'x', signed.revision).status).toBe('signed')
    expect(await s.letters.prose(l.id, true)).toEqual({ error: 'signed' })
    expect(s.letters.restoreAssembled(l.id, true)).toEqual({ error: 'signed' })
    expect(s.letters.delete(l.id)).toBe(false)
  })

  it('chip sources: note section, statement, and the transcript lines through the note markers (FR-006)', () => {
    const s = setup()
    signOff(s.store.db, s.m.id, 'Dr B. Smith')
    const l = s.letters.create(s.m.id, 'gp', '') as { id: string }
    const src = s.letters.sources(l.id)
    expect(src[0]).toEqual({ marker: 'S1', section: 'Presenting complaint', text: 'Patient reports feeling low for about two months', lines: [{ marker: 'L2', text: 'I have been feeling low for about two months', role: 'patient', startMs: 4000 }] })
    // written by the clinician in the note: no transcript lines
    expect(src.find((x) => x.marker === 'S8')).toMatchObject({ section: 'Plan', text: 'Review in four weeks', lines: [] })
  })
})

describe('letter signer', () => {
  it('an OS login as the sign-off identity leaves [Clinician name] in the closing', () => {
    const s = setup()
    signOff(s.store.db, s.m.id, 'bsmith')
    const l = s.letters.create(s.m.id, 'gp', '') as { body: string }
    expect(l.body).toContain('Yours sincerely,\n\n[Clinician name]')
  })
})
