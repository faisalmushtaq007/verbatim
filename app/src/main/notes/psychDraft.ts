/**
 * The clinical edition's draft (specs/003-psychiatric-notes research §2): numbered, role-labelled lines → the psych
 * prompt → the deterministic checker → Markdown with markers. Nothing the model writes is shown before it is checked.
 * A consultation too long for the model's context is drafted in parts that keep the global line numbers; the parts'
 * statements are merged section by section, then checked once.
 */
import { CLINICIAN_TO_COMPLETE, NOT_DISCUSSED, parseDraft, serializeDraft, type DraftSection } from '../../shared/draftMarkers'
import type { Segment } from '../store'
import { auSpelling } from './auEnglish'
import type { Llm } from './enhance'
import { flatSections, type NoteTemplate } from './noteTemplate'
import { checkDraft, type CheckResult } from './psychCheck'
import { numberLines, psychNotePrompt, type Numbered } from './psychPrompt'
import type { LineRole } from './roles'

export const PSYCH_TOKENS = 2500

export type ClinicalDraft = {
  template: NoteTemplate
  roles: Map<number, LineRole>
  /** one microphone: suggest roles for lines nobody has labelled, then give the roles to draft with */
  suggest?: (llm: Llm, signal?: AbortSignal) => Promise<Map<number, LineRole>>
  /** called with the draft's markers once it is checked */
  saveSources?: (n: Numbered, mine: string) => void
}

const filler = (t: string) => t === NOT_DISCUSSED || t === CLINICIAN_TO_COMPLETE

/** statements of each heading across parts, in template order; "Not discussed" only if no part had anything */
export function mergeParts(drafts: string[], template: NoteTemplate): string {
  const parsed = drafts.map(parseDraft)
  const out: DraftSection[] = flatSections(template).map((s) => {
    const all = parsed.flatMap((p) => p.find((x) => x.heading.toLowerCase() === s.heading.toLowerCase())?.statements ?? [])
    const real = all.filter((st) => !filler(st.text))
    return { heading: s.heading, level: s.level, statements: real.length ? real : all.slice(0, 1) }
  })
  return serializeDraft(out)
}

function slices(n: Numbered, from: number, to: number): Numbered {
  const keys = [...n.lines.keys()].slice(from, to)
  const text = n.text.split('\n').slice(from, to).join('\n')
  return { text, lines: new Map(keys.map((k) => [k, n.lines.get(k)!])), notes: n.notes }
}

export async function psychDraft(i: { signal?: AbortSignal; segments: Segment[]; mine: string; language?: string; clinical: ClinicalDraft },
  llm: Llm, onPart?: (part: number, of: number) => void): Promise<{ md: string; result: CheckResult }> {
  const segments = i.segments.map((s) => ({ ...s, text: auSpelling(s.text) }))
  const roles = i.clinical.suggest ? await i.clinical.suggest(llm, i.signal) : i.clinical.roles
  i.signal?.throwIfAborted()
  const numbered = numberLines(segments, roles, i.mine)
  const { template } = i.clinical
  const lines = numbered.text ? numbered.text.split('\n') : []
  const [overhead, ...lineTokens] = await llm.count([psychNotePrompt({ template, numbered: { ...numbered, text: '' }, language: i.language }), ...lines])
  i.signal?.throwIfAborted()
  const room = Math.max(500, llm.contextSize - overhead - PSYCH_TOKENS - 64)
  // parts of whole lines, each within the room left; one part when it all fits
  const bounds: Array<[number, number]> = []
  let start = 0, used = 0
  lineTokens.forEach((t, k) => {
    if (k > start && used + t + 1 > room) { bounds.push([start, k]); start = k; used = 0 }
    used += t + 1
  })
  bounds.push([start, lines.length])
  const drafts: string[] = []
  for (const [k, [a, b]] of bounds.entries()) {
    i.signal?.throwIfAborted()
    if (bounds.length > 1) onPart?.(k + 1, bounds.length)
    drafts.push(await llm.chat(psychNotePrompt({ template, numbered: slices(numbered, a, b), language: i.language }), () => {}, { maxTokens: PSYCH_TOKENS }))
  }
  i.signal?.throwIfAborted()
  const raw = drafts.length === 1 ? drafts[0] : mergeParts(drafts, template)
  const checked = checkDraft(raw, { template, lines: numbered.lines, notes: numbered.notes })
  i.clinical.saveSources?.(numbered, i.mine)
  return checked
}
