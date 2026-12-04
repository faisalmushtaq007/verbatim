// US2 scenarios 1, 3 and 4 (FR-004–FR-007): setup downloads like upstream, through the real allowlistedFetch over a
// stand-in network (main/fake.ts fakeInnerFetch): catalog URLs redirect to the allowlisted CDN; the embedding model's
// URL redirects off the allowlist and must be refused with a message, without stopping the rest of setup.
import { expect, test } from '@playwright/test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { egress, launch } from './harness'

test('first run reaches ready through the allowlist; an off-list redirect is refused and named', async () => {
  const { app, page, userData } = await launch({ VERBATIM_FAKE_REAL_FETCH: '1' }, { home: false })
  try {
    await expect(page.getByTestId('home')).toBeVisible({ timeout: 60_000 })
    // a speech model arrived through huggingface.co → us.aws.cdn.hf.co, as on a real first run
    expect(readdirSync(join(userData, 'models', 'asr')).some((f) => f.endsWith('.bin'))).toBe(true)
    // the off-list redirect: never written, and the log names the address and the reason, nothing more
    const log = readFileSync(join(userData, 'logs', 'main.log'), 'utf8')
    expect(log).toMatch(/embeddinggemma.*evil\.example is not an approved model download address/)
    const embed = join(userData, 'models', 'embed')
    expect(!existsSync(embed) || readdirSync(embed).every((f) => !f.endsWith('.ok'))).toBe(true)
    // the stand-in network is in-process: the guard saw no real connection
    expect((await egress(app)).blocked).toBe(0)
  } finally { await app.close() }
})
