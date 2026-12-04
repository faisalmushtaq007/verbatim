// US1 scenario 2 / FR-002: a computer without a secure keystore stores nothing and the app ends, telling the person.
import { expect, test } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('no keystore: nothing is created and the app ends', () => {
  const userData = mkdtempSync(join(tmpdir(), 'verbatim-nokeystore-'))
  const electron = createRequire(import.meta.url)('electron') as unknown as string
  const r = spawnSync(electron, [join(import.meta.dirname, '../../../out/main/index.js')], {
    env: { ...process.env, VERBATIM_FAKE: '1', VERBATIM_FAKE_KEYSTORE: 'none', VERBATIM_USER_DATA: userData, VERBATIM_BACKGROUND: '1' },
    timeout: 60_000, encoding: 'utf8',
  })
  expect(r.status).toBe(1)
  expect(existsSync(join(userData, 'verbatim.db'))).toBe(false)
  expect(existsSync(join(userData, 'verbatim.db'))).toBe(false)
  expect(existsSync(join(userData, 'protection.key'))).toBe(false)
  expect(existsSync(join(userData, 'meetings'))).toBe(false)
  expect(readFileSync(join(userData, 'logs', 'main.log'), 'utf8')).toContain('no secure keystore: nothing is stored')
})
