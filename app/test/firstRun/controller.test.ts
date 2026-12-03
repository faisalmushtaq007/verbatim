import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createFirstRun, type FirstRunDeps } from '../../src/main/firstRun'
import type { PermissionStatus } from '../../src/main/permissions'
import type { SafeStorageLike } from '../../src/main/protection/keys'
import { signerFor } from '../../src/shared/setup'
import type { SetupState, SetupView } from '../../src/shared/types'

const keystore = (ok = true): SafeStorageLike => ({
  isEncryptionAvailable: () => ok, getSelectedStorageBackend: () => 'gnome_libsecret',
  encryptString: (p) => Buffer.from(p), decryptString: (c) => c.toString(),
})

function harness(o: { file?: string; mic?: PermissionStatus['mic']; appVersion?: string; models?: SetupState; installed?: { asr: string; llm?: string; diar?: { segmentation: string; embedding: string } } } = {}) {
  const file = o.file ?? join(mkdtempSync(join(tmpdir(), 'firstrun-')), 'settings.json')
  const audits: Array<[string, string | null, Record<string, number> | undefined]> = []
  const sent: SetupView[] = []
  let modelState: SetupState = o.models ?? { phase: 'ready', fraction: 1 }
  let installed = o.installed ?? { asr: '/m/a.bin', llm: '/m/l.gguf', diar: { segmentation: '/m/s.onnx', embedding: '/m/e.onnx' } }
  const listeners: Array<(s: SetupState) => void> = []
  let retries = 0
  const mic = { v: o.mic ?? 'granted' as PermissionStatus['mic'] }
  const deps: FirstRunDeps = {
    settingsFile: file, keystore: keystore(), platform: 'linux',
    permissions: { status: async () => ({ mic: mic.v, systemAudio: 'granted', calendar: 'unknown', notifications: 'unknown', accessibility: 'unknown' }) },
    kinds: ['mic', 'systemAudio'],
    models: { get state() { return modelState }, onState: (cb) => listeners.push(cb), installed: () => installed, retry: () => { retries++ } },
    appVersion: o.appVersion ?? '1.0.0', catalogVersion: 1,
    policy: () => ({ path: '/etc/verbatim/policy.json', found: false, valid: true, problems: [], settings: [] }),
    audit: (a, id, c) => { audits.push([a, id, c]) },
    suggestName: () => '', send: (v) => { sent.push(v) }, now: () => 1000,
  }
  const f = createFirstRun(deps)
  return {
    f, file, audits, sent, mic,
    setModels(s: SetupState, i?: { asr: string; llm?: string; diar?: { segmentation: string; embedding: string } }) { modelState = s; if (i) installed = i; listeners.forEach((l) => l(s)) },
    get retries() { return retries },
  }
}

describe('first-run controller (contracts/setup-ipc.md)', () => {
  it('walks the steps, keeps progress in settings, and finishes with one audit line', async () => {
    const h = harness()
    expect(h.f.view().next).toBe('keystore')
    await h.f.check('keystore'); await h.f.check('permissions'); await h.f.check('models')
    expect(h.f.view().next).toBe('name')
    expect(h.f.setName('J')).toEqual({ ok: false, reason: 'NAME_INVALID' })
    expect(h.f.setName('  Dr Jane  Citizen ')).toEqual({ ok: true, name: 'Dr Jane Citizen' })
    await h.f.check('policy')
    expect(h.f.view().next).toBe('test')
    expect(h.f.finish().ok).toBe(false)
    h.f.setTest({ status: 'skipped', checkedAt: 1000 })
    expect(h.f.finish()).toEqual({ ok: true })
    expect(h.f.complete()).toBe(true)
    expect(h.f.view().next).toBeNull()
    expect(h.audits.filter(([a]) => a === 'setup.completed')).toEqual([['setup.completed', null, { steps: 6, skipped: 1 }]])
    // a second finish is not audited again
    h.f.finish()
    expect(h.audits.filter(([a]) => a === 'setup.completed')).toHaveLength(1)
    // stored per user, read back by a new launch
    expect(JSON.parse(readFileSync(h.file, 'utf8')).setup.displayName).toBe('Dr Jane Citizen')
    expect(harness({ file: h.file }).f.view().next).toBeNull()
  })

  it('audits a failure once per new reason, with the step only', async () => {
    const h = harness({ mic: 'denied' })
    await h.f.check('permissions'); await h.f.check('permissions')
    h.mic.v = 'restricted'
    await h.f.check('permissions')
    expect(h.audits).toEqual([['setup.step_failed', 'permissions', { attempt: 1 }], ['setup.step_failed', 'permissions', { attempt: 2 }]])
    expect(h.f.view().record.steps.permissions).toMatchObject({ status: 'failed', reason: 'MIC_BLOCKED_BY_ORG' })
  })

  it('follows the download: running, then passed once speech, notes and voice models are in; a failed one is retried', async () => {
    const h = harness({ models: { phase: 'downloading', fraction: 0.1 }, installed: { asr: '' } })
    await h.f.check('keystore'); await h.f.check('permissions')
    await h.f.check('models')
    expect(h.f.view().record.steps.models).toBeUndefined()
    h.setModels({ phase: 'error', fraction: 0.2, reason: 'HOSTS_BLOCKED' })
    expect(h.f.view().record.steps.models).toMatchObject({ status: 'failed', reason: 'HOSTS_BLOCKED' })
    await h.f.check('models')
    expect(h.retries).toBe(1)
    h.setModels({ phase: 'ready', fraction: 1 }, { asr: '/a', llm: '/l', diar: { segmentation: '/s', embedding: '/e' } })
    expect(h.f.view().record.steps.models?.status).toBe('passed')
    expect(h.f.view().next).toBe('name')
  })

  it('a finished setup whose mic is turned off is caught at launch and blocks recording', async () => {
    const h = harness()
    for (const s of ['keystore', 'permissions', 'models'] as const) await h.f.check(s)
    h.f.setName('Dr Jane Citizen'); await h.f.check('policy'); h.f.setTest({ status: 'passed', checkedAt: 1 }); h.f.finish()
    const again = harness({ file: h.file, mic: 'denied' })
    expect(again.f.complete()).toBe(true)
    await again.f.launch()
    expect(again.f.complete()).toBe(false)
    expect(again.f.view().next).toBe('permissions')
  })

  it('an upgrade re-checks only the models step', async () => {
    const h = harness()
    for (const s of ['keystore', 'permissions', 'models'] as const) await h.f.check(s)
    h.f.setName('Dr Jane Citizen'); await h.f.check('policy'); h.f.setTest({ status: 'passed', checkedAt: 1 }); h.f.finish()
    const up = harness({ file: h.file, appVersion: '1.1.0' })
    expect(up.f.view().next).toBe('models')
    expect(up.f.view().record.steps.keystore?.status).toBe('passed')
  })

  it('fake mode can start with setup done, keeping the OS login as signer', () => {
    const h = harness()
    h.f.markDoneForTests()
    expect(h.f.complete()).toBe(true)
    expect(signerFor(h.f.displayName(), () => 'jcitizen')).toBe('jcitizen')
    h.f.setName('Dr Jane Citizen')
    expect(signerFor(h.f.displayName(), () => 'jcitizen')).toBe('Dr Jane Citizen')
  })
})
