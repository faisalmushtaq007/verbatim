import { describe, expect, it } from 'vitest'
import { outgoingDraft, UNREVIEWED } from '../../src/shared/draftMarkers'

const draft = '## Presenting complaint\n- Low mood for six weeks ⟦L2,L5⟧\n- Sleep poor ⟦?⟧\n\n## Plan\n- To be completed by clinician\n\n<!-- template:default-1 -->'

describe('copying a clinical draft', () => {
  it('an unsigned draft starts with the warning line and has no markers', () => {
    const out = outgoingDraft(draft, false)
    expect(out.split('\n')[0]).toBe(UNREVIEWED)
    expect(out.split('\n')[1]).toBe('')
    expect(out).not.toMatch(/⟦|⟧|template:/)
    expect(out).toContain('- Low mood for six weeks\n- Sleep poor')
  })

  it('a signed-off note copies clean', () => {
    const out = outgoingDraft(draft, true)
    expect(out).not.toContain(UNREVIEWED)
    expect(out.startsWith('## Presenting complaint')).toBe(true)
    expect(out).not.toContain('⟦')
  })

  it('nothing to copy stays nothing', () => {
    expect(outgoingDraft('  ', false).trim()).toBe('')
  })
})
