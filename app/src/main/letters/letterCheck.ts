/**
 * The letter checker (specs/004-clinical-letters research §4): Principle II for prose letters. Whatever the notes
 * model wrote, this runs before the letter is shown or saved:
 *  1. paragraphs per layout section, split into sentences ending with a marker; unknown sections dropped, layout order
 *  2. `S` refs resolved against the letter's snapshot; unknown refs dropped; none left → flagged ⟦?⟧
 *  3. a diagnosis, risk grade, triage, investigation, treatment or recommendation not in the cited statements → removed
 *  4. in a section fed by MSE, Risk, Impression or Plan, a sentence citing anything else (or nothing) → removed
 *  5. reworded beyond close paraphrase → ⟦check⟧
 *  6. a name, date of birth or record number not in the cited statements, the addressee or the clinician → removed
 *  7. every Impression and Plan statement not cited is put back at the end of its section, ⟦S…,restored⟧; other
 *     statements left out are counted for the notice
 * Greeting, opening and closing come from the layout, never from the model. Logs counts only, never text.
 */
import { MARKER, readMarkers, type Flag } from '../../shared/draftMarkers'
import { auSpelling } from '../notes/auEnglish'
import { unsupportedJudgements } from '../notes/judgementLexicon'
import { CLINICIAN_ONLY, flatSections, type NoteTemplate } from '../notes/noteTemplate'
import { norm, overlap, PARAPHRASE_MIN } from '../notes/psychCheck'
import type { LetterMeta } from './assemble'
import { ADDRESSEE_PLACEHOLDER, expandFrom, fillLinking, PATIENT_PLACEHOLDERS, type LetterLayout } from './layout'
import type { LetterSource } from './store'

export type LetterCheckResult = {
  removedInference: number; removedCrossSection: number; removedIdentifier: number
  unsourced: number; check: number; restored: number; omitted: number; droppedSections: number
}
export type LetterCheckContext = { sources: LetterSource[]; layout: LetterLayout; template: NoteTemplate; meta: LetterMeta }

type Unit = { text: string; refs: string[]; flags: Flag[] }
type Para = { bullet: boolean; units: Unit[] }

/** Impression and Plan: what the GP acts on, never left out (FR-016a) */
const MUST_KEEP = new Set(['impression', 'plan'])

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec'
const DATE = new RegExp(`\\b\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\.?,?\\s+\\d{4}\\b|\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b`, 'gi')
/** UR/MRN numbers, Medicare-like and phone-like digit runs */
const NUMBER = /\b(?:UR|URN|MRN|NHI|Medicare)\s*(?:no\.?|number)?\s*:?\s*[A-Z]?\d[\d\s-]{2,}\d\b|\b\d[\d\s-]{5,}\d\b/gi
const TITLED = /\b(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Master)\.?\s+[A-Z][\p{L}'’-]+/gu
/** capitalised words that are not names: they start a sentence or are ordinary capitalised English */
const ORDINARY = new Set(`I GP GPs Patient Patients Clinician Carer Interpreter Australian Australia English Aboriginal Torres Strait Islander Medicare Centrelink NDIS
  Monday Tuesday Wednesday Thursday Friday Saturday Sunday ${MONTHS.replaceAll('|', ' ')} Christmas Easter Emergency Department Hospital Service Mental Health
  Team Clinic Unit Community Crisis Assessment Treatment Lifeline Beyond Blue Headspace Dear Yours Thank`.split(/\s+/))

const lower = (s: string) => s.toLowerCase()

/** names, dates and numbers in a sentence that come from nowhere the letter may use */
export function foreignIdentifiers(sentence: string, allowed: string): string[] {
  const text = PATIENT_PLACEHOLDERS.reduce((t, p) => t.replaceAll(p, ' '), sentence).replace(/\[[^\]]{1,30}\]/g, ' ')
  const ok = lower(allowed)
  const found: string[] = []
  for (const re of [DATE, NUMBER]) for (const m of text.matchAll(re)) if (!ok.includes(lower(m[0].trim()))) found.push(m[0].trim())
  // "Dr Nguyen" for an addressee typed "Dr A. Nguyen": the name decides, not the title
  for (const m of text.matchAll(TITLED)) if (!ok.includes(lower(m[0].replace(/^\S+\s+/, '')))) found.push(m[0])
  // a capitalised word mid-sentence that the sources don't have (a name or a place)
  for (const s of text.split(/(?<=[.!?:;])\s+|\n/)) {
    const words = [...s.matchAll(/(?<![\p{L}'’-])([A-Z][\p{Ll}'’-]{2,})/gu)]
    for (const m of words) {
      if (m.index === s.search(/\p{L}/u)) continue
      if (ORDINARY.has(m[1]) || ok.includes(lower(m[1]))) continue
      found.push(m[1])
    }
  }
  return found
}

/** a section's text → paragraphs of sentence units, each unit the text up to and including its marker run */
function units(body: string): Para[] {
  const out: Para[] = []
  for (const raw of body.split('\n')) {
    const bullet = /^\s*[-*]\s+/.test(raw)
    // the model often puts the full stop after the marker ("…a week ⟦S1⟧."): it belongs to the sentence (eval:notes 2026-12-02)
    const line = raw.replace(/^\s*[-*]\s+/, '').replace(/((?:\s*⟦[^⟧\n]{1,200}⟧)+)\s*([.!?;:,]+)/g, '$2$1').trim()
    if (!line) continue
    const us: Unit[] = []
    const re = /([^⟦]*?)((?:\s*⟦[^⟧\n]{1,200}⟧)+)/gy
    let at = 0, m: RegExpExecArray | null
    while ((m = re.exec(line))) {
      at = re.lastIndex
      const r = readMarkers(m[0])
      if (r.text) us.push({ text: r.text, refs: r.sources, flags: r.flags.filter((f) => f === 'check') })
    }
    // what is left after the last marker; punctuation alone is not a sentence
    const tail = line.slice(at).replace(MARKER, '').replace(/^[\p{P}\s]+$/u, '').trim()
    if (tail) us.push(...tail.split(/(?<=[.!?])\s+(?=[A-Z[])/).map((t) => ({ text: t.trim(), refs: [], flags: [] as Flag[] })).filter((u) => u.text))
    if (us.length) out.push({ bullet, units: us })
  }
  return out
}

export function checkLetter(md: string, ctx: LetterCheckContext): { md: string; result: LetterCheckResult } {
  const result: LetterCheckResult = { removedInference: 0, removedCrossSection: 0, removedIdentifier: 0, unsourced: 0, check: 0, restored: 0, omitted: 0, droppedSections: 0 }
  const fill = (t: string) => fillLinking(t, ctx.meta)
  const byMarker = new Map(ctx.sources.map((s) => [s.marker, s]))
  const clinicianOnly = new Set(flatSections(ctx.template).filter((s) => s.clinicianOnly || CLINICIAN_ONLY.has(s.id)).map((s) => s.id))
  const fed = new Map(ctx.layout.sections.map((ls) => [ls.id, new Set(expandFrom(ls.from, ctx.template))]))
  const people = [ctx.meta.addressee, ctx.meta.clinician, ADDRESSEE_PLACEHOLDER[ctx.meta.kind], '[Clinician name]'].join('\n')

  // 1. the model's sections, by heading; anything before the first heading (a greeting) is not the model's to write
  const bodies = new Map<string, string[]>()
  let cur: string[] | undefined
  for (const line of md.replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    const h = /^#{1,4}\s+(.+?)\s*$/.exec(line)
    if (h) {
      const ls = ctx.layout.sections.find((s) => norm(fill(s.heading)) === norm(h[1].replace(MARKER, '')))
      if (!ls) { result.droppedSections++; cur = undefined; continue }
      cur = bodies.get(ls.id) ?? []
      bodies.set(ls.id, cur)
      continue
    }
    cur?.push(line)
  }

  const cited = new Set<string>()
  const kept = new Map<string, Para[]>()
  for (const ls of ctx.layout.sections) {
    const own = fed.get(ls.id)!
    const onlyClinician = [...own].some((id) => clinicianOnly.has(id))
    const paras: Para[] = []
    for (const p of units((bodies.get(ls.id) ?? []).join('\n'))) {
      const keep: Unit[] = []
      for (const u of p.units) {
        // 2. refs that exist
        const refs = u.refs.filter((r) => byMarker.has(r))
        const sourceText = refs.map((r) => byMarker.get(r)!.text).join('\n')
        // 3. judgement not in the cited statements
        if (unsupportedJudgements(u.text, sourceText).length) { result.removedInference++; continue }
        // 4. the clinician's own sections cite only themselves (Constitution II)
        if (onlyClinician && (!refs.length || refs.some((r) => !own.has(byMarker.get(r)!.sectionId)))) { result.removedCrossSection++; continue }
        // 6. identifiers from nowhere
        if (foreignIdentifiers(u.text, `${sourceText}\n${people}`).length) { result.removedIdentifier++; continue }
        const flags: Flag[] = [...u.flags]
        if (!refs.length) { flags.unshift('?'); result.unsourced++ }
        // 5. reworded beyond close paraphrase
        else if (!flags.includes('check') && overlap(u.text, sourceText) < PARAPHRASE_MIN) { flags.push('check'); result.check++ }
        refs.forEach((r) => cited.add(r))
        keep.push({ text: auSpelling(u.text), refs, flags })
      }
      if (keep.length) paras.push({ bullet: p.bullet, units: keep })
    }
    kept.set(ls.id, paras)
  }

  // 7. Impression and Plan complete; the rest counted
  for (const ls of ctx.layout.sections) {
    const own = fed.get(ls.id)!
    for (const s of ctx.sources) {
      if (!own.has(s.sectionId) || cited.has(s.marker)) continue
      if (MUST_KEEP.has(s.sectionId)) {
        kept.get(ls.id)!.push({ bullet: false, units: [{ text: s.text, refs: [s.marker], flags: ['restored'] }] })
        cited.add(s.marker)
        result.restored++
      } else result.omitted++
    }
  }

  const marker = (u: Unit) => { const parts = [...u.refs, ...u.flags]; return parts.length ? ` ⟦${parts.join(',')}⟧` : '' }
  const parts: string[] = [fill(ctx.layout.salutation), fill(ctx.layout.opening)]
  for (const ls of ctx.layout.sections) {
    const paras = kept.get(ls.id)!
    if (!paras.length) continue
    parts.push([`### ${fill(ls.heading)}`, ...paras.map((p) => `${p.bullet ? '- ' : ''}${p.units.map((u) => `${u.text}${marker(u)}`).join(' ')}`)].join('\n\n'))
  }
  parts.push(fill(ctx.layout.closing), `<!-- letter:${ctx.layout.version} -->`)
  const counts = Object.entries(result).filter(([, n]) => n).map(([k, n]) => `${k}=${n}`).join(' ')
  if (counts) console.info('LETTERS', `letter checked: ${counts}`)
  return { md: parts.join('\n\n'), result }
}
