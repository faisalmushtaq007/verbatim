// specs/004-clinical-letters T010, T030: assembled letters (research §2, contracts/letter-markers.md)
import { describe, expect, it } from 'vitest'
import { stripMarkers } from '../../src/shared/draftMarkers'
import { assembleLetter, cleanAddressee, snapshot } from '../../src/main/letters/assemble'
import { DEFAULT_LETTER_LAYOUTS } from '../../src/main/letters/layout'
import { DEFAULT_NOTE_TEMPLATE } from '../../src/main/notes/noteTemplate'
import { META, NOTE } from './fixtures'

const T = DEFAULT_NOTE_TEMPLATE
const gp = (note = NOTE, meta = META) => assembleLetter({ note, template: T, layout: DEFAULT_LETTER_LAYOUTS.gp, meta })

describe('assembled letter (US1)', () => {
  it('snapshot: the layout\'s note statements numbered S1…Sn with section ids and note markers', () => {
    expect(snapshot(NOTE, T, DEFAULT_LETTER_LAYOUTS.gp).map(({ marker, sectionId, text, noteMarkers }) => [marker, sectionId, text, noteMarkers.join(',')])).toEqual([
      ['S1', 'pc', 'Patient reports feeling low for about two months', 'L2'],
      ['S2', 'hpc', 'Patient reports symptoms started after moving house', 'L4,L5'],
      ['S3', 'hpc', 'Sleeping about four hours a night', 'N1'],
      ['S4', 'risk', 'Denies thoughts of self-harm', 'L14'],
      ['S5', 'impression', 'Moderate depressive episode', 'L16'],
      ['S6', 'plan', 'Start sertraline 25 mg daily, increase to 50 mg after a week', 'L17'],
      ['S7', 'plan', 'Refer to a psychologist for CBT', 'L18'],
      ['S8', 'plan', 'Review in four weeks', ''],
    ])
  })

  it('GP layout: sections in order, each statement verbatim with its S marker', () => {
    const { md } = gp()
    expect([...md.matchAll(/^### (.+)$/gm)].map((m) => m[1])).toEqual(['Reason for referral', 'Assessment', 'Risk', 'Impression', 'Plan'])
    expect(md).toContain('### Plan\n- Start sertraline 25 mg daily, increase to 50 mg after a week ⟦S6⟧\n- Refer to a psychologist for CBT ⟦S7⟧\n- Review in four weeks ⟦S8⟧')
    // MSE and other history are left out by default
    expect(md).not.toMatch(/Affect: flat|Footscray|2019/)
  })

  it('salutation, opening and closing: addressee as typed, date, clinician, patient placeholders only', () => {
    const { md } = gp()
    expect(md.startsWith('Dear Dr A. Nguyen,\n\nThank you for referring [Patient name] (DOB [DOB], UR [UR number]), whom I saw on 2 December 2026.\n\n### Reason for referral')).toBe(true)
    expect(md.endsWith('Yours sincerely,\n\nDr B. Smith\n\n<!-- letter:gp-1 -->')).toBe(true)
    expect(gp(NOTE, { ...META, addressee: '' }).md.startsWith('Dear [GP name],')).toBe(true)
  })

  it('"Not discussed" dropped and a section left empty is omitted; "To be completed by clinician" kept', () => {
    const note = NOTE.replace('- Denies thoughts of self-harm ⟦L14⟧', '- Not discussed').replace('- Moderate depressive episode ⟦L16⟧', '- To be completed by clinician')
    const { md } = gp(note)
    expect(md).not.toContain('### Risk')
    expect(md).not.toContain('Not discussed')
    expect(md).toContain('### Impression\n- To be completed by clinician ⟦S4⟧')
  })

  it('no text outside the note and the layout', () => {
    const { md } = gp()
    const layoutWords = ['Dear Dr A. Nguyen,', 'Thank you for referring [Patient name] (DOB [DOB], UR [UR number]), whom I saw on 2 December 2026.', 'Yours sincerely,', 'Dr B. Smith',
      ...DEFAULT_LETTER_LAYOUTS.gp.sections.map((s) => `### ${s.heading}`)]
    const noteLines = new Set(stripMarkers(NOTE).split('\n').map((l) => l.trim()))
    for (const line of stripMarkers(md).split('\n').map((l) => l.trim()).filter(Boolean)) expect(layoutWords.includes(line) || noteLines.has(line)).toBe(true)
  })

  it('every letter statement has an S source', () => {
    const { md, sources } = gp()
    const bullets = md.split('\n').filter((l) => l.startsWith('- '))
    expect(bullets.length).toBe(sources.length)
    expect(bullets.every((b) => /⟦S\d+⟧$/.test(b))).toBe(true)
  })

  it('the addressee is kept as typed, on one line, without marker or markup characters', () => {
    expect(cleanAddressee('  Dr  A. Nguyen\n⟦L1⟧<b>')).toBe('Dr A. Nguyen L1 b')
    expect(cleanAddressee('x'.repeat(400)).length).toBe(300)
  })

  it('discharge layout: its sections in order, history subsections in Summary of care (US4)', () => {
    const { md } = assembleLetter({ note: NOTE, template: T, layout: DEFAULT_LETTER_LAYOUTS.discharge, meta: { ...META, kind: 'discharge' } })
    expect([...md.matchAll(/^### (.+)$/gm)].map((m) => m[1])).toEqual(['Reason for referral', 'Summary of care', 'Risk', 'Impression at discharge', 'Plan and follow-up'])
    expect(md).toContain('- One previous episode of depression in 2019 ⟦S4⟧\n- Patient reports living with partner in Footscray ⟦S5⟧')
    expect(md).toContain('This letter summarises the care of [Patient name] (DOB [DOB], UR [UR number]), last seen on 2 December 2026.')
    expect(md.endsWith('<!-- letter:discharge-1 -->')).toBe(true)
  })
})
