import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Wordmark } from '../components/Logo'
import { LevelBars } from '../components/LevelBars'
import { PILOT_LABEL } from '../../../shared/edition'
import { FIX_TEXT, PROBLEM_TEXT, SETUP_STEPS, STEP_LABEL, type SetupStepId, type StepResult } from '../../../shared/setup'
import type { PolicyView, SetupState, SetupView } from '../../../shared/types'

/**
 * Verbatim's first-run setup (specs/006-installer-first-run): six steps in order, each saying plainly whether it
 * passed, and what to do (or what IT needs to do) when it didn't. Recording stays unavailable until it is finished.
 * English only, like the rest of the clinical screens.
 */
export function ClinicalSetup({ view, download }: { view: SetupView; download: SetupState | undefined }) {
  const next = view.next ?? 'test'
  const [step, setStep] = useState<SetupStepId>(next)
  // follow the first step not yet done, unless the clinician is looking back at one already passed
  useEffect(() => { setStep(next) }, [next])
  const res = view.record.steps[step]
  return (
    <div data-testid="clinical-setup" data-step={step} className="vsetup">
      <div className="vsetup-card">
        <header className="vsetup-head">
          <Wordmark height={26} />
          {view.buildKind === 'pilot' && <span data-testid="pilot-label" className="vsetup-pilot">{PILOT_LABEL}</span>}
        </header>
        <div className="vsetup-body">
          <ol className="vsetup-steps" aria-label="Setup steps">
            {SETUP_STEPS.map((s, i) => {
              const r = view.record.steps[s]
              const reachable = SETUP_STEPS.indexOf(next) >= i
              return (
                <li key={s}>
                  <button data-testid={`setup-nav-${s}`} data-status={r?.status ?? 'pending'} aria-current={s === step ? 'step' : undefined} disabled={!reachable} onClick={() => setStep(s)}>
                    <StatusDot r={r} running={view.checking === s} />
                    <span>{STEP_LABEL[s]}</span>
                  </button>
                </li>
              )
            })}
          </ol>
          <section className="vsetup-panel" aria-live="polite">
            <h1 className="vsetup-title">{STEP_LABEL[step]}</h1>
            {step === 'keystore' && <KeystoreStep res={res} />}
            {step === 'permissions' && <PermissionsStep res={res} />}
            {step === 'models' && <ModelsStep res={res} download={download} />}
            {step === 'name' && <NameStep view={view} />}
            {step === 'policy' && <PolicyStep res={res} />}
            {step === 'test' && <TestStep view={view} />}
            {res?.status === 'failed' && <Problem step={step} res={res} />}
          </section>
        </div>
      </div>
    </div>
  )
}

function StatusDot({ r, running }: { r?: StepResult; running?: boolean }) {
  const s = running ? 'running' : r?.status ?? 'pending'
  const label = { running: 'Checking', pending: 'Not checked yet', passed: 'Passed', failed: 'Needs attention', skipped: 'Skipped', stale: 'Check again' }[s]
  return <span className={`vsetup-dot vsetup-dot-${s}`} role="img" aria-label={label} />
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="vsetup-actions">{children}</div>
}

const check = (s: SetupStepId) => { void window.verbatim.firstRun.check(s) }

/** what went wrong, and a copy for IT when it is theirs to fix */
function Problem({ step, res }: { step: SetupStepId; res: StepResult }) {
  const [copied, setCopied] = useState(false)
  if (!res.reason) return null
  const fix = FIX_TEXT[res.reason]
  const copy = async () => {
    const text = await window.verbatim.firstRun.itSummary(step)
    if (text) { await navigator.clipboard.writeText(text); setCopied(true) }
  }
  return (
    <div data-testid="setup-problem" data-reason={res.reason} className="vsetup-problem" role="alert">
      <p>This needs attention: {PROBLEM_TEXT[res.reason]}.</p>
      {fix && <p className="vsetup-fix">For IT: {fix}</p>}
      {fix && <button data-testid="copy-for-it" className="vsetup-link" onClick={() => void copy()}>{copied ? 'Copied for IT' : 'Copy for IT'}</button>}
    </div>
  )
}

function Continue({ step, res }: { step: SetupStepId; res?: StepResult }) {
  const passed = res?.status === 'passed'
  return (
    <Actions>
      <button data-testid={`check-${step}`} className={passed ? 'vsetup-secondary' : 'vsetup-primary'} onClick={() => check(step)}>{res ? 'Check again' : 'Check'}</button>
    </Actions>
  )
}

function KeystoreStep({ res }: { res?: StepResult }) {
  useEffect(() => { if (!res) check('keystore') }, [res])
  return <>
    <p className="vsetup-text">Verbatim encrypts every consultation with a key that only this computer's secure keystore can unlock. This checks that the keystore works for you.</p>
    {res?.status === 'passed' && <p data-testid="setup-passed" className="vsetup-ok">The keystore works. Consultations will be encrypted on this computer.</p>}
    <Continue step="keystore" res={res} />
  </>
}

function PermissionsStep({ res }: { res?: StepResult }) {
  useEffect(() => { if (!res) check('permissions') }, [res])
  const allow = async () => {
    const st = await window.verbatim.permissions.status()
    if (st.mic === 'denied' || st.mic === 'restricted') await window.verbatim.permissions.open('mic')
    else await window.verbatim.permissions.request('mic')
    if (st.systemAudio === 'unknown') await window.verbatim.permissions.request('systemAudio').catch(() => undefined)
    check('permissions')
  }
  return <>
    <p className="vsetup-text">Verbatim needs the microphone to record a consultation. For telehealth it also needs the call's audio, so it can hear the other side.</p>
    {res?.status === 'passed' && <p data-testid="setup-passed" className="vsetup-ok">The microphone is on.{res.telehealth ? ' Call audio is on too.' : ''}</p>}
    {res?.status === 'passed' && !res.telehealth && <p data-testid="telehealth-off" className="vsetup-note">Call audio is off: in-person consultations work, but telehealth recordings won't capture the other side until it is allowed.</p>}
    <Actions>
      {res?.status !== 'passed' && <button data-testid="allow-mic" className="vsetup-primary" onClick={() => void allow()}>Allow microphone</button>}
      <button data-testid="check-permissions" className="vsetup-secondary" onClick={() => check('permissions')}>Check again</button>
    </Actions>
  </>
}

const gb = (bytes?: number) => (bytes ? `${(bytes / 1e9).toFixed(1)} GB` : '')

function ModelsStep({ res, download }: { res?: StepResult; download?: SetupState }) {
  useEffect(() => { if (!res || res.status === 'stale') check('models') }, [res])
  const running = !res || res.status === 'stale' || (res.status !== 'passed' && res.status !== 'failed')
  const speech = download?.phase === 'ready' ? 1 : download?.fraction ?? 0
  const notes = download?.phase === 'ready' ? (download.notesDownloading ? download.notesFraction ?? 0 : 1) : 0
  const pct = Math.round(((speech + notes) / 2) * 100)
  return <>
    <p className="vsetup-text">Verbatim transcribes and drafts on this computer, with speech, notes and voice models it downloads once from approved hosts. Nothing about you or your patients is sent.</p>
    {res?.status === 'passed'
      ? <p data-testid="setup-passed" className="vsetup-ok">The models are in place and verified.</p>
      : running && download?.phase !== 'error' && <div data-testid="models-progress" className="vsetup-progress">
        <div className="vsetup-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Model download"><span style={{ width: `${pct}%` }} /></div>
        <p className="vsetup-note">{pct}%{download?.notesTotalBytes ? ` · notes model ${gb(download.notesTotalBytes)}` : notes === 1 ? ' · voice models (about 50 MB)' : ''}. You can leave this open; it carries on if Verbatim is closed and opened again.</p>
      </div>}
    {res?.status === 'failed' && <Continue step="models" res={res} />}
  </>
}

function NameStep({ view }: { view: SetupView }) {
  const [name, setName] = useState(view.record.displayName ?? view.suggestedName)
  const [error, setError] = useState(false)
  const save = async () => {
    const r = await window.verbatim.firstRun.setName(name)
    setError(!r.ok)
  }
  const single = name.trim().length > 0 && !/\s/.test(name.trim())
  return <>
    <p className="vsetup-text">Your name signs off notes and letters, and closes each letter.</p>
    <form className="vsetup-form" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <label htmlFor="setup-name">Your name, as it should appear on letters</label>
      <input id="setup-name" data-testid="setup-name" value={name} maxLength={100} autoFocus onChange={(e) => { setName(e.target.value); setError(false) }} placeholder="Dr Jane Citizen" aria-invalid={error || undefined} />
      {error && <p className="vsetup-error" role="alert">Enter 2 to 100 characters.</p>}
      {single && <p className="vsetup-note">Use your full name: a single word leaves "[Clinician name]" in letters for you to fill in.</p>}
      <Actions><button data-testid="save-name" type="submit" className="vsetup-primary">Save name</button></Actions>
    </form>
  </>
}

function PolicyStep({ res }: { res?: StepResult }) {
  const [policy, setPolicy] = useState<PolicyView>()
  useEffect(() => { void window.verbatim.firstRun.policy().then(setPolicy) }, [])
  return <>
    <p className="vsetup-text">These are the department's rules on this computer. Values marked Department come from the policy file your IT team set; the rest are Verbatim's defaults.</p>
    {policy && <>
      <table data-testid="policy-table" className="vsetup-policy">
        <tbody>
          {policy.settings.map((s) => (
            <tr key={s.key} data-key={s.key} data-source={s.source}>
              <th scope="row">{s.label}</th>
              <td>{s.value}</td>
              <td><span className={`vsetup-badge vsetup-badge-${s.source}`}>{s.source === 'department' ? 'Department' : 'Default'}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="vsetup-note">Policy file: <code>{policy.path}</code> {policy.found ? (policy.valid ? '(found)' : '(found, but not valid)') : '(none: defaults in force)'}</p>
      {!policy.valid && <ul data-testid="policy-problems" className="vsetup-problem">{policy.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
    </>}
    <Actions>
      <button data-testid="check-policy" className={res?.status === 'passed' ? 'vsetup-secondary' : 'vsetup-primary'} onClick={() => check('policy')}>{res?.status === 'passed' ? 'Confirmed' : 'These are right'}</button>
    </Actions>
  </>
}

/** a short test recording: microphone only, at most 30 s, transcribed here and then thrown away (FR-015) */
function TestStep({ view }: { view: SetupView }) {
  const [alone, setAlone] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'recording' | 'reading' | 'done'>('idle')
  const [result, setResult] = useState<{ transcript: string; heard: boolean }>()
  const [refused, setRefused] = useState<string>()
  const [finishing, setFinishing] = useState(false)
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => { clearTimeout(stopTimer.current); void window.verbatim.firstRun.test.discard() }, [])
  const stop = async () => {
    clearTimeout(stopTimer.current)
    setPhase('reading')
    const r = await window.verbatim.firstRun.test.stop()
    setResult(r); setPhase('done')
  }
  const start = async () => {
    setRefused(undefined); setResult(undefined)
    const r = await window.verbatim.firstRun.test.start({ confirmedAlone: alone })
    if (!r.ok) { setRefused(r.reason); return }
    setPhase('recording')
    stopTimer.current = setTimeout(() => void stop(), 30_000)
  }
  const finish = async () => {
    setFinishing(true)
    await window.verbatim.firstRun.finish()
    setFinishing(false)
  }
  const passed = view.record.steps.test?.status === 'passed'
  return <>
    <p className="vsetup-text">Say a sentence or two to check that Verbatim hears you. The recording stays on this computer and is deleted as soon as you leave this step.</p>
    <label className="vsetup-check">
      <input type="checkbox" data-testid="confirm-alone" checked={alone} disabled={phase === 'recording'} onChange={(e) => setAlone(e.target.checked)} />
      Only I am in the room – this is not a consultation
    </label>
    {phase === 'recording' && <div className="vsetup-level"><LevelBars height={22} testId="test-level" /> Listening… (up to 30 seconds)</div>}
    {phase === 'reading' && <p className="vsetup-note">Transcribing…</p>}
    {result && (result.heard
      ? <blockquote data-testid="test-transcript" className="vsetup-quote">{result.transcript}</blockquote>
      : <p data-testid="no-speech" className="vsetup-problem">No speech was heard. Check that the right microphone is selected and not muted, then try again.</p>)}
    {refused && <p data-testid="test-refused" className="vsetup-problem" role="alert">{PROBLEM_TEXT[refused as keyof typeof PROBLEM_TEXT] ?? refused}.</p>}
    <Actions>
      {phase === 'recording'
        ? <button data-testid="test-stop" className="vsetup-primary" onClick={() => void stop()}>Stop</button>
        : <button data-testid="test-start" className={passed ? 'vsetup-secondary' : 'vsetup-primary'} disabled={!alone || phase === 'reading'} onClick={() => void start()}>{result ? 'Try again' : 'Start test recording'}</button>}
      {!passed && phase !== 'recording' && <button data-testid="test-skip" className="vsetup-secondary" onClick={() => void window.verbatim.firstRun.test.skip()}>Skip for now</button>}
    </Actions>
    {view.next === null || view.next === 'test'
      ? (passed || view.record.steps.test?.status === 'skipped') && <Actions><button data-testid="setup-finish" className="vsetup-primary" disabled={finishing} onClick={() => void finish()}>Finish setup</button></Actions>
      : null}
  </>
}
