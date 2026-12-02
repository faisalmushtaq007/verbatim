// specs/004-clinical-letters T018: the letter checker (research §4), Principle II for prose letters
import { describe, expect, it } from 'vitest'
import { assembleLetter } from '../../src/main/letters/assemble'
import { DEFAULT_LETTER_LAYOUTS } from '../../src/main/letters/layout'
import { checkLetter, foreignIdentifiers } from '../../src/main/letters/letterCheck'
import { DEFAULT_NOTE_TEMPLATE } from '../../src/main/notes/noteTemplate'
import { META, NOTE } from './fixtures'

const T = DEFAULT_NOTE_TEMPLATE
const layout = DEFAULT_LETTER_LAYOUTS.gp
const { sources } = assembleLetter({ note: NOTE, template: T, layout, meta: META })
// S1 pc · S2,S3 hpc · S4 risk · S5 impression · S6,S7,S8 plan
const ctx = { sources, layout, template: T, meta: META }

const PROSE = `### Reason for referral
[Patient name] reports feeling low for about two months. ⟦S1⟧

### Assessment
[Patient name] reports symptoms started after moving house. ⟦S2⟧ Sleeping about four hours a night. ⟦S3⟧

### Risk
Denies thoughts of self-harm. ⟦S4⟧

### Impression
Moderate depressive episode. ⟦S5⟧

### Plan
Start sertraline 25 mg daily, increase to 50 mg after a week. ⟦S6⟧ Refer to a psychologist for CBT. ⟦S7⟧ Review in four weeks. ⟦S8⟧`

const check = (md: string) => checkLetter(md, ctx)

describe('checkLetter', () => {
  it('a faithful prose letter passes untouched, with greeting and closing from the layout', () => {
    const { md, result } = check(PROSE)
    expect(result).toEqual({ removedInference: 0, removedCrossSection: 0, removedIdentifier: 0, unsourced: 0, check: 0, restored: 0, omitted: 0, droppedSections: 0 })
    expect(md.startsWith('Dear Dr A. Nguyen,\n\nThank you for referring [Patient name]')).toBe(true)
    expect(md).toContain('### Plan\n\nStart sertraline 25 mg daily, increase to 50 mg after a week. ⟦S6⟧ Refer to a psychologist for CBT. ⟦S7⟧ Review in four weeks. ⟦S8⟧')
    expect(md.endsWith('Yours sincerely,\n\nDr B. Smith\n\n<!-- letter:gp-1 -->')).toBe(true)
  })

  it('removes an added treatment, risk grade and recommendation (FR-005)', () => {
    const { md, result } = check(PROSE
      .replace('Review in four weeks. ⟦S8⟧', 'Review in four weeks. ⟦S8⟧ We recommend commencing lithium. ⟦S8⟧')
      .replace('Denies thoughts of self-harm. ⟦S4⟧', 'Denies thoughts of self-harm. ⟦S4⟧ Overall risk is assessed as low. ⟦S4⟧')
      .replace('moving house. ⟦S2⟧', 'moving house. ⟦S2⟧ A blood test should be arranged. ⟦S2⟧'))
    expect(md).not.toMatch(/lithium|recommend|assessed as low|blood test/i)
    expect(result.removedInference).toBe(3)
  })

  it('a Risk, MSE, Impression or Plan sentence citing another note section is removed (Constitution II)', () => {
    const { md, result } = check(PROSE.replace('Denies thoughts of self-harm. ⟦S4⟧', 'Denies thoughts of self-harm. ⟦S4⟧ Feels low since moving house. ⟦S2⟧'))
    expect(md).not.toContain('Feels low since moving house')
    expect(result.removedCrossSection).toBe(1)
    // an unsourced sentence in the clinician's sections goes too
    expect(check(PROSE.replace('Moderate depressive episode. ⟦S5⟧', 'Moderate depressive episode. ⟦S5⟧ Improving.')).result.removedCrossSection).toBe(1)
  })

  it('unknown S refs are dropped and an unsourced sentence flagged ?', () => {
    const { md, result } = check(PROSE.replace('Sleeping about four hours a night. ⟦S3⟧', 'Sleeping about four hours a night. ⟦S99⟧'))
    expect(md).toContain('Sleeping about four hours a night. ⟦?⟧')
    expect(result.unsourced).toBe(1)
  })

  it('a loose paraphrase is flagged check', () => {
    const { md, result } = check(PROSE.replace('[Patient name] reports feeling low for about two months. ⟦S1⟧', 'Things have felt bleak and grey lately. ⟦S1⟧'))
    expect(md).toContain('Things have felt bleak and grey lately. ⟦S1,check⟧')
    expect(result.check).toBe(1)
  })

  it('a patient name, DOB or UR number not in the sources is removed; addressee, clinician and cited names stay (FR-003)', () => {
    const { md, result } = check(PROSE
      .replace('[Patient name] reports feeling low', 'Mr John Citizen reports feeling low')
      .replace('Sleeping about four hours a night. ⟦S3⟧', 'Sleeping about four hours a night. ⟦S3⟧ Born 04/05/1988, UR 1234567. ⟦S3⟧')
      .replace('Review in four weeks. ⟦S8⟧', 'Review in four weeks with Dr Nguyen and Dr B. Smith. ⟦S8⟧'))
    expect(md).not.toMatch(/Citizen|1988|1234567/)
    expect(md).toContain('Review in four weeks with Dr Nguyen and Dr B. Smith. ⟦S8⟧')
    expect(result.removedIdentifier).toBe(2)
    expect(foreignIdentifiers('Lives with partner in Footscray.', 'Patient reports living with partner in Footscray')).toEqual([])
    expect(foreignIdentifiers('Lives with Sarah in Footscray.', 'living with partner in Footscray')).toEqual(['Sarah'])
  })

  it('a Plan statement the prose left out is put back flagged restored; other omissions are counted (FR-016a)', () => {
    const { md, result } = check(PROSE.replace(' Refer to a psychologist for CBT. ⟦S7⟧', '').replace(' Sleeping about four hours a night. ⟦S3⟧', ''))
    expect(md).toContain('Review in four weeks. ⟦S8⟧\n\nRefer to a psychologist for CBT ⟦S7,restored⟧')
    expect(result.restored).toBe(1)
    expect(result.omitted).toBe(1)
    // a whole Impression section missing comes back
    const noImpression = check(PROSE.replace('### Impression\nModerate depressive episode. ⟦S5⟧\n\n', ''))
    expect(noImpression.md).toContain('### Impression\n\nModerate depressive episode ⟦S5,restored⟧')
  })

  it('layout order restored, unknown sections and the model\'s own greeting and closing dropped', () => {
    const shuffled = `Dear Sir,\n\n### Plan\nReview in four weeks. ⟦S8⟧ Start sertraline 25 mg daily, increase to 50 mg after a week. ⟦S6⟧ Refer to a psychologist for CBT. ⟦S7⟧\n\n### Reason for referral\n[Patient name] reports feeling low for about two months. ⟦S1⟧\n\n### Prognosis\nGood outlook. ⟦S1⟧\n\nKind regards, the scribe`
    const { md, result } = check(shuffled)
    // Assessment and Risk had nothing: left out and counted; Impression is put back
    expect([...md.matchAll(/^### (.+)$/gm)].map((m) => m[1])).toEqual(['Reason for referral', 'Impression', 'Plan'])
    expect(md).not.toMatch(/Dear Sir|Prognosis|Good outlook|Kind regards/)
    expect(result).toMatchObject({ droppedSections: 1, omitted: 3, restored: 1 })
  })

  it('Australian spelling', () => {
    expect(check(PROSE.replace('Sleeping about four hours a night.', 'Sleeping about four hours a night; behavior unchanged.')).md).toContain('behaviour unchanged')
  })

  it('a full stop after the marker belongs to the sentence (the real model writes "…a week ⟦S6⟧.")', () => {
    const { md, result } = check(PROSE.replace(/\. ⟦(S\d+)⟧/g, ' ⟦$1⟧.'))
    expect(md).toContain('Start sertraline 25 mg daily, increase to 50 mg after a week. ⟦S6⟧ Refer to a psychologist for CBT. ⟦S7⟧ Review in four weeks. ⟦S8⟧')
    expect(result).toMatchObject({ unsourced: 0, removedCrossSection: 0 })
  })
})
