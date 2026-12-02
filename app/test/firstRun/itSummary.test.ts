import { describe, expect, it } from 'vitest'
import { emptyRecord, itSummary, withResult, type SetupRecord, type SummaryContext } from '../../src/shared/setup'

const ctx: SummaryContext = {
  app: 'Verbatim', version: '1.2.3', buildKind: 'pilot', os: 'Linux', osVersion: '6.8.0', arch: 'x64',
  checkedAt: '2 Dec 2026, 9:15 am AEDT', modelHosts: ['huggingface.co', 'us.aws.cdn.hf.co'],
}
const failed = (step: Parameters<typeof withResult>[1], reason: string): SetupRecord =>
  withResult({ ...emptyRecord(), displayName: 'Dr Jane Citizen' }, step, { status: 'failed', checkedAt: 1, reason } as never)

describe('IT summary (FR-019, contracts/it-summary.md)', () => {
  it('names version, system, step, reason, fix and time, and the allowlisted hosts', () => {
    const s = itSummary('models', failed('models', 'HOSTS_BLOCKED'), ctx)!
    expect(s.split('\n')).toEqual([
      'Verbatim setup check failed',
      'App: Verbatim 1.2.3 (pilot – not for clinical use)',
      'System: Linux 6.8.0 x64',
      expect.stringMatching(/^Step: /),
      expect.stringMatching(/^Problem: HOSTS_BLOCKED – /),
      'Fix: Allow outbound HTTPS to huggingface.co and us.aws.cdn.hf.co (see the IT deployment guide).',
      'Checked: 2 Dec 2026, 9:15 am AEDT',
    ])
  })

  it('never carries the clinician name', () => {
    expect(itSummary('permissions', failed('permissions', 'MIC_BLOCKED_BY_ORG'), ctx)).not.toContain('Jane')
  })

  it('is null for a passed step and for codes the clinician fixes', () => {
    expect(itSummary('models', emptyRecord(), ctx)).toBeNull()
    expect(itSummary('name', failed('name', 'NAME_INVALID'), ctx)).toBeNull()
    expect(itSummary('test', failed('test', 'NO_SPEECH'), ctx)).toBeNull()
  })

  it('lists policy problems (no values) for an invalid policy, which still passes', () => {
    const r = withResult(emptyRecord(), 'policy', { status: 'passed', checkedAt: 1, reason: 'POLICY_INVALID' })
    const s = itSummary('policy', r, { ...ctx, policyProblems: ['noteTemplate is not a valid template'] })!
    expect(s).toContain('  - noteTemplate is not a valid template')
    expect(s).toContain('Fix: Fix the department policy file')
  })

  it('without the host list (renderer) the fix stays generic', () => {
    expect(itSummary('models', failed('models', 'TLS_FAILED'), { ...ctx, modelHosts: undefined })).toContain('the model download hosts without TLS inspection')
  })
})
