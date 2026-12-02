// specs/004-clinical-letters T004: letter layouts, defaults and policy validation (contracts/letter-layout.md)
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_LETTER_LAYOUTS, expandFrom, fillLinking, linkingOk, parseLetterLayouts, type LetterLayout } from '../../src/main/letters/layout'
import { DEFAULT_NOTE_TEMPLATE, parseNoteTemplate } from '../../src/main/notes/noteTemplate'
import { loadPolicy } from '../../src/main/protection/policy'

const T = DEFAULT_NOTE_TEMPLATE
const custom = (over: Partial<LetterLayout> = {}): LetterLayout => ({ ...DEFAULT_LETTER_LAYOUTS.gp, version: 'dept-2', ...over })

describe('letter layouts (FR-002, FR-002a)', () => {
  it('GP and referrer default to Reason for referral (pc), Assessment (hpc), Risk, Impression, Plan', () => {
    for (const kind of ['gp', 'referrer'] as const) {
      expect(DEFAULT_LETTER_LAYOUTS[kind].sections.map((s) => [s.heading, s.from])).toEqual([
        ['Reason for referral', ['pc']], ['Assessment', ['hpc']], ['Risk', ['risk']], ['Impression', ['impression']], ['Plan', ['plan']]])
    }
    // other history subsections and the MSE are left out by default
    expect(DEFAULT_LETTER_LAYOUTS.gp.sections.flatMap((s) => s.from)).not.toContain('mse')
    expect(DEFAULT_LETTER_LAYOUTS.referrer.opening).toContain('referral of [Patient name]')
  })

  it('discharge defaults to its own sections', () => {
    expect(DEFAULT_LETTER_LAYOUTS.discharge.sections.map((s) => s.heading)).toEqual(['Reason for referral', 'Summary of care', 'Risk', 'Impression at discharge', 'Plan and follow-up'])
  })

  it('no layout given: defaults, not invalid', () => {
    expect(parseLetterLayouts(undefined, T)).toEqual({ layouts: DEFAULT_LETTER_LAYOUTS, invalid: false })
  })

  it('a valid department layout is used; kinds left out keep their default', () => {
    const r = parseLetterLayouts({ gp: custom({ sections: [{ id: 'why', heading: 'Why we met', from: ['pc', 'hpc'] }, { id: 'plan', heading: 'Plan', from: ['plan'] }] }) }, T)
    expect(r.invalid).toBe(false)
    expect(r.layouts.gp.version).toBe('dept-2')
    expect(r.layouts.gp.sections.map((s) => s.id)).toEqual(['why', 'plan'])
    expect(r.layouts.discharge).toEqual(DEFAULT_LETTER_LAYOUTS.discharge)
  })

  it.each([
    ['an unknown note section', custom({ sections: [{ id: 'x', heading: 'X', from: ['nope'] }] })],
    ['a clinician-only section mixed with another', custom({ sections: [{ id: 'x', heading: 'Risk and history', from: ['risk', 'hpc'] }] })],
    ['two clinician-only sections together', custom({ sections: [{ id: 'x', heading: 'Impression and plan', from: ['impression', 'plan'] }] })],
    ['a field other than addressee, date, clinician', custom({ opening: 'Seen on {date} at {address}.' })],
    ['a bracket that is not a placeholder', custom({ opening: 'Thank you for referring [Patient name] [Medicare number].' })],
    ['a marker in linking text', custom({ salutation: 'Dear {addressee} ⟦L1⟧' })],
    ['markup in a heading', custom({ sections: [{ id: 'x', heading: '<b>Plan</b>', from: ['plan'] }] })],
    ['linking text over 300 characters', custom({ opening: 'x'.repeat(301) })],
    ['no sections', custom({ sections: [] })],
    ['a heading on two lines', custom({ sections: [{ id: 'x', heading: 'Plan\n- Start sertraline', from: ['plan'] }] })],
  ])('%s → the default, flagged invalid', (_why, layout) => {
    const r = parseLetterLayouts({ gp: layout }, T)
    expect(r.invalid).toBe(true)
    expect(r.layouts.gp).toEqual(DEFAULT_LETTER_LAYOUTS.gp)
  })

  it('a parent note section includes its subsections', () => {
    expect(expandFrom(['hpc', 'history'], T)).toEqual(['hpc', 'history', 'psych', 'medical', 'meds', 'substance', 'social', 'family', 'forensic'])
  })

  it('defaults drop sections a department template does not have', () => {
    const t = parseNoteTemplate({ version: 'v2', sections: [{ id: 'pc', heading: 'Reason' }, { id: 'plan', heading: 'Plan' }] })
    expect(parseLetterLayouts(undefined, t).layouts.gp.sections.map((s) => s.id)).toEqual(['reason', 'plan'])
  })

  it('linking text: fields filled, blank addressee becomes its placeholder', () => {
    expect(fillLinking('Dear {addressee},', { kind: 'gp', addressee: '  ', date: '2 December 2026', clinician: 'Dr B' })).toBe('Dear [GP name],')
    expect(fillLinking('Dear {addressee},', { kind: 'referrer', addressee: '', date: '', clinician: '' })).toBe('Dear [Referrer name],')
    expect(fillLinking('Seen {date}. {clinician}', { kind: 'gp', addressee: 'Dr A', date: '2 December 2026', clinician: 'Dr B. Smith' })).toBe('Seen 2 December 2026. Dr B. Smith')
    expect(linkingOk('Yours sincerely,\n\n{clinician}', true)).toBe(true)
  })

  it('policy.json letterLayouts: valid used, invalid → defaults and the policy flagged invalid', () => {
    const dir = mkdtempSync(join(tmpdir(), 'letters-policy-'))
    const good = join(dir, 'good.json'), bad = join(dir, 'bad.json')
    writeFileSync(good, JSON.stringify({ letterLayouts: { gp: custom() } }))
    writeFileSync(bad, JSON.stringify({ letterLayouts: { gp: custom({ sections: [{ id: 'x', heading: 'X', from: ['risk', 'pc'] }] }) } }))
    expect(loadPolicy(good).letterLayouts.gp.version).toBe('dept-2')
    expect(loadPolicy(good).invalid).toBeFalsy()
    expect(loadPolicy(bad).letterLayouts.gp).toEqual(DEFAULT_LETTER_LAYOUTS.gp)
    expect(loadPolicy(bad).invalid).toBe(true)
    expect(loadPolicy(join(dir, 'missing.json')).letterLayouts).toEqual(DEFAULT_LETTER_LAYOUTS)
  })
})
