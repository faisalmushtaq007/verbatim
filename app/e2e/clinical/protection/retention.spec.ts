// US4 (specs/002-patient-data-protection FR-012–FR-015): recordings go after 30 days, consultations after a year,
// before the window shows anything; each deletion is audited. The test clock looks ahead with VERBATIM_FAKE_DAYS_AHEAD.
import { _electron as electron, expect, test } from '@playwright/test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

const main = join(import.meta.dirname, '../../../out/main/index.js')
const reopen = (userData: string, days: number) => electron.launch({ args: [main], env: { ...process.env, VERBATIM_FAKE: '1', VERBATIM_USER_DATA: userData, VERBATIM_FAKE_DAYS_AHEAD: String(days) } })
const audioIn = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => /\.(ogg|m4a|wav)(\.enc)?$/.test(f)) : [])

test('after 30 days the recording goes; after a year the consultation goes', async () => {
  test.setTimeout(180_000)
  const { app, page, userData } = await launch()
  await fake(app, 'signals', { micApps: [], events: [] })
  await fake(app, 'signals', { micApps: [zoom], events: [] })
  await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
  await recordConsent(page)
  await page.getByRole('tab', { name: 'Transcript', exact: true }).click()
  await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 30_000 })
  await app.close()
  const id = readdirSync(join(userData, 'meetings'))[0]
  const dir = join(userData, 'meetings', id)

  // the next day: everything still there, and the note says when it goes
  let a = await reopen(userData, 1)
  let p = await a.firstWindow()
  await expect(p.getByTestId('home')).toBeVisible()
  expect(audioIn(dir).length).toBeGreaterThan(0)
  await fake(a, 'go', `/note/${id}`)
  await expect(p.getByTestId('retention-dates')).toContainText('Recording deleted on')
  await a.close()

  // 31 days on: the recording is gone, the transcript stays
  a = await reopen(userData, 31)
  p = await a.firstWindow()
  await expect(p.getByTestId('home')).toBeVisible()
  expect(audioIn(dir)).toEqual([])
  await fake(a, 'go', `/note/${id}`)
  await p.getByRole('tab', { name: 'Transcript', exact: true }).click()
  await expect(p.getByTestId('transcript-line').first()).toBeVisible()
  await a.close()

  // 400 days on: the consultation is gone
  a = await reopen(userData, 400)
  p = await a.firstWindow()
  await expect(p.getByTestId('home')).toBeVisible()
  expect(existsSync(dir)).toBe(false)
  await a.close()
  const log = readFileSync(join(userData, 'audit', 'audit.log'), 'utf8')
  expect(log).toContain('"retention.audio_deleted"')
  expect(log).toContain('"retention.consultation_deleted"')
})
