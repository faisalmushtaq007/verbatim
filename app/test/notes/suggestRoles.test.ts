import { describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { applySuggestions, effectiveRoles, rolesTables, setLineRole } from '../../src/main/notes/roles'
import { parseSuggestions, suggestPrompt, suggestRoles, SUGGEST_BATCH } from '../../src/main/notes/roleSuggest'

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
