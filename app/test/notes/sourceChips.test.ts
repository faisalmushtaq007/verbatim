import { describe, expect, it } from 'vitest'
import { docToMd, mdToDoc, type PMNode } from '../../src/shared/markdown'

const draft = [
  '## Presenting complaint',
  '- Patient reports low mood for six weeks ⟦L2,L5⟧',
  '- Sleep about four hours ⟦N1⟧',
  '- Taking **sertraline** 50 mg ⟦?⟧',
  '- Thinks it is worse at night ⟦L7,check⟧',
  '',
  '## Plan',
  '- To be completed by clinician',
  '',
  '<!-- template:default-1 -->',
].join('\n')

const chips = (doc: PMNode): Array<{ text?: string; refs: string }> => {
  const out: Array<{ text?: string; refs: string }> = []
  const walk = (n: PMNode) => {
    for (const m of n.marks ?? []) if (m.type === 'source') out.push({ text: n.text, refs: m.attrs.refs })
    n.content?.forEach(walk)
  }
  walk(doc)
  return out
}

describe('source chips', () => {
  it('reads markers as chips and flags, the template version as a hidden one', () => {
    expect(chips(mdToDoc(draft, { markers: true }))).toEqual([
      { text: 'L2 L5', refs: 'L2,L5' }, { text: 'N1', refs: 'N1' }, { text: '?', refs: '?' }, { text: 'L7 check', refs: 'L7,check' },
      { text: 'template', refs: 'template:default-1' },
    ])
  })

  it('writes them back exactly', () => {
    expect(docToMd(mdToDoc(draft, { markers: true }))).toBe(draft)
  })

  it('leaves ⟦…⟧ as text outside clinical drafts, and anything that is not a marker', () => {
    expect(chips(mdToDoc(draft))).toEqual([])
    expect(chips(mdToDoc('- dose ⟦twice daily⟧', { markers: true }))).toEqual([])
  })

  it('hides a marker still being written', () => {
    const doc = mdToDoc('- Low mood ⟦L2,L', { markers: true, streaming: true })
    expect(JSON.stringify(doc)).not.toContain('⟦')
  })
})
