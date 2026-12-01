// US1 / FR-001, FR-012, SC-001: a whole consultation makes no connection at all, not even to the model hosts.
import { expect, test } from '@playwright/test'
import { consultation, copySummary, egress, isLocalUrl, launch, watchRequests } from './harness'

test('record → transcribe → draft → copy leaves the computer untouched', async () => {
  const { app, page } = await launch()
  try {
    const requests = watchRequests(page)
    await consultation(app, page)
    await copySummary(page)
    // search and an earlier consultation, offline too (SC-003)
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
    await page.keyboard.type('Tuesday')
    await page.keyboard.press('Escape')
    const e = await egress(app)
    expect(e.blocked, `refused: ${e.lastHosts.join(', ')}`).toBe(0)
    expect(e.allowedHosts).toEqual([])
    expect(requests.filter((u) => !isLocalUrl(u))).toEqual([])
  } finally { await app.close() }
})
