/**
 * Verbatim's "Check setup again" in Settings (specs/006-installer-first-run US4). Runs every check; a step that now
 * fails takes the app back to setup at that step (recording waits), where "Copy for IT" gives the summary. English only.
 */
import { useEffect, useState } from 'react'
import { SETUP_STEPS, STEP_LABEL } from '../../../shared/setup'
import type { SetupView } from '../../../shared/types'

const STATUS_WORD = { passed: 'OK', failed: 'Needs attention', skipped: 'Skipped', pending: 'Not done', stale: 'To check again' } as const

export function SetupCheck() {
  const [view, setView] = useState<SetupView>()
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState(false)
  useEffect(() => {
    void window.verbatim.firstRun.state().then(setView)
    return window.verbatim.firstRun.onState(setView)
  }, [])
  const recheck = async () => {
    setBusy(true)
    try { setView(await window.verbatim.firstRun.recheckAll()) } finally { setBusy(false) }
  }
  const saveName = async () => {
    const r = await window.verbatim.firstRun.setName(name)
    if (!r.ok) { setNameError(true); return }
    setEditing(false); setNameError(false)
  }
  if (!view) return null
  return <>
    <h2 className="settings-section-heading">Setup</h2>
    <div className="settings-group" data-testid="setup-check">
      <div className="settings-row">
        <div className="settings-row-copy">
          <p className="settings-label">Check the keystore, microphone, models and department policy again</p>
          <ul className="settings-description" data-testid="setup-check-results" aria-live="polite">
            {SETUP_STEPS.map((s) => {
              const st = view.record.steps[s]?.status ?? 'pending'
              return <li key={s} data-step={s} data-status={st}>{STEP_LABEL[s]}: {STATUS_WORD[st]}</li>
            })}
          </ul>
        </div>
        <button data-settings-item data-testid="setup-recheck" disabled={busy} onClick={() => void recheck()} className="workspace-button settings-action">{busy ? 'Checking…' : 'Check setup again'}</button>
      </div>
      <div className="settings-row">
        <div className="settings-row-copy">
          <p className="settings-label">Your name on notes and letters</p>
          {editing
            ? <form onSubmit={(e) => { e.preventDefault(); void saveName() }} className="flex gap-2">
                <input data-testid="setup-check-name" aria-label="Your name, as it should appear on letters" value={name} maxLength={100} autoFocus onChange={(e) => { setName(e.target.value); setNameError(false) }} className="settings-select" aria-invalid={nameError || undefined} />
                <button data-testid="setup-check-save-name" type="submit" className="workspace-button settings-action">Save</button>
              </form>
            : <p data-testid="setup-check-display-name" className="settings-description">{view.record.displayName ?? 'Not set: your computer login is used'}</p>}
          {nameError && <p role="alert" className="settings-description">Enter your name as it should appear on letters (2 to 100 characters).</p>}
        </div>
        {!editing && <button data-settings-item data-testid="setup-check-change-name" onClick={() => { setName(view.record.displayName ?? ''); setEditing(true) }} className="workspace-button settings-action">Change name</button>}
      </div>
    </div>
  </>
}
