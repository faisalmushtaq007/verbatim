import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openEncryptedDatabase } from '../../src/main/protection/db'
import { purgeAudio, purgeConsultation } from '../../src/main/protection/purge'
import { openStore } from '../../src/main/store'

const base = { title: 'Consultation', endedAt: 2, eventId: null, app: null, attendees: [{ name: 'ZZPATIENT', email: null }], state: 'done' as const }

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'purge-'))
  const store = openStore(join(dir, 'verbatim.db'), (f) => openEncryptedDatabase(f, Buffer.alloc(32, 3)))
  const dirOf = (id: string) => join(dir, 'meetings', id)
  return { dir, store, dirOf }
}

describe('permanent deletion (FR-016)', () => {
  it('removes every row, search hit, citing Ask answer and file of the consultation, and nothing else', async () => {
    const { store, dirOf } = setup()
    const gone = store.createMeeting({ ...base, startedAt: 1 })
    const kept = store.createMeeting({ ...base, startedAt: 3, attendees: [] })
    store.addSegments([{ meetingId: gone.id, track: 'them', startMs: 0, endMs: 900, text: 'ZZSECRET low mood', speaker: null }])
    store.addSegments([{ meetingId: kept.id, track: 'them', startMs: 0, endMs: 900, text: 'unrelated words', speaker: null }])
    store.setNotes(gone.id, { mine: 'ZZSECRET plan', enhanced: 'ZZSECRET summary' })
    store.db.prepare("INSERT INTO conversations (id, title, created_at, updated_at) VALUES ('c1', '', 1, 1)").run()
    store.db.prepare("INSERT INTO conversation_turns (conversation_id, question, answer, sources, asked_at) VALUES ('c1', 'q', 'ZZSECRET quoted', ?, 1)").run(JSON.stringify([{ meetingId: gone.id }]))
    store.db.prepare("INSERT INTO conversation_turns (conversation_id, question, answer, sources, asked_at) VALUES ('c1', 'q2', 'other', ?, 2)").run(JSON.stringify([{ meetingId: kept.id }]))
    mkdirSync(dirOf(gone.id), { recursive: true }); writeFileSync(join(dirOf(gone.id), 'me.ogg.enc'), 'x')

    await purgeConsultation(gone.id, { db: store.db, deleteMeeting: (id) => store.deleteMeeting(id), dirOf })

    expect(store.meeting(gone.id)).toBeUndefined()
    expect(store.meeting(kept.id)).toBeDefined()
    for (const table of ['segments', 'notes', 'chat_turns', 'library_chunks', 'folder_meetings'])
      expect(store.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE meeting_id = ?`).get(gone.id)).toEqual({ n: 0 })
    expect(store.search('ZZSECRET', 10)).toEqual([])
    expect(store.db.prepare("SELECT count(*) AS n FROM conversation_turns WHERE answer LIKE '%ZZSECRET%'").get()).toEqual({ n: 0 })
    expect(store.db.prepare('SELECT count(*) AS n FROM conversation_turns').get()).toEqual({ n: 1 })
    expect(existsSync(dirOf(gone.id))).toBe(false)
    expect(store.db.prepare('PRAGMA freelist_count').get()).toEqual({ freelist_count: 0 })
  })

  it('audio only: removes the audio files and keeps the rest of the folder', async () => {
    const { dirOf } = setup()
    mkdirSync(dirOf('m1'), { recursive: true })
    for (const f of ['me.ogg.enc', 'them.ogg.enc', 'speakers.json']) writeFileSync(join(dirOf('m1'), f), 'x')
    const removed = await purgeAudio('m1', { dirOf }, (n) => /\.(ogg|m4a)(\.enc)?$/.test(n))
    expect(removed.sort()).toEqual(['me.ogg.enc', 'them.ogg.enc'])
    expect(readdirSync(dirOf('m1'))).toEqual(['speakers.json'])
  })
})
