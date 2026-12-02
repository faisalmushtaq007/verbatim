/**
 * Assembled letters (specs/004-clinical-letters research §2): no model. The signed-off note's own statements, in the
 * layout's sections, with only the layout's fixed linking words around them. Principle II holds by construction.
 * Each letter statement cites the note statement it is (`⟦S4⟧`); the snapshot of those statements is stored with the
 * letter, so the chain letter → note → transcript stays exact (FR-006).
 */
import { CLINICIAN_TO_COMPLETE, NOT_DISCUSSED, parseDraft } from '../../shared/draftMarkers'
import { flatSections, type NoteTemplate } from '../notes/noteTemplate'
import { norm } from '../notes/psychCheck'
import { expandFrom, fillLinking, type LetterKind, type LetterLayout } from './layout'
import type { LetterSource } from './store'

export type LetterMeta = { kind: LetterKind; addressee: string; date: string; clinician: string }

const placeholder = (t: string, p: string) => t.toLowerCase().replace(/[.\s]+$/, '') === p.toLowerCase()
export const isNotDiscussed = (t: string) => placeholder(t, NOT_DISCUSSED)
export const isToComplete = (t: string) => placeholder(t, CLINICIAN_TO_COMPLETE)

/** the addressee as typed: one line, no markup that would change how the letter reads */
export function cleanAddressee(s: unknown): string {
  return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f⟦⟧<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) : ''
}

/** the date a letter says the patient was seen, in Australian form ("2 December 2026") */
export const letterDate = (ms: number) => new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })

/**
 * The note statements the layout uses, numbered S1…Sn in letter order: each layout section's note sections in the
 * order it names them (a parent with its subsections). "Not discussed" is left out; "To be completed by clinician" stays.
 */
export function snapshot(noteMd: string, template: NoteTemplate, layout: LetterLayout): Array<LetterSource & { layoutSection: string }> {
  const flat = flatSections(template)
  const bySection = new Map<string, Array<{ text: string; noteMarkers: string[] }>>()
  for (const s of parseDraft(noteMd)) {
    const t = flat.find((x) => norm(x.heading) === norm(s.heading))
    if (!t || bySection.has(t.id)) continue
    bySection.set(t.id, s.statements.filter((st) => st.text && !isNotDiscussed(st.text)).map((st) => ({ text: st.text, noteMarkers: st.sources.filter((m) => /^[LN]\d+$/.test(m)) })))
  }
  const out: Array<LetterSource & { layoutSection: string }> = []
  const taken = new Set<string>()
  for (const ls of layout.sections) {
    for (const id of expandFrom(ls.from, template)) {
      if (taken.has(id)) continue
      taken.add(id)
      for (const st of bySection.get(id) ?? []) out.push({ marker: `S${out.length + 1}`, sectionId: id, layoutSection: ls.id, ...st })
    }
  }
  return out
}

export function assembleLetter(i: { note: string; template: NoteTemplate; layout: LetterLayout; meta: LetterMeta }): { md: string; sources: LetterSource[] } {
  const snap = snapshot(i.note, i.template, i.layout)
  const fill = (t: string) => fillLinking(t, i.meta)
  const parts: string[] = [fill(i.layout.salutation), fill(i.layout.opening)]
  for (const ls of i.layout.sections) {
    const statements = snap.filter((s) => s.layoutSection === ls.id)
    // a section the note has nothing for (all "Not discussed") is left out
    if (!statements.length) continue
    parts.push([`### ${fill(ls.heading)}`, ...statements.map((s) => `- ${s.text} ⟦${s.marker}⟧`)].join('\n'))
  }
  parts.push(fill(i.layout.closing), `<!-- letter:${i.layout.version} -->`)
  return { md: parts.join('\n\n'), sources: snap.map(({ marker, sectionId, text, noteMarkers }) => ({ marker, sectionId, text, noteMarkers })) }
}

/** the layout section each snapshot statement belongs to (for the checker and the prompt) */
export function layoutSectionOf(sources: LetterSource[], template: NoteTemplate, layout: LetterLayout): Map<string, string> {
  const owner = new Map<string, string>()
  for (const ls of layout.sections) for (const id of expandFrom(ls.from, template)) if (!owner.has(id)) owner.set(id, ls.id)
  return new Map(sources.flatMap((s) => (owner.has(s.sectionId) ? [[s.marker, owner.get(s.sectionId)!] as [string, string]] : [])))
}
