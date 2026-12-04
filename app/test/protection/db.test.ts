import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { isPlaintextDatabase, openEncryptedDatabase } from '../../src/main/protection/db'
import { openStore } from '../../src/main/store'

const key = Buffer.alloc(32, 9)
const base = { title: 'Consultation', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done' as const }

describe('encrypted database (FR-001)', () => {
  it('stores nothing readable; search, reopen and wrong key behave', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'encdb-')), 'verbatim.db')
    let store = openStore(file, (f) => openEncryptedDatabase(f, key))
    const m = store.createMeeting({ ...base, startedAt: 1 })
    store.addSegments([{ meetingId: m.id, track: 'them', startMs: 0, endMs: 900, text: 'ZZSECRET passive ideation', speaker: null }])
    store.db.close()
    expect(isPlaintextDatabase(file)).toBe(false)
    for (const f of [file, `${file}-wal`]) { try { expect(readFileSync(f).includes('ZZSECRET')).toBe(false) } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e } }
    store = openStore(file, (f) => openEncryptedDatabase(f, key))
    expect(store.search('ZZSECRET', 5)).toHaveLength(1)
    store.db.close()
    expect(() => openEncryptedDatabase(file, Buffer.alloc(32, 1))).toThrow()
  })

  it('converts a plaintext (feature 001) database in place, keeping its data', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'encdb-')), 'verbatim.db')
    const plain = openStore(file)
    const m = plain.createMeeting({ ...base, startedAt: 1 })
    plain.addSegments([{ meetingId: m.id, track: 'me', startMs: 0, endMs: 900, text: 'ZZOLDWORD', speaker: null }])
    plain.db.close()
    expect(isPlaintextDatabase(file)).toBe(true)
    const store = openStore(file, (f) => openEncryptedDatabase(f, key))
    expect(store.meeting(m.id)?.id).toBe(m.id)
    store.db.close()
    expect(isPlaintextDatabase(file)).toBe(false)
    expect(readFileSync(file).includes('ZZOLDWORD')).toBe(false)
    expect(() => new DatabaseSync(file).prepare('SELECT * FROM meetings').all()).toThrow()
  })
})
