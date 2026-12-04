import { useEffect, useState } from 'react'
import type { VoicesReason, VoicesStatus as Status } from '../../../shared/types'

/**
 * Clinical edition (feature 007): voice grouping of a one-microphone consultation or an imported file. While it runs:
 * progress, and Cancel. When it could not run: why, and what to do. English only, like the other clinical screens.
 */
const REASONS: Record<VoicesReason, string> = {
  // FR-013 / T045: one message for both; Settings → Models shows why and tries again
  'no-model': "Voice grouping isn't installed — open Settings → Models to finish setup. Lines can be labelled one by one meanwhile.",
  'model-unverified': "Voice grouping isn't installed — open Settings → Models to finish setup. Lines can be labelled one by one meanwhile.",
  'no-recording': 'The recording is not kept, so voices cannot be told apart. Label lines one by one.',
  'helper-failed': 'Voice grouping stopped with an error. Label lines one by one, or try grouping again.',
  cancelled: 'Voice grouping was cancelled. Label lines one by one, or try grouping again.',
  timeout: 'Voice grouping took too long and was stopped. Label lines one by one, or try grouping again.',
  'asr-lag': 'Voice grouping is paused while live transcription catches up.',
}

export function useVoices(meetingId: string, enabled: boolean): Status | null {
  const [status, setStatus] = useState<Status | null>(null)
  useEffect(() => {
    if (!enabled) return
    let live = true
    const read = () => { void window.verbatim.voices.status(meetingId).then((s) => { if (live) setStatus(s) }) }
    read()
    const off = window.verbatim.voices.onChanged((e) => {
      if (e.meetingId !== meetingId) return
      // progress comes often: shown at once; the rest (reason, voices) read when it settles
      setStatus((s) => ({ ...(s ?? { canGroup: false }), state: e.state, progress: e.progress }))
      if (e.state !== 'running') read()
    })
    return () => { live = false; off() }
  }, [meetingId, enabled])
  return status
}

/** "Group voices" (FR-009a): shown only when it would start (a recording kept, the models in, nothing running) */
function GroupVoices({ meetingId, again }: { meetingId: string; again: boolean }) {
  return <button type="button" data-testid="voices-group" className="ghost-btn" onClick={() => void window.verbatim.voices.group(meetingId)}>{again ? 'Group voices again' : 'Group voices'}</button>
}

export function VoicesStatus({ meetingId, status }: { meetingId: string; status: Status | null }) {
  if (!status) return null
  const group = status.canGroup && status.state !== 'running' && status.state !== 'waiting'
  if (status.state === 'running' || (status.state === 'waiting' && status.reason !== 'asr-lag')) {
    return <div data-testid="voices-progress" role="status" className="voices-progress flex w-full items-center gap-3 rounded-lg border border-line px-3 py-2 text-xs">
      <span>{status.state === 'waiting' ? 'Waiting to tell voices apart…' : 'Telling voices apart…'}</span>
      <progress max={100} value={status.progress} aria-label="Voice grouping" className="flex-1" />
      <button type="button" className="ghost-btn" onClick={() => void window.verbatim.voices.cancel(meetingId)}>Cancel</button>
    </div>
  }
  if (status.state === 'waiting' || status.state === 'failed' || status.state === 'unavailable' || status.state === 'cancelled') {
    const reason = status.reason ?? 'helper-failed'
    return <div data-testid="voices-unavailable" data-reason={reason} role="status" className="voices-unavailable flex w-full items-center gap-3 rounded-lg border border-line px-3 py-2 text-xs text-muted">
      <span className="flex-1">{REASONS[reason]}</span>
      {group && <GroupVoices meetingId={meetingId} again={false} />}
    </div>
  }
  // never grouped (recorded before this feature), or grouped: offered quietly
  return group ? <div className="flex w-full justify-end"><GroupVoices meetingId={meetingId} again={status.state === 'done'} /></div> : null
}
