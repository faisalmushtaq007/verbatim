// Voice grouping (feature 007): a single-track consultation's lines are grouped by voice. A grouped line's speaker is
// a reserved marker like AUDIO_SPEAKER, never a person's name: Speaker N, or Unassigned when grouping could not place it.

/** the most voices one consultation is grouped into; more speech than that is Unassigned */
export const MAX_VOICES = 6
const PREFIX = '\u001fvoice:'
/** a line grouping could not place in one voice */
export const VOICE_UNASSIGNED = `${PREFIX}?`

/** the speaker value of a line placed in voice n (1 to MAX_VOICES, numbered by first speech) */
export function VOICE_SPEAKER(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > MAX_VOICES) throw new Error(`no voice ${n}`)
  return `${PREFIX}${n}`
}

/** the voice a speaker value names: its number, null for Unassigned, undefined when it isn't a voice at all */
export function voiceOf(speaker: string | null | undefined): number | null | undefined {
  if (!speaker?.startsWith(PREFIX)) return undefined
  if (speaker === VOICE_UNASSIGNED) return null
  const n = Number(speaker.slice(PREFIX.length))
  return /^[1-9]$/.test(speaker.slice(PREFIX.length)) && n <= MAX_VOICES ? n : undefined
}

export const isVoiceKey = (speaker: string | null | undefined): boolean => voiceOf(speaker) !== undefined
