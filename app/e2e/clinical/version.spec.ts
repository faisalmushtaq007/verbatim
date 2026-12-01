// US3 / FR-003: no update controls; the version and build id are shown for IT.
import { expect, test } from '@playwright/test'
import { launch } from './harness'

test('Settings shows the version and build id, and no update controls', async () => {
  const { app, page } = await launch()
  try {
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+,' : 'Control+,')
    await expect(page.getByTestId('updates-version')).toContainText(/^Version \S+/)
    await expect(page.getByTestId('build-id')).toContainText(/-clinical$/)
    await expect(page.getByTestId('updates-it')).toBeVisible()
    // T047: the models setup downloaded, by name
    await expect(page.getByTestId('installed-models')).toContainText(/Speech: .+ · .*Notes: /)
    for (const id of ['updates-toggle', 'updates-check', 'updates-restart', 'updates-state']) await expect(page.getByTestId(id)).toHaveCount(0)
  } finally { await app.close() }
})
