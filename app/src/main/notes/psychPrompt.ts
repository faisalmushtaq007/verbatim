/**
 * The psychiatric note prompt (specs/003-psychiatric-notes research §2). Lines are numbered (L1…) with who said them,
 * the clinician's typed notes are numbered (N1…), and the department's template sets the sections. The rules mirror
 * the checker (psychCheck.ts), which enforces them whatever the model writes.
 */
import { CLINICIAN_TO_COMPLETE, NOT_DISCUSSED } from '../../shared/draftMarkers'
import type { Segment } from '../store'
import { flatSections, type NoteTemplate } from './noteTemplate'
import type { DraftLine } from './psychCheck'
import type { LineRole } from './roles'

export const PSYCH_PROMPT_MARK = 'psychiatric consultation note'

const roleName = (r: LineRole): string => {
  const who = r.role === 'clinician' ? 'Clinician' : r.role === 'patient' ? 'Patient' : r.role === 'other' ? (r.otherRole ? r.otherRole[0].toUpperCase() + r.otherRole.slice(1) : 'Other') : 'Unassigned'
  return r.status === 'suggested' && r.role !== 'unassigned' ? `${who} (suggested)` : who
}

export type Numbered = { text: string; lines: Map<string, DraftLine & { segmentId: number }>; notes: Map<string, string> }

/** L1… for transcript lines (with who said them), N1… for the clinician's typed notes (one per paragraph) */
export function numberLines(segments: Pick<Segment, 'id' | 'text'>[], roles: Map<number, LineRole>, mine: string): Numbered {
  const lines = new Map<string, DraftLine & { segmentId: number }>()
  const out: string[] = []
  segments.forEach((s, i) => {
    const role = roles.get(s.id) ?? { role: 'unassigned', status: 'suggested' }
    const key = `L${i + 1}`
    lines.set(key, { text: s.text, role, segmentId: s.id })
    out.push(`${key} ${roleName(role)}: ${s.text.replace(/\s+/g, ' ').trim()}`)
  })
  const notes = new Map<string, string>()
  mine.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).forEach((p, i) => notes.set(`N${i + 1}`, p))
  return { text: out.join('\n'), lines, notes }
}

export function psychNotePrompt(i: { template: NoteTemplate; numbered: Numbered; language?: string }): string {
  const sections = flatSections(i.template)
  const notes = [...i.numbered.notes].map(([k, v]) => `${k}: ${v}`).join('\n')
  return [
    `Write a ${PSYCH_PROMPT_MARK} from the transcript below. You are a scribe: you record what was said, you never judge.`,
    '',
    'Transcript. Each line has a number and who said it: "Clinician" is the psychiatrist, "Patient" the patient, other roles are named; "(suggested)" means the app guessed who spoke and the clinician has not confirmed it; "Unassigned" means nobody knows.',
    '<transcript>', i.numbered.text, '</transcript>',
    ...(notes ? ['', "The clinician's own typed notes, numbered:", '<notes>', notes, '</notes>'] : []),
    '',
    'Sections, in this order, exactly these headings ("## " for sections, "### " for subsections):',
    ...sections.map((s) => `${s.level === 2 ? '##' : '###'} ${s.heading}${s.clinicianOnly ? '   (clinician only)' : ''}${s.guidance ? `   — ${s.guidance}` : ''}`),
    '',
    'Rules:',
    '- One "- " bullet per statement. End every bullet with the numbers it came from in these brackets: ⟦L3,L7⟧ or ⟦N2⟧. Use only numbers that exist.',
    '- Record only what was said or typed. Never add anything else.',
    '- Never write a diagnosis, a differential, a risk rating or level, a triage category, an investigation, a medication or a treatment unless the clinician said it; then write it as the clinician said it, with its line number.',
    '- What a patient, carer or someone they quote said (for example "my GP said…") is their report: write "Patient reports…" (or the carer, interpreter…).',
    `- Sections marked (clinician only) take only lines said by "Clinician" (not "(suggested)") or the clinician's typed notes. Keep the clinician's own words: fix grammar, drop filler, you may use standard labels such as "Affect: flat". The clinician's questions are not findings: never put a question, or that it was asked, in these sections. If there is nothing, write exactly "${CLINICIAN_TO_COMPLETE}".`,
    `- A section or subsection that was not discussed: write exactly "${NOT_DISCUSSED}".`,
    '- Medication names and doses exactly as said; do not correct them.',
    `- Australian English spelling and Australian clinical terms${i.language ? `, in ${i.language}` : ''}.`,
    '- Markdown only, starting with the first heading. No title, no introduction, no closing remarks.',
  ].join('\n')
}
