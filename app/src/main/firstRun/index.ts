/**
 * Verbatim's first-run setup in the main process (specs/006-installer-first-run, contracts/setup-ipc.md): runs each
 * step's check, keeps the result in the user's settings, audits failures and completion (step ids and counts only),
 * and pushes the view to the window. Recording is refused until setup is complete.
 */
import { ipcMain } from 'electron'
import { BUILD_KIND } from '../../shared/edition'
import { canFinish, cleanDisplayName, emptyRecord, isSetupStep, markStale, nextStep, withResult, type SetupRecord, type SetupStepId, type StepResult } from '../../shared/setup'
import type { PolicyView, SetupState, SetupView } from '../../shared/types'
import type { PermissionKind, Permissions } from '../permissions'
import type { SafeStorageLike } from '../protection/keys'
import type { Installed } from '../setup'
import { checkKeystore, checkPermissions, modelsResult } from './checks'
import { readSetup, writeSetup } from './record'

export class SetupIncomplete extends Error {
  code = 'SETUP_INCOMPLETE'
  constructor() { super('Finish setting up Verbatim before recording') }
}

export type FirstRunDeps = {
  settingsFile: string
  keystore: SafeStorageLike
  platform?: string
  permissions: Pick<Permissions, 'status'>
  kinds: readonly PermissionKind[]
  /** the model download (main/setup.ts SetupController) */
  models: { readonly state: SetupState; onState(cb: (s: SetupState) => void): unknown; installed(): Installed | undefined; retry(): Promise<void> | void }
  appVersion: string
  catalogVersion: number
  /** the department policy view (US3); its step passes even when the file is invalid, with a warning */
  policy(): PolicyView
  audit(action: 'setup.completed' | 'setup.step_failed' | 'setup.test_confirmed', id: string | null, counts?: Record<string, number>): void
  /** the name the field starts with (the Mac's full name; empty elsewhere) */
  suggestName(): string
  send(view: SetupView): void
  now?: () => number
}

export type FirstRun = ReturnType<typeof createFirstRun>

export function createFirstRun(d: FirstRunDeps) {
  const now = () => (d.now ?? Date.now)()
  let record: SetupRecord = markStale(readSetup(d.settingsFile), { appVersion: d.appVersion, catalogVersion: d.catalogVersion })
  let checking: SetupStepId | undefined
  const attempts = new Map<SetupStepId, number>()

  const isComplete = () => record.completedAt != null && nextStep(record) === null
  const view = (): SetupView => ({ record, next: nextStep(record), complete: isComplete(), buildKind: BUILD_KIND, suggestedName: record.displayName ?? d.suggestName(), ...(checking && { checking }) })
  const save = () => { writeSetup(d.settingsFile, record); d.send(view()) }

  /** records a result; a new failure (or a different reason) is audited with the step id only */
  const put = (step: SetupStepId, res: StepResult) => {
    const before = record.steps[step]
    record = withResult(record, step, res)
    if (res.status === 'failed' && (before?.status !== 'failed' || before.reason !== res.reason)) {
      const n = (attempts.get(step) ?? 0) + 1
      attempts.set(step, n)
      d.audit('setup.step_failed', step, { attempt: Math.min(n, 999) })
    }
  }

  const modelsNow = (): StepResult | 'running' => modelsResult(d.models.state, d.models.installed(), now())
  const putModels = () => {
    const r = modelsNow()
    if (r !== 'running') { put('models', r); return true }
    return false
  }

  const nameResult = (): StepResult => (record.displayName ? { status: 'passed', checkedAt: now() } : { status: 'pending', checkedAt: now() })
  const policyResult = (): StepResult => {
    const p = d.policy()
    return { status: 'passed', checkedAt: now(), ...(p.found && !p.valid && { reason: 'POLICY_INVALID' as const }) }
  }

  async function check(step: SetupStepId): Promise<SetupView> {
    checking = step
    d.send(view())
    try {
      if (step === 'keystore') put(step, checkKeystore(d.keystore, { platform: d.platform, unlocked: true, now: now() }))
      else if (step === 'permissions') put(step, checkPermissions(await d.permissions.status(), { kinds: d.kinds, now: now() }))
      else if (step === 'models') {
        // a failed download is tried again; a running one reports through onState
        if (d.models.state.phase === 'error') await d.models.retry()
        putModels()
      } else if (step === 'name') put(step, nameResult())
      else if (step === 'policy') put(step, policyResult())
      // the test recording's result comes from its own calls (testRecording.ts)
    } finally {
      checking = undefined
      save()
    }
    return view()
  }

  /** at launch: the quick checks only, so a computer that changed since (keystore, mic, models) is caught */
  async function launch() {
    record = { ...record, appVersion: d.appVersion, catalogVersion: d.catalogVersion }
    if (record.steps.keystore) put('keystore', checkKeystore(d.keystore, { platform: d.platform, unlocked: true, now: now() }))
    if (record.steps.permissions) put('permissions', checkPermissions(await d.permissions.status().catch(() => null) ?? { mic: 'unknown', systemAudio: 'unknown', calendar: 'unknown', notifications: 'unknown', accessibility: 'unknown' }, { kinds: d.kinds, now: now() }))
    save()
  }

  // the download moves on its own: the models step follows it once the step has been reached
  d.models.onState(() => {
    if (!record.steps.models && nextStep(record) !== 'models') return
    if (putModels()) save(); else d.send(view())
  })

  return {
    view,
    check,
    launch,
    /** "Check setup again" (US4): every check again; the name and completion stay */
    async recheckAll(): Promise<SetupView> {
      for (const s of ['keystore', 'permissions', 'models', 'name', 'policy'] as const) await check(s)
      return view()
    },
    setName(raw: unknown): { ok: true; name: string } | { ok: false; reason: 'NAME_INVALID' } {
      const name = cleanDisplayName(raw)
      if (!name) { put('name', { status: 'failed', checkedAt: now(), reason: 'NAME_INVALID' }); save(); return { ok: false, reason: 'NAME_INVALID' } }
      record = { ...record, displayName: name }
      put('name', { status: 'passed', checkedAt: now() })
      save()
      return { ok: true, name }
    },
    /** the test recording's outcome (testRecording.ts) */
    setTest(res: StepResult) { put('test', res); save(); return view() },
    finish(): { ok: boolean; next?: SetupStepId } {
      if (!canFinish(record)) return { ok: false, ...(nextStep(record) && { next: nextStep(record)! }) }
      const first = record.completedAt == null
      record = { ...record, completedAt: record.completedAt ?? now() }
      if (first) d.audit('setup.completed', null, { steps: 6, skipped: record.steps.test?.status === 'skipped' ? 1 : 0 })
      save()
      return { ok: true }
    },
    /** the signer for sign-off: the clinician's own name once setup has it */
    displayName: (): string | undefined => record.displayName,
    /** recording may start: setup finished and nothing required has failed since */
    complete: isComplete,
    /** fake mode only: e2e tests of other features start with setup done (no name: the signer stays the OS login) */
    markDoneForTests() { record = { ...emptyRecord(), completedAt: now() }; save() },
  }
}

/** first-run:* channels (contracts/setup-ipc.md); the test recording and IT summary add theirs in their own modules */
export function hookFirstRun(f: FirstRun) {
  ipcMain.handle('first-run:state', () => f.view())
  ipcMain.handle('first-run:check', (_e, step: unknown) => (isSetupStep(step) ? f.check(step) : f.view()))
  ipcMain.handle('first-run:recheck-all', () => f.recheckAll())
  ipcMain.handle('first-run:set-name', (_e, name: unknown) => f.setName(name))
  ipcMain.handle('first-run:finish', () => f.finish())
}
