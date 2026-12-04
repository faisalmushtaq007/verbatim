// US3 (specs/003-psychiatric-notes FR-006–FR-008): every statement shows where it came from; unsourced ones are
// flagged; hovering a chip shows the cited line; clicking opens the transcript there; editing a bullet clears its chips.
import { _electron as electron, expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

const main = join(import.meta.dirname, '../../../out/main/index.js')
type Api = { verbatim: { notes: { get(id: string): Promise<{ enhanced: string | null } | undefined> } } }

test('source chips: cited lines on hover, flags, the transcript on click, cleared by an edit', async () => {
  test.setTimeout(180_000)
  const { app, page, userData } = await launch()
  await fake(app, 'signals', { micApps: [], events: [] })
  await fake(app, 'signals', { micApps: [zoom], events: [] })
  await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
  await recordConsent(page)
  await page.getByRole('tab', { name: 'Transcript', exact: true }).click()
  await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 30_000 })
  // dispatched: the stop button's pulse never settles in a window that is not shown, so it is never "stable"
  await page.getByTestId('note-stop').dispatchEvent('click')
  const id = readdirSync(join(userData, 'meetings'))[0]
  await expect.poll(async () => (await page.evaluate((id) => (window as unknown as Api).verbatim.notes.get(id), id))?.enhanced ?? '', { timeout: 60_000 }).toContain('## Presenting complaint')
  await app.close()

  // opened again, the note shows its Summary first
  const again = await electron.launch({ args: [main], env: { ...process.env, VERBATIM_FAKE: '1', VERBATIM_USER_DATA: userData } })
  try {
    const p = await again.firstWindow()
    await expect(p.getByTestId('home')).toBeVisible()
    await fake(again, 'go', `/note/${id}`)
    const summary = p.getByTestId('note-enhanced-editor')
    await expect(summary).toBeVisible({ timeout: 30_000 })
    const chips = summary.getByTestId('source-chip')
    await expect(chips.first()).toBeVisible()
    // markers never show as raw text, nor the template version
    await expect(summary).not.toContainText('⟦')
    await expect(summary).not.toContainText('template:')
    const flag = summary.locator('.source-chip.source-flag')
    await expect(flag).toHaveText('?')

    const cited = chips.filter({ hasText: /^L\d+$/ }).first()
    await cited.dispatchEvent('mouseover')
    await expect(p.getByTestId('source-card')).toContainText('The site goes live')
    await cited.dispatchEvent('mouseout')

    // editing the flagged bullet makes it the clinician's: its flag goes
    const bullet = summary.locator('li:has(.source-flag)')
    await bullet.locator('p').evaluate((el) => {
      const r = document.createRange(); r.setStart(el.firstChild!, 3); r.collapse(true)
      const s = getSelection()!; s.removeAllRanges(); s.addRange(r)
    })
    await p.keyboard.type('x')
    await expect(summary.locator('.source-flag')).toHaveCount(0)
    await expect.poll(async () => (await p.evaluate((id) => (window as unknown as Api).verbatim.notes.get(id), id))?.enhanced ?? '', { timeout: 10_000 }).not.toContain('⟦?⟧')

    // a chip opens the transcript at the line it cites
    await cited.dispatchEvent('click')
    await expect(p.getByRole('tab', { name: 'Transcript', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(p.locator('[data-focused]').filter({ hasText: 'The site goes live' })).toBeVisible()
  } finally { await again.close() }
})
