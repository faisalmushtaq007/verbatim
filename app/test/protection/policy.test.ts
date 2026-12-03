import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_POLICY, loadPolicy, policyPath } from '../../src/main/protection/policy'

const file = (content: string) => { const f = join(mkdtempSync(join(tmpdir(), 'policy-')), 'policy.json'); writeFileSync(f, content); return f }

describe('department policy (contracts/policy-file.md)', () => {
  it('defaults when there is no file', () => {
    expect(loadPolicy('/nonexistent/policy.json')).toEqual(DEFAULT_POLICY)
    expect(DEFAULT_POLICY.audioDays).toBe(30)
    expect(DEFAULT_POLICY.transcriptDays).toBe(365)
  })
  it('feature 007 FR-018: the default consent says voices are told apart here and not kept; a new version, so consent is asked in the new words', () => {
    expect(DEFAULT_POLICY.consentWording).toMatch(/voices are told apart on this computer to show who said what/i)
    expect(DEFAULT_POLICY.consentWording).toMatch(/nothing about .*voice.* is kept afterwards/i)
    expect(DEFAULT_POLICY.consentWordingVersion).toBe('default-2')
  })

  it('takes shorter periods and new wording; clamps longer periods down', () => {
    const p = loadPolicy(file(JSON.stringify({ format: 1, audioDays: 3, transcriptDays: 900, consentWording: 'Agreed.', consentWordingVersion: 'v2' })))
    expect(p).toMatchObject({ audioDays: 3, transcriptDays: 365, consentWording: 'Agreed.', consentWordingVersion: 'v2' })
    expect(loadPolicy(file(JSON.stringify({ audioDays: 400 }))).audioDays).toBe(30)
    expect(loadPolicy(file(JSON.stringify({ audioDays: 0, transcriptDays: -5 })))).toMatchObject({ audioDays: 30, transcriptDays: 365 })
  })

  it('invalid JSON → defaults, marked invalid', () => {
    expect(loadPolicy(file('{nope'))).toEqual({ ...DEFAULT_POLICY, invalid: true })
    expect(loadPolicy(file('[1,2]')).invalid).toBe(true)
  })

  it('machine-wide paths per system', () => {
    expect(policyPath('win32', { ProgramData: 'C:\\ProgramData' })).toBe(join('C:\\ProgramData', 'Verbatim', 'policy.json'))
    expect(policyPath('darwin')).toBe('/Library/Application Support/Verbatim/policy.json')
    expect(policyPath('linux')).toBe('/etc/verbatim/policy.json')
  })
})
