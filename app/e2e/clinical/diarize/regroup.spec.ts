// Feature 007 FR-009a: "Group voices" on a consultation whose grouping did not run (here: it failed the first time,
// as for one recorded before this feature) and grouping again keeps what the clinician confirmed.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fake, launch } from '../harness'

type Api = { verbatim: { voices: { status(id: string): Promise<{ state?: string; canGroup: boolean } | null> } } }
const diarize = (app: ElectronApplication, fn: string, arg?: unknown) =>
  app.evaluate((_e, [fn, arg]) => (globalThis as unknown as { __fake__: { diarize: Record<string, (a?: unknown) => unknown> } }).__fake__.diarize[fn as string](arg), [fn, arg] as const)

async function importAndOpen(app: ElectronApplication, page: Page, userData: string) {
  const file = join(mkdtempSync(join(tmpdir(), 'verbatim-import-')), 'Consultation.wav')
  copyFileSync(join(import.meta.dirname, '../../../test/fixtures/diarize/two-voices.wav'), file)
  await app.evaluate(({ dialog }, path) => { Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [path] }) }) }, file)
  await page.getByTestId('recording-choices').click()
  await page.getByTestId('recording-upload').click()
  // dispatched: the window is not shown in tests, so animated controls are never "stable"
  await page.getByRole('button', { name: 'Transcribe' }).dispatchEvent('click')
  const list = () => { try { return readdirSync(join(userData, 'meetings')).filter((f) => !f.startsWith('.')) } catch { return [] } }
  await expect.poll(() => list().length, { timeout: 30_000 }).toBeGreaterThan(0)
  const id = list()[0]
  await fake(app, 'go', `/note/${id}`)
  await page.getByRole('tab', { name: 'Transcript', exact: true }).dispatchEvent('click')
  return id
}

test('Group voices groups a consultation that was not grouped; grouping again keeps the confirmed labels', async () => {
  test.setTimeout(240_000)
  const { app, page, userData } = await launch()
  try {
    await diarize(app, 'fail', 'helper-failed')
    const id = await importAndOpen(app, page, userData)
    await expect(page.locator('[data-testid="voices-unavailable"][data-reason="helper-failed"]')).toBeVisible({ timeout: 90_000 })
    await diarize(app, 'fail', null)
    const status = () => page.evaluate((id) => (window as unknown as Api).verbatim.voices.status(id), id)
    await expect.poll(async () => (await status())?.canGroup, { timeout: 60_000 }).toBe(true)
    await page.getByTestId('voices-group').dispatchEvent('click')
    await expect(page.locator('[data-testid="voice-role"][data-voice="1"]').first()).toBeVisible({ timeout: 60_000 })

    await page.locator('[data-testid="voice-role"][data-voice="1"]').first().selectOption('clinician')
    await expect(page.locator('[data-testid="role-badge"][data-role="clinician"][data-status="confirmed"]')).toHaveCount(1)
    await page.getByTestId('voices-group').dispatchEvent('click')
    await expect.poll(async () => (await status())?.state, { timeout: 60_000 }).toBe('done')
    // the line confirmed through its voice keeps Clinician, now on its own; the new voices are only suggested again
    await expect(page.locator('[data-testid="role-badge"][data-role="clinician"][data-status="confirmed"]')).toHaveCount(1, { timeout: 30_000 })
    await expect(page.locator('[data-testid="voice-role"][data-voice="1"]').first()).not.toHaveAttribute('data-status', 'confirmed')
    expect(await diarize(app, 'runs')).toBe(3)
  } finally { await app.close() }
})
