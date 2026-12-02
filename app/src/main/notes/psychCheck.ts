/**
 * The deterministic Principle II checker (specs/003-psychiatric-notes research §2). Every clinical draft passes through
 * it before it is saved; the notes model is never trusted on its own.
 *  - sections follow the template, in order; missing ones are restored ("Not discussed" / "To be completed by clinician")
 *  - sources must exist; a statement with none is flagged ⟦?⟧
 *  - clinician-only sections (MSE, Risk, Impression, Plan) keep only statements whose every source is the clinician's
 *    own certain words (their microphone, a confirmed line, or their typed notes); others are removed
 *  - a diagnosis, inference, risk grade, triage, investigation, treatment or medication not found in the statement's
 *    own sources is removed
 *  - clinician-only statements reworded beyond close paraphrase are flagged ⟦check⟧
 *  - statements drawn only from the patient's (or another person's) words say so
 * Logs counts only, never text.
 */
import { CLINICIAN_TO_COMPLETE, NOT_DISCUSSED, parseDraft, serializeDraft, type DraftSection, type Flag, type Statement } from '../../shared/draftMarkers'
import { flatSections, type NoteTemplate } from './noteTemplate'
import { clinicianCertain, type LineRole } from './roles'
import { unsupportedJudgements } from './judgementLexicon'
import { auSpelling, unknownDrugLike } from './auEnglish'

export type DraftLine = { text: string; role: LineRole }
export type CheckContext = { template: NoteTemplate; lines: Map<string, DraftLine>; notes: Map<string, string> }
export type CheckResult = { removedClinicianOnly: number; removedInference: number; unsourced: number; check: number; restoredSections: number; droppedSections: number }

export const PARAPHRASE_MIN = 0.6

const STOP = new Set('the and for with that this was were are has have had his her she him they them their there from into about been being but not any all can could would should will just very really some more most also than then when what which who how its it’s it\'s you your our out over under again only own same such too onto upon per via a an of to in on at by as is be or if so no do does did i me my we us'.split(' '))
/** MSE and note labels: a statement may add these to the clinician's words ("Affect: flat") without counting as rewording */
const LABELS = new Set('appearance behaviour behavior speech mood affect thought thoughts form content perception perceptions cognition insight judgement judgment orientation attention concentration memory rapport eye contact psychomotor reports report patient clinician carer interpreter states stated said says notes noted plan impression risk'.split(' '))
const words = (s: string) => (s.toLowerCase().normalize('NFKC').match(/[\p{L}]{3,}/gu) ?? []).filter((x) => !STOP.has(x))

/** share of the statement's content words found in its sources */
export function overlap(statement: string, sources: string): number {
  const st = words(statement).filter((x) => !LABELS.has(x))
  if (!st.length) return 1
  const src = new Set(words(sources).flatMap((x) => [x, x.replace(/(?:ing|ed|s)$/, '')]))
  return st.filter((x) => src.has(x) || src.has(x.replace(/(?:ing|ed|s)$/, ''))).length / st.length
}

const isPlaceholder = (t: string) => [NOT_DISCUSSED, CLINICIAN_TO_COMPLETE].some((p) => t.toLowerCase().replace(/[.\s]+$/, '') === p.toLowerCase())
/** a heading as the template names it: the model sometimes copies the prompt's "(clinician only)" or "— guidance" */
export const norm = (h: string) => h.replace(/\s+[—–-]\s.*$/, '').replace(/\s*\((?:clinician only|[^)]*)\)\s*$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** the statement already names who said it (a speaker in the room, not someone they quoted such as their GP) */
const attributed = /^(the )?(patient|client|carer|interpreter|family member|student|clinician)\b/i

function whose(sources: string[], ctx: CheckContext): string | undefined {
  const roles = sources.map((s) => (s.startsWith('L') ? ctx.lines.get(s)?.role : undefined))
  if (!roles.length || roles.some((r) => !r || r.role === 'clinician' || r.role === 'unassigned')) return undefined
  const kinds = new Set(roles.map((r) => (r!.role === 'other' ? r!.otherRole ?? 'other person' : r!.role)))
  if (kinds.size !== 1) return undefined
  const k = [...kinds][0]
  // an interpreter relays the patient's own account
  return k === 'patient' ? 'Patient' : k === 'interpreter' ? 'Patient (via interpreter)' : k === 'other person' ? 'Another person present' : k[0].toUpperCase() + k.slice(1)
}

export function checkDraft(md: string, ctx: CheckContext): { md: string; result: CheckResult } {
  const result: CheckResult = { removedClinicianOnly: 0, removedInference: 0, unsourced: 0, check: 0, restoredSections: 0, droppedSections: 0 }
  const template = flatSections(ctx.template)
  const drafted = new Map<string, DraftSection>()
  for (const s of parseDraft(md)) {
    const t = template.find((x) => norm(x.heading) === norm(s.heading))
    if (!t) { result.droppedSections++; continue }
    if (!drafted.has(t.id)) drafted.set(t.id, s)
  }
  const out: DraftSection[] = []
  for (const t of template) {
    const got = drafted.get(t.id)
    if (!got) result.restoredSections++
    const kept: Statement[] = []
    for (const st of got?.statements ?? []) {
      if (isPlaceholder(st.text)) continue
      const sources = st.sources.filter((s) => (s.startsWith('L') ? ctx.lines.has(s) : ctx.notes.has(s)))
      const sourceText = sources.map((s) => (s.startsWith('L') ? ctx.lines.get(s)!.text : ctx.notes.get(s)!)).join('\n')
      if (t.clinicianOnly) {
        const certain = sources.length > 0 && sources.every((s) => s.startsWith('N') || clinicianCertain(ctx.lines.get(s)!.role))
        if (!certain) { result.removedClinicianOnly++; continue }
        // a question records nothing the clinician found or decided (eval:notes 2026-12-02: "Clinician asked about sleep" in the MSE)
        const lines = sources.filter((s) => s.startsWith('L'))
        if (lines.length && lines.length === sources.length && lines.every((s) => /\?\s*$/.test(ctx.lines.get(s)!.text.trim()))) { result.removedClinicianOnly++; continue }
      }
      if (unsupportedJudgements(st.text, sourceText).length) { result.removedInference++; continue }
      const flags: Flag[] = st.flags.filter((f) => f === 'check')
      if (!sources.length) { flags.unshift('?'); result.unsourced++ }
      if (t.clinicianOnly && sources.length && overlap(st.text, sourceText) < PARAPHRASE_MIN && !flags.includes('check')) { flags.push('check'); result.check++ }
      let text = auSpelling(st.text)
      if (unknownDrugLike(text).length && !flags.includes('check')) { flags.push('check'); result.check++ }
      const who = !t.clinicianOnly ? whose(sources, ctx) : undefined
      // the model's own attribution is corrected to whoever the cited lines say spoke ("Patient reports" citing the carer)
      if (who && attributed.test(text) && !text.startsWith(who)) text = text.replace(attributed, who)
      if (who && !attributed.test(text)) text = `${who} reports ${/^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text}`
      kept.push({ text, sources, flags })
    }
    const parentOfSubsections = t.level === 2 && !!t.subsections?.length
    if (!kept.length && !parentOfSubsections) kept.push({ text: t.clinicianOnly ? CLINICIAN_TO_COMPLETE : NOT_DISCUSSED, sources: [], flags: [] })
    out.push({ heading: t.heading, level: t.level, statements: kept })
  }
  const counts = Object.entries(result).filter(([, n]) => n).map(([k, n]) => `${k}=${n}`).join(' ')
  if (counts) console.info('NOTES', `draft checked: ${counts}`)
  return { md: serializeDraft(out, ctx.template.version), result }
}
