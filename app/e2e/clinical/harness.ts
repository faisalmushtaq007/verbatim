// Shared steps for the clinical edition's e2e (specs/001-offline-lockdown). Runs on a VERBATIM_EDITION=clinical build.
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const main = join(import.meta.dirname, '../../out/main/index.js')
export const zoom = { bundleId: 'us.zoom.xos', name: 'zoom.us' }

/** fake mode starts with Verbatim's setup done (specs/006); setup's own tests pass VERBATIM_FAKE_SETUP=fresh */
export async function launch(env: Record<string, string> = {}, o: { home?: boolean; userData?: string } = {}) {
  const userData = o.userData ?? mkdtempSync(join(tmpdir(), 'verbatim-e2e-'))
  const app = await electron.launch({ args: [main], env: { ...process.env, VERBATIM_FAKE: '1', VERBATIM_USER_DATA: userData, ...env } })
  const page = await app.firstWindow()
  if (o.home !== false) await expect(page.getByTestId('home')).toBeVisible()
  return { app, page, userData }
}

export const fake = <T>(app: ElectronApplication, fn: string, arg?: unknown): Promise<T> =>
  app.evaluate((_e, [fn, arg]) => (globalThis as unknown as Record<string, Record<string, (a?: unknown) => unknown>>).__fake__[fn as string](arg), [fn, arg] as const) as Promise<T>

/** the egress guard's counters (main/egress/guard.ts), read in the main process */
export const egress = (app: ElectronApplication) => app.evaluate(() => {
  const e = (globalThis as unknown as { __fake__: { egress?: { blocked(): number; lastHosts(): string[]; allowedHosts(): string[] } } }).__fake__.egress
  if (!e) throw new Error('no egress guard: is this a clinical build (pnpm build:clinical)?')
  return { blocked: e.blocked(), lastHosts: e.lastHosts(), allowedHosts: e.allowedHosts() }
})

/** every request a window makes, so a test can say none left the computer */
export function watchRequests(page: Page): string[] {
  const urls: string[] = []
  page.on('request', (r) => urls.push(r.url()))
  return urls
}
export const isLocalUrl = (url: string): boolean =>
  /^(file|data|blob|devtools|verbatim-audio|about):/i.test(url) || /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//i.test(url)

export async function windowOf(app: ElectronApplication, hash: string): Promise<Page> {
  for (let i = 0; i < 100; i++) {
    const w = app.windows().find((p) => p.url().includes(hash))
    if (w) return w
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error(`no ${hash} window`)
}

/** a consultation recorded, transcribed and drafted: the note is open with its summary done */
export async function consultation(app: ElectronApplication, page: Page, heard = 'The site goes live on Tuesday') {
  // reduced motion: tabs switch inside a view transition, which a window that is never shown never runs, and animated
  // controls never settle; the app does without both for reduced motion, as it does for clinicians who ask for it
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await fake(app, 'signals', { micApps: [], events: [] })
  await fake(app, 'signals', { micApps: [zoom], events: [] })
  await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
  // feature 002: consent first (the clinician records it for everyone present)
  await recordConsent(page)
  await expect(page.getByTestId('note-state')).toHaveAttribute('data-state', 'recording')
  await page.getByRole('tab', { name: 'Transcript', exact: true }).click()
  await expect(page.getByTestId('transcript-line').filter({ hasText: heard })).toBeVisible({ timeout: 30_000 })
  // dispatched: the stop button's pulse never settles in a window that is not shown, so it is never "stable"
  await page.getByTestId('note-stop').dispatchEvent('click')
  await page.getByRole('tab', { name: 'Summary', exact: true }).dispatchEvent('click')
  await expect(page.getByTestId('note-enhanced')).toHaveAttribute('data-status', 'done', { timeout: 60_000 })
}

/** Share → Copy summary, as the clinician copies the draft into the EMR */
export async function copySummary(page: Page) {
  await page.locator('.note-header').getByRole('button', { name: 'Share', exact: true }).locator('svg').click()
  await page.getByTestId('share-copy-summary').click()
  await expect(page.getByTestId('share-said')).toHaveText('Copied')
}

/** the consent dialog (feature 002): the patient agreed verbally, plus anyone else given */
export async function recordConsent(page: Page, others: Array<{ role: string; agreed?: boolean }> = []) {
  const dialog = page.getByTestId('consent-dialog')
  await expect(dialog).toBeVisible()
  for (const o of others) {
    await dialog.getByTestId('consent-add').click()
    const row = dialog.getByTestId('consent-person').last()
    await row.getByTestId('consent-role').selectOption(o.role)
    if (o.agreed === false) await row.getByTestId('consent-agreed').selectOption('no')
  }
  await dialog.getByTestId('consent-save').click()
}
