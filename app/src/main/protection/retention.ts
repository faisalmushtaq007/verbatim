/**
 * Retention (specs/002-patient-data-protection FR-012–FR-015, research §9): audio goes at sign-off or after
 * `audioDays`; the whole consultation (transcript, drafts, notes) after `transcriptDays`. Time is the later of now and
 * the latest time the app has seen, so turning the clock back keeps nothing longer. Runs before content is shown and
 * hourly.
 */
import type { DatabaseSync } from 'node:sqlite'
import type { Policy } from './policy'

const DAY = 86_400_000

export type RetentionDeps = {
  db: Pick<DatabaseSync, 'prepare' | 'exec'>
  policy: Pick<Policy, 'audioDays' | 'transcriptDays'>
  now(): number
  /** meetings still recording or being finished are never touched */
  busy(id: string): boolean
  /** removes only the audio of a consultation; resolves with the files removed */
  deleteAudio(id: string): Promise<string[]>
  /** permanent deletion of a consultation (purge.ts) */
  purge(id: string): Promise<void>
  audit(action: 'retention.audio_deleted' | 'retention.consultation_deleted', id: string): void
}

function lastSeen(db: RetentionDeps['db'], now: number): number {
  db.exec('CREATE TABLE IF NOT EXISTS protection_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  const row = db.prepare("SELECT value FROM protection_meta WHERE key = 'last_seen'").get() as { value: string } | undefined
  const seen = Math.max(now, row ? Number(row.value) : 0)
  db.prepare("INSERT INTO protection_meta (key, value) VALUES ('last_seen', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(seen))
  return seen
}

export async function runRetention(d: RetentionDeps): Promise<{ audio: number; consultations: number }> {
  const t = lastSeen(d.db, d.now())
  const rows = d.db.prepare(`SELECT m.id, COALESCE(m.ended_at, m.started_at) AS ended, s.signed_at
    FROM meetings m LEFT JOIN signoffs s ON s.meeting_id = m.id WHERE m.state != 'recording'`).all() as Array<{ id: string; ended: number; signed_at: number | null }>
  let audio = 0, consultations = 0
  for (const r of rows) {
    const id = String(r.id)
    if (d.busy(id)) continue
    if (Number(r.ended) + d.policy.transcriptDays * DAY <= t) {
      await d.purge(id); d.audit('retention.consultation_deleted', id); consultations++
      continue
    }
    if (r.signed_at != null || Number(r.ended) + d.policy.audioDays * DAY <= t) {
      const gone = await d.deleteAudio(id)
      if (gone.length) { d.audit('retention.audio_deleted', id); audio++ }
    }
  }
  return { audio, consultations }
}
