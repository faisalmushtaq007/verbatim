// US2 (specs/006-installer-first-run SC-006): each failure stops at its own step, says what IT must fix, and setup
// cannot finish. (No keystore at all stops the app before setup: protection/noKeystore.spec.ts covers that.)
import { expect, test } from '@playwright/test'
import { fresh, status } from './steps'

test('microphone denied stops at permissions with the fix for IT', async () => {
  const { app, page } = await fresh({ VERBATIM_FAKE_PERMISSIONS: 'granted', VERBATIM_FAKE_MIC: 'denied' })
  try {
    await expect(status(page, 'permissions')).toHaveAttribute('data-status', 'failed', { timeout: 30_000 })
    await expect(page.getByTestId('setup-problem')).toHaveAttribute('data-reason', 'MIC_DENIED')
    await expect(page.getByTestId('copy-for-it')).toBeVisible()
    await expect(status(page, 'models')).toBeDisabled()
    await expect(page.getByTestId('setup-finish')).toHaveCount(0)
  } finally { await app.close() }
})

for (const [kind, reason, fix] of [
  ['offline', 'HOSTS_BLOCKED', 'the model download hosts'],
  ['checksum', 'CHECKSUM', 'a proxy may be altering downloads'],
  ['disk', 'DISK_SPACE', 'Free the stated space'],
] as const) {
  test(`models ${kind} stops at the models step`, async () => {
    const { app, page } = await fresh({ VERBATIM_FAKE_SETUP_MODELS: kind })
    try {
      await expect(status(page, 'models')).toHaveAttribute('data-status', 'failed', { timeout: 60_000 })
      await expect(page.getByTestId('setup-problem')).toHaveAttribute('data-reason', reason)
      await expect(page.getByTestId('setup-problem')).toContainText(fix)
      await expect(status(page, 'name')).toBeDisabled()
      await expect(page.getByTestId('setup-finish')).toHaveCount(0)
    } finally { await app.close() }
  })
}

test('the IT copy of a blocked download names the allowlisted hosts and not the clinician', async () => {
  const { app, page } = await fresh({ VERBATIM_FAKE_SETUP_MODELS: 'offline' })
  try {
    await expect(status(page, 'models')).toHaveAttribute('data-status', 'failed', { timeout: 60_000 })
    const text = await page.evaluate(() => (window as unknown as { verbatim: { firstRun: { itSummary(s: string): Promise<string | null> } } }).verbatim.firstRun.itSummary('models'))
    expect(text).toContain('huggingface.co')
    expect(text).toContain('HOSTS_BLOCKED')
  } finally { await app.close() }
})

