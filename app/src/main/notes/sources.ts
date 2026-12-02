/**
 * Where each draft marker came from (specs/003-psychiatric-notes data-model "DraftSource"): `L3` → the segment the
 * line was and its role when drafted, `N2` → the character range of that paragraph in the typed notes. Rebuilt on every
 * draft so markers stay valid after the transcript is edited.
 */
import type { DatabaseSync } from 'node:sqlite'
import type { LineRole } from './roles'

type Db = Pick<DatabaseSync, 'prepare' | 'exec'>

export function sourcesTable(db: Pick<DatabaseSync, 'exec'>): void {
  db.exec(`CREATE TABLE IF NOT EXISTS draft_sources (
      meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE, marker TEXT NOT NULL,
      segment_id INTEGER, note_from INTEGER, note_to INTEGER, role TEXT,
      PRIMARY KEY (meeting_id, marker))`)
}

export type DraftSourceRow = { marker: string; segmentId: number | null; noteFrom: number | null; noteTo: number | null; role: string | null }

/** each N paragraph's range in the typed notes, searched in order */
export function noteRanges(mine: string, notes: Map<string, string>): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>()
  let at = 0
  for (const [k, text] of notes) {
    const i = mine.indexOf(text, at)
    if (i < 0) continue
    out.set(k, [i, i + text.length]); at = i + text.length
  }
  return out
}

export function saveSources(db: Db, meetingId: string, lines: Map<string, { segmentId: number; role: LineRole }>, notes: Map<string, string>, mine: string): void {
  db.prepare('DELETE FROM draft_sources WHERE meeting_id = ?').run(meetingId)
  const ins = db.prepare('INSERT INTO draft_sources (meeting_id, marker, segment_id, note_from, note_to, role) VALUES (?, ?, ?, ?, ?, ?)')
  for (const [k, l] of lines) ins.run(meetingId, k, l.segmentId, null, null, l.role.role === 'other' && l.role.otherRole ? `other:${l.role.otherRole}` : l.role.role)
  for (const [k, [from, to]] of noteRanges(mine, notes)) ins.run(meetingId, k, null, from, to, 'clinician')
}

export function readSources(db: Pick<DatabaseSync, 'prepare'>, meetingId: string): DraftSourceRow[] {
  return (db.prepare('SELECT marker, segment_id, note_from, note_to, role FROM draft_sources WHERE meeting_id = ?').all(meetingId) as Array<Record<string, unknown>>)
    .map((r) => ({ marker: String(r.marker), segmentId: r.segment_id == null ? null : Number(r.segment_id), noteFrom: r.note_from == null ? null : Number(r.note_from), noteTo: r.note_to == null ? null : Number(r.note_to), role: r.role == null ? null : String(r.role) }))
}
