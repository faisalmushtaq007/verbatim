/**
 * The audit log (specs/002-patient-data-protection contracts/audit-log.md, FR-008–FR-011).
 * One JSON line per entry: seq, at, user, action, ref (+ small integer counts for consent.recorded). No free text exists
 * anywhere in the API, so consultation content can't reach it. Each line carries mac = HMAC-SHA256(auditKey, previous
 * mac ‖ the entry), so an edited, removed or reordered line breaks the chain; the last seq and mac are also kept in the
 * encrypted database, so cutting lines off the end is caught too. Trimming old entries leaves an anchor line that
 * carries the chain on.
 */
import { createHmac } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const AUDIT_ACTIONS = [
  'recording.started', 'recording.stopped', 'consent.recorded', 'consent.withdrawn', 'consultation.viewed',
  'note.signed_off', 'note.copied', 'consultation.deleted', 'retention.audio_deleted', 'retention.consultation_deleted',
  'model.changed', 'policy.loaded', 'policy.invalid', 'protection.migrated', 'audit.exported', 'audit.integrity_failed',
  'audit.trimmed',
  // feature 003: speaker roles changed, a draft written again (counts only, never content)
  'speaker.relabelled', 'note.regenerated',
  // feature 004: letters (counts only, never content or addressee)
  'letter.drafted', 'letter.signed_off', 'letter.copied',
  // feature 006: first-run setup (the step id at most; never names or paths)
  'setup.completed', 'setup.step_failed', 'setup.test_confirmed',
  // feature 007: voice grouping and the clinician's own voice (counts only; never a voice print, name or timing)
  'voices.grouped', 'voice.matched', 'voice.enrolled', 'voice.enrolment_deleted',
] as const
export type AuditAction = typeof AUDIT_ACTIONS[number]

export type AuditEntry = { seq: number; at: string; user: string; action: AuditAction; ref: string | null; counts?: Record<string, number>; mac: string }
type Anchor = { anchor: true; seq: number; mac: string }
export type AuditTail = { get(): { seq: number; mac: string } | undefined; set(seq: number, mac: string): void }
export type Verify = { ok: boolean; entries: number; problem?: string }

const GENESIS = '0'.repeat(64)
const body = (e: Omit<AuditEntry, 'mac'>) => JSON.stringify({ seq: e.seq, at: e.at, user: e.user, action: e.action, ref: e.ref, ...(e.counts ? { counts: e.counts } : {}) })
const macOf = (key: Buffer, prev: string, e: Omit<AuditEntry, 'mac'>) => createHmac('sha256', key).update(prev).update(body(e)).digest('hex')

/** an opaque, stable reference for a consultation: never its id */
export const refOf = (key: Buffer, meetingId: string): string => createHmac('sha256', key).update(`ref:${meetingId}`).digest('hex').slice(0, 16)

/** the OS account name, kept to letters, digits and . _ - so it can't carry anything else */
const cleanUser = (u: string) => u.replace(/[^\w.-]/g, '').slice(0, 64) || 'unknown'
const cleanCounts = (c: Record<string, number> | undefined) => {
  if (!c) return undefined
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(c)) if (/^[a-z]{1,20}$/.test(k) && Number.isInteger(v) && v >= 0 && v < 1000) out[k] = v
  return Object.keys(out).length ? out : undefined
}

function readLines(file: string): Array<AuditEntry | Anchor> {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as AuditEntry | Anchor)
}

export function createAudit(d: { file: string; key: Buffer; user(): string; tail: AuditTail; now?(): Date }) {
  const now = d.now ?? (() => new Date())
  let last: { seq: number; mac: string } | undefined

  function verify(): Verify {
    let lines: Array<AuditEntry | Anchor>
    try { lines = readLines(d.file) } catch { return { ok: false, entries: 0, problem: 'unreadable' } }
    let prev = GENESIS, seq = 0, n = 0
    for (const [i, l] of lines.entries()) {
      if ('anchor' in l) { if (i !== 0) return { ok: false, entries: n, problem: 'anchor not first' }; prev = l.mac; seq = l.seq; continue }
      if (!(AUDIT_ACTIONS as readonly string[]).includes(l.action)) return { ok: false, entries: n, problem: `unknown action at ${l.seq}` }
      if (l.seq !== seq + 1) return { ok: false, entries: n, problem: `sequence broken at ${l.seq}` }
      const { mac, ...rest } = l
      if (macOf(d.key, prev, rest) !== mac) return { ok: false, entries: n, problem: `entry ${l.seq} altered` }
      prev = mac; seq = l.seq; n++
    }
    const t = d.tail.get()
    if (t && (t.seq !== seq || t.mac !== prev)) return { ok: false, entries: n, problem: 'entries missing at the end' }
    last = { seq, mac: prev }
    return { ok: true, entries: n }
  }

  function append(action: AuditAction, ref: string | null = null, counts?: Record<string, number>): AuditEntry {
    if (!(AUDIT_ACTIONS as readonly string[]).includes(action)) throw new Error('unknown audit action')
    if (ref !== null && !/^[0-9a-f]{16}$/.test(ref)) throw new Error('audit ref must be opaque')
    if (!last) {
      const lines = readLines(d.file)
      const tail = lines.at(-1)
      last = tail ? { seq: tail.seq, mac: tail.mac } : { seq: 0, mac: GENESIS }
    }
    const c = cleanCounts(counts)
    const e = { seq: last.seq + 1, at: now().toISOString(), user: cleanUser(d.user()), action, ref, ...(c ? { counts: c } : {}) }
    const entry: AuditEntry = { ...e, mac: macOf(d.key, last.mac, e) }
    mkdirSync(dirname(d.file), { recursive: true })
    appendFileSync(d.file, `${JSON.stringify(entry)}\n`, { mode: 0o600 })
    last = { seq: entry.seq, mac: entry.mac }
    d.tail.set(entry.seq, entry.mac)
    return entry
  }

  /** entries before `before` go; an anchor keeps the chain verifiable, and the trim itself is an entry */
  function trim(before: Date): number {
    const lines = readLines(d.file)
    const entries = lines.filter((l): l is AuditEntry => !('anchor' in l))
    const drop = entries.filter((e) => new Date(e.at) < before)
    if (!drop.length) return 0
    const lastDropped = drop.at(-1)!
    const keep = entries.filter((e) => e.seq > lastDropped.seq)
    const anchor: Anchor = { anchor: true, seq: lastDropped.seq, mac: lastDropped.mac }
    const tmp = `${d.file}.tmp`
    writeFileSync(tmp, [anchor, ...keep].map((l) => JSON.stringify(l)).join('\n') + '\n', { mode: 0o600 })
    renameSync(tmp, d.file)
    append('audit.trimmed', null, { entries: Math.min(drop.length, 999) })
    return drop.length
  }

  /** the entries from..to (inclusive dates) as JSON lines plus a summary line with the integrity result */
  function exportTo(out: string, from?: Date, to?: Date): Verify {
    const v = verify()
    const inRange = readLines(d.file).filter((l): l is AuditEntry => !('anchor' in l))
      .filter((e) => (!from || new Date(e.at) >= from) && (!to || new Date(e.at) <= to))
    writeFileSync(out, inRange.map((e) => JSON.stringify(e)).join('\n') + (inRange.length ? '\n' : '') +
      JSON.stringify({ summary: true, exportedAt: now().toISOString(), entries: inRange.length, integrity: v.ok ? 'ok' : `failed: ${v.problem}` }) + '\n')
    append('audit.exported', null, { entries: Math.min(inRange.length, 999) })
    return v
  }

  return { append, verify, trim, exportTo }
}
export type Audit = ReturnType<typeof createAudit>

/** the chain's last seq and mac, kept inside the encrypted database */
export function dbTail(db: { exec(sql: string): void; prepare(sql: string): { get(...a: unknown[]): unknown; run(...a: unknown[]): unknown } }): AuditTail {
  db.exec('CREATE TABLE IF NOT EXISTS protection_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  return {
    get: () => { const r = db.prepare("SELECT value FROM protection_meta WHERE key = 'audit_tail'").get() as { value: string } | undefined; return r ? JSON.parse(r.value) as { seq: number; mac: string } : undefined },
    set: (seq, mac) => { db.prepare("INSERT INTO protection_meta (key, value) VALUES ('audit_tail', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify({ seq, mac })) },
  }
}
