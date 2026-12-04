// US2 (specs/004-clinical-letters): "Write as prose" — the invented recommendation is removed, a dropped Plan statement
// comes back flagged restored, and the assembled letter can be restored.
import { expect, test } from '@playwright/test'
import { consultation, letters, signOffNote, type Api } from './consultation'

test('prose letter checked before it is shown; restore assembled; edits are not replaced without asking', async () => {
  test.setTimeout(240_000)
  const { app, page: p, id } = await consultation()
  try {
    await signOffNote(p)
    await p.getByTestId('note-letters').click()
    await p.getByTestId('letter-create').click()
    const editor = p.getByTestId('letter-editor')
    await expect(editor).toContainText('Dear [GP name],')
    const assembled = (await letters(p, id))[0].body

    // the fake prose adds "We recommend commencing lithium" to the Plan, a greeting and a sign-off of its own
    await p.getByTestId('letter-prose').click()
    await expect(p.getByTestId('letter')).toHaveAttribute('data-form', 'prose', { timeout: 60_000 })
    await expect(editor).not.toContainText('lithium')
    await expect(editor).not.toContainText('Dear Doctor')
    await expect(editor).toContainText('Dear [GP name],')
    const prose = (await letters(p, id))[0].body
    expect(prose).toMatch(/⟦S\d+(,[\w?]+)*⟧/)
    expect(prose).not.toMatch(/recommend/i)

    await p.getByTestId('letter-restore').click()
    await expect(p.getByTestId('letter')).toHaveAttribute('data-form', 'assembled')
    expect((await letters(p, id))[0].body).toBe(assembled)

    // an edited letter: prose asks first
    const l = (await letters(p, id))[0]
    await p.evaluate(({ lid, md, rev }) => (window as unknown as Api).verbatim.letters.setBody(lid, md, rev), { lid: l.id, md: `${l.body}\n\nMy own words.`, rev: l.revision })
    await p.getByTestId('letter-prose').click()
    await expect(p.getByTestId('letter-overwrite-dialog')).toBeVisible()
    await p.getByTestId('letter-overwrite-confirm').click()
    await expect(p.getByTestId('letter')).toHaveAttribute('data-form', 'prose', { timeout: 60_000 })
    expect((await letters(p, id))[0].body).not.toContain('My own words.')
  } finally { await app.close() }
})
