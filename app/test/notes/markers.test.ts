import { describe, expect, it } from 'vitest'
import { parseDraft, serializeDraft, stripMarkers } from '../../src/shared/draftMarkers'

const md = `## Presenting complaint
- Patient reports low mood for six weeks ⟦L3,L7⟧
- Poor sleep ⟦?⟧

### Family
- Not discussed

## Mental state examination
- Affect: flat ⟦L12,check⟧

<!-- template:default-1 -->`

describe('draft markers (contracts/draft-markers.md)', () => {
  it('reads sections, statements, sources and flags', () => {
    const d = parseDraft(md)
    expect(d.map((s) => [s.heading, s.level])).toEqual([['Presenting complaint', 2], ['Family', 3], ['Mental state examination', 2]])
    expect(d[0].statements).toEqual([
      { text: 'Patient reports low mood for six weeks', sources: ['L3', 'L7'], flags: [] },
      { text: 'Poor sleep', sources: [], flags: ['?'] },
    ])
    expect(d[2].statements[0]).toEqual({ text: 'Affect: flat', sources: ['L12'], flags: ['check'] })
  })

  it('round-trips through serialize', () => {
    expect(parseDraft(serializeDraft(parseDraft(md), 'default-1'))).toEqual(parseDraft(md))
  })

  it('strips every marker and the template comment for copying', () => {
    const out = stripMarkers(md)
    expect(out).not.toMatch(/⟦|⟧|template:/)
    expect(out).toContain('- Patient reports low mood for six weeks\n')
    expect(out).toContain('- Affect: flat')
  })

  it('ignores junk inside markers and keeps clinical brackets', () => {
    expect(parseDraft('## A\n- Sertraline [sic] 50 mg ⟦L1,X9,⟧')[0].statements[0]).toEqual({ text: 'Sertraline [sic] 50 mg', sources: ['L1'], flags: [] })
  })
})
