import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { NoteMenu, summaryAction } from '../src/renderer/src/components/NoteMenu'
import { LOCALES, setLanguage } from '../src/shared/i18n'

vi.mock('../src/renderer/src/motion', () => ({ usePopoverPresence: () => ({ value: 'keyboard', props: {} }) }))
afterEach(() => setLanguage('en'))
const available = { hasSummary: true, hasContent: false, recording: false, busy: false, downloading: false, trashed: false }

it.each([
  { trashed: false, label: 'Move to Trash' },
  { trashed: true, label: 'Delete forever' },
])('shows "$label" in the note menu when trashed is $trashed', ({ trashed, label }) => {
  const html = renderToStaticMarkup(createElement(NoteMenu, {
    trashed, recording: false, generation: undefined, hasSummary: false, edited: false, rewriteOpen: false,
    setRewriteOpen() {}, onWriteAgain() {}, onRename() {}, onDelete() {},
  }))
  expect(html).toContain(label)
})

it('shows the correct action for existing summaries and source content, hiding empty notes and Trash', () => {
  expect(summaryAction(available)).toEqual({ label: 'Regenerate summary', reason: undefined })
  expect(summaryAction({ ...available, hasSummary: false, hasContent: true })?.label).toBe('Generate summary')
  for (const recording of [true, false]) for (const busy of [true, false]) for (const downloading of [true, false]) {
    expect(summaryAction({ ...available, hasSummary: false, recording, busy, downloading })).toBeUndefined()
    expect(summaryAction({ ...available, hasContent: true, recording, busy, downloading, trashed: true })).toBeUndefined()
  }
})

it('explains disabled actions, prioritizing recording and model download over queued writing', () => {
  expect(summaryAction({ ...available, recording: true, busy: true, downloading: true })?.reason).toBe('Available after recording')
  expect(summaryAction({ ...available, busy: true, downloading: true })?.reason).toBe('Waiting for Verbatim AI to download')
  expect(summaryAction({ ...available, busy: true })?.reason).toBe('Writing the summary')
})

