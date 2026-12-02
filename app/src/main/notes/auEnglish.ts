/**
 * Australian English in clinical drafts (specs/003-psychiatric-notes research §7): common US spellings become
 * Australian outside quotation marks, and a word that looks like a drug name but isn't a known generic is flagged for
 * checking (a misheard name is never silently corrected).
 */
import { MEDICATIONS } from './judgementLexicon'

const US_AU: Array<[RegExp, string]> = [
  [/\bbehavior/gi, 'behaviour'], [/\bcolor/gi, 'colour'], [/\bcounselor/gi, 'counsellor'], [/\bcounseling\b/gi, 'counselling'],
  [/\bcenter\b/gi, 'centre'], [/\bpediatric/gi, 'paediatric'], [/\bhematolog/gi, 'haematolog'], [/\banemia\b/gi, 'anaemia'],
  [/\banesthe/gi, 'anaesthe'], [/\bedema\b/gi, 'oedema'], [/\bfetus\b/gi, 'foetus'], [/\bestrogen\b/gi, 'oestrogen'],
  [/\bdiarrhea\b/gi, 'diarrhoea'], [/\bfavor/gi, 'favour'], [/\bhumor\b/gi, 'humour'], [/\bpracticing\b/gi, 'practising'],
  [/\banalyze/gi, 'analyse'], [/\borganiz/gi, 'organis'], [/\brecogniz/gi, 'recognis'], [/\brealiz/gi, 'realis'],
  [/\bapologiz/gi, 'apologis'], [/\bhospitaliz/gi, 'hospitalis'], [/\bmemoriz/gi, 'memoris'], [/\btraumatiz/gi, 'traumatis'],
  [/\bstabiliz/gi, 'stabilis'], [/\bjudgment\b/gi, 'judgement'], [/\bacetaminophen\b/gi, 'paracetamol'], [/\btylenol\b/gi, 'paracetamol'],
]

const keepCase = (from: string, to: string) => (from[0] === from[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to)

/** US → Australian spelling, leaving anything inside quotation marks as it was said */
export function auSpelling(text: string): string {
  return text.split(/(["“][^"”]*["”])/).map((part, i) => (i % 2 ? part : US_AU.reduce((t, [re, to]) => t.replace(re, (m) => keepCase(m, to)), part))).join('')
}

const KNOWN = new Set(MEDICATIONS.flatMap((m) => m.replace(/\(\?:[^)]*\)\?\s*/g, '').split(/\s+/)).map((m) => m.toLowerCase()))
const DRUG_LIKE = /\b[a-z]{4,}(?:pine|zole|pam|lam|tine|done|zine|pram|xetine|faxine|zapine|peridone|prazole|olol|amine|ine)\b/gi
const COMMON = new Set(['routine', 'medicine', 'medicines', 'morning', 'evening', 'determine', 'examine', 'imagine', 'online', 'baseline', 'discipline', 'decline', 'combine', 'genuine', 'feminine', 'masculine', 'outline', 'deadline', 'headline', 'guideline', 'guidelines', 'timeline', 'machine', 'cuisine', 'engine', 'magazine', 'vaccine', 'caffeine', 'nicotine', 'cocaine', 'heroine', 'heroin', 'examine', 'undermine', 'dopamine', 'serotonin', 'adrenaline', 'histamine', 'ketamine', 'methamphetamine', 'amphetamine', 'none', 'done', 'gone', 'alone', 'someone', 'anyone', 'everyone', 'phone', 'stone', 'bone', 'tone', 'zone', 'abandoned', 'condone'])

/** words that look like a medication but are neither a known generic nor an ordinary word */
export function unknownDrugLike(text: string): string[] {
  return [...new Set((text.match(DRUG_LIKE) ?? []).map((w) => w.toLowerCase()))].filter((w) => !KNOWN.has(w) && !COMMON.has(w))
}
