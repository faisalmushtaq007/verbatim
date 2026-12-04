// US1 (specs/003-psychiatric-notes FR-001–FR-004): the summary is a psychiatric note in the department's template,
// checked before it is saved: sections in order, "Not discussed", clinician-only sections left to the clinician.
import { expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fake, launch, recordConsent, windowOf, zoom } from '../harness'

const HEADINGS = ['Presenting complaint', 'History of presenting complaint', 'Relevant history', 'Past psychiatric', 'Medical',
  'Medications & allergies', 'Substance use', 'Social', 'Family', 'Forensic', 'Mental state examination', 'Risk assessment', 'Impression', 'Plan']

type Api = { verbatim: { notes: { get(id: string): Promise<{ enhanced: string | null; status: string } | undefined> } } }

test('the draft follows the template and the checker removes what nobody said', async () => {
  test.setTimeout(150_000)
  const { app, page, userData } = await launch()
  try {
    await fake(app, 'signals', { micApps: [], events: [] })
    await fake(app, 'signals', { micApps: [zoom], events: [] })
    await (await windowOf(app, '#prompt')).getByTestId('prompt-take-notes').click()
    await recordConsent(page)
    await page.getByRole('tab', { name: 'Transcript', exact: true }).click()
    await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 30_000 })
    // dispatched: the stop button's pulse never settles in a window that is not shown, so it is never "stable"
    await page.getByTestId('note-stop').dispatchEvent('click')
    const id = readdirSync(join(userData, 'meetings'))[0]
    const get = () => page.evaluate((id) => (window as unknown as Api).verbatim.notes.get(id), id)
    await expect.poll(async () => (await get())?.enhanced ?? '', { timeout: 60_000 }).toContain('## Presenting complaint')
    const md = (await get())!.enhanced!
    expect([...md.matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1])).toEqual(HEADINGS)
    expect(md).toContain('Not discussed')
    expect(md).toMatch(/## Mental state examination\n- To be completed by clinician/)
    expect(md).toMatch(/Patient reports feeling low for some weeks ⟦L\d+⟧/)
    // the fake model invents a diagnosis; the checker takes it out before the draft is saved
    expect(md).not.toMatch(/major depressive/i)
    expect(md).not.toMatch(/next steps/i)
    expect(md).toContain('<!-- template:default-1 -->')
  } finally { await app.close() }
})
