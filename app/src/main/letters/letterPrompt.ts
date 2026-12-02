/**
 * "Write as prose" (specs/004-clinical-letters research §4): the notes model turns the letter's note statements into
 * flowing text. The rules mirror checkLetter(), which enforces them whatever the model writes.
 */
import { expandFrom, fillLinking, type LetterLayout } from './layout'
import type { LetterMeta } from './assemble'
import type { LetterSource } from './store'

export const LETTER_PROMPT_MARK = 'Write the body of a clinical letter'
export const LETTER_TOKENS = 2000

const KIND: Record<LetterMeta['kind'], string> = { gp: 'a clinic letter to the GP', referrer: 'a reply to the referrer', discharge: 'a discharge letter' }

export function letterPrompt(i: { sources: LetterSource[]; layout: LetterLayout; template: Parameters<typeof expandFrom>[1]; meta: LetterMeta }): string {
  const sections = i.layout.sections.map((ls) => {
    const own = new Set(expandFrom(ls.from, i.template))
    const st = i.sources.filter((s) => own.has(s.sectionId))
    return st.length ? [`### ${fillLinking(ls.heading, i.meta)}`, ...st.map((s) => `${s.marker}: ${s.text}`)].join('\n') : ''
  }).filter(Boolean)
  return [
    `${LETTER_PROMPT_MARK} (${KIND[i.meta.kind]}) as flowing prose in Australian English, from the numbered statements of a signed-off psychiatric consultation note below.`,
    '',
    'Rules:',
    '- Use only these statements. Do not add any diagnosis, differential, risk rating, triage level, investigation, treatment, medication change, referral or recommendation that is not in them.',
    '- End every sentence with the numbers of the statements it comes from, for example ⟦S3⟧ or ⟦S3,S4⟧.',
    '- Refer to the patient only as "[Patient name]". Never write a name, date of birth, address or record number.',
    '- Under each heading use only the statements listed under it. Keep the wording of Risk, Impression and Plan statements as close to the original as you can, and include every Impression and Plan statement.',
    '- Write each heading exactly as given, as "### Heading", in the same order.',
    '- No greeting, opening sentence, closing or signature: start with the first heading.',
    '',
    'Sections and their statements:',
    '',
    sections.join('\n\n'),
  ].join('\n')
}
