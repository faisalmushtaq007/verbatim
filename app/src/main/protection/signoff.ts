/**
 * Note sign-off (specs/002-patient-data-protection FR-017): the clinician states the note is reviewed and final. Once
 * signed off the note can't be edited in the app and its recording is deleted (retention.ts does it at once).
 */
import type { DatabaseSync } from 'node:sqlite'

export type SignOff = { at: number; by: string }

export function signOffTable(db: Pick<DatabaseSync, 'exec'>): void {
  db.exec(`CREATE TABLE IF NOT EXISTS signoffs (
    meeting_id TEXT PRIMARY KEY REFERENCES meetings(id) ON DELETE CASCADE, signed_at INTEGER NOT NULL, signed_by TEXT NOT NULL)`)
}

/** signs off once; a second call keeps the first time and name */
export function signOff(db: Pick<DatabaseSync, 'prepare'>, meetingId: string, by: string, at = Date.now()): SignOff {
  db.prepare('INSERT INTO signoffs (meeting_id, signed_at, signed_by) VALUES (?, ?, ?) ON CONFLICT(meeting_id) DO NOTHING').run(meetingId, at, by)
  return signedOff(db, meetingId)!
}

export function signedOff(db: Pick<DatabaseSync, 'prepare'>, meetingId: string): SignOff | undefined {
  const r = db.prepare('SELECT signed_at, signed_by FROM signoffs WHERE meeting_id = ?').get(meetingId) as { signed_at: number; signed_by: string } | undefined
  return r ? { at: Number(r.signed_at), by: String(r.signed_by) } : undefined
}
