/**
 * Clinical edition (specs/002-patient-data-protection US2): consent before recording. Opens whenever a start or a
 * resume is waiting for it; the clinician records, for everyone present, their role, whether they agreed and how.
 * Plain Australian English, outside the translation tables like the other clinical-only text.
 */
import { useEffect, useState } from 'react'
import { Modal, ModalClose } from './Modal'
import type { ConsentPersonInput } from '../../../shared/types'

type Need = { start?: { title?: string; folderId?: string }; meetingId?: string }
const ROLES: Array<[ConsentPersonInput['role'], string]> = [['patient', 'Patient'], ['carer', 'Carer or family'], ['interpreter', 'Interpreter'], ['student', 'Student'], ['other', 'Other']]

export function ConsentHost() {
  const [need, setNeed] = useState<Need>()
  useEffect(() => window.verbatim.consent.onNeeded(setNeed), [])
  return need ? <ConsentDialog need={need} onDone={() => setNeed(undefined)} /> : null
}

function ConsentDialog({ need, onDone }: { need: Need; onDone(): void }) {
  const [wording, setWording] = useState('')
  const [persons, setPersons] = useState<ConsentPersonInput[]>([{ role: 'patient', consented: true, method: 'verbal' }])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { void window.verbatim.consent.wording().then((w) => setWording(w.text), () => {}) }, [])
  const set = (i: number, patch: Partial<ConsentPersonInput>) => setPersons((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)))
  const save = async () => {
    setBusy(true); setError('')
    try {
      const r = await window.verbatim.consent.record({ persons, ...(need.meetingId ? { meetingId: need.meetingId } : { start: need.start ?? {} }) })
      if (!r.ok) { setError(r.error); return }
      if (need.meetingId) await window.verbatim.meetings.resume(need.meetingId)
      onDone()
    } catch { setError('Consent could not be saved. Nothing has been recorded.') } finally { setBusy(false) }
  }
  return <Modal testId="consent-dialog" title="Consent before recording" description={wording} onCancel={onDone} busy={busy}>
    <form onSubmit={(e) => { e.preventDefault(); void save() }}>
      <ul className="mx-5 mb-3 flex flex-col gap-2" data-testid="consent-persons">
        {persons.map((p, i) => <li key={i} className="flex items-center gap-2 text-[13px]" data-testid="consent-person">
          <select aria-label="Role" data-testid="consent-role" value={p.role} disabled={busy} onChange={(e) => set(i, { role: e.target.value as ConsentPersonInput['role'] })} className="settings-select">
            {ROLES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <select aria-label="Agreed" data-testid="consent-agreed" value={p.consented ? 'yes' : 'no'} disabled={busy} onChange={(e) => set(i, { consented: e.target.value === 'yes' })} className="settings-select">
            <option value="yes">Agreed</option><option value="no">Did not agree</option>
          </select>
          <select aria-label="How" data-testid="consent-method" value={p.method} disabled={busy} onChange={(e) => set(i, { method: e.target.value as ConsentPersonInput['method'] })} className="settings-select">
            <option value="verbal">Verbally</option><option value="written">In writing</option>
          </select>
          {i > 0 && <button type="button" className="ghost-btn" aria-label="Remove person" disabled={busy} onClick={() => setPersons((ps) => ps.filter((_, j) => j !== i))}>Remove</button>}
        </li>)}
      </ul>
      <button type="button" data-testid="consent-add" className="ghost-btn mx-5 mb-3" disabled={busy || persons.length >= 20}
        onClick={() => setPersons((ps) => [...ps, { role: 'carer', consented: true, method: 'verbal' }])}>Add someone else present</button>
      {error && <p className="modal-error" role="alert" data-testid="consent-error">{error}</p>}
      <div className="modal-actions">
        <button data-dialog-focus data-testid="consent-save" type="submit" disabled={busy} className="modal-button primary">Save consent and record</button>
        <ModalClose data-testid="consent-cancel" type="button" data-dialog-cancel disabled={busy} className="workspace-button">Cancel</ModalClose>
      </div>
    </form>
  </Modal>
}

/** "Consent withdrawn": recording stops at once and everything about this consultation is permanently deleted */
export function WithdrawConsent({ id }: { id: string }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const withdraw = async () => {
    setBusy(true); setFailed(false)
    try { await window.verbatim.consent.withdraw(id); setAsking(false) } catch { setFailed(true) } finally { setBusy(false) }
  }
  return <>
    <button type="button" data-testid="consent-withdraw" className="workspace-button" onClick={() => setAsking(true)}>Consent withdrawn</button>
    {asking && <Modal testId="consent-withdraw-dialog" role="alertdialog" title="Consent withdrawn?" busy={busy} onCancel={() => setAsking(false)}
      description="Recording stops now, and this consultation's recording, transcript and notes are permanently deleted. This can't be undone.">
      {failed && <p className="modal-error" role="alert">The consultation could not be deleted. Try again.</p>}
      <div className="modal-actions">
        <button data-testid="consent-withdraw-confirm" type="button" disabled={busy} className="modal-button primary" onClick={() => void withdraw()}>Delete permanently</button>
        <ModalClose data-dialog-cancel type="button" disabled={busy} className="workspace-button">Cancel</ModalClose>
      </div>
    </Modal>}
  </>
}

/** whether a note is signed off (clinical): editors go read-only, the Sign off button becomes a label */
export function useSignedOff(id: string, clinical: boolean) {
  const [signed, setSigned] = useState<{ at: number; by: string } | null>(null)
  useEffect(() => {
    if (!clinical) return
    let on = true
    void window.verbatim.signOff.get(id).then((s) => { if (on) setSigned(s) }, () => {})
    return () => { on = false }
  }, [id, clinical])
  return [signed, setSigned] as const
}

/** "Sign off": the note is reviewed and final; its recording is deleted now */
export function SignOffAction({ id, signed, onSigned }: { id: string; signed: { at: number; by: string } | null; onSigned(s: { at: number; by: string }): void }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  if (signed) return <span data-testid="signed-off" className="settings-description">Signed off {new Date(signed.at).toLocaleDateString()}</span>
  const sign = async () => {
    setBusy(true)
    try { const s = await window.verbatim.signOff.sign(id); if (s) { onSigned(s); setAsking(false) } } finally { setBusy(false) }
  }
  return <>
    <button type="button" data-testid="sign-off" className="workspace-button" onClick={() => setAsking(true)}>Sign off</button>
    {asking && <Modal testId="sign-off-dialog" role="alertdialog" title="Sign off this note?" busy={busy} onCancel={() => setAsking(false)}
      description="This note is reviewed and final: it can no longer be edited here. Its recording will be deleted now.">
      <div className="modal-actions">
        <button data-testid="sign-off-confirm" type="button" disabled={busy} className="modal-button primary" onClick={() => void sign()}>Sign off</button>
        <ModalClose data-dialog-cancel type="button" disabled={busy} className="workspace-button">Cancel</ModalClose>
      </div>
    </Modal>}
  </>
}

/** "Recording deleted on …, kept until …" under the note's actions (T048) */
export function RetentionDates({ id, refresh }: { id: string; refresh: unknown }) {
  const [d, setD] = useState<{ audioUntil: number | null; keptUntil: number } | null>(null)
  useEffect(() => { let on = true; void window.verbatim.signOff.retention(id).then((r) => { if (on) setD(r) }, () => {}); return () => { on = false } }, [id, refresh])
  if (!d) return null
  const day = (t: number) => new Date(t).toLocaleDateString()
  return <span data-testid="retention-dates" className="settings-description">
    {d.audioUntil ? `Recording deleted on ${day(d.audioUntil)} · ` : 'No recording kept · '}Kept until {day(d.keptUntil)}
  </span>
}
