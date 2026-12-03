/**
 * The department's policy (specs/002-patient-data-protection contracts/policy-file.md): retention periods and consent
 * wording, set by IT in a machine-wide file the clinician cannot change. Values longer than the defaults are clamped down.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_NOTE_TEMPLATE, parseNoteTemplate, type NoteTemplate } from '../notes/noteTemplate'
import { DEFAULT_LETTER_LAYOUTS, parseLetterLayouts, type LetterLayouts } from '../letters/layout'

export type Policy = {
  audioDays: number
  transcriptDays: number
  auditYears: number
  consentWording: string
  consentWordingVersion: string
  /** the department's note sections (specs/003) */
  noteTemplate: NoteTemplate
  /** letter layouts per kind (specs/004); an invalid one falls back to its default and flags the policy invalid */
  letterLayouts: LetterLayouts
  /** the file was there but unusable: defaults are in force (audited as policy.invalid) */
  invalid?: boolean
}

export const DEFAULT_POLICY: Policy = {
  audioDays: 30,
  transcriptDays: 365,
  auditYears: 7,
  consentWording: "I've explained that a scribe will record and transcribe this consultation on this computer only, to help write the notes. Voices are told apart on this computer to show who said what, and nothing about a patient's or companion's voice is kept afterwards. Everyone present has agreed.",
  consentWordingVersion: 'default-2',
  noteTemplate: DEFAULT_NOTE_TEMPLATE,
  letterLayouts: DEFAULT_LETTER_LAYOUTS,
}

export function policyPath(platform: string = process.platform, env: Record<string, string | undefined> = process.env): string {
  if (platform === 'win32') return join(env.ProgramData ?? 'C:\\ProgramData', 'Verbatim', 'policy.json')
  if (platform === 'darwin') return '/Library/Application Support/Verbatim/policy.json'
  return '/etc/verbatim/policy.json'
}

const days = (v: unknown, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 1 ? Math.min(Math.floor(v), max) : undefined
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

/** the policy in `file` (default: the machine-wide one); missing file or fields → defaults */
export function loadPolicy(file: string = policyPath()): Policy {
  let raw: string
  try { raw = readFileSync(file, 'utf8') } catch { return { ...DEFAULT_POLICY } }
  let j: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
    j = parsed as Record<string, unknown>
  } catch { return { ...DEFAULT_POLICY, invalid: true } }
  const noteTemplate = parseNoteTemplate(j.noteTemplate)
  const letters = parseLetterLayouts(j.letterLayouts, noteTemplate)
  return {
    audioDays: days(j.audioDays, DEFAULT_POLICY.audioDays) ?? DEFAULT_POLICY.audioDays,
    transcriptDays: days(j.transcriptDays, DEFAULT_POLICY.transcriptDays) ?? DEFAULT_POLICY.transcriptDays,
    auditYears: Math.min(Math.max(days(j.auditYears, 25) ?? DEFAULT_POLICY.auditYears, 1), 25),
    consentWording: text(j.consentWording) ?? DEFAULT_POLICY.consentWording,
    consentWordingVersion: text(j.consentWordingVersion) ?? DEFAULT_POLICY.consentWordingVersion,
    noteTemplate,
    letterLayouts: letters.layouts,
    ...(letters.invalid ? { invalid: true } : {}),
  }
}
