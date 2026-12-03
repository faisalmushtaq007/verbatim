// Voice grouping storage (feature 007, data-model.md). Clinical edition only: upstream never creates these tables.
// Everything here belongs to a line or a consultation and goes with it (ON DELETE CASCADE).
import type { DatabaseSync } from 'node:sqlite'
import { singleTrackLine } from '../notes/roles'
import type { SegmentWord, Store } from '../store'

export type RunState = 'waiting' | 'running' | 'done' | 'failed' | 'cancelled' | 'unavailable'
export type RunReason = 'no-model' | 'model-unverified' | 'no-recording' | 'helper-failed' | 'cancelled' | 'timeout' | 'asr-lag'

/** word times are kept only for lines that grouping can work on: the microphone, or an imported file; never the call side */
export const keepsWords = singleTrackLine

export function diarizeTables(store: Store) {
  store.db.exec(`
    CREATE TABLE IF NOT EXISTS segment_words (
      segment_id INTEGER NOT NULL REFERENCES segments(id) ON DELETE CASCADE,
      idx INTEGER NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, text TEXT NOT NULL,
      PRIMARY KEY (segment_id, idx));
    CREATE TABLE IF NOT EXISTS line_voices (
      segment_id INTEGER PRIMARY KEY REFERENCES segments(id) ON DELETE CASCADE,
      voice INTEGER, confident INTEGER NOT NULL DEFAULT 0,
      split_from INTEGER);
    CREATE TABLE IF NOT EXISTS diarization_runs (
      meeting_id TEXT PRIMARY KEY REFERENCES meetings(id) ON DELETE CASCADE,
      state TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0, reason TEXT,
      voices INTEGER NOT NULL DEFAULT 0, model_id TEXT, matched INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL);`)
  const ins = store.db.prepare('INSERT INTO segment_words (segment_id, idx, start_ms, end_ms, text) VALUES (?, ?, ?, ?, ?)')
  store.onSegmentSaved = (id, s) => {
    if (!s.words?.length || !keepsWords(s)) return
    s.words.forEach((w, i) => ins.run(id, i, Math.round(w.startMs), Math.round(w.endMs), w.text))
  }
}

/** where grouping placed each line (absent: not grouped) */
export function lineVoices(db: Pick<DatabaseSync, 'prepare'>, ids: number[]): Map<number, { voice: number | null; confident: boolean }> {
  const out = new Map<number, { voice: number | null; confident: boolean }>()
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500)
    const rows = db.prepare(`SELECT segment_id, voice, confident FROM line_voices WHERE segment_id IN (${part.map(() => '?').join(',')})`).all(...part) as Array<{ segment_id: number; voice: number | null; confident: number }>
    for (const r of rows) out.set(Number(r.segment_id), { voice: r.voice == null ? null : Number(r.voice), confident: r.confident === 1 })
  }
  return out
}

export function wordsOf(db: DatabaseSync, segmentId: number): SegmentWord[] {
  return (db.prepare('SELECT text, start_ms, end_ms FROM segment_words WHERE segment_id = ? ORDER BY idx').all(segmentId) as { text: string; start_ms: number; end_ms: number }[])
    .map((r) => ({ text: r.text, startMs: r.start_ms, endMs: r.end_ms }))
}
