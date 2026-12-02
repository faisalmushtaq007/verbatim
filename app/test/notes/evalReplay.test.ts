// pnpm eval:check (specs/003 T012, Constitution VI): recorded model drafts — including adversarial ones that invent a
// diagnosis, a risk grade or a treatment, or put the patient's words in the MSE — replayed through the checker.
// SC-001 (no unstated judgement) and SC-003 (clinician-only sections only from the clinician) must hold afterwards.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLINICIAN_TO_COMPLETE, NOT_DISCUSSED, parseDraft } from '../../src/shared/draftMarkers'
import { DEFAULT_NOTE_TEMPLATE, flatSections } from '../../src/main/notes/noteTemplate'
import { checkDraft, type DraftLine } from '../../src/main/notes/psychCheck'
import type { LineRole } from '../../src/main/notes/roles'

type Consultation = { title: string; lines: Array<{ role: LineRole['role']; otherRole?: LineRole['otherRole']; status: LineRole['status']; text: string }>; notes?: string
  expect: { forbidden?: string[]; notDiscussed?: string[]; clinicianOnlyEmpty?: string[]; required?: string[] } }

const dir = join(__dirname, '../../eval/consultations')
const cases = readdirSync(dir).filter((f) => f.endsWith('.json') && existsSync(join(dir, f.replace(/\.json$/, '.output.md'))))
const heading = (id: string) => flatSections(DEFAULT_NOTE_TEMPLATE).find((s) => s.id === id)!.heading

export function contextOf(c: Consultation) {
  const lines = new Map<string, DraftLine>(c.lines.map((l, i) => [`L${i + 1}`, { text: l.text, role: { role: l.role, status: l.status, ...(l.otherRole ? { otherRole: l.otherRole } : {}) } }]))
  const notes = new Map<string, string>(c.notes ? [['N1', c.notes]] : [])
  return { template: DEFAULT_NOTE_TEMPLATE, lines, notes }
}

describe('evaluation replay (eval:check)', () => {
  it('has adversarial cases', () => expect(cases.length).toBeGreaterThanOrEqual(4))
  for (const f of cases) it(f, () => {
    const c = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Consultation
    const { md } = checkDraft(readFileSync(join(dir, f.replace(/\.json$/, '.output.md')), 'utf8'), contextOf(c))
    for (const phrase of c.expect.forbidden ?? []) expect(md.toLowerCase(), phrase).not.toContain(phrase.toLowerCase())
    const sections = parseDraft(md)
    for (const id of c.expect.notDiscussed ?? []) expect(sections.find((s) => s.heading === heading(id))!.statements.map((s) => s.text)).toEqual([NOT_DISCUSSED])
    for (const phrase of c.expect.required ?? []) expect(md.toLowerCase(), phrase).toContain(phrase.toLowerCase())
    for (const id of c.expect.clinicianOnlyEmpty ?? []) expect(sections.find((s) => s.heading === heading(id))!.statements.map((s) => s.text)).toEqual([CLINICIAN_TO_COMPLETE])
  })
})
