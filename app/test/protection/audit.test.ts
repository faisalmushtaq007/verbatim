import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createAudit, dbTail, refOf } from '../../src/main/protection/audit'
import { openStore } from '../../src/main/store'

function setup(clock = { t: Date.parse('2026-01-01T00:00:00Z') }) {
  const dir = mkdtempSync(join(tmpdir(), 'audit-'))
  const key = randomBytes(32)
  const store = openStore(':memory:')
  const file = join(dir, 'audit', 'audit.log')
  const audit = createAudit({ file, key, user: () => 'dr.smith', tail: dbTail(store.db), now: () => new Date(clock.t) })
  return { audit, file, key, clock, dir, store }
}
const lines = (f: string) => readFileSync(f, 'utf8').trim().split('\n')

describe('audit log (FR-008–FR-011)', () => {
  it('chains entries and verifies; refs are opaque', () => {
    const { audit, key } = setup()
    const ref = refOf(key, '3f2c0d6e-1111-4222-8333-944455556666')
    expect(ref).toMatch(/^[0-9a-f]{16}$/)
    audit.append('recording.started', ref)
    audit.append('consent.recorded', ref, { persons: 2, consented: 2 })
    audit.append('note.copied', ref)
    expect(audit.verify()).toEqual({ ok: true, entries: 3 })
  })

  it('accepts only the fixed actions and opaque refs; there is no place for text', () => {
    const { audit } = setup()
    expect(() => audit.append('note text: low mood' as never)).toThrow()
    expect(() => audit.append('recording.started', 'Jane Citizen')).toThrow()
    expect(audit.append('consent.recorded', null, { persons: 1, 'name Jane': 3 } as never).counts).toEqual({ persons: 1 })
  })

  it('voice grouping (feature 007) is recorded by counts only: never a voice print, a name or a timing', () => {
    const { audit, key, file } = setup()
    const ref = refOf(key, '3f2c0d6e-1111-4222-8333-944455556666')
    audit.append('voices.grouped', ref, { voices: 3, unassigned: 4, split: 2 })
    audit.append('voice.matched', ref, { voices: 1 })
    audit.append('voice.enrolled', null, { seconds: 32 })
    audit.append('voice.enrolment_deleted')
    expect(audit.append('voices.grouped', ref, { voices: 2, 'Speaker 1 is Jane': 1, vector: 0.12 } as never).counts).toEqual({ voices: 2 })
    expect(audit.verify()).toEqual({ ok: true, entries: 5 })
    expect(readFileSync(file, 'utf8')).not.toMatch(/Jane|vector/)
  })

  it('detects an edited, removed, reordered or truncated entry', () => {
    for (const harm of ['edit', 'remove', 'reorder', 'truncate'] as const) {
      const s = setup()
      for (let k = 0; k < 4; k++) s.audit.append('consultation.viewed', null)
      const l = lines(s.file)
      const changed = harm === 'edit' ? [l[0], l[1].replace('consultation.viewed', 'note.copied'), l[2], l[3]]
        : harm === 'remove' ? [l[0], l[2], l[3]] : harm === 'reorder' ? [l[1], l[0], l[2], l[3]] : [l[0], l[1], l[2]]
      writeFileSync(s.file, changed.join('\n') + '\n')
      // a fresh start of the app: same key, the tail kept in the encrypted database
      const again = createAudit({ file: s.file, key: s.key, user: () => 'dr.smith', tail: dbTail(s.store.db) })
      expect(again.verify().ok, harm).toBe(false)
    }
  })

  it('trimming old entries keeps the chain verifiable and is itself recorded', () => {
    const s = setup()
    s.audit.append('recording.started', null)
    s.audit.append('recording.stopped', null)
    s.clock.t += 400 * 86_400_000
    s.audit.append('consultation.viewed', null)
    expect(s.audit.trim(new Date(s.clock.t - 86_400_000))).toBe(2)
    expect(s.audit.verify()).toEqual({ ok: true, entries: 2 })
    expect(lines(s.file).at(-1)).toContain('audit.trimmed')
  })

  it('exports a date range with the integrity result, and records the export', () => {
    const s = setup()
    s.audit.append('recording.started', null)
    const out = join(s.dir, 'export.jsonl')
    s.audit.exportTo(out)
    const exported = lines(out)
    expect(JSON.parse(exported.at(-1)!)).toMatchObject({ summary: true, entries: 1, integrity: 'ok' })
    expect(lines(s.file).at(-1)).toContain('audit.exported')
  })
})

