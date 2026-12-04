import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { LetterKind, LetterSourceView, LetterView } from '../../../shared/types'
import { Editor } from './Editor'
import { Modal, ModalClose } from './Modal'

/**
 * Clinical letters (specs/004-clinical-letters); English only, like the rest of the clinical screens. From a signed-off
 * note: an assembled letter at once, optional prose (checked in the main process), chips back to the note and the
 * transcript, a sign-off that locks it, and copy as the only way out.
 */
const KINDS: Array<[LetterKind, string]> = [['gp', 'Clinic letter to GP'], ['referrer', 'Reply to referrer'], ['discharge', 'Discharge letter']]
const kindName = (k: LetterKind) => KINDS.find(([x]) => x === k)?.[1] ?? k
const FLAG: Record<string, string> = {
  '?': 'No source in the note — check it',
  check: 'Reworded more than the note — check it against the note',
  restored: 'Restored from the note: the prose left this out',
}
const time = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

export function LettersAction({ onOpen }: { onOpen(): void }) {
  return <button type="button" data-testid="note-letters" className="workspace-button" onClick={onOpen}>Letters</button>
}

export function LettersPanel({ meetingId, signed, onClose, onJump }: { meetingId: string; signed: boolean; onClose(): void; onJump(ms: number, text: string): void }) {
  const [letters, setLetters] = useState<LetterView[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [kind, setKind] = useState<LetterKind>('gp')
  const [addressee, setAddressee] = useState('')
  const [error, setError] = useState('')
  const reload = useCallback(() => window.verbatim.letters.list(meetingId).then((list) => {
    setLetters(list)
    setOpen((cur) => (cur && list.some((l) => l.id === cur) ? cur : list.at(-1)?.id ?? null))
  }), [meetingId])
  useEffect(() => { void reload() }, [reload])
  useEffect(() => window.verbatim.letters.onChanged((id) => { if (id === meetingId) void reload() }), [meetingId, reload])
  const create = async () => {
    setError('')
    const r = await window.verbatim.letters.create(meetingId, kind, addressee)
    if ('error' in r) { setError(r.error === 'not-signed-off' ? 'Sign off the note first.' : 'This consultation has no note to write from.'); return }
    setAddressee('')
    await reload()
    setOpen(r.id)
  }
  const letter = letters.find((l) => l.id === open)
  return <section data-testid="letters-panel" className="letters-panel" aria-label="Letters">
    <div className="letters-head">
      <h2>Letters</h2>
      <button type="button" data-testid="letters-close" className="workspace-button" onClick={onClose}>Back to note</button>
    </div>
    <div className="letters-new">
      <select data-testid="letter-kind" aria-label="Letter type" value={kind} disabled={!signed} onChange={(e) => setKind(e.target.value as LetterKind)}>
        {KINDS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
      </select>
      <input data-testid="letter-addressee" aria-label="Addressee" placeholder={kind === 'referrer' ? 'Referrer (e.g. Dr A. Nguyen)' : 'GP (e.g. Dr A. Nguyen)'} value={addressee} maxLength={300} disabled={!signed} onChange={(e) => setAddressee(e.target.value)} />
      <button type="button" data-testid="letter-create" className="workspace-button primary" disabled={!signed} onClick={() => void create()}>Write letter</button>
    </div>
    {!signed && <p data-testid="letters-unavailable" className="settings-description">Letters are written only from a signed-off note. Sign off the note first.</p>}
    {error && <p role="alert" className="settings-description">{error}</p>}
    {letters.length > 0 && <div className="letters-list" role="tablist" aria-label="This consultation's letters">
      {letters.map((l) => <button key={l.id} type="button" role="tab" aria-selected={l.id === open} data-testid="letter-item" className="letters-item" onClick={() => setOpen(l.id)}>
        {kindName(l.kind)}{l.addressee ? ` — ${l.addressee}` : ''}{l.signedAt ? ' · signed off' : ''}
      </button>)}
    </div>}
    {letter && <LetterEditor key={letter.id} letter={letter} onJump={onJump} onChanged={() => void reload()} />}
  </section>
}

function LetterEditor({ letter, onJump, onChanged }: { letter: LetterView; onJump(ms: number, text: string): void; onChanged(): void }) {
  const [body, setBody] = useState(letter.body)
  const [busy, setBusy] = useState<'' | 'prose' | 'restore'>(letter.writing ? 'prose' : '')
  const [confirm, setConfirm] = useState<'' | 'prose' | 'restore' | 'sign' | 'delete'>('')
  const [status, setStatus] = useState('')
  const revision = useRef(letter.revision)
  const pending = useRef<string | null>(null)
  const timer = useRef(0)
  const chips = useRef<HTMLDivElement>(null)
  const signed = letter.signedAt != null
  // a new version from the main process (prose, restore, sign-off) replaces what is shown
  useEffect(() => { revision.current = letter.revision; if (pending.current == null) setBody(letter.body) }, [letter.revision, letter.body])
  useEffect(() => { if (letter.writing) setBusy('prose') }, [letter.writing])

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const md = pending.current
    if (md == null) return
    pending.current = null
    const r = await window.verbatim.letters.setBody(letter.id, md, revision.current)
    if (r.status === 'saved') revision.current = r.revision
    else { setStatus(r.status === 'signed' ? 'This letter is signed off and can no longer be edited.' : 'This letter changed elsewhere; showing the saved version.'); onChanged() }
  }, [letter.id, onChanged])
  useEffect(() => () => { void flush() }, [flush])
  const change = (md: string) => { setBody(md); pending.current = md; clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 400) }

  const prose = async (yes = false) => {
    await flush()
    setConfirm(''); setBusy('prose'); setStatus('')
    try {
      const r = await window.verbatim.letters.prose(letter.id, yes)
      if ('error' in r) {
        if (r.error === 'edited') setConfirm('prose')
        else setStatus(r.error === 'model' ? "The notes model couldn't write this letter; it is unchanged." : r.error === 'busy' ? 'Already writing.' : r.error === 'layout' ? "This letter's layout is no longer available." : 'This letter is signed off.')
      } else { setBody(r.body); revision.current = r.revision }
    } finally { setBusy(''); onChanged() }
  }
  const restore = async (yes = false) => {
    await flush()
    setConfirm('')
    const r = await window.verbatim.letters.restoreAssembled(letter.id, yes)
    if ('error' in r) { if (r.error === 'edited') setConfirm('restore'); return }
    setBody(r.body); revision.current = r.revision; onChanged()
  }
  const copy = async () => {
    await flush()
    const r = await window.verbatim.letters.copy(letter.id)
    setStatus(r !== 'copied' ? "Couldn't copy." : signed ? 'Copied.' : 'Copied with an “UNREVIEWED DRAFT” line at the top.')
  }
  const sign = async () => { await flush(); setConfirm(''); await window.verbatim.letters.signOff(letter.id); onChanged() }
  const remove = async () => { setConfirm(''); pending.current = null; await window.verbatim.letters.delete(letter.id); onChanged() }

  return <div className="letter" data-testid="letter" data-form={letter.form} data-signed={signed}>
    {!signed && <div className="unreviewed-banner" data-testid="letter-unreviewed" role="status"><b>Unreviewed letter</b> — check each statement against the note, then sign off.</div>}
    {!signed && letter.omitted > 0 && <div className="letter-omitted" data-testid="letter-omitted" role="status">
      {letter.omitted === 1 ? '1 statement' : `${letter.omitted} statements`} from the note {letter.omitted === 1 ? 'is' : 'are'} not in this prose letter.
      <button type="button" data-testid="letter-omitted-dismiss" className="workspace-button" onClick={() => void window.verbatim.letters.dismissOmitted(letter.id).then(onChanged)}>Dismiss</button>
    </div>}
    <div className="letter-actions">
      {!signed && <button type="button" data-testid="letter-prose" className="workspace-button" disabled={!!busy} onClick={() => void prose()}>{busy === 'prose' ? 'Writing as prose…' : 'Write as prose'}</button>}
      {!signed && letter.form === 'prose' && <button type="button" data-testid="letter-restore" className="workspace-button" disabled={!!busy} onClick={() => void restore()}>Restore assembled</button>}
      <button type="button" data-testid="letter-copy" className="workspace-button" disabled={!!busy} onClick={() => void copy()}>Copy</button>
      {!signed && <button type="button" data-testid="letter-sign-off" className="workspace-button primary" disabled={!!busy} onClick={() => setConfirm('sign')}>Sign off letter</button>}
      {!signed && <button type="button" data-testid="letter-delete" className="workspace-button" disabled={!!busy} onClick={() => setConfirm('delete')}>Delete</button>}
      {signed && <span data-testid="letter-signed" className="settings-description">Signed off {new Date(letter.signedAt!).toLocaleDateString()}</span>}
      {busy === 'prose' && <span role="status" className="settings-description">The notes model is writing; the letter is checked before it is shown.</span>}
    </div>
    {status && <p data-testid="letter-status" role="status" className="settings-description">{status}</p>}
    <div className="letter-body" ref={chips}>
      <Editor testId="letter-editor" label="Letter" className="enhanced" markdown={body} editable={!signed && !busy} onChange={change} onBlur={() => void flush()} markers />
      <LetterChips letterId={letter.id} surface={chips} onJump={onJump} />
    </div>
    {(confirm === 'prose' || confirm === 'restore') && <Modal testId="letter-overwrite-dialog" role="alertdialog" title="Replace your edits?" onCancel={() => setConfirm('')}
      description={confirm === 'prose' ? 'You have edited this letter. Writing it as prose replaces your edits.' : 'You have edited this letter. Restoring the assembled letter replaces your edits.'}>
      <div className="modal-actions">
        <button data-testid="letter-overwrite-confirm" type="button" className="modal-button primary" onClick={() => void (confirm === 'prose' ? prose(true) : restore(true))}>Replace</button>
        <ModalClose data-dialog-cancel type="button" className="workspace-button">Cancel</ModalClose>
      </div>
    </Modal>}
    {confirm === 'sign' && <Modal testId="letter-sign-off-dialog" role="alertdialog" title="Sign off this letter?" onCancel={() => setConfirm('')}
      description="This letter is reviewed and final: it can no longer be edited here.">
      <div className="modal-actions">
        <button data-testid="letter-sign-off-confirm" type="button" className="modal-button primary" onClick={() => void sign()}>Sign off</button>
        <ModalClose data-dialog-cancel type="button" className="workspace-button">Cancel</ModalClose>
      </div>
    </Modal>}
    {confirm === 'delete' && <Modal testId="letter-delete-dialog" role="alertdialog" title="Delete this letter?" onCancel={() => setConfirm('')} description="The letter is deleted from this computer.">
      <div className="modal-actions">
        <button data-testid="letter-delete-confirm" type="button" className="modal-button primary" onClick={() => void remove()}>Delete</button>
        <ModalClose data-dialog-cancel type="button" className="workspace-button">Cancel</ModalClose>
      </div>
    </Modal>}
  </div>
}

/** hovering a letter chip shows the note statement it is and the transcript lines behind it; clicking opens the transcript */
function LetterChips({ letterId, surface, onJump }: { letterId: string; surface: RefObject<HTMLElement | null>; onJump(ms: number, text: string): void }) {
  const [sources, setSources] = useState<Map<string, LetterSourceView>>(new Map())
  const [card, setCard] = useState<{ refs: string; x: number; y: number } | null>(null)
  const jump = useRef(onJump); jump.current = onJump
  // the snapshot never changes (the note is signed off)
  useEffect(() => { let live = true; void window.verbatim.letters.sources(letterId).then((list) => { if (live) setSources(new Map(list.map((s) => [s.marker, s]))) }); return () => { live = false } }, [letterId])
  const byRef = useRef(sources); byRef.current = sources
  useEffect(() => {
    const el = surface.current
    if (!el) return
    const chipOf = (e: Event) => (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-testid="source-chip"]')
    const over = (e: MouseEvent) => { const chip = chipOf(e); if (!chip) return; const r = chip.getBoundingClientRect(); setCard({ refs: chip.dataset.source ?? '', x: r.left, y: r.bottom + 6 }) }
    const out = (e: MouseEvent) => { if (chipOf(e)) setCard(null) }
    const click = (e: MouseEvent) => {
      const chip = chipOf(e)
      if (!chip) return
      e.preventDefault()
      const line = (chip.dataset.source ?? '').split(',').flatMap((r) => byRef.current.get(r)?.lines ?? []).find((l) => l.startMs != null)
      if (line) { setCard(null); jump.current(line.startMs!, line.text) }
    }
    el.addEventListener('mouseover', over); el.addEventListener('mouseout', out); el.addEventListener('click', click)
    return () => { el.removeEventListener('mouseover', over); el.removeEventListener('mouseout', out); el.removeEventListener('click', click) }
  }, [surface])
  if (!card) return null
  return <div className="source-card" data-testid="letter-source-card" role="tooltip" style={{ left: card.x, top: card.y }}>
    {card.refs.split(',').map((r) => {
      if (FLAG[r]) return <p key={r} className="source-card-flag">{FLAG[r]}</p>
      const s = sources.get(r)
      if (!s) return <p key={r} className="source-card-missing">{r}: not in the note</p>
      return <div key={r}>
        <p><b>{r}</b> {s.section}<br />{s.text}</p>
        {s.lines.length
          ? s.lines.map((l) => <p key={l.marker} className="letter-source-line">{l.startMs != null ? time(l.startMs) : 'Your notes'} · {l.text}</p>)
          : <p className="letter-source-line">Written by the clinician in the note</p>}
      </div>
    })}
  </div>
}
