// US4 (specs/003-psychiatric-notes FR-009–FR-011): telehealth lines default to Clinician (mic) and Patient (call);
// the clinician relabels a speaker, writes the draft again, and the attribution follows. Both are audited.
import { _electron as electron, expect, test } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

const main = join(import.meta.dirname, '../../../out/main/index.js')
type Api = { verbatim: { notes: { get(id: string): Promise<{ enhanced: string | null } | undefined>; writeAgain(id: string): Promise<void> } } }

test('relabelling a speaker and writing again changes who the draft says reported it', async () => {
  test.setTimeout(180_000)
  const { app, page, userData } = await launch()
  await fake(app, 'signals', { micApps: [], events: [] })
  await fake(app, 'signals', { micApps: [zoom], events: [] })
  await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
  await recordConsent(page)
  await page.getByRole('tab', { name: 'Transcript', exact: true }).click()
  await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 30_000 })
  // dispatched: the stop button's pulse never settles in a window that is not shown, so it is never "stable"
  await page.getByTestId('note-stop').dispatchEvent('click')
  const id = readdirSync(join(userData, 'meetings'))[0]
  const enhanced = (p: typeof page) => p.evaluate((id) => (window as unknown as Api).verbatim.notes.get(id), id).then((n) => n?.enhanced ?? '')
  await expect.poll(() => enhanced(page), { timeout: 60_000 }).toContain('Patient reports feeling low')
  await app.close()

  const again = await electron.launch({ args: [main], env: { ...process.env, VERBATIM_FAKE: '1', VERBATIM_USER_DATA: userData } })
  try {
    const p = await again.firstWindow()
    await expect(p.getByTestId('home')).toBeVisible()
    await fake(again, 'go', `/note/${id}`)
    await p.getByRole('tab', { name: 'Transcript', exact: true }).click()
    const badges = p.getByTestId('role-badge')
    await expect(badges.first()).toBeVisible({ timeout: 30_000 })
    // two tracks: the mic is the clinician, the call the patient, both certain
    await expect(p.locator('[data-testid="role-badge"][data-role="clinician"][data-status="mic"]').first()).toBeVisible()
    const patient = p.locator('[data-testid="role-badge"][data-role="patient"][data-status="mic"]').first()
    await expect(patient).toBeVisible()
    await expect(p.getByTestId('confirm-roles')).toHaveCount(0)

    await patient.selectOption('speaker:carer')
    await expect(p.locator('[data-testid="role-badge"][data-role="carer"][data-status="confirmed"]').first()).toBeVisible()
    await expect(p.locator('[data-testid="role-badge"][data-role="patient"]')).toHaveCount(0)

    await p.evaluate((id) => (window as unknown as Api).verbatim.notes.writeAgain(id), id)
    await expect.poll(() => enhanced(p), { timeout: 60_000 }).toContain('Carer reports feeling low')
    expect(await enhanced(p)).not.toContain('Patient reports feeling low')

    const log = readFileSync(join(userData, 'audit', 'audit.log'), 'utf8')
    expect(log).toContain('"speaker.relabelled"')
    expect(log).toContain('"note.regenerated"')
    for (const word of ['Carer reports', 'feeling low', 'site goes live']) expect(log).not.toContain(word)
  } finally { await again.close() }
})
