// US4 (specs/002-patient-data-protection FR-012, FR-017): sign-off makes the note final and deletes its recording.
import { _electron as electron, expect, test } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

const main = join(import.meta.dirname, '../../../out/main/index.js')

test('signing off deletes the recording, keeps the note, and locks editing', async () => {
  test.setTimeout(150_000)
  const { app, page, userData } = await launch()
  await fake(app, 'signals', { micApps: [], events: [] })
  await fake(app, 'signals', { micApps: [zoom], events: [] })
  await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
  await recordConsent(page)
  await page.getByRole('tab', { name: 'Transcript', exact: true }).click()
  await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 30_000 })
  await app.close() // quitting stops the recording
  const id = readdirSync(join(userData, 'meetings'))[0]

  const again = await electron.launch({ args: [main], env: { ...process.env, VERBATIM_FAKE: '1', VERBATIM_USER_DATA: userData } })
  try {
    const p = await again.firstWindow()
    await expect(p.getByTestId('home')).toBeVisible()
    await fake(again, 'go', `/note/${id}`)
    await p.getByTestId('sign-off').click()
    await p.getByTestId('sign-off-confirm').click()
    await expect(p.getByTestId('signed-off')).toBeVisible()
    await expect.poll(() => readdirSync(join(userData, 'meetings', id)).filter((f) => /\.(ogg|m4a|wav)(\.enc)?$/.test(f))).toEqual([])
    await p.getByRole('tab', { name: 'Transcript', exact: true }).click()
    await expect(p.getByTestId('transcript-line').first()).toBeVisible()
    // a signed-off note refuses edits, whatever the screen does (the main process's backstop)
    const saved = await p.evaluate((id) => (window as unknown as { verbatim: { notes: { setMine(id: string, md: string, revision: number): Promise<{ status: string }> } } }).verbatim.notes.setMine(id, 'changed after sign-off', 99), id)
    expect(saved.status).toBe('failed')
    const log = readFileSync(join(userData, 'audit', 'audit.log'), 'utf8')
    expect(log).toContain('"note.signed_off"')
    expect(log).toContain('"retention.audio_deleted"')
  } finally { await again.close() }
})
