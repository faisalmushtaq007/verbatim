import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_NOTE_TEMPLATE, flatSections, parseNoteTemplate } from '../../src/main/notes/noteTemplate'
import { loadPolicy } from '../../src/main/protection/policy'

describe('note template (contracts/note-template.md)', () => {
  it('defaults to the clarified department layout', () => {
    expect(flatSections(DEFAULT_NOTE_TEMPLATE).map((s) => s.heading)).toEqual([
      'Presenting complaint', 'History of presenting complaint', 'Relevant history', 'Past psychiatric', 'Medical',
      'Medications & allergies', 'Substance use', 'Social', 'Family', 'Forensic',
      'Mental state examination', 'Risk assessment', 'Impression', 'Plan'])
    expect(flatSections(DEFAULT_NOTE_TEMPLATE).filter((s) => s.clinicianOnly).map((s) => s.id)).toEqual(['mse', 'risk', 'impression', 'plan'])
  })

  it('uses a valid department template; MSE, risk, impression and plan stay clinician-only regardless', () => {
    const t = parseNoteTemplate({ version: 'v2', sections: [
      { id: 'pc', heading: 'Reason for referral' }, { id: 'mse', heading: 'MSE', clinicianOnly: false }, { id: 'plan', heading: 'Plan' }] })
    expect(t.version).toBe('v2')
    expect(t.sections.map((s) => [s.heading, s.clinicianOnly])).toEqual([['Reason for referral', false], ['MSE', true], ['Plan', true]])
  })

  it('invalid templates fall back to the default', () => {
    for (const bad of [null, {}, { sections: [] }, { sections: [{ id: 'pc' }] }, { sections: [{ id: 'pc', heading: 'A' }, { id: 'pc', heading: 'B' }] }, { sections: [{ id: 'Bad Id', heading: 'x' }] }])
      expect(parseNoteTemplate(bad)).toBe(DEFAULT_NOTE_TEMPLATE)
  })

  it('comes from policy.json', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'tpl-')), 'policy.json')
    writeFileSync(f, JSON.stringify({ noteTemplate: { version: 'dept', sections: [{ id: 'pc', heading: 'Complaint' }] } }))
    expect(loadPolicy(f).noteTemplate.sections[0].heading).toBe('Complaint')
    expect(loadPolicy('/nonexistent').noteTemplate).toBe(DEFAULT_NOTE_TEMPLATE)
  })
})
