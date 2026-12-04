// US4 (specs/006-installer-first-run FR-018, FR-019): "Check setup again" in Settings. A microphone turned off since
// setup fails only that step, takes the app back to setup with a copy for IT (no name in it), and keeps the name.
import { expect, test } from '@playwright/test'
import { fake } from '../harness'
import { confirmPolicy, fresh, setName, status, throughModels } from './steps'

test('a microphone turned off since setup fails only that step; the IT copy has no name; the name stays', async () => {
  test.setTimeout(120_000)
  const { app, page } = await fresh()
  try {
    await throughModels(page)
    await setName(page)
    await confirmPolicy(page)
    await page.getByTestId('test-skip').click()
    await page.getByTestId('setup-finish').click()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 30_000 })

    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+,' : 'Control+,')
    await page.getByTestId('settings-nav-storage').click()
    await expect(page.getByTestId('setup-check-display-name')).toHaveText('Dr Jane Citizen')
    await page.getByTestId('setup-recheck').click()
    await expect(page.getByTestId('setup-check-results').locator('li[data-step="models"]')).toHaveAttribute('data-status', 'passed')

    await fake(app, 'permission', ['mic', 'denied'])
    await page.getByTestId('setup-recheck').click()
    // recording waits: the app is back at setup, on the step that failed
    await expect(page.getByTestId('clinical-setup')).toHaveAttribute('data-step', 'permissions', { timeout: 15_000 })
    for (const s of ['keystore', 'models', 'name', 'policy']) await expect(status(page, s)).toHaveAttribute('data-status', 'passed')
    await expect(status(page, 'permissions')).toHaveAttribute('data-status', 'failed')
    const summary = await page.evaluate(() => (window as unknown as { verbatim: { firstRun: { itSummary(s: string): Promise<string | null> } } }).verbatim.firstRun.itSummary('permissions'))
    expect(summary).toContain('MIC_DENIED')
    expect(summary).not.toContain('Jane')

    await fake(app, 'permission', ['mic', 'granted'])
    await page.getByTestId('check-permissions').click()
    // back where the clinician was, setup complete again
    await expect(page.getByTestId('clinical-setup')).toHaveCount(0, { timeout: 15_000 })
    await expect(page.getByTestId('setup-check-display-name')).toHaveText('Dr Jane Citizen')
  } finally { await app.close() }
})
