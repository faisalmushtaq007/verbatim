/**
 * The department's note template (specs/003-psychiatric-notes contracts/note-template.md). The clinician-only sections
 * (MSE, Risk, Impression, Plan) stay clinician-only whatever a policy file says: Principle II can't be relaxed by config.
 */
export type TemplateSection = { id: string; heading: string; clinicianOnly: boolean; guidance?: string; subsections?: TemplateSection[] }
export type NoteTemplate = { version: string; sections: TemplateSection[] }

export const CLINICIAN_ONLY = new Set(['mse', 'risk', 'impression', 'plan'])

export const DEFAULT_NOTE_TEMPLATE: NoteTemplate = {
  version: 'default-1',
  sections: [
    { id: 'pc', heading: 'Presenting complaint', clinicianOnly: false },
    { id: 'hpc', heading: 'History of presenting complaint', clinicianOnly: false },
    { id: 'history', heading: 'Relevant history', clinicianOnly: false, subsections: [
      { id: 'psych', heading: 'Past psychiatric', clinicianOnly: false },
      { id: 'medical', heading: 'Medical', clinicianOnly: false },
      { id: 'meds', heading: 'Medications & allergies', clinicianOnly: false },
      { id: 'substance', heading: 'Substance use', clinicianOnly: false },
      { id: 'social', heading: 'Social', clinicianOnly: false },
      { id: 'family', heading: 'Family', clinicianOnly: false },
      { id: 'forensic', heading: 'Forensic', clinicianOnly: false },
    ] },
    { id: 'mse', heading: 'Mental state examination', clinicianOnly: true },
    { id: 'risk', heading: 'Risk assessment', clinicianOnly: true },
    { id: 'impression', heading: 'Impression', clinicianOnly: true },
    { id: 'plan', heading: 'Plan', clinicianOnly: true },
  ],
}

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)

function section(x: unknown, seen: Set<string>, depth: number): TemplateSection | undefined {
  if (!x || typeof x !== 'object') return undefined
  const o = x as Record<string, unknown>
  const id = text(o.id, 40), heading = text(o.heading, 120)
  if (!id || !heading || !/^[a-z][a-z0-9_-]*$/.test(id) || seen.has(id)) return undefined
  seen.add(id)
  const subs = depth === 0 && Array.isArray(o.subsections) ? o.subsections.map((s) => section(s, seen, 1)) : []
  if (subs.some((s) => !s)) return undefined
  return {
    id, heading,
    clinicianOnly: CLINICIAN_ONLY.has(id) || o.clinicianOnly === true,
    ...(text(o.guidance, 300) ? { guidance: text(o.guidance, 300) } : {}),
    ...(subs.length ? { subsections: subs as TemplateSection[] } : {}),
  }
}

/** the template in a policy file's `noteTemplate`; anything invalid → the default */
export function parseNoteTemplate(x: unknown): NoteTemplate {
  if (!x || typeof x !== 'object') return DEFAULT_NOTE_TEMPLATE
  const o = x as Record<string, unknown>
  if (!Array.isArray(o.sections) || !o.sections.length) return DEFAULT_NOTE_TEMPLATE
  const seen = new Set<string>()
  const sections = o.sections.map((s) => section(s, seen, 0))
  if (sections.some((s) => !s)) return DEFAULT_NOTE_TEMPLATE
  return { version: text(o.version, 60) ?? 'custom', sections: sections as TemplateSection[] }
}

/** every section and subsection, in order, with its heading level */
export function flatSections(t: NoteTemplate): Array<TemplateSection & { level: 2 | 3 }> {
  return t.sections.flatMap((s) => [{ ...s, level: 2 as const }, ...(s.subsections ?? []).map((x) => ({ ...x, level: 3 as const }))])
}
