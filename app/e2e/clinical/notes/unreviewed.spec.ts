// US5 (specs/003-psychiatric-notes FR-013, FR-014): until sign-off the draft says it is unreviewed, and a copy of it
// starts with a warning line; after sign-off it copies clean. Markers never leave the app.
import { _electron as electron, expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

const main = join(import.meta.dirname, '../../../out/main/index.js')
type Api = { verbatim: {
  notes: { get(id: string): Promise<{ enhanced: string | null } | undefined> }
  share: { copy(id: string, what: 'notes', side: 'enhanced'): Promise<string> }
} }

test('an unsigned draft shows a banner and copies with a warning; signed off, it copies clean', async () => {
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

  const again = await electron.launch({ args: [main], env: { ...process.env, VERBATIM_FAKE: '1', VERBATIM_USER_DATA: userData } })
  try {
    const p = await again.firstWindow()
    await expect(p.getByTestId('home')).toBeVisible()
    await fake(again, 'go', `/note/${id}`)
    await expect(p.getByTestId('unreviewed-banner')).toBeVisible({ timeout: 30_000 })

    const copy = async () => {
      expect(await p.evaluate((id) => (window as unknown as Api).verbatim.share.copy(id, 'notes', 'enhanced'), id)).toBe('copied')
      return again.evaluate(({ clipboard }) => clipboard.readText())
    }
    const before = await copy()
    expect(before.split('\n')[0]).toBe('UNREVIEWED DRAFT — not checked by the clinician')
    expect(before).toContain('Presenting complaint')
    expect(before).not.toMatch(/⟦|template:/)
    await expect(p.getByTestId('unreviewed-copied')).toBeVisible()

    await p.getByTestId('sign-off').click()
    await p.getByTestId('sign-off-confirm').click()
    await expect(p.getByTestId('signed-off')).toBeVisible()
    await expect(p.getByTestId('unreviewed-banner')).toHaveCount(0)
    const after = await copy()
    expect(after).not.toContain('UNREVIEWED DRAFT')
    expect(after.split('\n')[0]).toMatch(/Presenting complaint/)
    expect(after).not.toContain('⟦')
  } finally { await again.close() }
})
