import { useEffect, useRef, useState, type RefObject } from 'react'
import type { DraftSourceView } from '../../../shared/types'

const ROLE: Record<string, string> = { clinician: 'Clinician', patient: 'Patient', unassigned: 'Unassigned' }
const roleName = (r: string | null) => !r ? '' : r.startsWith('other:') ? r.slice(6).replace(/^./, (c) => c.toUpperCase()) : ROLE[r] ?? 'Other'
const time = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const FLAG: Record<string, string> = { '?': 'No source found — check against the transcript', check: 'Reworded or an unknown medication name — check' }

/**
 * Clinical drafts (feature 003 US3); English only, like the rest of the clinical screens: hovering a source chip shows the lines it cites, clicking it opens the transcript
 * at the first cited line (which highlights it, and plays from there when the recording is kept).
 */
export function SourceChips({ meetingId, surface, markdown, onJump }: { meetingId: string; surface: RefObject<HTMLElement | null>; markdown: string; onJump: (ms: number, text: string) => void }) {
  const [sources, setSources] = useState<Map<string, DraftSourceView>>(new Map())
  const [card, setCard] = useState<{ refs: string; x: number; y: number } | null>(null)
  const jump = useRef(onJump); jump.current = onJump
  // markers change only when the draft is written again; reading them again on every draft change is cheap
  useEffect(() => {
    let live = true
    const timer = setTimeout(() => { void window.verbatim.draft.sources(meetingId).then((list) => { if (live) setSources(new Map(list.map((s) => [s.marker, s]))) }) }, 150)
    return () => { live = false; clearTimeout(timer) }
  }, [meetingId, markdown])
  const byRef = useRef(sources); byRef.current = sources
  useEffect(() => {
    const el = surface.current
    if (!el) return
    const chipOf = (e: Event) => (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-testid="source-chip"]')
    const over = (e: MouseEvent) => {
      const chip = chipOf(e)
      if (!chip) return
      const r = chip.getBoundingClientRect()
      setCard({ refs: chip.dataset.source ?? '', x: r.left, y: r.bottom + 6 })
    }
    const out = (e: MouseEvent) => { if (chipOf(e)) setCard(null) }
    const click = (e: MouseEvent) => {
      const chip = chipOf(e)
      if (!chip) return
      e.preventDefault()
      const first = (chip.dataset.source ?? '').split(',').map((r) => byRef.current.get(r)).find((s) => s?.startMs != null)
      if (first) { setCard(null); jump.current(first.startMs!, first.text) }
    }
    el.addEventListener('mouseover', over); el.addEventListener('mouseout', out); el.addEventListener('click', click)
    return () => { el.removeEventListener('mouseover', over); el.removeEventListener('mouseout', out); el.removeEventListener('click', click) }
  }, [surface])
  if (!card) return null
  const refs = card.refs.split(',')
  return <div className="source-card" data-testid="source-card" role="tooltip" style={{ left: card.x, top: card.y }}>
    {refs.map((r) => {
      if (FLAG[r]) return <p key={r} className="source-card-flag">{FLAG[r]}</p>
      const s = sources.get(r)
      if (!s) return <p key={r} className="source-card-missing">{r}: no longer in the transcript</p>
      return <p key={r}><b>{r}</b> {s.startMs != null ? `${roleName(s.role)} · ${time(s.startMs)}` : 'Your notes'}<br />{s.text}</p>
    })}
  </div>
}

/** clinical drafts (feature 003 US5): until sign-off the summary says it is a draft, and a copy is a reminder */
export function UnreviewedBanner({ meetingId }: { meetingId: string }) {
  const [copied, setCopied] = useState(0)
  useEffect(() => window.verbatim.share.onUnreviewedCopied((id) => { if (id === meetingId) setCopied((n) => n + 1) }), [meetingId])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(0), 6000)
    return () => clearTimeout(timer)
  }, [copied])
  return <div className="unreviewed-banner" data-testid="unreviewed-banner" role="status">
    <b>Unreviewed draft</b> — check each statement against its sources, then sign off.
    {copied > 0 && <span data-testid="unreviewed-copied"> Copied with an “UNREVIEWED DRAFT” line at the top.</span>}
  </div>
}
