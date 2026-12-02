/**
 * Verbatim's first-run setup (specs/006-installer-first-run data-model.md): the steps, what each last found, and the
 * pure rules for resuming, finishing and re-checking. Nothing here is patient data; it lives in the user's settings.
 */

export const SETUP_STEPS = ['keystore', 'permissions', 'models', 'name', 'policy', 'test'] as const
export type SetupStepId = typeof SETUP_STEPS[number]
export const isSetupStep = (x: unknown): x is SetupStepId => SETUP_STEPS.includes(x as SetupStepId)

export const REASON_CODES = [
  'KEYSTORE_UNAVAILABLE', 'KEYSTORE_BASIC_TEXT', 'KEYSTORE_ROUNDTRIP',
  'MIC_DENIED', 'MIC_BLOCKED_BY_ORG', 'MIC_NONE', 'CALL_AUDIO_DENIED',
  'HOSTS_BLOCKED', 'TLS_FAILED', 'DISK_SPACE', 'CHECKSUM', 'DOWNLOAD_STALLED', 'MODELS_SETUP_FAILED',
  'NAME_INVALID', 'POLICY_INVALID',
  'NO_SPEECH', 'TEST_BUSY', 'TEST_UNCONFIRMED',
] as const
export type ReasonCode = typeof REASON_CODES[number]
const isReason = (x: unknown): x is ReasonCode => REASON_CODES.includes(x as ReasonCode)

export type StepStatus = 'pending' | 'passed' | 'failed' | 'skipped' | 'stale'
export type StepResult = {
  status: StepStatus
  checkedAt: number
  /** why it failed (or, for policy and call audio, a warning on a pass) */
  reason?: ReasonCode
  /** permissions only: call audio granted (telehealth); never required */
  telehealth?: boolean
}

export type SetupRecord = {
  steps: Partial<Record<SetupStepId, StepResult>>
  displayName?: string
  appVersion?: string
  catalogVersion?: number
  completedAt?: number
  testSkipped?: boolean
}

export const emptyRecord = (): SetupRecord => ({ steps: {} })

const STATUSES: readonly StepStatus[] = ['pending', 'passed', 'failed', 'skipped', 'stale']

/** a record read back from the settings file: anything malformed is dropped, never trusted */
export function readRecord(x: unknown): SetupRecord {
  if (!x || typeof x !== 'object') return emptyRecord()
  const o = x as Record<string, unknown>
  const steps: SetupRecord['steps'] = {}
  if (o.steps && typeof o.steps === 'object') {
    for (const [k, v] of Object.entries(o.steps as Record<string, unknown>)) {
      if (!isSetupStep(k) || !v || typeof v !== 'object') continue
      const r = v as Record<string, unknown>
      if (!STATUSES.includes(r.status as StepStatus) || typeof r.checkedAt !== 'number') continue
      if (r.status === 'skipped' && k !== 'test') continue
      steps[k] = { status: r.status as StepStatus, checkedAt: r.checkedAt, ...(isReason(r.reason) && { reason: r.reason }), ...(typeof r.telehealth === 'boolean' && { telehealth: r.telehealth }) }
    }
  }
  const name = typeof o.displayName === 'string' ? cleanDisplayName(o.displayName) : null
  return {
    steps,
    ...(name && { displayName: name }),
    ...(typeof o.appVersion === 'string' && { appVersion: o.appVersion }),
    ...(typeof o.catalogVersion === 'number' && { catalogVersion: o.catalogVersion }),
    ...(typeof o.completedAt === 'number' && { completedAt: o.completedAt }),
    ...(o.testSkipped === true && { testSkipped: true }),
  }
}

const statusOf = (r: SetupRecord, s: SetupStepId): StepStatus => r.steps[s]?.status ?? 'pending'
const done = (r: SetupRecord, s: SetupStepId) => statusOf(r, s) === 'passed' || (s === 'test' && statusOf(r, s) === 'skipped')

/** the step setup opens at: the first not yet passed (or skipped, for the test); null when every step is done (Finish may still be pending) */
export function nextStep(r: SetupRecord): SetupStepId | null {
  if (r.completedAt != null && SETUP_STEPS.every((s) => statusOf(r, s) !== 'failed' && statusOf(r, s) !== 'stale')) return null
  return SETUP_STEPS.find((s) => !done(r, s)) ?? null
}

/** every required step passed, and the test passed or was skipped (FR-016) */
export const canFinish = (r: SetupRecord): boolean => SETUP_STEPS.every((s) => done(r, s)) && !!r.displayName

/** after an upgrade (app or catalog version changed), only the models step is checked again (research §7) */
export function markStale(r: SetupRecord, v: { appVersion: string; catalogVersion: number }): SetupRecord {
  const changed = (r.appVersion != null && r.appVersion !== v.appVersion) || (r.catalogVersion != null && r.catalogVersion !== v.catalogVersion)
  const models = r.steps.models
  const steps = changed && models?.status === 'passed' ? { ...r.steps, models: { ...models, status: 'stale' as const } } : r.steps
  return { ...r, steps, appVersion: v.appVersion, catalogVersion: v.catalogVersion }
}

/** sets one step's result; a test skip is remembered so Settings can offer the test later */
export function withResult(r: SetupRecord, step: SetupStepId, res: StepResult): SetupRecord {
  if (res.status === 'skipped' && step !== 'test') throw new Error('only the test recording can be skipped')
  const testSkipped = step === 'test' ? res.status === 'skipped' : r.testSkipped
  return { ...r, steps: { ...r.steps, [step]: res }, ...(testSkipped ? { testSkipped: true } : { testSkipped: undefined }) }
}

/** the clinician's name as signed: one line, no markup, 2–100 characters; null when unusable */
export function cleanDisplayName(s: unknown): string | null {
  if (typeof s !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const v = s.replace(/[\u0000-\u001f\u007f⟦⟧<>]/g, ' ').replace(/\s+/g, ' ').trim()
  return v.length >= 2 && v.length <= 100 ? v : null
}

export const STEP_LABEL: Record<SetupStepId, string> = {
  keystore: 'Protection', permissions: 'Recording permissions', models: 'Speech and notes models', name: 'Your name', policy: 'Department policy', test: 'Test recording',
}

/** who signs off a note or letter: the clinician's own name from setup, else the OS login (T011); the audit log keeps the OS login */
export const signerFor = (displayName: string | undefined, login: () => string): string => displayName ?? login()

/** a one-line description of each reason, in plain Australian English (setup screen and IT summary) */
export const PROBLEM_TEXT: Record<ReasonCode, string> = {
  KEYSTORE_UNAVAILABLE: "the computer's secure keystore is not available, so consultations cannot be protected",
  KEYSTORE_BASIC_TEXT: 'no secure keyring is running for this user; only an unprotected fallback is available',
  KEYSTORE_ROUNDTRIP: 'the keystore did not return what was stored in it',
  MIC_DENIED: 'Verbatim is not allowed to use the microphone',
  MIC_BLOCKED_BY_ORG: 'a device-management setting blocks the microphone for Verbatim',
  MIC_NONE: 'no microphone was found',
  CALL_AUDIO_DENIED: 'call audio is off, so telehealth recordings will not capture the other side',
  HOSTS_BLOCKED: 'the approved model download hosts could not be reached',
  MODELS_SETUP_FAILED: 'the speech or notes models could not be set up on this computer',
  TLS_FAILED: 'the secure connection to the model hosts was altered or refused',
  DISK_SPACE: 'there is not enough free disk space for the models',
  CHECKSUM: 'a downloaded model did not match its checksum and was discarded',
  DOWNLOAD_STALLED: 'the model download kept stalling',
  NAME_INVALID: 'the name must be 2 to 100 characters',
  POLICY_INVALID: 'the department policy file could not be used in full, so defaults are in force',
  NO_SPEECH: 'no speech was heard',
  TEST_BUSY: 'a consultation is being recorded',
  TEST_UNCONFIRMED: 'confirm that only you are in the room first',
}

/** stands for the allowlisted host names, which only the main process fills in (itSummary's modelHosts) */
const MODEL_HOSTS = 'the model download hosts'

/** what IT needs to do; codes the clinician fixes on the spot have none (contracts/it-summary.md) */
export const FIX_TEXT: Partial<Record<ReasonCode, string>> = {
  KEYSTORE_UNAVAILABLE: 'Windows: the user profile must be fully loaded (DPAPI). macOS: the login keychain must be unlocked. Linux: install and unlock GNOME Keyring or KWallet.',
  KEYSTORE_BASIC_TEXT: 'Linux: a Secret Service keyring (GNOME Keyring or KWallet) must be running and unlocked for this user.',
  KEYSTORE_ROUNDTRIP: "Reset this user's keychain entry for Verbatim, then check again.",
  MIC_DENIED: 'Allow microphone access for Verbatim in the system privacy settings.',
  MIC_BLOCKED_BY_ORG: 'Allow the microphone for Verbatim (au.verbatim.app) in the MDM or Group Policy profile.',
  MIC_NONE: 'Connect a microphone.',
  HOSTS_BLOCKED: `Allow outbound HTTPS to ${MODEL_HOSTS} (see the IT deployment guide).`,
  MODELS_SETUP_FAILED: 'Reinstall Verbatim from the current installer. If it happens again, send this summary to the Verbatim support team.',
  TLS_FAILED: `Allow outbound HTTPS to ${MODEL_HOSTS} without TLS inspection (see the IT deployment guide).`,
  DISK_SPACE: "Free the stated space on the drive that holds the user's profile.",
  CHECKSUM: 'Check again. If it repeats, a proxy may be altering downloads.',
  DOWNLOAD_STALLED: 'Check the proxy or firewall timeout for long downloads.',
  POLICY_INVALID: 'Fix the department policy file (see the IT deployment guide for its format and location).',
}

export type SummaryContext = {
  app: string; version: string; buildKind: 'pilot' | 'release'
  os: string; osVersion: string; arch: string
  /** the check's time, already formatted in local time with its zone */
  checkedAt: string
  /** the policy validator's problem list (no values), for POLICY_INVALID only */
  policyProblems?: string[]
  /** the allowlist (shared/downloadHosts.ts), named in the fix for blocked or inspected downloads */
  modelHosts?: readonly string[]
}

/**
 * The copyable summary of a failed step for IT (FR-019). Only what the context gives: never a name, path, transcript,
 * note, letter, consent text or audit entry. null when the step has not failed, or the clinician fixes it themselves.
 */
export function itSummary(step: SetupStepId, r: SetupRecord, c: SummaryContext): string | null {
  const res = r.steps[step]
  const reason = res?.reason
  if (!res || !reason || (res.status !== 'failed' && reason !== 'POLICY_INVALID')) return null
  const text = FIX_TEXT[reason]
  if (!text) return null
  const fix = c.modelHosts?.length ? text.replace(MODEL_HOSTS, c.modelHosts.join(' and ')) : text
  const pilot = c.buildKind === 'pilot' ? 'pilot – not for clinical use' : 'release'
  const problems = reason === 'POLICY_INVALID' && c.policyProblems?.length ? c.policyProblems.slice(0, 3).map((p) => `  - ${p}`) : []
  return [
    `${c.app} setup check failed`,
    `App: ${c.app} ${c.version} (${pilot})`,
    `System: ${c.os} ${c.osVersion} ${c.arch}`,
    `Step: ${STEP_LABEL[step]}`,
    `Problem: ${reason} – ${PROBLEM_TEXT[reason]}`,
    ...problems,
    `Fix: ${fix}`,
    `Checked: ${c.checkedAt}`,
  ].join('\n')
}
