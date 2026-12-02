/**
 * Source and flag markers in a clinical draft (specs/003-psychiatric-notes contracts/draft-markers.md).
 *   ⟦L3,L7⟧ transcript lines · ⟦N2⟧ typed note piece · ⟦?⟧ no source · ⟦check⟧ reworded or unknown drug-like word
 *   Letters (specs/004): ⟦S4⟧ a note statement · ⟦restored⟧ an Impression/Plan statement the prose left out, put back
 * The brackets can't collide with clinical text ("[sic]", dose brackets).
 */
export const MARKER = /\s*⟦([^⟧\n]{1,200})⟧/g
/** the template (note) or layout (letter) version: hidden, never copied */
export const TEMPLATE_COMMENT = /\n?<!-- (?:template|letter):[^>]*-->\n?/g
export const NOT_DISCUSSED = 'Not discussed'
export const CLINICIAN_TO_COMPLETE = 'To be completed by clinician'

export type Flag = '?' | 'check' | 'restored'
export type Statement = { text: string; sources: string[]; flags: Flag[] }
export type DraftSection = { heading: string; level: 2 | 3; statements: Statement[] }

/** the sources and flags inside one marker run, and the text without them */
export function readMarkers(line: string): Statement {
  const sources: string[] = [], flags: Flag[] = []
  for (const m of line.matchAll(MARKER)) {
    for (const part of m[1].split(',').map((x) => x.trim()).filter(Boolean)) {
      if (part === '?' || part === 'check' || part === 'restored') { if (!flags.includes(part)) flags.push(part) }
      else if (/^[LNS]\d{1,5}$/.test(part)) { if (!sources.includes(part)) sources.push(part) }
    }
  }
  return { text: line.replace(MARKER, '').trim(), sources, flags }
}

/** sections (## and ###) with their bullet statements; text outside bullets under a heading is one statement */
export function parseDraft(md: string): DraftSection[] {
  const out: DraftSection[] = []
  let cur: DraftSection | undefined
  for (const raw of md.replace(TEMPLATE_COMMENT, '\n').split('\n')) {
    const h = /^(#{2,3})\s+(.+?)\s*$/.exec(raw)
    if (h) { cur = { heading: h[2].replace(MARKER, '').trim(), level: h[1].length as 2 | 3, statements: [] }; out.push(cur); continue }
    const line = raw.replace(/^\s*[-*]\s+/, '').trim()
    if (!line || !cur) continue
    cur.statements.push(readMarkers(line))
  }
  return out
}

export function markerOf(s: Pick<Statement, 'sources' | 'flags'>): string {
  const parts = [...s.sources, ...s.flags]
  return parts.length ? ` ⟦${parts.join(',')}⟧` : ''
}

export function serializeDraft(sections: DraftSection[], templateVersion?: string): string {
  const body = sections.map((s) => [`${'#'.repeat(s.level)} ${s.heading}`, ...s.statements.map((st) => `- ${st.text}${markerOf(st)}`)].join('\n')).join('\n\n')
  return templateVersion ? `${body}\n\n<!-- template:${templateVersion} -->` : body
}

/** what leaves the app (copy, export): no markers, no template comment */
export function stripMarkers(md: string): string {
  return md.replace(TEMPLATE_COMMENT, '\n').replace(MARKER, '').replace(/\n{3,}/g, '\n\n').trim()
}

/** first line of an unsigned clinical draft wherever it leaves the app (clarified: warn, never block) */
export const UNREVIEWED = 'UNREVIEWED DRAFT — not checked by the clinician'

/** a clinical summary as it leaves the app: markers gone, and the warning first until it is signed off */
export function outgoingDraft(md: string, signedOff: boolean): string {
  const clean = stripMarkers(md)
  return signedOff || !clean.trim() ? clean : `${UNREVIEWED}\n\n${clean}`
}
