/**
 * Letters (specs/004-clinical-letters, clinical edition only). The window says which consultation or letter; every
 * letter text is built, checked and stored here. Letters come only from a signed-off note (FR-014), are audited with
 * counts only (FR-011), leave only by copying (FR-012), and a signed-off letter is locked (FR-008).
 */
import type { IpcMain } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import { outgoingDraft } from '../../shared/draftMarkers'
import { toClipboard } from '../../shared/exportNotes'
import type { DraftSourceView, LetterSourceView, LetterView } from '../../shared/types'
import type { AuditAction } from '../protection/audit'
import { flatSections, type NoteTemplate } from '../notes/noteTemplate'
import type { Llm } from '../notes/enhance'
import { assembleLetter, cleanAddressee, letterDate, type LetterMeta } from './assemble'
import { DEFAULT_LETTER_LAYOUTS, LETTER_KINDS, type LetterKind, type LetterLayout, type LetterLayouts } from './layout'
import { checkLetter, type LetterCheckResult } from './letterCheck'
import { LETTER_TOKENS, letterPrompt } from './letterPrompt'
import { createLetter, deleteLetter, dismissOmitted, getLetter, letterSources, listLetters, replaceBody, setBody, signLetter, type LetterRow, type SetBodyResult } from './store'

type Db = Pick<DatabaseSync, 'prepare' | 'exec'>
export type LetterDeps = {
  db: Db
  /** when the consultation was seen (the letter's date) */
  meeting(id: string): { startedAt: number } | undefined
  /** the signed-off note (Markdown with markers) */
  note(id: string): string | null | undefined
  signedOff(id: string): { at: number; by: string } | undefined
  policy(): { noteTemplate: NoteTemplate; letterLayouts: LetterLayouts }
  /** who signs a letter (the 002 sign-off identity) */
  user(): string
  audit(action: AuditAction, meetingId: string, counts?: Record<string, number>): void
  /** the note's own markers (L3, N1) → transcript lines and typed-note pieces, as for the note's chips */
  draftSources(meetingId: string): DraftSourceView[]
  /** the notes model, on its queue (prose runs like drafting) */
  run?<T>(meetingId: string, job: (llm: Llm, signal: AbortSignal) => Promise<T>): Promise<T>
  write(data: { text: string; html: string }): Promise<void>
  changed?(meetingId: string): void
}

const isLetterId = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)
const isKind = (x: unknown): x is LetterKind => (LETTER_KINDS as readonly unknown[]).includes(x)

export function createLetters(d: LetterDeps) {
  const writing = new Set<string>()
  const view = (l: LetterRow): LetterView => ({
    id: l.id, meetingId: l.meetingId, kind: l.kind, addressee: l.addressee, layoutVersion: l.layoutVersion, form: l.form, body: l.body,
    edited: l.edited, omitted: l.omitted, createdAt: l.createdAt, signedAt: l.signedAt, signedBy: l.signedBy, revision: l.revision, writing: writing.has(l.id),
  })
  /** the signer's name when the sign-off identity is one ("Dr B. Smith"); an OS login ("bsmith") leaves the placeholder */
  const signer = (meetingId: string) => { const by = d.signedOff(meetingId)?.by.trim() ?? ''; return /\s/.test(by) ? by : '' }
  const metaOf = (l: Pick<LetterRow, 'kind' | 'addressee' | 'meetingId'>): LetterMeta => ({
    kind: l.kind, addressee: l.addressee, date: letterDate(d.meeting(l.meetingId)?.startedAt ?? Date.now()), clinician: signer(l.meetingId),
  })
  /** the layout a letter was drafted with: the department's now, or the default of that version */
  const layoutOf = (l: Pick<LetterRow, 'kind' | 'layoutVersion'>): LetterLayout | undefined =>
    [d.policy().letterLayouts[l.kind], DEFAULT_LETTER_LAYOUTS[l.kind]].find((x) => x.version === l.layoutVersion)
  const changed = (meetingId: string) => d.changed?.(meetingId)

  return {
    list(meetingId: string): LetterView[] { return listLetters(d.db, meetingId).map(view) },

    create(meetingId: string, kind: LetterKind, addressee: string): LetterView | { error: 'not-signed-off' | 'no-note' } {
      if (!d.signedOff(meetingId)) return { error: 'not-signed-off' }
      const note = d.note(meetingId)
      if (!note?.trim()) return { error: 'no-note' }
      const { noteTemplate, letterLayouts } = d.policy()
      const layout = letterLayouts[kind]
      const meta = metaOf({ kind, addressee: cleanAddressee(addressee), meetingId })
      const { md, sources } = assembleLetter({ note, template: noteTemplate, layout, meta })
      const l = createLetter(d.db, { meetingId, kind, addressee: meta.addressee, layoutVersion: layout.version, body: md, sources })
      d.audit('letter.drafted', meetingId, { prose: 0 })
      changed(meetingId)
      return view(l)
    },

    setBody(id: string, md: string, revision: number): SetBodyResult { return setBody(d.db, id, md, revision) },

    async prose(id: string, confirm = false): Promise<LetterView | { error: 'edited' | 'model' | 'signed' | 'busy' | 'layout' }> {
      const l = getLetter(d.db, id)
      if (!l || l.signedAt != null) return { error: 'signed' }
      if (l.edited && !confirm) return { error: 'edited' }
      if (writing.has(id)) return { error: 'busy' }
      const layout = layoutOf(l)
      if (!layout || !d.run) return { error: 'layout' }
      const template = d.policy().noteTemplate
      const sources = letterSources(d.db, id), meta = metaOf(l)
      writing.add(id); changed(l.meetingId)
      try {
        const answer = await d.run(l.meetingId, (llm) => llm.chat(letterPrompt({ sources, layout, template, meta }), () => {}, { maxTokens: LETTER_TOKENS }))
        const checked = checkLetter(answer, { sources, layout, template, meta })
        // signed off or deleted while the model wrote: nothing changes
        const now = getLetter(d.db, id)
        if (!now || now.signedAt != null) return { error: 'signed' }
        const next = replaceBody(d.db, id, { body: checked.md, form: 'prose', omitted: checked.result.omitted })!
        d.audit('letter.drafted', l.meetingId, { prose: 1 })
        return view(next)
      } catch (e) {
        // the letter stays as it was
        console.error('LETTERS', 'prose letter failed', e instanceof Error ? e.name : 'error')
        return { error: 'model' }
      } finally { writing.delete(id); changed(l.meetingId) }
    },

    restoreAssembled(id: string, confirm = false): LetterView | { error: 'edited' | 'signed' } {
      const l = getLetter(d.db, id)
      if (!l || l.signedAt != null) return { error: 'signed' }
      if (l.edited && !confirm) return { error: 'edited' }
      const next = replaceBody(d.db, id, { body: l.assembled, form: 'assembled', omitted: 0 })!
      changed(l.meetingId)
      return view(next)
    },

    sources(id: string): LetterSourceView[] {
      const l = getLetter(d.db, id)
      if (!l) return []
      const headings = new Map(flatSections(d.policy().noteTemplate).map((s) => [s.id, s.heading]))
      const lines = new Map(d.draftSources(l.meetingId).map((s) => [s.marker, s]))
      return letterSources(d.db, id).map((s) => ({ marker: s.marker, section: headings.get(s.sectionId) ?? s.sectionId, text: s.text, lines: s.noteMarkers.flatMap((m) => (lines.has(m) ? [lines.get(m)!] : [])) }))
    },

    signOff(id: string): LetterView | null {
      const l = getLetter(d.db, id)
      if (!l || writing.has(id)) return null
      const first = l.signedAt == null
      const s = signLetter(d.db, id, d.user())
      if (s && first) d.audit('letter.signed_off', l.meetingId)
      changed(l.meetingId)
      return s ? view(s) : null
    },

    dismissOmitted(id: string): LetterView | null { const l = dismissOmitted(d.db, id); return l ? view(l) : null },

    delete(id: string): boolean {
      const l = getLetter(d.db, id)
      if (!l || writing.has(id)) return false
      const ok = deleteLetter(d.db, id)
      if (ok) changed(l.meetingId)
      return ok
    },

    /** what the clipboard gets: markers gone, the warning first until signed off (FR-009) */
    outgoing(id: string): { text: string; html: string; unreviewed: boolean } | undefined {
      const l = getLetter(d.db, id)
      if (!l) return undefined
      const signed = l.signedAt != null
      return { ...toClipboard(outgoingDraft(l.body, signed)), unreviewed: !signed }
    },

    async copy(id: string): Promise<'copied' | 'failed'> {
      const l = getLetter(d.db, id)
      const out = this.outgoing(id)
      if (!l || !out?.text.trim()) return 'failed'
      try { await d.write({ text: out.text, html: out.html }) } catch (e) { console.error('LETTERS', 'copy failed', e instanceof Error ? e.name : 'error'); return 'failed' }
      d.audit('letter.copied', l.meetingId, { unreviewed: out.unreviewed ? 1 : 0 })
      return 'copied'
    },
  }
}
export type Letters = ReturnType<typeof createLetters>
export type { LetterCheckResult }

/** IPC for the window (clinical only): every argument checked here */
export function hookLetters(ipc: Pick<IpcMain, 'handle'>, letters: Letters, known: (meetingId: string) => boolean) {
  ipc.handle('letters:list', (_e, id: unknown) => (isLetterId(id) && known(id) ? letters.list(id) : []))
  ipc.handle('letters:create', (_e, id: unknown, kind: unknown, addressee: unknown) => {
    if (!isLetterId(id) || !known(id) || !isKind(kind) || (addressee !== undefined && typeof addressee !== 'string')) return { error: 'no-note' }
    return letters.create(id, kind, typeof addressee === 'string' ? addressee : '')
  })
  ipc.handle('letters:set-body', (_e, id: unknown, md: unknown, revision: unknown) => {
    if (!isLetterId(id) || typeof md !== 'string' || md.length > 200_000 || !Number.isSafeInteger(revision)) return { revision: 0, status: 'missing' }
    return letters.setBody(id, md, revision as number)
  })
  ipc.handle('letters:prose', (_e, id: unknown, confirm: unknown) => (isLetterId(id) ? letters.prose(id, confirm === true) : { error: 'signed' }))
  ipc.handle('letters:restore-assembled', (_e, id: unknown, confirm: unknown) => (isLetterId(id) ? letters.restoreAssembled(id, confirm === true) : { error: 'signed' }))
  ipc.handle('letters:sources', (_e, id: unknown) => (isLetterId(id) ? letters.sources(id) : []))
  ipc.handle('letters:sign-off', (_e, id: unknown) => (isLetterId(id) ? letters.signOff(id) : null))
  ipc.handle('letters:dismiss-omitted', (_e, id: unknown) => (isLetterId(id) ? letters.dismissOmitted(id) : null))
  ipc.handle('letters:delete', (_e, id: unknown) => (isLetterId(id) ? letters.delete(id) : false))
  ipc.handle('share:copy-letter', (_e, id: unknown) => (isLetterId(id) ? letters.copy(id) : 'failed'))
}
