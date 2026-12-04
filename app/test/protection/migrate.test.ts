import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import { encryptedOpener, setKeysForTests, sweepPlainAudio } from '../../src/main/protection'
import { decryptAll } from '../../src/main/protection/audioCrypt'
import { openStore } from '../../src/main/store'

const key = randomBytes(32)
afterEach(() => setKeysForTests(undefined))

// every file in the profile, read raw: the marker must appear in none of them
const leaks = (dir: string, marker: string): string[] => {
  const out: string[] = []
  const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (readFileSync(p).includes(marker)) out.push(p) } }
  walk(dir)
  return out
}

describe('first start of the protected build (FR-003)', () => {
  it('a feature-001 profile (plaintext DB with its WAL, plaintext audio) ends with no plaintext anywhere', async () => {
    const profile = mkdtempSync(join(tmpdir(), 'migrate-'))
    const dbFile = join(profile, 'verbatim.db')
    // the old build: plaintext store, still holding a WAL with recent writes
    const old = openStore(dbFile)
    const m = old.createMeeting({ title: 'ZZTITLE', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 })
    old.addSegments([{ meetingId: m.id, track: 'them', startMs: 0, endMs: 9, text: 'ZZSECRET words', speaker: null }])
    const dir = join(profile, 'meetings', m.id)
    mkdirSync(dir, { recursive: true })
    const audio = Buffer.concat([Buffer.from('ZZSECRET-AUDIO'), randomBytes(5000)])
    writeFileSync(join(dir, 'them.ogg'), audio)
    writeFileSync(join(dir, 'me-clean.wav'), Buffer.from('ZZSECRET-WAV'))
    expect(leaks(profile, 'ZZSECRET').length).toBeGreaterThan(0)
    old.db.close()

    setKeysForTests({ data: key, audit: randomBytes(32) })
    const store = openStore(dbFile, encryptedOpener())
    expect(await sweepPlainAudio(join(profile, 'meetings'), () => false)).toBe(2)

    expect(store.meeting(m.id)?.title).toBe('ZZTITLE')
    expect(store.search('ZZSECRET', 5)).toHaveLength(1)
    store.db.close()
    expect(leaks(profile, 'ZZSECRET')).toEqual([])
    expect(leaks(profile, 'ZZTITLE')).toEqual([])
    expect((await decryptAll(join(dir, 'them.ogg.enc'), key)).equals(audio)).toBe(true)
    expect(() => new DatabaseSync(dbFile).prepare('SELECT 1 FROM meetings').all()).toThrow()
  })

  it('a folder still recording is left alone until it stops', async () => {
    const meetings = mkdtempSync(join(tmpdir(), 'migrate-'))
    mkdirSync(join(meetings, 'live'))
    writeFileSync(join(meetings, 'live', 'me.ogg'), 'x')
    setKeysForTests({ data: key, audit: randomBytes(32) })
    expect(await sweepPlainAudio(meetings, (id) => id === 'live')).toBe(0)
    expect(existsSync(join(meetings, 'live', 'me.ogg'))).toBe(true)
  })
})
