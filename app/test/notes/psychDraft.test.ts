import { describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { parseDraft } from '../../src/shared/draftMarkers'
import type { Llm } from '../../src/main/notes/enhance'
import { enhance } from '../../src/main/notes/enhance'
import { DEFAULT_NOTE_TEMPLATE, flatSections } from '../../src/main/notes/noteTemplate'
import { mergeParts, psychDraft } from '../../src/main/notes/psychDraft'
import type { LineRole } from '../../src/main/notes/roles'
import { readSources, saveSources, sourcesTable } from '../../src/main/notes/sources'
import type { Segment } from '../../src/main/store'

const seg = (id: number, track: 'me' | 'them', text: string): Segment => ({ id, track, text, startMs: id * 1000, endMs: id * 1000 + 900, speaker: null } as unknown as Segment)
const segments = [seg(1, 'me', 'What brings you in today?'), seg(2, 'them', 'I have been feeling low and my sleep is bad, the behavior of my mood is odd.'), seg(3, 'me', 'Affect is flat.')]
const roles = new Map<number, LineRole>([[1, { role: 'clinician', status: 'mic' }], [2, { role: 'patient', status: 'mic' }], [3, { role: 'clinician', status: 'mic' }]])

/** a model that writes every section, cites the patient for a diagnosis nobody said, and puts the patient in the MSE */
function model(contextSize = 32_768): Llm & { prompts: string[] } {
  const prompts: string[] = []
  return {
    prompts, contextSize,
    count: async (t) => t.map((x) => Math.ceil(x.length / 4)),
    chat: async (prompt) => {
      prompts.push(prompt)
      const cited = [...prompt.matchAll(/^(L\d+) /gm)].map((m) => m[1])
      return flatSections(DEFAULT_NOTE_TEMPLATE).map((s) => {
        if (s.id === 'pc') return `## ${s.heading}\n${cited.includes('L2') ? '- Patient reports feeling low with poor sleep ⟦L2⟧\n- Major depressive disorder ⟦L2⟧' : '- Not discussed'}`
        if (s.id === 'mse') return `## ${s.heading}\n${cited.includes('L3') ? '- Affect: flat ⟦L3⟧' : '- To be completed by clinician'}\n${cited.includes('L2') ? '- Mood low ⟦L2⟧' : ''}`
        return `${'#'.repeat(s.level)} ${s.heading}\n- ${s.clinicianOnly ? 'To be completed by clinician' : 'Not discussed'}`
      }).join('\n\n')
    },
  }
}

describe('clinical draft', () => {
  it('drafts, checks and saves sources; the raw draft is never streamed', async () => {
    const llm = model()
    let saved = 0
    const tokens: string[] = []
    const md = await enhance({ meeting: { title: 'Consultation', attendees: [] }, mine: '', segments, language: 'en', clinical: { template: DEFAULT_NOTE_TEMPLATE, roles, saveSources: () => { saved++ } } }, llm, (t) => tokens.push(t))
    expect(llm.prompts).toHaveLength(1)
    expect(tokens).toEqual([md])
    expect(md).toContain('Patient reports feeling low with poor sleep ⟦L2⟧')
    expect(md).not.toMatch(/major depressive/i)
    expect(md).not.toContain('Mood low')
    expect(md).toContain('Affect: flat ⟦L3⟧')
    expect(md).not.toMatch(/next steps/i)
    expect(parseDraft(md).map((s) => s.heading)).toEqual(flatSections(DEFAULT_NOTE_TEMPLATE).map((s) => s.heading))
    expect(saved).toBe(1)
  })

  it('drafts a long consultation in parts with global line numbers, merged then checked once', async () => {
    const llm = model(4000)
    const parts: Array<[number, number]> = []
    const pad = ' and so on'.repeat(280)
    const long = segments.map((s) => ({ ...s, text: s.text + pad }))
    const { md } = await psychDraft({ segments: long, mine: '', clinical: { template: DEFAULT_NOTE_TEMPLATE, roles } }, llm, (a, b) => parts.push([a, b]))
    expect(llm.prompts.length).toBeGreaterThan(1)
    expect(parts.at(-1)?.[0]).toBe(parts.at(-1)?.[1])
    expect(llm.prompts.some((p) => /^L3 Clinician: /m.test(p) && !/^L1 /m.test(p))).toBe(true)
    expect(md).toContain('Patient reports feeling low with poor sleep ⟦L2⟧')
    expect(md).not.toMatch(/major depressive/i)
  })

  it('merging keeps "Not discussed" only where no part had anything', () => {
    const t = DEFAULT_NOTE_TEMPLATE
    const merged = parseDraft(mergeParts(['## Presenting complaint\n- Not discussed', '## Presenting complaint\n- Low mood ⟦L9⟧'], t))
    expect(merged[0].statements.map((s) => s.text)).toEqual(['Low mood'])
    expect(merged[1].statements.map((s) => s.text)).toEqual([])
  })

  it('stores each marker\'s segment, role and typed-note range, rebuilt per draft', () => {
    const db = new DatabaseSync(':memory:')
    db.exec('CREATE TABLE meetings (id TEXT PRIMARY KEY)'); db.exec("INSERT INTO meetings VALUES ('m')")
    sourcesTable(db)
    const lines = new Map([['L1', { segmentId: 7, role: { role: 'clinician', status: 'mic' } as LineRole }], ['L2', { segmentId: 8, role: { role: 'other', otherRole: 'carer', status: 'confirmed' } as LineRole }]])
    const mine = 'Sleep poor\n\nOn sertraline'
    saveSources(db, 'm', lines, new Map([['N1', 'Sleep poor'], ['N2', 'On sertraline']]), mine)
    saveSources(db, 'm', lines, new Map([['N1', 'Sleep poor'], ['N2', 'On sertraline']]), mine)
    const rows = readSources(db, 'm')
    expect(rows).toHaveLength(4)
    expect(rows.find((r) => r.marker === 'L2')).toMatchObject({ segmentId: 8, role: 'other:carer' })
    const n2 = rows.find((r) => r.marker === 'N2')!
    expect(mine.slice(n2.noteFrom!, n2.noteTo!)).toBe('On sertraline')
  })
})
