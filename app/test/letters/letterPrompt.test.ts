// specs/004-clinical-letters T020: the prose letter prompt
import { describe, expect, it } from 'vitest'
import { assembleLetter } from '../../src/main/letters/assemble'
import { DEFAULT_LETTER_LAYOUTS } from '../../src/main/letters/layout'
import { LETTER_PROMPT_MARK, letterPrompt } from '../../src/main/letters/letterPrompt'
import { DEFAULT_NOTE_TEMPLATE } from '../../src/main/notes/noteTemplate'
import { META, NOTE } from './fixtures'

describe('letter prompt', () => {
  const layout = DEFAULT_LETTER_LAYOUTS.gp
  const { sources } = assembleLetter({ note: NOTE, template: DEFAULT_NOTE_TEMPLATE, layout, meta: META })
  const p = letterPrompt({ sources, layout, template: DEFAULT_NOTE_TEMPLATE, meta: META })

  it('numbers the statements under their layout sections, in order', () => {
    expect(p.startsWith(LETTER_PROMPT_MARK)).toBe(true)
    expect(p).toContain('### Reason for referral\nS1: Patient reports feeling low for about two months\n\n### Assessment\nS2:')
    expect(p).toContain('### Plan\nS6: Start sertraline 25 mg daily, increase to 50 mg after a week\nS7: Refer to a psychologist for CBT\nS8: Review in four weeks')
  })

  it('carries the rules the checker enforces, and nothing that identifies anyone', () => {
    expect(p).toMatch(/Do not add any diagnosis.*recommendation/)
    expect(p).toContain('[Patient name]')
    expect(p).toContain('⟦S3⟧')
    expect(p).not.toContain('Nguyen')
    expect(p).not.toContain('Footscray')
  })
})
