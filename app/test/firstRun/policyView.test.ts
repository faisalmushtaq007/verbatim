import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { policyView } from '../../src/main/firstRun/policyView'
import { policyPath } from '../../src/main/protection/policy'

const file = (content: string) => {
  const f = join(mkdtempSync(join(tmpdir(), 'policy-')), 'policy.json')
  writeFileSync(f, content)
  return f
}
const sources = (v: ReturnType<typeof policyView>) => Object.fromEntries(v.settings.map((s) => [s.key, s.source]))

describe('department policy step (FR-014)', () => {
  it('no file: every value is the default', () => {
    const v = policyView(join(tmpdir(), 'no-such-dir', 'policy.json'))
    expect(v).toMatchObject({ found: false, valid: true, problems: [] })
    expect(new Set(Object.values(sources(v)))).toEqual(new Set(['default']))
    expect(v.settings.find((s) => s.key === 'audioDays')?.value).toBe('30 days')
  })

  it('a valid file: what it sets is the department\'s, the rest default', () => {
    const v = policyView(file(JSON.stringify({ audioDays: 7, consentWording: 'Our wording.' })))
    expect(v).toMatchObject({ found: true, valid: true, problems: [] })
    expect(sources(v)).toMatchObject({ audioDays: 'department', consentWording: 'department', transcriptDays: 'default', noteTemplate: 'default', letterLayouts: 'default' })
    expect(v.settings.find((s) => s.key === 'audioDays')?.value).toBe('7 days')
    expect(v.settings.find((s) => s.key === 'consentWording')?.value).toBe('Our wording.')
  })

  it('an invalid file: says so, lists the problems, uses the defaults', () => {
    const bad = policyView(file('{ not json'))
    expect(bad).toMatchObject({ found: true, valid: false })
    expect(bad.problems[0]).toMatch(/not a JSON object/)
    expect(new Set(Object.values(sources(bad)))).toEqual(new Set(['default']))
    const parts = policyView(file(JSON.stringify({ audioDays: -3, letterLayouts: { gp: { nonsense: true } } })))
    expect(parts.valid).toBe(false)
    expect(parts.problems.join(' ')).toMatch(/audioDays/)
    expect(parts.problems.join(' ')).toMatch(/letterLayouts/)
    expect(sources(parts)).toMatchObject({ audioDays: 'default', letterLayouts: 'default' })
  })

  it('looks in the machine-wide path for this platform', () => {
    expect(policyView(undefined, () => { throw new Error('none') }).path).toBe(policyPath())
  })
})
