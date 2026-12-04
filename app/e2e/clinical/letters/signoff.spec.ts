// US3 (specs/004-clinical-letters): unsigned letters say so and copy with the warning; sign-off locks; every action is
// audited without content; deleting the consultation removes its letters; SC-004 under a minute.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { clipboardText, consultation, letters, signOffNote, type Api } from './consultation'

test('banner, warning copy, sign-off, clean copy, locked; audited; gone with the consultation; under a minute', async () => {
  test.setTimeout(180_000)
  const { app, page: p, id, userData } = await consultation()
  try {
    await signOffNote(p)
    const started = Date.now()
    await p.getByTestId('note-letters').click()
    await p.getByTestId('letter-addressee').fill('Dr A. Nguyen')
    await p.getByTestId('letter-create').click()
    await expect(p.getByTestId('letter-unreviewed')).toBeVisible()
    await p.getByTestId('letter-copy').click()
    expect((await clipboardText(app)).split('\n')[0]).toBe('UNREVIEWED DRAFT — not checked by the clinician')

    await p.getByTestId('letter-sign-off').click()
    await p.getByTestId('letter-sign-off-confirm').click()
    await expect(p.getByTestId('letter-signed')).toBeVisible()
    await expect(p.getByTestId('letter-unreviewed')).toHaveCount(0)
    await expect(p.getByTestId('letter-prose')).toHaveCount(0)
    await p.getByTestId('letter-copy').click()
    await expect(p.getByTestId('letter-status')).toHaveText('Copied.')
    const clean = await clipboardText(app)
    expect(clean.startsWith('Dear Dr A. Nguyen,')).toBe(true)
    // SC-004: signed-off note → copied, signed-off assembled letter
    expect(Date.now() - started).toBeLessThan(60_000)

    // locked in the main process too
    const l = (await letters(p, id))[0]
    expect(await p.evaluate(({ lid, rev }) => (window as unknown as Api).verbatim.letters.setBody(lid, 'changed', rev), { lid: l.id, rev: l.revision })).toMatchObject({ status: 'signed' })

    const log = readFileSync(join(userData, 'audit', 'audit.log'), 'utf8')
    for (const action of ['letter.drafted', 'letter.copied', 'letter.signed_off']) expect(log).toContain(`"${action}"`)
    for (const word of ['Nguyen', 'Dear', 'Patient name', 'Feeling low']) expect(log).not.toContain(word)

    await p.getByTestId('letters-close').click()
    expect(await p.evaluate((id) => (window as unknown as Api).verbatim.meetings.delete(id), id)).toBe('deleted')
    expect(await letters(p, id)).toEqual([])
  } finally { await app.close() }
})
