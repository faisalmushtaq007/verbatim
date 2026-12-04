// US3 (specs/002-patient-data-protection): sensitive actions are audited without content; export works; tampering shows.
import { _electron as electron, expect, test } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

const main = join(import.meta.dirname, '../../../out/main/index.js')
const openAuditSettings = async (page: import('@playwright/test').Page) => {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+,' : 'Control+,')
  await page.getByTestId('settings-nav-storage').click()
  await expect(page.getByTestId('audit-log')).toBeVisible()
}

test('audited actions, content-free export, and a warning once the log is altered', async () => {
  test.setTimeout(120_000)
  const { app, page, userData } = await launch()
  try {
    await fake(app, 'signals', { micApps: [], events: [] })
    await fake(app, 'signals', { micApps: [zoom], events: [] })
    await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
    await recordConsent(page)
    await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 30_000 }).catch(() => {})
    await page.getByTestId('consent-withdraw').click()
    await page.getByTestId('consent-withdraw-confirm').click()
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 20_000 })
    await openAuditSettings(page)
    await expect(page.getByTestId('audit-status')).toHaveAttribute('data-ok', 'true')
    await page.getByTestId('audit-export').click()
    await expect(page.getByTestId('audit-said')).toHaveText('Exported.')
    const exported = readFileSync(join(userData, 'audit-export.jsonl'), 'utf8')
    for (const action of ['policy.loaded', 'consent.recorded', 'recording.started', 'consent.withdrawn']) expect(exported).toContain(`"${action}"`)
    for (const word of ['zoom', 'Tuesday', 'site goes live', 'call']) expect(exported).not.toContain(word)
    expect(JSON.parse(exported.trim().split('\n').at(-1)!)).toMatchObject({ summary: true, integrity: 'ok' })
  } finally { await app.close() }

  // someone edits the log while the app is closed
  const file = join(userData, 'audit', 'audit.log')
  const lines = readFileSync(file, 'utf8').trim().split('\n')
  lines[1] = lines[1].replace(/"action":"[^"]+"/, '"action":"note.copied"')
  writeFileSync(file, lines.join('\n') + '\n')
  const again = await electron.launch({ args: [main], env: { ...process.env, VERBATIM_FAKE: '1', VERBATIM_USER_DATA: userData } })
  try {
    const page = await again.firstWindow()
    await expect(page.getByTestId('home')).toBeVisible()
    await openAuditSettings(page)
    await expect(page.getByTestId('audit-status')).toHaveAttribute('data-ok', 'false')
    await expect(page.getByTestId('audit-status')).toContainText('altered')
  } finally { await again.close() }
})
