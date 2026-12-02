/**
 * Consent before capture (specs/002-patient-data-protection FR-005–FR-007, data-model.md ConsentRecord).
 * The clinician records, for everyone present, their role, whether they agreed and how; any "no" blocks recording.
 * A new consultation's consent is held as pending until its recording starts, then saved against it. Withdrawal is
 * not stored: it purges the consultation (protection/purge.ts), leaving only an audit entry.
 */
import type { DatabaseSync } from 'node:sqlite'

export const CONSENT_ROLES = ['patient', 'carer', 'interpreter', 'student', 'other'] as const
export const CONSENT_METHODS = ['verbal', 'written'] as const
export type ConsentPerson = { role: typeof CONSENT_ROLES[number]; consented: boolean; method: typeof CONSENT_METHODS[number] }
export type ConsentRecord = { meetingId: string; persons: ConsentPerson[]; recordedAt: number; clinician: string; wordingVersion: string }

export class ConsentRequired extends Error {
  code = 'CONSENT_REQUIRED'
  constructor() { super('Consent from everyone present must be recorded before recording starts') }
}

/** the persons the renderer sent, checked; a string says what is wrong */
export function validatePersons(x: unknown): ConsentPerson[] | string {
  if (!Array.isArray(x) || !x.length) return 'Add everyone present.'
  if (x.length > 20) return 'Too many people.'
  const out: ConsentPerson[] = []
  for (const p of x) {
    if (!p || typeof p !== 'object') return 'Each person needs a role, an answer and how they agreed.'
    const { role, consented, method } = p as Record<string, unknown>
    if (!(CONSENT_ROLES as readonly unknown[]).includes(role) || !(CONSENT_METHODS as readonly unknown[]).includes(method) || typeof consented !== 'boolean')
      return 'Each person needs a role, an answer and how they agreed.'
    out.push({ role: role as ConsentPerson['role'], consented, method: method as ConsentPerson['method'] })
  }
  if (!out.some((p) => p.role === 'patient')) return 'Record the patient\'s consent.'
  return out
}

export const everyoneAgreed = (persons: ConsentPerson[]): boolean => persons.length > 0 && persons.every((p) => p.consented)

export function consentTable(db: Pick<DatabaseSync, 'exec'>): void {
  db.exec(`CREATE TABLE IF NOT EXISTS consents (
    meeting_id TEXT PRIMARY KEY REFERENCES meetings(id) ON DELETE CASCADE,
    persons TEXT NOT NULL, recorded_at INTEGER NOT NULL, clinician TEXT NOT NULL, wording_version TEXT NOT NULL)`)
}

export function saveConsent(db: Pick<DatabaseSync, 'prepare'>, r: ConsentRecord): void {
  db.prepare('INSERT INTO consents (meeting_id, persons, recorded_at, clinician, wording_version) VALUES (?, ?, ?, ?, ?) ON CONFLICT(meeting_id) DO UPDATE SET persons = excluded.persons, recorded_at = excluded.recorded_at, clinician = excluded.clinician, wording_version = excluded.wording_version')
    .run(r.meetingId, JSON.stringify(r.persons), r.recordedAt, r.clinician, r.wordingVersion)
}

export function consentFor(db: Pick<DatabaseSync, 'prepare'>, meetingId: string): ConsentRecord | undefined {
  const row = db.prepare('SELECT meeting_id, persons, recorded_at, clinician, wording_version FROM consents WHERE meeting_id = ?').get(meetingId) as Record<string, unknown> | undefined
  if (!row) return undefined
  return { meetingId: String(row.meeting_id), persons: JSON.parse(String(row.persons)) as ConsentPerson[], recordedAt: Number(row.recorded_at), clinician: String(row.clinician), wordingVersion: String(row.wording_version) }
}

/** consent recorded for the next new consultation, before it exists; good for 15 minutes */
const PENDING_MS = 15 * 60_000
let pending: { persons: ConsentPerson[]; at: number; clinician: string; wordingVersion: string } | undefined
export function setPending(p: { persons: ConsentPerson[]; clinician: string; wordingVersion: string }, now = Date.now()) { pending = { ...p, at: now } }
export function hasPending(now = Date.now()): boolean { return !!pending && now - pending.at < PENDING_MS }
export function takePending(now = Date.now()) { const p = hasPending(now) ? pending : undefined; pending = undefined; return p }
export function clearPending() { pending = undefined }

/** may this start go ahead: a new consultation needs pending consent, an existing one its own (or pending) */
export function mayStart(db: Pick<DatabaseSync, 'prepare'>, kind: 'new' | 'prepared' | 'resume', id?: string, now = Date.now()): boolean {
  if (kind !== 'resume' && hasPending(now)) return true
  return !!id && !!consentFor(db, id)
}
