import { describe, expect, it } from 'vitest'
import { runRetention } from '../../src/main/protection/retention'
import { signedOff, signOff, signOffTable } from '../../src/main/protection/signoff'
import { openStore } from '../../src/main/store'

const DAY = 86_400_000
const T0 = Date.parse('2026-06-01T00:00:00Z')

function setup() {
  const store = openStore(':memory:')
  signOffTable(store.db)
  const audio = new Set<string>(), purged: string[] = [], audit: string[] = []
  const add = (endedAt: number, state: 'done' | 'recording' = 'done') => {
    const m = store.createMeeting({ title: 'c', endedAt, eventId: null, app: null, attendees: [], state, startedAt: endedAt - 1000 })
    audio.add(m.id); return m.id
  }
  const run = (now: number) => runRetention({
    db: store.db, policy: { audioDays: 30, transcriptDays: 365 }, now: () => now, busy: () => false,
    deleteAudio: async (id) => (audio.delete(id) ? ['me.ogg.enc'] : []),
    purge: async (id) => { purged.push(id); store.deleteMeeting(id) },
    audit: (action, id) => audit.push(`${action}:${id}`),
  })
  return { store, audio, purged, audit, add, run }
}

describe('retention (FR-012–FR-015)', () => {
  it('audio goes after 30 days, the consultation after a year, and nothing sooner', async () => {
    const s = setup()
    const old = s.add(T0 - 400 * DAY), month = s.add(T0 - 31 * DAY), fresh = s.add(T0 - 2 * DAY)
    expect(await s.run(T0)).toEqual({ audio: 1, consultations: 1 })
    expect(s.purged).toEqual([old])
    expect(s.audio.has(month)).toBe(false)
    expect(s.audio.has(fresh)).toBe(true)
    expect(s.audit).toEqual([`retention.consultation_deleted:${old}`, `retention.audio_deleted:${month}`])
  })

  it('sign-off deletes the audio at the next run and is kept once', async () => {
    const s = setup()
    const id = s.add(T0 - DAY)
    const first = signOff(s.store.db, id, 'dr', T0)
    expect(signOff(s.store.db, id, 'someone else', T0 + 5)).toEqual(first)
    expect(signedOff(s.store.db, id)).toEqual({ at: T0, by: 'dr' })
    await s.run(T0)
    expect(s.audio.has(id)).toBe(false)
  })

  it('turning the clock back keeps nothing longer; a recording is never touched', async () => {
    const s = setup()
    const id = s.add(T0 - 20 * DAY)
    await s.run(T0 + 15 * DAY) // 35 days: audio due
    s.audio.add(id) // (a stand-in for audio that came back, e.g. a resume)
    await s.run(T0) // clock set back 15 days: still 35 days for retention
    expect(s.audio.has(id)).toBe(false)
    const live = s.add(T0 - 500 * DAY, 'recording')
    await s.run(T0 + 20 * DAY)
    expect(s.purged).not.toContain(live)
  })
})
