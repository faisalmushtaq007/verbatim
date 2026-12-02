import { describe, expect, it } from 'vitest'
import { canFinish, cleanDisplayName, emptyRecord, markStale, nextStep, readRecord, SETUP_STEPS, withResult, type SetupRecord } from '../../src/shared/setup'

const pass = { status: 'passed' as const, checkedAt: 1 }
const allPassed = (): SetupRecord => ({ steps: Object.fromEntries(SETUP_STEPS.map((s) => [s, pass])), displayName: 'Dr Jane Citizen' })

describe('setup state (specs/006-installer-first-run data-model.md)', () => {
  it('runs the steps in order and resumes at the first not passed', () => {
    expect(SETUP_STEPS).toEqual(['keystore', 'permissions', 'models', 'name', 'policy', 'test'])
    expect(nextStep(emptyRecord())).toBe('keystore')
    let r = withResult(emptyRecord(), 'keystore', pass)
    r = withResult(r, 'permissions', pass)
    r = withResult(r, 'models', pass)
    expect(nextStep(r)).toBe('name')
    r = withResult(r, 'permissions', { status: 'failed', checkedAt: 2, reason: 'MIC_DENIED' })
    expect(nextStep(r)).toBe('permissions')
  })

  it('only the test can be skipped, and a skip is remembered', () => {
    expect(() => withResult(emptyRecord(), 'models', { status: 'skipped', checkedAt: 1 })).toThrow()
    const r = withResult(emptyRecord(), 'test', { status: 'skipped', checkedAt: 1 })
    expect(r.testSkipped).toBe(true)
    expect(withResult(r, 'test', pass).testSkipped).toBeUndefined()
  })

  it('finishing needs every required step and a name; the test may be skipped', () => {
    expect(canFinish(allPassed())).toBe(true)
    expect(canFinish(withResult(allPassed(), 'test', { status: 'skipped', checkedAt: 1 }))).toBe(true)
    for (const s of ['keystore', 'permissions', 'models', 'name', 'policy'] as const) {
      expect(canFinish(withResult(allPassed(), s, { status: 'failed', checkedAt: 1 })), s).toBe(false)
    }
    expect(canFinish({ ...allPassed(), displayName: undefined })).toBe(false)
  })

  it('a completed setup has no next step until something fails again', () => {
    const r = { ...allPassed(), completedAt: 5 }
    expect(nextStep(r)).toBeNull()
    expect(nextStep(withResult(r, 'keystore', { status: 'failed', checkedAt: 6, reason: 'KEYSTORE_UNAVAILABLE' }))).toBe('keystore')
  })

  it('a version change marks only the models step stale', () => {
    const r = { ...allPassed(), appVersion: '1.0.0', catalogVersion: 1, completedAt: 5 }
    const same = markStale(r, { appVersion: '1.0.0', catalogVersion: 1 })
    expect(same.steps.models?.status).toBe('passed')
    const up = markStale(r, { appVersion: '1.1.0', catalogVersion: 1 })
    expect(up.steps.models?.status).toBe('stale')
    expect(up.steps.keystore?.status).toBe('passed')
    expect(up.appVersion).toBe('1.1.0')
    expect(nextStep(up)).toBe('models')
    expect(markStale(r, { appVersion: '1.0.0', catalogVersion: 2 }).steps.models?.status).toBe('stale')
    // first launch: nothing recorded yet, nothing stale
    expect(markStale(emptyRecord(), { appVersion: '1.0.0', catalogVersion: 1 }).steps.models).toBeUndefined()
  })

  it('cleans the display name', () => {
    expect(cleanDisplayName('  Dr   Jane Citizen ')).toBe('Dr Jane Citizen')
    expect(cleanDisplayName('Dr <b>Jane</b> ⟦L1⟧')).toBe('Dr b Jane /b L1')
    expect(cleanDisplayName('J')).toBeNull()
    expect(cleanDisplayName('x'.repeat(101))).toBeNull()
    expect(cleanDisplayName('x'.repeat(100))).toHaveLength(100)
    expect(cleanDisplayName(42)).toBeNull()
  })

  it('reads back only well-formed records', () => {
    expect(readRecord(null)).toEqual(emptyRecord())
    expect(readRecord('x')).toEqual(emptyRecord())
    const r = readRecord({ steps: { keystore: pass, bogus: pass, models: { status: 'nope', checkedAt: 1 }, name: { status: 'skipped', checkedAt: 1 }, test: { status: 'skipped', checkedAt: 2 } },
      displayName: 'J', completedAt: 'soon', testSkipped: true, appVersion: '1.0.0' })
    expect(r).toEqual({ steps: { keystore: pass, test: { status: 'skipped', checkedAt: 2 } }, testSkipped: true, appVersion: '1.0.0' })
  })
})
