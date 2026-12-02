/**
 * Letters in the encrypted consultation database (specs/004-clinical-letters data-model.md). Both tables cascade from
 * the consultation, so retention and "delete consultation" remove its letters with no code of their own (FR-010).
 * No patient identifiers are stored by the app: letters carry placeholders; what the clinician types is kept as typed.
 */
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { LetterKind } from './layout'

type Db = Pick<DatabaseSync, 'prepare' | 'exec'>

export type LetterForm = 'assembled' | 'prose'
export type LetterRow = {
  id: string; meetingId: string; kind: LetterKind; addressee: string; layoutVersion: string; form: LetterForm
  body: string; assembled: string; edited: boolean; omitted: number; createdAt: number
  signedAt: number | null; signedBy: string | null; revision: number
}
/** a note statement the letter may cite, frozen when the letter is made (the note is signed off, so it never changes) */
export type LetterSource = { marker: string; sectionId: string; text: string; noteMarkers: string[] }
export type SetBodyResult = { revision: number; status: 'saved' | 'stale' | 'signed' | 'missing' }

export function lettersTables(db: Pick<DatabaseSync, 'exec'>): void {
  db.exec(`CREATE TABLE IF NOT EXISTS letters (
      id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, addressee TEXT NOT NULL, layout_version TEXT NOT NULL, form TEXT NOT NULL,
      body TEXT NOT NULL, assembled TEXT NOT NULL, edited INTEGER NOT NULL DEFAULT 0, omitted INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, signed_at INTEGER, signed_by TEXT, revision INTEGER NOT NULL DEFAULT 1);
    CREATE INDEX IF NOT EXISTS letters_meeting ON letters(meeting_id);
    CREATE TABLE IF NOT EXISTS letter_sources (
      letter_id TEXT NOT NULL REFERENCES letters(id) ON DELETE CASCADE, marker TEXT NOT NULL,
      section_id TEXT NOT NULL, text TEXT NOT NULL, note_markers TEXT NOT NULL,
      PRIMARY KEY (letter_id, marker))`)
}

type Raw = Record<string, unknown>
const row = (r: Raw): LetterRow => ({
  id: String(r.id), meetingId: String(r.meeting_id), kind: String(r.kind) as LetterKind, addressee: String(r.addressee),
  layoutVersion: String(r.layout_version), form: String(r.form) as LetterForm, body: String(r.body), assembled: String(r.assembled),
  edited: Number(r.edited) === 1, omitted: Number(r.omitted), createdAt: Number(r.created_at),
  signedAt: r.signed_at == null ? null : Number(r.signed_at), signedBy: r.signed_by == null ? null : String(r.signed_by), revision: Number(r.revision),
})

export function getLetter(db: Pick<DatabaseSync, 'prepare'>, id: string): LetterRow | undefined {
  const r = db.prepare('SELECT * FROM letters WHERE id = ?').get(id) as Raw | undefined
  return r ? row(r) : undefined
}

export function listLetters(db: Pick<DatabaseSync, 'prepare'>, meetingId: string): LetterRow[] {
  return (db.prepare('SELECT * FROM letters WHERE meeting_id = ? ORDER BY created_at, rowid').all(meetingId) as Raw[]).map(row)
}

export function createLetter(db: Db, l: { meetingId: string; kind: LetterKind; addressee: string; layoutVersion: string; body: string; sources: LetterSource[]; now?: number }): LetterRow {
  const id = randomUUID()
  db.exec('BEGIN')
  try {
    db.prepare(`INSERT INTO letters (id, meeting_id, kind, addressee, layout_version, form, body, assembled, created_at)
      VALUES (?, ?, ?, ?, ?, 'assembled', ?, ?, ?)`).run(id, l.meetingId, l.kind, l.addressee, l.layoutVersion, l.body, l.body, l.now ?? Date.now())
    const add = db.prepare('INSERT INTO letter_sources (letter_id, marker, section_id, text, note_markers) VALUES (?, ?, ?, ?, ?)')
    for (const s of l.sources) add.run(id, s.marker, s.sectionId, s.text, s.noteMarkers.join(','))
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
  return getLetter(db, id)!
}

/** the clinician's edit: kept, marks the letter edited; refused once signed off or when written over meanwhile */
export function setBody(db: Pick<DatabaseSync, 'prepare'>, id: string, md: string, revision: number): SetBodyResult {
  const l = getLetter(db, id)
  if (!l) return { revision, status: 'missing' }
  if (l.signedAt != null) return { revision: l.revision, status: 'signed' }
  if (revision !== l.revision) return { revision: l.revision, status: 'stale' }
  if (md === l.body) return { revision: l.revision, status: 'saved' }
  db.prepare('UPDATE letters SET body = ?, edited = 1, revision = revision + 1 WHERE id = ? AND signed_at IS NULL').run(md, id)
  return { revision: l.revision + 1, status: 'saved' }
}

/** a new version from the app (prose, or the assembled one back): not the clinician's edit */
export function replaceBody(db: Pick<DatabaseSync, 'prepare'>, id: string, v: { body: string; form: LetterForm; omitted: number }): LetterRow | undefined {
  db.prepare('UPDATE letters SET body = ?, form = ?, omitted = ?, edited = 0, revision = revision + 1 WHERE id = ? AND signed_at IS NULL').run(v.body, v.form, Math.max(0, Math.min(v.omitted, 999)), id)
  return getLetter(db, id)
}

export function dismissOmitted(db: Pick<DatabaseSync, 'prepare'>, id: string): LetterRow | undefined {
  db.prepare('UPDATE letters SET omitted = 0 WHERE id = ?').run(id)
  return getLetter(db, id)
}

/** signs off once; a second call keeps the first time and name. A signed letter is locked */
export function signLetter(db: Pick<DatabaseSync, 'prepare'>, id: string, by: string, at = Date.now()): LetterRow | undefined {
  db.prepare('UPDATE letters SET signed_at = ?, signed_by = ?, omitted = 0 WHERE id = ? AND signed_at IS NULL').run(at, by, id)
  return getLetter(db, id)
}

/** an unsigned letter only: a signed one stays until its consultation goes */
export function deleteLetter(db: Pick<DatabaseSync, 'prepare'>, id: string): boolean {
  return Number(db.prepare('DELETE FROM letters WHERE id = ? AND signed_at IS NULL').run(id).changes) > 0
}

export function letterSources(db: Pick<DatabaseSync, 'prepare'>, id: string): LetterSource[] {
  return (db.prepare('SELECT marker, section_id, text, note_markers FROM letter_sources WHERE letter_id = ? ORDER BY CAST(substr(marker, 2) AS INTEGER)').all(id) as Raw[])
    .map((r) => ({ marker: String(r.marker), sectionId: String(r.section_id), text: String(r.text), noteMarkers: String(r.note_markers).split(',').filter(Boolean) }))
}
