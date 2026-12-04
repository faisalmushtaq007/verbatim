// US1 scenario 2 / FR-002, FR-009: no calendar, Granola import, AI apps, iPhone, updates or web links anywhere.
import { expect, test } from '@playwright/test'
import { egress, launch } from './harness'

const ABSENT = [
  'calendar-settings', 'calendar-link-form', 'ai-apps', 'ai-apps-toggle', 'phone-settings', 'granola-prompt', 'granola-onboarding',
  'updates-toggle', 'updates-check', 'updates-restart', 'settings-nav-connections',
]

test('Settings and menus offer nothing that reaches outside the computer', async () => {
  const { app, page } = await launch()
  try {
    await expect(page.locator('.granola-prompt')).toHaveCount(0)
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+,' : 'Control+,')
    for (const section of ['general', 'notifications', 'recording', 'storage']) {
      const nav = page.getByTestId(`settings-nav-${section}`)
      if (await nav.count()) await nav.click()
      for (const id of ABSENT) await expect(page.getByTestId(id)).toHaveCount(0)
      await expect(page.locator('a[href^="http"]')).toHaveCount(0)
      await expect(page.locator('#recording-credit')).toHaveCount(0)
      await expect(page.locator('.granola-source')).toHaveCount(0)
      await expect(page.getByText('About Verbatim', { exact: true })).toHaveCount(0)
    }
    await page.getByTestId('settings-nav-general').click()
    await expect(page.getByTestId('build-id')).toContainText('clinical')
    const e = await egress(app)
    expect(e.blocked).toBe(0)
  } finally { await app.close() }
})
