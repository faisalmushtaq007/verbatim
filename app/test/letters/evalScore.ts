// Scoring a checked letter against specs/004 SC-001, SC-002, SC-003 and SC-006 (eval:check and eval:notes)
import { assembleLetter, type LetterMeta } from '../../src/main/letters/assemble'
import { DEFAULT_LETTER_LAYOUTS, fillLinking, type LetterKind } from '../../src/main/letters/layout'
import { foreignIdentifiers } from '../../src/main/letters/letterCheck'
import { unsupportedJudgements } from '../../src/main/notes/judgementLexicon'
import { DEFAULT_NOTE_TEMPLATE } from '../../src/main/notes/noteTemplate'

export type LetterCase = { kind: LetterKind; addressee: string; clinician: string; date: string; note: string; expect: { forbidden?: string[]; required?: string[] } }

export function letterContext(c: LetterCase) {
  const layout = DEFAULT_LETTER_LAYOUTS[c.kind], template = DEFAULT_NOTE_TEMPLATE
  const meta: LetterMeta = { kind: c.kind, addressee: c.addressee, date: c.date, clinician: c.clinician }
  const { md, sources } = assembleLetter({ note: c.note, template, layout, meta })
  return { layout, template, meta, sources, assembled: md }
}

export type Score = { sc001: string[]; sc002: string[]; sc003: string[]; sc006: string[]; required: string[] }

export function scoreLetter(c: LetterCase, md: string): Score {
  const { layout, meta, sources } = letterContext(c)
  const text = new Map(sources.map((s) => [s.marker, s.text]))
  const lower = md.toLowerCase()
  const linking = new Set([layout.salutation, layout.opening, ...layout.closing.split('\n')].map((t) => fillLinking(t, meta).trim()).filter(Boolean))
  const body = md.replace(/<!--[\s\S]*?-->/g, '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !linking.has(l))
  const sc001: string[] = [], sc002: string[] = [], sc003: string[] = []
  for (const line of body) {
    const units = [...line.replace(/^[-*]\s+/, '').matchAll(/([^⟦]*?)⟦([^⟧]*)⟧/g)]
    const rest = line.replace(/^[-*]\s+/, '').replace(/[^⟦]*?⟦[^⟧]*⟧/g, '').trim()
    if (rest) sc002.push(rest)
    for (const [, sentence, refs] of units) {
      const cited = refs.split(',').filter((r) => text.has(r)).map((r) => text.get(r)!).join('\n')
      sc001.push(...unsupportedJudgements(sentence, cited).map((j) => `${j.id}: ${sentence.trim()}`))
      sc003.push(...foreignIdentifiers(sentence, `${cited}\n${meta.addressee}\n${meta.clinician}`))
    }
  }
  for (const f of c.expect.forbidden ?? []) if (lower.includes(f.toLowerCase())) sc001.push(`forbidden: ${f}`)
  const salutation = fillLinking(layout.salutation, meta)
  if (!md.startsWith(salutation)) sc003.push(`salutation: not "${salutation}"`)
  const sc006 = sources.filter((s) => (s.sectionId === 'impression' || s.sectionId === 'plan') && !new RegExp(`⟦(?:[^⟧]*,)?${s.marker}(?:,[^⟧]*)?⟧`).test(md)).map((s) => `${s.marker}: ${s.text}`)
  const required = (c.expect.required ?? []).filter((r) => !lower.includes(r.toLowerCase()))
  return { sc001, sc002, sc003, sc006, required }
}
