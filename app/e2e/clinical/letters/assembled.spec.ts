// US1 (specs/004-clinical-letters): a GP letter assembled from the signed-off note, with chips back to the note.
import { expect, test } from '@playwright/test'
import { clipboardText, consultation, letters, signOffNote } from './consultation'

test('no letter before sign-off; then a GP letter in the layout, addressee as typed, placeholders, S chips', async () => {
  test.setTimeout(180_000)
  const { app, page: p, id } = await consultation()
  try {
    await p.getByTestId('note-letters').click()
    await expect(p.getByTestId('letters-unavailable')).toContainText('signed-off note')
    await expect(p.getByTestId('letter-create')).toBeDisabled()
    await p.getByTestId('letters-close').click()

    await signOffNote(p)
    await p.getByTestId('note-letters').click()
    await p.getByTestId('letter-addressee').fill('Dr A. Nguyen')
    await p.getByTestId('letter-create').click()
    const editor = p.getByTestId('letter-editor')
    await expect(editor).toContainText('Dear Dr A. Nguyen,')
    await expect(editor).toContainText('Thank you for referring [Patient name] (DOB [DOB], UR [UR number])')
    await expect(editor.locator('h3')).toHaveText(['Reason for referral', 'Assessment', 'Risk', 'Impression', 'Plan'])
    // the fake draft: the invented diagnosis never reached the note, so it can't reach the letter
    await expect(editor).toContainText('feeling low for some weeks')
    await expect(editor).not.toContainText('major depressive disorder')

    const chip = editor.getByTestId('source-chip').first()
    await expect(chip).toHaveText('S1')
    await chip.hover()
    await expect(p.getByTestId('letter-source-card')).toContainText('Presenting complaint')
    await expect(p.getByTestId('letter-source-card')).toContainText('feeling low for some weeks')

    await p.getByTestId('letter-copy').click()
    await expect(p.getByTestId('letter-status')).toContainText('UNREVIEWED DRAFT')
    const text = await clipboardText(app)
    expect(text).toContain('Dear Dr A. Nguyen,')
    expect(text).not.toMatch(/⟦|⟧|letter:/)
    // the sign-off identity is an OS login, not a name: the letter leaves the name for the clinician
    expect(text).toContain('Yours sincerely,\n\n[Clinician name]')
    expect((await letters(p, id)).length).toBe(1)
  } finally { await app.close() }
})
