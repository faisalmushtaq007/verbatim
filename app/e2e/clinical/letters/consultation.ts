// A finished clinical consultation with its checked draft, reopened in a fresh app (the stop button's pulse never
// settles in a hidden window, so the note is reached through a relaunch, as in the 003 specs).
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

const main = join(import.meta.dirname, '../../../out/main/index.js')
export type Api = { verbatim: {
  notes: { get(id: string): Promise<{ enhanced: string | null } | undefined> }
  letters: {
    list(id: string): Promise<Array<{ id: string; body: string; form: string; signedAt: number | null; revision: number }>>
    setBody(id: string, md: string, revision: number): Promise<{ status: string }>
    copy(id: string): Promise<string>
  }
  meetings: { delete(id: string): Promise<string> }
} }

export async function consultation(): Promise<{ app: ElectronApplication; page: Page; id: string; userData: string }> {
  const first = await launch()
  await fake(first.app, 'signals', { micApps: [], events: [] })
  await fake(first.app, 'signals', { micApps: [zoom], events: [] })
  await (await windowOf(first.app, '#prompt')).getByTestId('prompt-take-notes').click()
  await recordConsent(first.page)
  await first.page.getByRole('tab', { name: 'Transcript', exact: true }).click()
  await expect(first.page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 30_000 })
  await first.page.getByTestId('note-stop').dispatchEvent('click')
  const id = readdirSync(join(first.userData, 'meetings'))[0]
  await expect.poll(async () => (await first.page.evaluate((id) => (window as unknown as Api).verbatim.notes.get(id), id))?.enhanced ?? '', { timeout: 60_000 }).toContain('## Presenting complaint')
  await first.app.close()
  const app = await electron.launch({ args: [main], env: { ...process.env, VERBATIM_FAKE: '1', VERBATIM_USER_DATA: first.userData } })
  const page = await app.firstWindow()
  await expect(page.getByTestId('home')).toBeVisible()
  await fake(app, 'go', `/note/${id}`)
  await expect(page.getByTestId('sign-off')).toBeVisible({ timeout: 30_000 })
  return { app, page, id, userData: first.userData }
}

export async function signOffNote(page: Page) {
  await page.getByTestId('sign-off').click()
  await page.getByTestId('sign-off-confirm').click()
  await expect(page.getByTestId('signed-off')).toBeVisible()
}

export const letters = (page: Page, id: string) => page.evaluate((id) => (window as unknown as Api).verbatim.letters.list(id), id)
export const clipboardText = (app: ElectronApplication) => app.evaluate(({ clipboard }) => clipboard.readText())
