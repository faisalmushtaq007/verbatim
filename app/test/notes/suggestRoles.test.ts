import { describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { applySuggestions, applyVoiceSuggestions, effectiveRoles, rolesTables, setLineRole, setSpeakerRole, speakerKey } from '../../src/main/notes/roles'
import { parseSuggestions, parseVoiceSuggestions, suggestPrompt, suggestRoles, suggestVoiceRoles, voicePrompt, SUGGEST_BATCH, VOICE_SUGGEST_MARK } from '../../src/main/notes/roleSuggest'
import { applyPlan } from '../../src/main/diarize/apply'
import { diarizeTables } from '../../src/main/diarize/tables'
import { openStore } from '../../src/main/store'
import { VOICE_SPEAKER } from '../../src/shared/voices'

const segs = [1, 2, 3, 4].map((id) => ({ id, track: 'me' as const, speaker: null, text: `line ${id}` }))

describe('role suggestions (one microphone)', () => {
  it('reads "L<n>: C/P/O" answers and leaves anything else out', () => {
    const got = parseSuggestions('Sure!\nL1: C\nL2 - P\nL3: U\nL4: O\nL9: P\nL1: P', new Set([1, 2, 3, 4]))
    expect([...got]).toEqual([[1, 'clinician'], [2, 'patient'], [4, 'other']])
  })

  it('asks in batches and maps answers back to segments', async () => {
    const many = Array.from({ length: SUGGEST_BATCH + 3 }, (_, k) => ({ id: 100 + k, text: `t${k}` }))
    const prompts: string[] = []
    const llm = { chat: async (p: string) => { prompts.push(p); return [...p.matchAll(/^L(\d+): /gm)].map((m) => `L${m[1]}: P`).join('\n') } }
    const out = await suggestRoles(llm, many)
    expect(prompts).toHaveLength(2)
    expect(prompts[1]).toMatch(new RegExp(`^L${SUGGEST_BATCH + 1}: t${SUGGEST_BATCH}$`, 'm'))
    expect(out.size).toBe(many.length)
    expect(suggestPrompt([{ n: 1, text: 'a  b' }])).toContain('L1: a b')
  })

  it('suggestions never replace a confirmed or mic-certain role; unparsed lines stay unassigned', () => {
    const db = new DatabaseSync(':memory:')
    db.exec('CREATE TABLE meetings (id TEXT PRIMARY KEY); CREATE TABLE segments (id INTEGER PRIMARY KEY)')
    db.exec("INSERT INTO meetings VALUES ('m')"); for (const s of segs) db.exec(`INSERT INTO segments VALUES (${s.id})`)
    rolesTables(db)
    setLineRole(db, 1, { role: 'patient', status: 'confirmed' })
    setLineRole(db, 2, { role: 'clinician', status: 'mic' })
    const n = applySuggestions(db, 'm', segs, new Map([[1, 'clinician'], [2, 'patient'], [3, 'patient']]))
    expect(n).toBe(1)
    const roles = effectiveRoles(db, 'm', segs)
    expect(roles.get(1)).toEqual({ role: 'patient', status: 'confirmed' })
    expect(roles.get(2)).toEqual({ role: 'clinician', status: 'mic' })
    expect(roles.get(3)).toEqual({ role: 'patient', status: 'suggested' })
    expect(roles.get(4)).toEqual({ role: 'unassigned', status: 'suggested' })
  })
})

describe('role suggestions per voice (feature 007 US3, research R10)', () => {
  it('asks once about every voice, from up to 40 of its lines spread through the consultation, in order', () => {
    const many = Array.from({ length: 100 }, (_, k) => `v1 line ${k}`)
    const p = voicePrompt(new Map([[1, many], [2, ['I feel low', 'I cannot sleep']]]))
    expect(p.startsWith(VOICE_SUGGEST_MARK)).toBe(true)
    const v1 = [...p.matchAll(/^- v1 line (\d+)$/gm)].map((m) => Number(m[1]))
    expect(v1).toHaveLength(40)
    expect(v1[0]).toBe(0)
    expect(v1).toEqual([...v1].sort((a, b) => a - b))
    expect(v1.at(-1)).toBeGreaterThan(90)
    expect(p).toMatch(/^V2:$/m)
    expect(p).toContain('- I feel low')
  })

  it('reads "V<n>: C/P/O"; U, unknown voices and anything else give no suggestion', () => {
    expect([...parseVoiceSuggestions('Here you go\nV1: C\nV2 - P\nV3: U\nV9: P\nV1: P\nV4: maybe', new Set([1, 2, 3, 4]))]).toEqual([[1, 'clinician'], [2, 'patient']])
  })

  it('a suggestion goes on the voice, as a suggestion; never over a voice the clinician confirmed, never over a line labelled on its own', () => {
    const store = openStore(':memory:'); rolesTables(store.db); diarizeTables(store)
    const m = store.createMeeting({ title: 'c', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 })
    store.addSegments([0, 1, 2].map((i) => ({ meetingId: m.id, track: 'me' as const, startMs: i * 1000, endMs: i * 1000 + 900, text: `l${i}`, speaker: 'me' })))
    const ids = store.segments(m.id).map((s) => s.id)
    applyPlan(store.db, m.id, [{ id: ids[0], kind: 'assign', voice: 1, confident: true }, { id: ids[1], kind: 'assign', voice: 2, confident: true }, { id: ids[2], kind: 'assign', voice: 2, confident: true }], { voices: 2, modelId: 'm' })
    const key = (n: number) => speakerKey({ track: 'me', speaker: VOICE_SPEAKER(n) })
    setSpeakerRole(store.db, m.id, key(1), { role: 'patient', status: 'confirmed' })
    setLineRole(store.db, ids[2], { role: 'other', otherRole: 'carer', status: 'confirmed' })
    expect(applyVoiceSuggestions(store.db, m.id, 'me', new Map([[1, 'clinician'], [2, 'patient']]))).toBe(1)
    const roles = effectiveRoles(store.db, m.id, store.segments(m.id))
    expect([...roles.values()]).toEqual([{ role: 'patient', status: 'confirmed' }, { role: 'patient', status: 'suggested' }, { role: 'other', otherRole: 'carer', status: 'confirmed' }])
  })

  it('maps the answer back to voices', async () => {
    const llm = { chat: async (p: string) => [...p.matchAll(/^V(\d+):$/gm)].map((m) => `V${m[1]}: ${m[1] === '1' ? 'C' : 'U'}`).join('\n') }
    expect([...await suggestVoiceRoles(llm, new Map([[1, ['How are you?']], [2, ['Fine']]]))]).toEqual([[1, 'clinician']])
  })
})
