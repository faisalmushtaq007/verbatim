/**
 * One microphone (in person): nobody knows who said what, so before drafting the notes model suggests a role for each
 * line from its content (questions and examination vs. first-person reports). Suggestions are shown muted for the
 * clinician to confirm (specs/003-psychiatric-notes research §4) and never replace a confirmed or mic-certain role.
 */
import type { Segment } from '../store'
import type { Llm } from './enhance'
import type { Role } from './roles'

export const SUGGEST_MARK = 'Label who said each line'
/** lines per model call: short answers, so long consultations take a few calls */
export const SUGGEST_BATCH = 120

export function suggestPrompt(lines: Array<{ n: number; text: string }>): string {
  return [
    `${SUGGEST_MARK} of this psychiatric consultation, recorded on one microphone.`,
    'C = the clinician (asks questions, examines, explains, plans). P = the patient (describes their own experience). O = someone else (carer, family, interpreter). U = cannot tell.',
    'Answer one line per transcript line, exactly "L<number>: C", "L<number>: P", "L<number>: O" or "L<number>: U", and nothing else.',
    '<transcript>',
    ...lines.map((l) => `L${l.n}: ${l.text.replace(/\s+/g, ' ').trim()}`),
    '</transcript>',
  ].join('\n')
}

const CODE: Record<string, Role> = { C: 'clinician', P: 'patient', O: 'other' }

/** "L3: P" answers → role per line number; anything else (U, unknown numbers, chatter) is left out */
export function parseSuggestions(answer: string, known: Set<number>): Map<number, Role> {
  const out = new Map<number, Role>()
  for (const m of answer.matchAll(/^\s*L(\d+)\s*[:\-–]\s*([CPOU])\b/gim)) {
    const n = Number(m[1]), role = CODE[m[2].toUpperCase()]
    if (role && known.has(n) && !out.has(n)) out.set(n, role)
  }
  return out
}

/** segment id → suggested role, for the lines given (in order) */
export async function suggestRoles(llm: Pick<Llm, 'chat'>, segs: Pick<Segment, 'id' | 'text'>[], signal?: AbortSignal): Promise<Map<number, Role>> {
  const out = new Map<number, Role>()
  for (let from = 0; from < segs.length; from += SUGGEST_BATCH) {
    signal?.throwIfAborted()
    const batch = segs.slice(from, from + SUGGEST_BATCH).map((s, k) => ({ n: from + k + 1, id: s.id, text: s.text }))
    const answer = await llm.chat(suggestPrompt(batch), () => {}, { maxTokens: batch.length * 8 + 16, temperature: 0 })
    const got = parseSuggestions(answer, new Set(batch.map((b) => b.n)))
    for (const b of batch) { const r = got.get(b.n); if (r) out.set(b.id, r) }
  }
  return out
}

/**
 * Feature 007 (research R10): once grouping has found the voices, a role is suggested for each voice from what it
 * said, in one call. A whole voice is easier to judge than one line. Shown as a suggestion until confirmed.
 */
export const VOICE_SUGGEST_MARK = 'Label each voice'
/** lines shown per voice, spread through the consultation */
export const VOICE_SAMPLE = 40

/** up to `max` items, evenly spread, first and last kept, in order */
const spread = <T>(xs: T[], max: number): T[] => xs.length <= max ? xs : Array.from({ length: max }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (max - 1))])

export function voicePrompt(voices: Map<number, string[]>): string {
  return [
    `${VOICE_SUGGEST_MARK} in this psychiatric consultation, recorded on one microphone and separated by voice.`,
    'C = the clinician (asks questions, examines, explains, plans). P = the patient (describes their own experience). O = someone else (carer, family, interpreter). U = cannot tell.',
    'Answer one line per voice, exactly "V<number>: C", "V<number>: P", "V<number>: O" or "V<number>: U", and nothing else.',
    '<transcript>',
    ...[...voices].flatMap(([n, lines]) => [`V${n}:`, ...spread(lines, VOICE_SAMPLE).map((t) => `- ${t.replace(/\s+/g, ' ').trim()}`)]),
    '</transcript>',
  ].join('\n')
}

/** "V2: P" answers → role per voice; U, unknown voices and chatter are left out */
export function parseVoiceSuggestions(answer: string, known: Set<number>): Map<number, Role> {
  const out = new Map<number, Role>()
  for (const m of answer.matchAll(/^\s*V(\d+)\s*[:\-–]\s*([CPOU])\b/gim)) {
    const n = Number(m[1]), role = CODE[m[2].toUpperCase()]
    if (role && known.has(n) && !out.has(n)) out.set(n, role)
  }
  return out
}

/** voice number → suggested role */
export async function suggestVoiceRoles(llm: Pick<Llm, 'chat'>, voices: Map<number, string[]>, signal?: AbortSignal): Promise<Map<number, Role>> {
  signal?.throwIfAborted()
  const answer = await llm.chat(voicePrompt(voices), () => {}, { maxTokens: voices.size * 8 + 16, temperature: 0 })
  return parseVoiceSuggestions(answer, new Set(voices.keys()))
}
