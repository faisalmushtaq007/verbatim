import { describe, expect, it } from 'vitest'
import { DEFAULT_NOTE_TEMPLATE } from '../../src/main/notes/noteTemplate'
import { numberLines, psychNotePrompt } from '../../src/main/notes/psychPrompt'
import type { LineRole } from '../../src/main/notes/roles'

const segs = [{ id: 11, text: 'How are you sleeping?' }, { id: 12, text: 'Badly,  about four hours.' }, { id: 13, text: 'Mood is low.' }]
const roles = new Map<number, LineRole>([[11, { role: 'clinician', status: 'mic' }], [12, { role: 'patient', status: 'mic' }], [13, { role: 'clinician', status: 'suggested' }]])

describe('psychiatric note prompt', () => {
  it('numbers lines with who said them and marks suggestions; numbers typed notes by paragraph', () => {
    const n = numberLines(segs, roles, 'Sleep poor\n\nOn sertraline')
    expect(n.text.split('\n')).toEqual(['L1 Clinician: How are you sleeping?', 'L2 Patient: Badly, about four hours.', 'L3 Clinician (suggested): Mood is low.'])
    expect(n.lines.get('L2')).toMatchObject({ segmentId: 12, role: { role: 'patient' } })
    expect([...n.notes]).toEqual([['N1', 'Sleep poor'], ['N2', 'On sertraline']])
  })

  it('lists the template in order, the rules, the fixed texts and the marker format', () => {
    const p = psychNotePrompt({ template: DEFAULT_NOTE_TEMPLATE, numbered: numberLines(segs, roles, '') })
    const iPc = p.indexOf('## Presenting complaint'), iFam = p.indexOf('### Family'), iPlan = p.indexOf('## Plan')
    expect(iPc).toBeGreaterThan(0); expect(iFam).toBeGreaterThan(iPc); expect(iPlan).toBeGreaterThan(iFam)
    expect(p).toContain('## Mental state examination   (clinician only)')
    for (const s of ['⟦L3,L7⟧', 'Not discussed', 'To be completed by clinician', 'Never write a diagnosis', 'Australian English', 'Patient reports']) expect(p).toContain(s)
    expect(p).not.toContain('<notes>')
  })
})
