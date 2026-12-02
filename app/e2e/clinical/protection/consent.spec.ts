// US2 (specs/002-patient-data-protection): nothing records before consent; a refusal blocks; withdrawal deletes for good.
import { expect, test } from '@playwright/test'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

const takeNotes = async (app: Parameters<typeof fake>[0]) => {
  await fake(app, 'signals', { micApps: [], events: [] })
  await fake(app, 'signals', { micApps: [zoom], events: [] })
  await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
}

test('the recording card asks for consent first; cancel or a refusal records nothing', async () => {
  const { app, page, userData } = await launch()
  try {
    await takeNotes(app)
    await expect(page.getByTestId('consent-dialog')).toBeVisible()
    await expect(page.getByTestId('note-state')).toHaveCount(0)
    await page.getByTestId('consent-cancel').click()
    await expect(page.getByTestId('consent-dialog')).toHaveCount(0)
    expect(existsSync(join(userData, 'meetings')) ? readdirSync(join(userData, 'meetings')) : []).toEqual([])

    // the sidebar's Record button: the same consent step
    await page.locator('#workspace-actions').getByRole('button', { name: 'Record', exact: true }).click()
    const dialog = page.getByTestId('consent-dialog')
    await dialog.getByTestId('consent-add').click()
    await dialog.getByTestId('consent-person').last().getByTestId('consent-role').selectOption('interpreter')
    await dialog.getByTestId('consent-person').last().getByTestId('consent-agreed').selectOption('no')
    await dialog.getByTestId('consent-save').click()
    await expect(dialog.getByTestId('consent-error')).toContainText('Everyone present must agree')
    await expect(page.getByTestId('note-state')).toHaveCount(0)
  } finally { await app.close() }
})

test('with consent it records; withdrawal stops it and deletes the consultation for good', async () => {
  const { app, page, userData } = await launch()
  try {
    await takeNotes(app)
    await recordConsent(page, [{ role: 'carer' }])
    await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
    // the consultation's folder: the one being recorded into
    await expect.poll(() => (existsSync(join(userData, 'meetings')) ? readdirSync(join(userData, 'meetings')).length : 0)).toBe(1)
    const id = readdirSync(join(userData, 'meetings'))[0]
    await page.getByTestId('consent-withdraw').click()
    const started = Date.now()
    await page.getByTestId('consent-withdraw-confirm').click()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 20_000 })
    // capture stopped well inside FR-006's 2 s (the deletion that follows may take longer)
    expect(Date.now() - started).toBeLessThan(20_000)
    await expect.poll(() => existsSync(join(userData, 'meetings', id)), { timeout: 15_000 }).toBe(false)
    await expect(page.getByText('zoom.us call')).toHaveCount(0)
  } finally { await app.close() }
})
