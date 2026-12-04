// US1 / SC-001: after recording, nothing in the profile is readable: no spoken words, no titles, no playable audio.
import { _electron as electron, expect, test } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

const main = join(import.meta.dirname, '../../../out/main/index.js')
// every file under the profile, read as bytes; Chromium's own caches are skipped (they hold no consultation data)
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = join(dir, e.name)
  if (e.isDirectory()) return /^(Cache|Code Cache|GPUCache|DawnGraphiteCache|DawnWebGPUCache|blob_storage|Crashpad|Shared Dictionary)$/.test(e.name) ? [] : files(p)
  return [p]
})

test('a recorded consultation leaves nothing readable on disk', async () => {
  test.setTimeout(150_000)
  const { app, page, userData } = await launch()
  await fake(app, 'signals', { micApps: [], events: [] })
  await fake(app, 'signals', { micApps: [zoom], events: [] })
  await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
  await recordConsent(page)
  await page.getByRole('tab', { name: 'Transcript', exact: true }).click()
  await expect(page.getByTestId('transcript-line').filter({ hasText: 'The site goes live on Tuesday' })).toBeVisible({ timeout: 30_000 })
  await app.close() // quitting stops the recording
  // the next start encrypts any audio the quit left behind
  const again = await electron.launch({ args: [main], env: { ...process.env, VERBATIM_FAKE: '1', VERBATIM_USER_DATA: userData } })
  await expect((await again.firstWindow()).getByTestId('home')).toBeVisible()
  await new Promise((r) => setTimeout(r, 3000))
  await again.close()

  const all = files(userData)
  const hits = all.filter((f) => { const b = readFileSync(f); return ['site goes live', 'Tuesday', 'zoom.us call', 'RIFF', 'OggS'].some((w) => b.includes(w)) })
  expect(hits.map((f) => f.slice(userData.length))).toEqual([])
  expect(all.some((f) => f.endsWith('.enc'))).toBe(true)
})
