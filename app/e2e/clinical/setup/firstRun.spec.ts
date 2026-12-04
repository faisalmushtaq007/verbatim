// US2 (specs/006-installer-first-run): a new clinician walks the setup in order, finishes, and their name signs notes;
// quitting part way resumes at the same step.
import { expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fake, recordConsent, windowOf, zoom } from '../harness'
import { confirmPolicy, fresh, setName, status, throughModels } from './steps'

type Api = { verbatim: { signOff: { sign(id: string): Promise<{ by: string } | null> } } }

test('the steps run in order, setup finishes on Home, and sign-off uses the clinician name', async () => {
  test.setTimeout(180_000)
  const { app, page, userData } = await fresh()
  try {
    await expect(page.getByTestId('pilot-label')).toHaveText('Pilot – not for clinical use')
    await expect(page.getByTestId('home')).toHaveCount(0)
    await throughModels(page)
    await setName(page)
    await confirmPolicy(page)
    await expect(page.getByTestId('setup-finish')).toHaveCount(0)
    await page.getByTestId('test-skip').click()
    await page.getByTestId('setup-finish').click()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 30_000 })

    await fake(app, 'signals', { micApps: [], events: [] })
    await fake(app, 'signals', { micApps: [zoom], events: [] })
    await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
    await recordConsent(page)
    await page.getByRole('tab', { name: 'Transcript', exact: true }).click()
    await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('note-stop').dispatchEvent('click')
    const id = readdirSync(join(userData, 'meetings'))[0]
    await expect.poll(() => page.evaluate((id) => (window as unknown as Api).verbatim.signOff.sign(id).then((s) => s?.by ?? ''), id), { timeout: 30_000 }).toBe('Dr Jane Citizen')
  } finally { await app.close() }
})

test('quitting at the name step resumes there, with the earlier steps ticked', async () => {
  test.setTimeout(120_000)
  const first = await fresh()
  const userData = first.userData
  try { await throughModels(first.page) } finally { await first.app.close() }

  const again = await fresh({}, userData)
  try {
    await expect(again.page.getByTestId('clinical-setup')).toHaveAttribute('data-step', 'name', { timeout: 30_000 })
    for (const s of ['keystore', 'permissions', 'models']) await expect(status(again.page, s)).toHaveAttribute('data-status', 'passed')
    await expect(again.page.getByTestId('home')).toHaveCount(0)
  } finally { await again.app.close() }
})

test('setup can be finished with the keyboard alone', async () => {
  test.setTimeout(120_000)
  const { app, page } = await fresh()
  try {
    await throughModels(page)
    // the name field takes focus; Enter saves
    await expect(page.getByTestId('setup-name')).toBeFocused()
    await page.keyboard.type('Dr Jane Citizen')
    await page.keyboard.press('Enter')
    await expect(status(page, 'name')).toHaveAttribute('data-status', 'passed')
    await expect(page.getByTestId('clinical-setup')).toHaveAttribute('data-step', 'policy')
    await page.getByTestId('check-policy').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('clinical-setup')).toHaveAttribute('data-step', 'test')
    await page.getByTestId('confirm-alone').focus()
    await page.keyboard.press('Space')
    await expect(page.getByTestId('confirm-alone')).toBeChecked()
    await page.keyboard.press('Tab')
    await expect(page.getByTestId('test-start')).toBeFocused()
    await page.getByTestId('test-skip').focus()
    await page.keyboard.press('Enter')
    await page.getByTestId('setup-finish').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 30_000 })
  } finally { await app.close() }
})
