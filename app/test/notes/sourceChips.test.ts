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

  it('letters (specs/004): S refs, the restored flag, prose sentences and the layout version', () => {
    const letter = [
      'Dear Dr A. Nguyen,',
      '',
      '### Plan',
      '- Refer to a psychologist for CBT ⟦S11,restored⟧',
      '',
      'Low mood for two months. ⟦S1⟧ Worse after moving house. ⟦S2,check⟧',
      '',
      '<!-- letter:gp-1 -->',
    ].join('\n')
    const doc = mdToDoc(letter, { markers: true })
    expect(chips(doc)).toEqual([
      { text: 'S11 restored', refs: 'S11,restored' }, { text: 'S1', refs: 'S1' }, { text: 'S2 check', refs: 'S2,check' },
      { text: 'template', refs: 'letter:gp-1' },
    ])
    expect(docToMd(doc)).toBe(letter)
  })
})
