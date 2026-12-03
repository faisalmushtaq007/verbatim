// Writes a grouping plan (place.ts) into a consultation, all or nothing (feature 007, data-model "Apply step").
import type { DatabaseSync } from 'node:sqlite'
import { MAX_VOICES, voiceOf, VOICE_SPEAKER, VOICE_UNASSIGNED } from '../../shared/voices'
import { effectiveRoles, setLineRole } from '../notes/roles'
import type { LinePlan } from './place'

type Db = Pick<DatabaseSync, 'exec' | 'prepare'>
export type ApplyCounts = { lines: number; unassigned: number; split: number }

const checkVoice = (v: number) => { if (!Number.isInteger(v) || v < 1 || v > MAX_VOICES) throw new Error(`no voice ${v}`) }

/**
 * Grouping again (FR-009a), step 1: what the clinician confirmed through a voice is written on the line itself, then
 * the old voices' labels and placements go. Returns the lines the draft cites, which must not be split.
 */
function beforeRerun(db: Db, meetingId: string): Set<number> {
  const segs = (db.prepare('SELECT id, track, speaker FROM segments WHERE meeting_id = ? AND hidden = 0').all(meetingId) as Array<{ id: number; track: 'me' | 'them'; speaker: string | null }>)
    .map((r) => ({ id: Number(r.id), track: r.track, speaker: r.speaker }))
  const voiced = segs.filter((s) => voiceOf(s.speaker) !== undefined)
  if (voiced.length) {
    const own = new Set((db.prepare(`SELECT segment_id FROM line_roles WHERE segment_id IN (${voiced.map(() => '?').join(',')})`).all(...voiced.map((s) => s.id)) as Array<{ segment_id: number }>).map((r) => Number(r.segment_id)))
    const roles = effectiveRoles(db, meetingId, voiced)
    for (const s of voiced) {
      const r = roles.get(s.id)!
      if (!own.has(s.id) && r.status === 'confirmed') setLineRole(db, s.id, r)
    }
    db.prepare(`DELETE FROM line_voices WHERE segment_id IN (${voiced.map(() => '?').join(',')})`).run(...voiced.map((s) => s.id))
  }
  db.prepare("DELETE FROM speaker_roles WHERE meeting_id = ? AND instr(speaker_key, ?) > 0").run(meetingId, '\u001fvoice:')
  const hasSources = db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'draft_sources'").get()
  return new Set(hasSources ? (db.prepare('SELECT segment_id FROM draft_sources WHERE meeting_id = ? AND segment_id IS NOT NULL').all(meetingId) as Array<{ segment_id: number }>).map((r) => Number(r.segment_id)) : [])
}

/**
 * keep: lines that must not be split (a draft cites them); a line with a confirmed per-line label is never split
 * either. Such a line becomes Unassigned instead: its own label still wins (FR-006). rerun: the consultation was
 * grouped before (step 1 above runs first, in the same transaction).
 */
export function applyPlan(db: Db, meetingId: string, plan: LinePlan[], run: { voices: number; modelId: string }, o: { keep?: Set<number>; now?: number; rerun?: boolean } = {}): ApplyCounts {
  const counts: ApplyCounts = { lines: 0, unassigned: 0, split: 0 }
  const setSpeaker = db.prepare('UPDATE segments SET speaker = ? WHERE id = ? AND meeting_id = ?')
  const setVoice = db.prepare('INSERT INTO line_voices (segment_id, voice, confident, split_from) VALUES (?, ?, ?, ?) ON CONFLICT(segment_id) DO UPDATE SET voice = excluded.voice, confident = excluded.confident, split_from = excluded.split_from')
  const confirmedLine = db.prepare("SELECT 1 AS x FROM line_roles WHERE segment_id = ? AND status = 'confirmed'")
  const original = db.prepare('SELECT track FROM segments WHERE id = ? AND meeting_id = ?')
  const insert = db.prepare('INSERT INTO segments (meeting_id, track, start_ms, end_ms, text, speaker, hidden, echo_confident) VALUES (?, ?, ?, ?, ?, ?, 0, 0)')
  const insertWord = db.prepare('INSERT INTO segment_words (segment_id, idx, start_ms, end_ms, text) VALUES (?, ?, ?, ?, ?)')
  const remove = db.prepare('DELETE FROM segments WHERE id = ?')
  const unassign = (id: number) => { setSpeaker.run(VOICE_UNASSIGNED, id, meetingId); setVoice.run(id, null, 0, null); counts.unassigned++; counts.lines++ }

  db.exec('SAVEPOINT diarize_apply')
  try {
    const keep = new Set([...(o.keep ?? []), ...(o.rerun ? beforeRerun(db, meetingId) : [])])
    for (const p of plan) {
      if (p.kind === 'assign') {
        checkVoice(p.voice)
        if (Number(setSpeaker.run(VOICE_SPEAKER(p.voice), p.id, meetingId).changes) !== 1) throw new Error(`no line ${p.id}`)
        setVoice.run(p.id, p.voice, p.confident ? 1 : 0, null)
        counts.lines++
      } else if (p.kind === 'unassigned') {
        unassign(p.id)
      } else {
        const row = original.get(p.id, meetingId) as { track: string } | undefined
        if (!row) throw new Error(`no line ${p.id}`)
        if (keep.has(p.id) || confirmedLine.get(p.id)) { unassign(p.id); continue }
        for (const x of p.pieces) {
          checkVoice(x.voice)
          const id = Number(insert.run(meetingId, row.track, x.startMs, x.endMs, x.text, VOICE_SPEAKER(x.voice)).lastInsertRowid)
          x.words.forEach((w, i) => insertWord.run(id, i, w.startMs, w.endMs, w.text))
          setVoice.run(id, x.voice, x.confident ? 1 : 0, p.id)
          counts.lines++
        }
        remove.run(p.id)
        counts.split++
      }
    }
    db.prepare(`INSERT INTO diarization_runs (meeting_id, state, progress, reason, voices, model_id, matched, updated_at) VALUES (?, 'done', 100, NULL, ?, ?, 0, ?)
      ON CONFLICT(meeting_id) DO UPDATE SET state = 'done', progress = 100, reason = NULL, voices = excluded.voices, model_id = excluded.model_id, matched = 0, updated_at = excluded.updated_at`)
      .run(meetingId, run.voices, run.modelId, o.now ?? Date.now())
    db.exec('RELEASE diarize_apply')
  } catch (e) {
    db.exec('ROLLBACK TO diarize_apply'); db.exec('RELEASE diarize_apply')
    throw e
  }
  return counts
}
