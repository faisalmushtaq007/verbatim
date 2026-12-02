// US1 (specs/003-psychiatric-notes FR-001–FR-004): the summary is a psychiatric note in the department's template,
// checked before it is shown: sections in order, "Not discussed", clinician-only sections left to the clinician.
import { expect, test } from '@playwright/test'
import { consultation, launch } from '../harness'

const HEADINGS = ['Presenting complaint', 'History of presenting complaint', 'Relevant history', 'Past psychiatric', 'Medical',
  'Medications & allergies', 'Substance use', 'Social', 'Family', 'Forensic', 'Mental state examination', 'Risk assessment', 'Impression', 'Plan']

test('the draft follows the template and the checker removes what nobody said', async () => {
  test.setTimeout(150_000)
  const { app, page } = await launch()
  try {
    await consultation(app, page)
    const summary = page.getByTestId('note-enhanced')
    const headings = await summary.locator('h2, h3').allTextContents()
    expect(headings.map((h) => h.trim())).toEqual(HEADINGS)
    await expect(summary).toContainText('Not discussed')
    await expect(summary).toContainText('To be completed by clinician')
    await expect(summary).toContainText('Patient reports feeling low')
    // the fake model invents a diagnosis; the checker takes it out before anything is shown
    await expect(summary).not.toContainText(/major depressive/i)
    await expect(summary).not.toContainText(/next steps/i)
  } finally { await app.close() }
})
