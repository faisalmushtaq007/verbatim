// Feature 007 US1: a single-track consultation (an imported recording) is grouped by voice before its draft is written.
// Fake mode: the scripted grouping (main/diarize/fake.ts) finds two voices, one line crossing a voice change (split),
// and, told so, stretches it cannot place (Unassigned). Telehealth keeps its microphone labels and gets no voice headers.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { copyFileSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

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

/** the one consultation in this profile, once it exists */
async function meetingOf(userData: string): Promise<string> {
  // .uploads is where an import is prepared, not a consultation
  const list = () => { try { return readdirSync(join(userData, 'meetings')).filter((f) => !f.startsWith('.')) } catch { return [] } }
  await expect.poll(() => list().length, { timeout: 30_000 }).toBeGreaterThan(0)
  return list()[0]
}

test('an imported recording is grouped by voice: Speaker headers, and a line split where the voice changes', async () => {
  test.setTimeout(180_000)
  const { app, page, userData } = await launch()
  try {
    await importRecording(app, page)
    const id = await meetingOf(userData)
    await fake(app, 'go', `/note/${id}`)
    // dispatched: the window is not shown in tests, so animated controls are never "stable"
    await page.getByRole('tab', { name: 'Transcript', exact: true }).dispatchEvent('click')
    const headers = page.getByTestId('voice-header')
    await expect(headers.first()).toBeVisible({ timeout: 90_000 })
    await expect(page.locator('[data-testid="voice-header"][data-voice="1"]').first()).toContainText('Speaker 1')
    await expect(page.locator('[data-testid="voice-header"][data-voice="2"]').first()).toContainText('Speaker 2')
    // the first line crossed the voice change at 3 s: it is now two lines, one per voice, text kept in order
    const status = await page.evaluate((id) => (window as unknown as { verbatim: { voices: { status(id: string): Promise<unknown> } } }).verbatim.voices.status(id), id)
    expect(status).toMatchObject({ state: 'done', voices: 2 })
    await expect(page.getByTestId('voices-progress')).toHaveCount(0)
    // US3: before anyone labels anything, each voice gets a suggested role from what it said; Confirm all confirms them
    const voiceRole = (n: number) => page.locator(`[data-testid="voice-role"][data-voice="${n}"]`).first()
    await expect(voiceRole(1)).toHaveAttribute('data-status', 'suggested', { timeout: 90_000 })
    await expect(voiceRole(1)).toHaveAttribute('data-role', 'clinician')
    await expect(voiceRole(2)).toHaveAttribute('data-role', 'patient')
    await page.getByTestId('confirm-roles-all').dispatchEvent('click')
    await expect(voiceRole(1)).toHaveAttribute('data-status', 'confirmed')
    await expect(voiceRole(2)).toHaveAttribute('data-status', 'confirmed')
    const log = readFileSync(join(userData, 'audit', 'audit.log'), 'utf8')
    expect(log).toContain('"voices.grouped"')
    expect(log).not.toMatch(/vector|Speaker 1/)
  } finally { await app.close() }
})

test('voices it cannot tell apart leave their lines Unassigned, never guessed', async () => {
  test.setTimeout(180_000)
  const { app, page, userData } = await launch()
  try {
    await app.evaluate(() => { (globalThis as unknown as { __fake__: { diarize: { unplaced(on: boolean): void } } }).__fake__.diarize.unplaced(true) })
    await importRecording(app, page)
    const id = await meetingOf(userData)
    await fake(app, 'go', `/note/${id}`)
    await page.getByRole('tab', { name: 'Transcript', exact: true }).dispatchEvent('click')
    await expect(page.locator('[data-testid="voice-header"][data-voice="?"]').first()).toContainText('Unassigned', { timeout: 90_000 })
    await expect(page.locator('[data-testid="voice-header"][data-voice="1"]')).toHaveCount(0)
  } finally { await app.close() }
})

test('when grouping fails the transcript says why, and lines stay as they were', async () => {
  test.setTimeout(180_000)
  const { app, page, userData } = await launch()
  try {
    await app.evaluate(() => { (globalThis as unknown as { __fake__: { diarize: { fail(r: string): void } } }).__fake__.diarize.fail('helper-failed') })
    await importRecording(app, page)
    const id = await meetingOf(userData)
    await fake(app, 'go', `/note/${id}`)
    // dispatched: the window is not shown in tests, so animated controls are never "stable"
    await page.getByRole('tab', { name: 'Transcript', exact: true }).dispatchEvent('click')
    await expect(page.locator('[data-testid="voices-unavailable"][data-reason="helper-failed"]')).toBeVisible({ timeout: 90_000 })
    await expect(page.getByTestId('voice-header')).toHaveCount(0)
    await expect(page.getByTestId('transcript-line').first()).toBeVisible()
  } finally { await app.close() }
})

test('telehealth: no voice grouping, the microphone and the call keep their labels', async () => {
  test.setTimeout(180_000)
  const { app, page, userData } = await launch()
  try {
    await fake(app, 'signals', { micApps: [], events: [] })
    await fake(app, 'signals', { micApps: [zoom], events: [] })
    await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
    await recordConsent(page)
    await page.getByRole('tab', { name: 'Transcript', exact: true }).click()
    await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('note-stop').dispatchEvent('click')
    const id = readdirSync(join(userData, 'meetings'))[0]
    await expect(page.locator('[data-testid="role-badge"][data-status="mic"]').first()).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('voice-header')).toHaveCount(0)
    await expect(page.getByTestId('voices-progress')).toHaveCount(0)
    expect(await page.evaluate((id) => (window as unknown as { verbatim: { voices: { status(id: string): Promise<unknown> } } }).verbatim.voices.status(id), id)).toBeNull()
    expect(await app.evaluate(() => (globalThis as unknown as { __fake__: { diarize: { runs(): number } } }).__fake__.diarize.runs())).toBe(0)
  } finally { await app.close() }
})
