// Feature 007 US2: label each voice once. In the fake import (main/diarize/fake.ts) Speaker 1 has a line placed with
// confidence and one without; Speaker 2 has two placed with confidence. Two choices label every line; a line placed
// without confidence stays a suggestion; a line changed on its own keeps its label; the draft follows the labels.
import { expect, test } from '@playwright/test'
import { copyFileSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fake, launch } from '../harness'

type Api = { verbatim: { notes: { writeAgain(id: string): Promise<void>; get(id: string): Promise<{ enhanced: string | null } | undefined> }; draft: { sources(id: string): Promise<Array<{ role: string | null }>> } } }

test('two choices label every line; unsure lines stay suggested; a line changed on its own keeps its label; the draft follows', async () => {
  test.setTimeout(240_000)
  const { app, page, userData } = await launch()
  try {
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
    await expect(page.locator('[data-testid="voice-role"][data-voice="2"]').first()).toBeVisible({ timeout: 90_000 })
    // the first draft is written once grouping is done; wait for it so writing again later is not racing it
    const enhanced = () => page.evaluate((id) => (window as unknown as Api).verbatim.notes.get(id), id).then((n) => n?.enhanced ?? '')
    await expect.poll(enhanced, { timeout: 90_000 }).not.toBe('')

    // SC-005: two choices, one per voice
    const started = Date.now()
    await page.locator('[data-testid="voice-role"][data-voice="1"]').first().selectOption('clinician')
    await page.locator('[data-testid="voice-role"][data-voice="2"]').first().selectOption('patient')
    const badge = (role: string, status: string) => page.locator(`[data-testid="role-badge"][data-role="${role}"][data-status="${status}"]`)
    await expect(badge('patient', 'confirmed')).toHaveCount(2)
    await expect(badge('clinician', 'confirmed')).toHaveCount(1)
    // FR-008: the Speaker 1 line placed without confidence is only suggested, and says so
    await expect(page.locator('[data-testid="role-badge"][data-role="clinician"][data-status="suggested"][data-confident="false"]')).toHaveCount(1)
    expect(Date.now() - started).toBeLessThan(30_000)
    await expect(page.locator('[data-testid="voice-role"][data-voice="1"]').first()).toHaveAttribute('data-role', 'clinician')

    // a line changed on its own keeps its label when its voice is relabelled
    // a line that only repeats its voice's label keeps its badge out of the way until hovered (force: no hover here)
    await expect(badge('patient', 'confirmed').first()).toHaveAttribute('data-follows', 'true')
    await badge('patient', 'confirmed').first().selectOption('line:carer', { force: true })
    await expect(badge('carer', 'confirmed')).toHaveCount(1)
    await page.locator('[data-testid="voice-role"][data-voice="2"]').first().selectOption('family')
    await expect(badge('family', 'confirmed')).toHaveCount(1)
    await expect(badge('carer', 'confirmed')).toHaveCount(1)
    await expect(page.locator('[data-testid="role-badge"][data-role="patient"]')).toHaveCount(0)

    // the draft written again follows the labels: no line is the patient's any more
    await page.evaluate((id) => (window as unknown as Api).verbatim.notes.writeAgain(id), id)
    await expect.poll(async () => (await page.evaluate((id) => (window as unknown as Api).verbatim.draft.sources(id), id)).map((s) => s.role), { timeout: 90_000 })
      .not.toContain('patient')
    const log = readFileSync(join(userData, 'audit', 'audit.log'), 'utf8')
    expect(log).toContain('"speaker.relabelled"')
    expect(log).toContain('"voices.grouped"')
  } finally { await app.close() }
})
