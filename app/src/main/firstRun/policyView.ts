/**
 * The department policy step (specs/006-installer-first-run FR-014, data-model.md PolicyView): what is in force and
 * whether each value came from the department's file or from Verbatim's default. Read-only.
 */
import { readFileSync } from 'node:fs'
import { DEFAULT_POLICY, loadPolicy, policyPath, type Policy } from '../protection/policy'
import { parseLetterLayouts } from '../letters/layout'
import { DEFAULT_NOTE_TEMPLATE, parseNoteTemplate } from '../notes/noteTemplate'
import type { PolicySource, PolicyView } from '../../shared/types'

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** the view of the policy in `file`; `read` is injectable for tests */
export function policyView(file: string = policyPath(), read: (f: string) => string = (f) => readFileSync(f, 'utf8')): PolicyView {
  let raw: string | undefined
  try { raw = read(file) } catch { raw = undefined }
  const found = raw !== undefined
  const problems: string[] = []
  let j: Record<string, unknown> = {}
  if (found) {
    try {
      const parsed: unknown = JSON.parse(raw!)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
      j = parsed as Record<string, unknown>
    } catch { problems.push('The file is not a JSON object, so every value is the default.') }
  }
  const p: Policy = found && !problems.length ? loadPolicy(file) : { ...DEFAULT_POLICY }
  const template = parseNoteTemplate(j.noteTemplate)
  const layouts = parseLetterLayouts(j.letterLayouts, template)
  if ('noteTemplate' in j && template === DEFAULT_NOTE_TEMPLATE) problems.push('noteTemplate is not valid, so the default note template is used.')
  if ('letterLayouts' in j && layouts.invalid) problems.push('letterLayouts has an invalid layout, so the default is used for it.')
  for (const k of ['audioDays', 'transcriptDays', 'auditYears'] as const) {
    if (k in j && (typeof j[k] !== 'number' || !Number.isFinite(j[k] as number) || (j[k] as number) < 1)) problems.push(`${k} is not a whole number of days or years of at least 1, so the default is used.`)
  }

  // a value is the department's when the file gave one that was accepted (a longer retention is clamped down, but
  // still the department's choice)
  const from = (key: string, accepted: boolean): PolicySource => (key in j && accepted ? 'department' : 'default')
  const num = (k: string) => typeof j[k] === 'number' && (j[k] as number) >= 1
  const str = (k: string) => typeof j[k] === 'string' && !!(j[k] as string).trim()
  const kinds = Object.keys(p.letterLayouts) as Array<keyof Policy['letterLayouts']>
  const settings: PolicyView['settings'] = [
    { key: 'audioDays', label: 'Recordings kept for', value: plural(p.audioDays, 'day'), source: from('audioDays', num('audioDays')) },
    { key: 'transcriptDays', label: 'Consultations kept for', value: plural(p.transcriptDays, 'day'), source: from('transcriptDays', num('transcriptDays')) },
    { key: 'auditYears', label: 'Audit log kept for', value: plural(p.auditYears, 'year'), source: from('auditYears', num('auditYears')) },
    { key: 'consentWording', label: 'Consent wording', value: p.consentWording, source: from('consentWording', str('consentWording')) },
    { key: 'noteTemplate', label: 'Note template', value: `${p.noteTemplate.sections.length} sections (version ${p.noteTemplate.version})`, source: from('noteTemplate', template !== DEFAULT_NOTE_TEMPLATE) },
    { key: 'letterLayouts', label: 'Letter layouts', value: kinds.map((k) => p.letterLayouts[k].version).join(', '), source: from('letterLayouts', !layouts.invalid) },
  ]
  return { path: file, found, valid: found ? problems.length === 0 && !p.invalid : true, problems, settings }
}
