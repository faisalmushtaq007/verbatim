/**
 * Letter layouts (specs/004-clinical-letters contracts/letter-layout.md). The department's policy file can set one per
 * letter kind; a layout only chooses which note sections feed which letter section, and the fixed linking words
 * around them. It can't add content: linking text may use only the placeholders below, and a section fed by a
 * clinician-only note section (MSE, Risk, Impression, Plan) takes nothing else (FR-004, Constitution II).
 */
import { CLINICIAN_ONLY, flatSections, type NoteTemplate } from '../notes/noteTemplate'

export const LETTER_KINDS = ['gp', 'referrer', 'discharge'] as const
export type LetterKind = typeof LETTER_KINDS[number]
export type LayoutSection = { id: string; heading: string; from: string[] }
export type LetterLayout = { version: string; salutation: string; opening: string; closing: string; sections: LayoutSection[] }
export type LetterLayouts = Record<LetterKind, LetterLayout>

/** the patient is only ever these (FR-003); the app never fills them */
export const PATIENT_PLACEHOLDERS = ['[Patient name]', '[DOB]', '[UR number]'] as const
/** a blank addressee */
export const ADDRESSEE_PLACEHOLDER: Record<LetterKind, string> = { gp: '[GP name]', referrer: '[Referrer name]', discharge: '[GP name]' }
const FIELDS = ['{addressee}', '{date}', '{clinician}']
const BRACKETS = new Set<string>([...PATIENT_PLACEHOLDERS, '[GP name]', '[Referrer name]', '[Clinician name]'])
export const LINKING_MAX = 300

const PATIENT = '[Patient name] (DOB [DOB], UR [UR number])'
const GP_SECTIONS: LayoutSection[] = [
  { id: 'reason', heading: 'Reason for referral', from: ['pc'] },
  { id: 'assessment', heading: 'Assessment', from: ['hpc'] },
  { id: 'risk', heading: 'Risk', from: ['risk'] },
  { id: 'impression', heading: 'Impression', from: ['impression'] },
  { id: 'plan', heading: 'Plan', from: ['plan'] },
]
const CLOSING = 'Yours sincerely,\n\n{clinician}'

export const DEFAULT_LETTER_LAYOUTS: LetterLayouts = {
  gp: { version: 'gp-1', salutation: 'Dear {addressee},', opening: `Thank you for referring ${PATIENT}, whom I saw on {date}.`, closing: CLOSING, sections: GP_SECTIONS },
  referrer: { version: 'referrer-1', salutation: 'Dear {addressee},', opening: `Thank you for your referral of ${PATIENT}, whom I saw on {date}.`, closing: CLOSING, sections: GP_SECTIONS },
  discharge: {
    version: 'discharge-1', salutation: 'Dear {addressee},', opening: `This letter summarises the care of ${PATIENT}, last seen on {date}.`, closing: CLOSING,
    sections: [
      { id: 'reason', heading: 'Reason for referral', from: ['pc'] },
      { id: 'care', heading: 'Summary of care', from: ['hpc', 'history'] },
      { id: 'risk', heading: 'Risk', from: ['risk'] },
      { id: 'impression', heading: 'Impression at discharge', from: ['impression'] },
      { id: 'plan', heading: 'Plan and follow-up', from: ['plan'] },
    ],
  },
}

/** the note section ids a layout section takes, in template order: a parent id brings its subsections */
export function expandFrom(from: string[], template: NoteTemplate): string[] {
  const out: string[] = []
  for (const id of from) {
    const top = template.sections.find((s) => s.id === id)
    for (const x of top ? [top.id, ...(top.subsections ?? []).map((s) => s.id)] : [id]) if (!out.includes(x)) out.push(x)
  }
  return out
}

const clinicianOnlyIn = (template: NoteTemplate) => new Set(flatSections(template).filter((s) => s.clinicianOnly || CLINICIAN_ONLY.has(s.id)).map((s) => s.id))

/** linking text: fixed words, the three fields and the placeholders only, nothing that reads as a marker or markup */
export function linkingOk(s: unknown, multiline = false): s is string {
  if (typeof s !== 'string' || !s.trim() || s.length > LINKING_MAX) return false
  if (/[⟦⟧<>]/.test(s) || (!multiline && /\n/.test(s)) || /^\s*(#|[-*+]\s|\d+[.)]\s)/m.test(s)) return false
  if ([...s.matchAll(/\{[^}]*\}/g)].some((m) => !FIELDS.includes(m[0]))) return false
  return [...s.matchAll(/\[[^\]]*\]/g)].every((m) => BRACKETS.has(m[0]))
}

function parseLayout(x: unknown, template: NoteTemplate): LetterLayout | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined
  const o = x as Record<string, unknown>
  const version = typeof o.version === 'string' && /^[\w.-]{1,60}$/.test(o.version.trim()) ? o.version.trim() : undefined
  if (!version || !linkingOk(o.salutation) || !linkingOk(o.opening) || !linkingOk(o.closing, true)) return undefined
  if (!Array.isArray(o.sections) || !o.sections.length || o.sections.length > 20) return undefined
  const known = new Set(flatSections(template).map((s) => s.id))
  const clinicianOnly = clinicianOnlyIn(template)
  const ids = new Set<string>()
  const sections: LayoutSection[] = []
  for (const raw of o.sections) {
    const s = raw as Record<string, unknown> | null
    if (!s || typeof s !== 'object') return undefined
    const id = typeof s.id === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(s.id) ? s.id : undefined
    if (!id || ids.has(id) || !linkingOk(s.heading)) return undefined
    const from = Array.isArray(s.from) ? s.from : []
    if (!from.length || from.some((f) => typeof f !== 'string' || !known.has(f))) return undefined
    // the clinician's own sections stay on their own (FR-004)
    if (from.length > 1 && from.some((f) => clinicianOnly.has(f as string))) return undefined
    ids.add(id)
    sections.push({ id, heading: (s.heading as string).trim(), from: [...new Set(from as string[])] })
  }
  return { version, salutation: o.salutation.trim(), opening: o.opening.trim(), closing: o.closing.trim(), sections }
}

/** a default layout against the department's note template: sections it doesn't have are left out */
function defaultFor(kind: LetterKind, template: NoteTemplate): LetterLayout {
  const known = new Set(flatSections(template).map((s) => s.id))
  const d = DEFAULT_LETTER_LAYOUTS[kind]
  return { ...d, sections: d.sections.map((s) => ({ ...s, from: s.from.filter((f) => known.has(f)) })).filter((s) => s.from.length) }
}

/** the policy file's `letterLayouts`: a kind left out takes its default; an invalid one too, and says so */
export function parseLetterLayouts(x: unknown, template: NoteTemplate): { layouts: LetterLayouts; invalid: boolean } {
  const given = x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {}
  let invalid = x !== undefined && (!x || typeof x !== 'object' || Array.isArray(x))
  const layouts = {} as LetterLayouts
  for (const kind of LETTER_KINDS) {
    if (given[kind] === undefined) { layouts[kind] = defaultFor(kind, template); continue }
    const parsed = parseLayout(given[kind], template)
    if (!parsed) invalid = true
    layouts[kind] = parsed ?? defaultFor(kind, template)
  }
  return { layouts, invalid }
}

/** linking text with the fields filled: the addressee as typed (or its placeholder), the date, the signing clinician */
export function fillLinking(text: string, meta: { kind: LetterKind; addressee: string; date: string; clinician: string }): string {
  const addressee = meta.addressee.trim() || ADDRESSEE_PLACEHOLDER[meta.kind]
  return text.replaceAll('{addressee}', addressee).replaceAll('{date}', meta.date).replaceAll('{clinician}', meta.clinician.trim() || '[Clinician name]')
}
