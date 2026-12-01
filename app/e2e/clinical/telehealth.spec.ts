// US4 / FR-011: a telehealth call is recorded on both sides, the remote speaker named from the call app, offline.
import { expect, test } from '@playwright/test'
import { consultation, egress, launch } from './harness'

test('both sides of a call are transcribed and nothing leaves the computer', async () => {
  const { app, page } = await launch()
  try {
    await consultation(app, page)
    await page.getByRole('tab', { name: 'Transcript', exact: true }).click()
    const lines = page.getByTestId('transcript-line')
    // the fake call has the clinician (me) and the other side (them): both are there, as separate speakers
    await expect(page.locator('[data-testid="transcript-line"][data-track="me"]').first()).toBeVisible()
    await expect(page.locator('[data-testid="transcript-line"][data-track="them"]').first()).toBeVisible()
    expect(await lines.count()).toBeGreaterThan(1)
    const e = await egress(app)
    expect(e.blocked).toBe(0)
    expect(e.allowedHosts).toEqual([])
  } finally { await app.close() }
})
