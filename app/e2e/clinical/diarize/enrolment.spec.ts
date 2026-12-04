// Feature 007 US5 (T049): the clinician's own voice. Fake mode: fakeEmbed's voiceprint is the scripted first voice, so
// once enrolled, the next imported consultation labels Speaker 1 Clinician, confirmed. Deleted: the file is gone and the
// next consultation is not labelled by it.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fake, launch } from '../harness'

const fixture = join(import.meta.dirname, '../../../test/fixtures/diarize/two-voices.wav')

async function importRecording(app: ElectronApplication, page: Page) {
  const dir = mkdtempSync(join(tmpdir(), 'verbatim-import-'))
  const file = join(dir, 'Consultation.wav')
  copyFileSync(fixture, file)
  await app.evaluate(({ dialog }, path) => { Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [path] }) }) }, file)
  await page.getByTestId('recording-choices').click()
  await page.getByTestId('recording-upload').click()
  await page.getByRole('button', { name: 'Transcribe' }).dispatchEvent('click')
}

const meetings = (userData: string) => { try { return readdirSync(join(userData, 'meetings')).filter((f) => !f.startsWith('.')) } catch { return [] } }

async function newConsultation(app: ElectronApplication, page: Page, userData: string): Promise<string> {
  const before = new Set(meetings(userData))
  await fake(app, 'go', '/')
  await importRecording(app, page)
  await expect.poll(() => meetings(userData).filter((m) => !before.has(m)).length, { timeout: 30_000 }).toBe(1)
  const id = meetings(userData).find((m) => !before.has(m))!
  await fake(app, 'go', `/note/${id}`)
  await page.getByRole('tab', { name: 'Transcript', exact: true }).dispatchEvent('click')
  return id
}

async function openYourVoice(page: Page) {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+,' : 'Control+,')
  await page.getByTestId('settings-nav-storage').click()
  await expect(page.getByTestId('voice-enrolment')).toBeVisible()
}

test('enrol: explained and agreed first, three passages; the next consultation knows the clinician; delete forgets', async () => {
  test.setTimeout(300_000)
  const { app, page, userData } = await launch()
  const print = join(userData, 'voiceprint.enc')
  try {
    await openYourVoice(page)
    await expect(page.getByTestId('enrolment-explain')).toContainText('never sent anywhere')
    await expect(page.getByTestId('enrolment-explain')).toContainText('delete it here')
    // no recording before the agreement
    await expect(page.getByTestId('enrolment-start')).toBeDisabled()
    await page.getByTestId('enrolment-agree').check()
    await page.getByTestId('enrolment-start').click()
    await expect(page.getByTestId('enrolment-passage')).toHaveCount(3)
    await expect(page.getByTestId('enrolment-finish')).toBeDisabled()
    for (const i of [0, 1, 2]) {
      await page.locator(`[data-testid="enrolment-passage"][data-index="${i}"]`).getByTestId('enrolment-record').click()
      await expect(page.locator(`[data-testid="enrolment-passage"][data-index="${i}"]`)).toHaveAttribute('data-done', 'true', { timeout: 30_000 })
    }
    await page.getByTestId('enrolment-finish').click()
    await expect(page.getByTestId('voice-enrolment')).toHaveAttribute('data-enrolled', 'true')
    await expect(page.getByTestId('enrolment-date')).toBeVisible()
    expect(existsSync(print)).toBe(true)
    expect(readFileSync(print).toString('latin1')).not.toMatch(/vector|modelId/)
    await page.keyboard.press('Escape')

    const id = await newConsultation(app, page, userData)
    const speaker1 = page.locator('[data-testid="voice-role"][data-voice="1"]').first()
    await expect(speaker1).toHaveAttribute('data-status', 'confirmed', { timeout: 90_000 })
    await expect(speaker1).toHaveAttribute('data-role', 'clinician')
    expect(await page.evaluate((id) => (window as unknown as { verbatim: { voices: { status(id: string): Promise<unknown> } } }).verbatim.voices.status(id), id)).toMatchObject({ state: 'done' })

    await openYourVoice(page)
    await page.getByTestId('enrolment-delete').click()
    await expect(page.getByTestId('voice-enrolment')).toHaveAttribute('data-enrolled', 'false')
    expect(existsSync(print)).toBe(false)
    await page.keyboard.press('Escape')

    await newConsultation(app, page, userData)
    // only a suggestion now, from what each voice said: never confirmed by a voiceprint
    const again = page.locator('[data-testid="voice-role"][data-voice="1"]').first()
    await expect(again).toHaveAttribute('data-status', 'suggested', { timeout: 90_000 })

    const log = readFileSync(join(userData, 'audit', 'audit.log'), 'utf8')
    for (const a of ['voice.enrolled', 'voice.matched', 'voice.enrolment_deleted']) expect(log).toContain(`"${a}"`)
    expect(log).not.toMatch(/vector|voiceprint/)
  } finally { await app.close() }
})
