/**
 * Speaker roles (specs/003-psychiatric-notes data-model.md): who said each line — Clinician, Patient, Other (carer,
 * interpreter, …) or Unassigned — and how sure the app is: `mic` (the clinician's own microphone or the call's other
 * side), `suggested` (the notes model's guess, not yet checked) or `confirmed` (the clinician said so).
 * Clinician-only note sections may draw only on lines that are the clinician's and `mic` or `confirmed`.
 */
import type { DatabaseSync } from 'node:sqlite'
import type { Segment } from '../store'

export const ROLES = ['clinician', 'patient', 'other', 'unassigned'] as const
export const OTHER_ROLES = ['carer', 'family', 'interpreter', 'student', 'other'] as const
export const STATUSES = ['mic', 'suggested', 'confirmed'] as const
export type Role = typeof ROLES[number]
export type OtherRole = typeof OTHER_ROLES[number]
export type RoleStatus = typeof STATUSES[number]
export type LineRole = { role: Role; otherRole?: OtherRole; status: RoleStatus }

type Db = Pick<DatabaseSync, 'exec' | 'prepare'>
type Seg = Pick<Segment, 'id' | 'track' | 'speaker'>

export const speakerKey = (s: Pick<Segment, 'track' | 'speaker'>): string => `${s.track}:${s.speaker ?? ''}`

export function rolesTables(db: Pick<DatabaseSync, 'exec'>): void {
  db.exec(`CREATE TABLE IF NOT EXISTS speaker_roles (
      meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE, speaker_key TEXT NOT NULL,
      role TEXT NOT NULL, other_role TEXT, status TEXT NOT NULL, PRIMARY KEY (meeting_id, speaker_key));
    CREATE TABLE IF NOT EXISTS line_roles (
      segment_id INTEGER PRIMARY KEY REFERENCES segments(id) ON DELETE CASCADE,
      role TEXT NOT NULL, other_role TEXT, status TEXT NOT NULL)`)
}

const valid = (r: LineRole): boolean => (ROLES as readonly string[]).includes(r.role) && (STATUSES as readonly string[]).includes(r.status)
  && (r.role !== 'other' || !r.otherRole || (OTHER_ROLES as readonly string[]).includes(r.otherRole))
const fromRow = (r: { role: string; other_role: string | null; status: string }): LineRole =>
  ({ role: r.role as Role, ...(r.other_role ? { otherRole: r.other_role as OtherRole } : {}), status: r.status as RoleStatus })

/** telehealth: the call's other side was heard, so the two tracks are certain */
export const isTwoTrack = (segs: Pick<Segment, 'track'>[]): boolean => segs.some((s) => s.track === 'them')

/** the role of every line: line override → speaker role → track default (two tracks) → unassigned */
export function effectiveRoles(db: Pick<DatabaseSync, 'prepare'>, meetingId: string, segs: Seg[]): Map<number, LineRole> {
  const speakers = new Map((db.prepare('SELECT speaker_key, role, other_role, status FROM speaker_roles WHERE meeting_id = ?').all(meetingId) as Array<{ speaker_key: string; role: string; other_role: string | null; status: string }>)
    .map((r) => [r.speaker_key, fromRow(r)]))
  const ids = segs.map((s) => s.id)
  const lines = new Map<number, LineRole>()
  if (ids.length) {
    const rows = db.prepare(`SELECT segment_id, role, other_role, status FROM line_roles WHERE segment_id IN (${ids.map(() => '?').join(',')})`).all(...ids) as Array<{ segment_id: number; role: string; other_role: string | null; status: string }>
    for (const r of rows) lines.set(Number(r.segment_id), fromRow(r))
  }
  const twoTrack = isTwoTrack(segs)
  const out = new Map<number, LineRole>()
  for (const s of segs) {
    out.set(s.id, lines.get(s.id) ?? speakers.get(speakerKey(s))
      ?? (twoTrack ? { role: s.track === 'me' ? 'clinician' : 'patient', status: 'mic' } : { role: 'unassigned', status: 'suggested' }))
  }
  return out
}

/** only the clinician's own words, certainly theirs, may fill MSE, Risk, Impression and Plan */
export const clinicianCertain = (r: LineRole | undefined): boolean => !!r && r.role === 'clinician' && (r.status === 'mic' || r.status === 'confirmed')

export function setSpeakerRole(db: Db, meetingId: string, key: string, r: LineRole): void {
  if (!valid(r)) throw new Error('invalid role')
  db.prepare('INSERT INTO speaker_roles (meeting_id, speaker_key, role, other_role, status) VALUES (?, ?, ?, ?, ?) ON CONFLICT(meeting_id, speaker_key) DO UPDATE SET role = excluded.role, other_role = excluded.other_role, status = excluded.status')
    .run(meetingId, key, r.role, r.otherRole ?? null, r.status)
}

export function setLineRole(db: Db, segmentId: number, r: LineRole): void {
  if (!valid(r)) throw new Error('invalid role')
  db.prepare('INSERT INTO line_roles (segment_id, role, other_role, status) VALUES (?, ?, ?, ?) ON CONFLICT(segment_id) DO UPDATE SET role = excluded.role, other_role = excluded.other_role, status = excluded.status')
    .run(segmentId, r.role, r.otherRole ?? null, r.status)
}

/** "Confirm all": every suggested line and speaker role becomes confirmed (unassigned lines stay unassigned) */
export function confirmAll(db: Db, meetingId: string, segs: Seg[]): number {
  const roles = effectiveRoles(db, meetingId, segs)
  let n = 0
  for (const s of segs) {
    const r = roles.get(s.id)!
    if (r.status === 'suggested' && r.role !== 'unassigned') { setLineRole(db, s.id, { ...r, status: 'confirmed' }); n++ }
  }
  return n
}

/** model suggestions for single-microphone lines; never over a confirmed or mic-certain role */
export function applySuggestions(db: Db, meetingId: string, segs: Seg[], suggested: Map<number, Role>): number {
  const roles = effectiveRoles(db, meetingId, segs)
  let n = 0
  for (const s of segs) {
    const cur = roles.get(s.id)!, next = suggested.get(s.id)
    if (!next || cur.status !== 'suggested') continue
    setLineRole(db, s.id, { role: next, status: 'suggested' }); n++
  }
  return n
}
