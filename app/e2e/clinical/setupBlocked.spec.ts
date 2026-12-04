// US2 scenario 3 / FR-006: with downloads blocked, setup says so plainly, keeps trying, and past consultations open.
import { expect, test } from '@playwright/test'
import { launch } from './harness'

test('a blocked download names the reason and offers to try again', async () => {
  // every catalog URL redirects off the allowlist (fake.ts reads VERBATIM_FAKE_OFF_LIST)
  const { app, page } = await launch({ VERBATIM_FAKE_REAL_FETCH: '1', VERBATIM_FAKE_OFF_LIST: 'all' }, { home: false })
  try {
    await expect(page.getByTestId('setup-error')).toContainText('Download blocked by network settings', { timeout: 60_000 })
    await expect(page.getByTestId('setup-retry')).toBeVisible()
  } finally { await app.close() }
})
