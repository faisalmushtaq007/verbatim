import { useEffect, useState } from 'react'
import type { LineRoleView, RoleChoice } from '../../../shared/types'

/**
 * Clinical edition (feature 003 US4): who said each line. A suggested role (one microphone: the notes model guessed)
 * shows muted until the clinician confirms it; changing it applies to the line or to everyone on that voice.
 * English only, like the rest of the clinical screens.
 */
const NAMES: Array<[string, string, RoleChoice]> = [
  ['clinician', 'Clinician', { role: 'clinician' }], ['patient', 'Patient', { role: 'patient' }],
  ['carer', 'Carer', { role: 'other', otherRole: 'carer' }], ['family', 'Family', { role: 'other', otherRole: 'family' }],
  ['interpreter', 'Interpreter', { role: 'other', otherRole: 'interpreter' }], ['student', 'Student', { role: 'other', otherRole: 'student' }],
  ['other', 'Other', { role: 'other', otherRole: 'other' }], ['unassigned', 'Unassigned', { role: 'unassigned' }],
]
const valueOf = (r: RoleChoice) => r.role === 'other' ? r.otherRole ?? 'other' : r.role
const nameOf = (r: RoleChoice) => NAMES.find(([v]) => v === valueOf(r))?.[1] ?? 'Other'

/**
 * Feature 007: the line only repeats its voice's label (or is Unassigned while the voice has none), which the turn
 * header already shows: its own badge stays out of the way until hovered or focused. Lines labelled one by one, lines
 * placed without confidence (FR-008) and lines no voice holds keep theirs.
 */
export function followsVoice(line: LineRoleView): boolean {
  if (typeof line.voice !== 'number' || line.confident === false) return false
  const v = line.voiceRole
  return v ? valueOf(line) === valueOf(v) && line.status === v.status : line.role === 'unassigned'
}

/** revision: read again when it changes (the transcript grew or was replaced) */
export function useRoles(meetingId: string, enabled: boolean, revision = 0): Map<number, LineRoleView> {
  const [roles, setRoles] = useState<Map<number, LineRoleView>>(new Map())
  useEffect(() => {
    if (!enabled) return
    let live = true
    const read = () => { void window.verbatim.roles.get(meetingId).then((list) => { if (live) setRoles(new Map(list.map((r) => [r.segmentId, r]))) }) }
    read()
    const off = window.verbatim.roles.onChanged((id) => { if (id === meetingId) read() })
    return () => { live = false; off() }
  }, [meetingId, enabled, revision])
  return roles
}

export function RoleBadge({ meetingId, line }: { meetingId: string; line: LineRoleView }) {
  const set = (v: string) => {
    const [scope, value] = v.split(':')
    const choice = NAMES.find(([x]) => x === value)?.[2]
    if (!choice) return
    void (scope === 'speaker' ? window.verbatim.roles.setSpeaker(meetingId, line.speakerKey, choice) : window.verbatim.roles.setLine(meetingId, line.segmentId, choice))
  }
  const suggested = line.status === 'suggested'
  // feature 007: placed in a voice without confidence: the voice's label is only a suggestion here (FR-008)
  const unsure = line.confident === false && typeof line.voice === 'number'
  const follows = followsVoice(line)
  return <select data-testid="role-badge" data-role={valueOf(line)} data-status={line.status} {...(line.confident !== undefined ? { 'data-confident': String(line.confident) } : {})}
    {...(follows ? { 'data-follows': 'true' } : {})}
    className={`role-badge${suggested ? ' role-suggested' : ''}${follows ? ' role-follows' : ''}`} title={unsure ? `Not sure this line is Speaker ${line.voice} — check it` : undefined}
    aria-label={`Who said this: ${nameOf(line)}${suggested ? ' (suggested)' : ''}${unsure ? `, not sure this line is Speaker ${line.voice}` : ''}`} value="" onClick={(e) => e.stopPropagation()} onChange={(e) => set(e.target.value)}>
    <option value="" hidden>{nameOf(line)}{suggested && line.role !== 'unassigned' ? '?' : ''}</option>
    <optgroup label="This line">{NAMES.map(([v, n]) => <option key={v} value={`line:${v}`}>{n}</option>)}</optgroup>
    {/* lines grouping could not place (Unassigned) are not a voice: labelled one by one */}
    {line.voice !== null && <optgroup label="Every line from this voice">{NAMES.map(([v, n]) => <option key={v} value={`speaker:${v}`}>{n}</option>)}</optgroup>}
  </select>
}

/**
 * Feature 007: a voice's label, in its turn header. One choice labels every line of the voice, except lines the
 * clinician labelled one by one. `line`: any line of the voice (it carries the voice's own label).
 */
export function VoiceRole({ meetingId, voice, line }: { meetingId: string; voice: number; line: LineRoleView | undefined }) {
  if (!line) return null
  const r = line.voiceRole
  return <select data-testid="voice-role" data-voice={voice} data-role={r ? valueOf(r) : ''} data-status={r?.status ?? ''} className={`role-badge voice-role${r?.status === 'suggested' ? ' role-suggested' : ''}`}
    aria-label={`Speaker ${voice} is: ${r ? nameOf(r) : 'not labelled'}${r?.status === 'suggested' ? ' (suggested)' : ''}`} value="" onClick={(e) => e.stopPropagation()}
    onChange={(e) => { const choice = NAMES.find(([x]) => x === e.target.value)?.[2]; if (choice) void window.verbatim.roles.setSpeaker(meetingId, line.speakerKey, choice) }}>
    <option value="" hidden>{r ? `${nameOf(r)}${r.status === 'suggested' ? '?' : ''}` : 'Label this voice'}</option>
    {NAMES.filter(([v]) => v !== 'unassigned').map(([v, n]) => <option key={v} value={v}>{n}</option>)}
  </select>
}

export function ConfirmRoles({ meetingId, roles }: { meetingId: string; roles: Map<number, LineRoleView> }) {
  const open = [...roles.values()].filter((r) => r.status === 'suggested' && r.role !== 'unassigned').length
  if (!open) return null
  return <div className="confirm-roles" data-testid="confirm-roles">
    <span>{open} {open === 1 ? 'line has' : 'lines have'} a suggested speaker. Check them, then</span>
    <button type="button" className="workspace-button" data-testid="confirm-roles-all" onClick={() => void window.verbatim.roles.confirmAll(meetingId)}>Confirm all</button>
  </div>
}
