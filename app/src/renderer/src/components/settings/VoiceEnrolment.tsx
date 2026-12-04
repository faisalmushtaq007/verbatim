// Feature 007 US5 (FR-011a–d): "Your voice". Optional. Explains what is stored, where, that it never leaves this
// computer and how to delete it; recording starts only after an explicit agreement. Three passages, each checked;
// then the voiceprint is saved. Australian English, outside the translation tables like the other clinical-only lines.
import { useEffect, useState } from 'react'

type Status = { enrolled: boolean; enrolledAt?: number; stale?: boolean }
const REASONS: Record<string, string> = {
  'too-short': 'Too little speech was heard. Read the whole passage at an even pace, then try again.',
  'too-noisy': 'The room was too noisy. Find a quieter place, then try again.',
  'no-speech': 'No speech was heard. Check the microphone, then try again.',
  busy: 'Not while a consultation is recording.',
  'no-model': "Voice grouping isn't installed — open Settings → Models to finish setup.",
  'not-agreed': 'Tick the agreement first.',
  'not-started': 'Start again.',
  passages: 'Read all three passages first.',
}

export function VoiceEnrolment() {
  const [status, setStatus] = useState<Status | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [passages, setPassages] = useState<string[] | null>(null)
  const [done, setDone] = useState<boolean[]>([])
  const [recording, setRecording] = useState<number | null>(null)
  const [level, setLevel] = useState(0)
  const [said, setSaid] = useState('')
  const load = () => { void window.verbatim.enrolment.status().then(setStatus, () => {}) }
  useEffect(() => {
    load()
    const off = window.verbatim.enrolment.onLevel(setLevel)
    return () => { off(); void window.verbatim.enrolment.cancel() }
  }, [])
  if (!status) return null

  const start = async () => {
    setSaid('')
    const r = await window.verbatim.enrolment.start({ agreed: true })
    if (!r.ok) { setSaid(REASONS[r.reason]); return }
    setPassages(r.passages); setDone(r.passages.map(() => false))
  }
  const record = async (i: number) => {
    setSaid(''); setRecording(i); setLevel(0)
    try {
      const r = await window.verbatim.enrolment.passage(i)
      if (r.ok) setDone((d) => d.map((x, j) => (j === i ? true : x)))
      else setSaid(REASONS[r.reason])
    } finally { setRecording(null); setLevel(0) }
  }
  const finish = async () => {
    const r = await window.verbatim.enrolment.finish()
    if (!r.ok) { setSaid(REASONS[r.reason]); return }
    setPassages(null); setAgreed(false); setSaid('Your voice is saved. Your consultations will label it Clinician.'); load()
  }
  const remove = async () => {
    await window.verbatim.enrolment.delete()
    setSaid('Your voice has been deleted from this computer.'); load()
  }
  const cancel = () => { void window.verbatim.enrolment.cancel(); setPassages(null); setAgreed(false) }

  return <>
    <h2 className="settings-section-heading">Your voice</h2>
    <div className="settings-group" data-testid="voice-enrolment" data-enrolled={status.enrolled} data-stale={!!status.stale}>
      <div className="settings-row">
        <div className="settings-row-copy">
          <p className="settings-label">Label your voice Clinician in every one-microphone consultation</p>
          <p className="settings-description" data-testid="enrolment-explain">
            Optional. You read three short passages. Verbatim keeps a voiceprint: a list of numbers describing how your voice
            sounds, not a recording. It is stored encrypted on this computer only, in your profile, and is never sent anywhere,
            exported, or included in notes, letters or copies. No one else's voice is ever kept. You can delete it here at any time.
          </p>
          {status.enrolled && status.enrolledAt && <p className="settings-description" data-testid="enrolment-date">Saved {new Date(status.enrolledAt).toLocaleDateString('en-AU', { dateStyle: 'medium' })}.</p>}
          {status.stale && <p className="settings-description" data-testid="enrolment-stale">The voice models have changed since you saved your voice. Read the passages again to keep using it.</p>}
          {said && <p className="settings-description" role="status" data-testid="enrolment-said">{said}</p>}
        </div>
        {status.enrolled && !passages && <button data-testid="enrolment-delete" className="workspace-button settings-action" onClick={() => void remove()}>Delete my voice</button>}
      </div>
      {!passages && <div className="settings-row gap-2">
        <label className="settings-label flex items-center gap-2">
          <input type="checkbox" data-testid="enrolment-agree" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          I agree to Verbatim keeping my voiceprint on this computer
        </label>
        <button data-testid="enrolment-start" disabled={!agreed} className="workspace-button settings-action" onClick={() => void start()}>{status.enrolled || status.stale ? 'Record again' : 'Start'}</button>
      </div>}
      {passages && <>
        {passages.map((p, i) => <div key={i} className="settings-row gap-2" data-testid="enrolment-passage" data-index={i} data-done={done[i]}>
          <p className="settings-description flex-1">“{p}”</p>
          {recording === i
            ? <div role="progressbar" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)} className="w-24 h-2 bg-gray-200 rounded"><span className="block h-2 bg-green-600 rounded" style={{ width: `${Math.round(level * 100)}%` }} /></div>
            : <button data-testid="enrolment-record" disabled={recording !== null} className="workspace-button settings-action" onClick={() => void record(i)}>{done[i] ? 'Read again' : 'Read aloud'}</button>}
          {done[i] && <span aria-label="Accepted">✓</span>}
        </div>)}
        <div className="settings-row gap-2">
          <button data-testid="enrolment-finish" disabled={recording !== null || done.some((d) => !d)} className="workspace-button settings-action" onClick={() => void finish()}>Save my voice</button>
          <button data-testid="enrolment-cancel" disabled={recording !== null} className="workspace-button settings-action" onClick={cancel}>Cancel</button>
        </div>
      </>}
    </div>
  </>
}
