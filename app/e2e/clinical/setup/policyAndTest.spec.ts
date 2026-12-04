// US3 (specs/006-installer-first-run FR-014, FR-015, SC-007): the policy step shows where each rule comes from; the
// test recording waits for "only I am in the room", shows what it heard, and leaves nothing behind or on the network.
import { expect, test } from '@playwright/test'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { egress } from '../harness'
import { confirmPolicy, fresh, setName, throughModels } from './steps'

const policyFile = () => {
  const file = join(mkdtempSync(join(tmpdir(), 'verbatim-policy-')), 'policy.json')
  writeFileSync(file, JSON.stringify({ audioDays: 14, transcriptDays: 400 }))
  return file
}

test('the policy shows Department and Default; the test recording is confirmed, heard and leaves nothing', async () => {
  test.setTimeout(120_000)
  const { app, page, userData } = await fresh({ VERBATIM_POLICY_FILE: policyFile(), VERBATIM_FAKE_TEST_SAYS: 'Testing Verbatim on this computer.' })
  try {
    await throughModels(page)
    await setName(page)
    const table = page.getByTestId('policy-table')
    await expect(table.locator('tr[data-key="audioDays"]')).toHaveAttribute('data-source', 'department')
    await expect(table.locator('tr[data-key="transcriptDays"]')).toHaveAttribute('data-source', 'department')
    await expect(table.locator('tr[data-key="auditYears"]')).toHaveAttribute('data-source', 'default')
    await confirmPolicy(page)

    const before = await egress(app)
    await expect(page.getByTestId('test-start')).toBeDisabled()
    await page.getByTestId('confirm-alone').check()
    await page.getByTestId('test-start').click()
    await page.getByTestId('test-stop').click()
    await expect(page.getByTestId('test-transcript')).toHaveText('Testing Verbatim on this computer.', { timeout: 30_000 })
    const after = await egress(app)
    expect(after.blocked).toBe(before.blocked)
    expect(existsSync(join(userData, 'setup-test'))).toBe(false)
    expect(existsSync(join(userData, 'meetings')) ? readdirSync(join(userData, 'meetings')) : []).toEqual([])

    await page.getByTestId('setup-finish').click()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 30_000 })
  } finally { await app.close() }
})

test('the test recording can be skipped, and setup remembers that', async () => {
  const { app, page, userData } = await fresh()
  try {
    await throughModels(page)
    await setName(page)
    await confirmPolicy(page)
    await page.getByTestId('test-skip').click()
    await page.getByTestId('setup-finish').click()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 30_000 })
    const setup = JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8')).setup
    expect(setup.testSkipped).toBe(true)
    expect(setup.completedAt).toEqual(expect.any(Number))
  } finally { await app.close() }
})
