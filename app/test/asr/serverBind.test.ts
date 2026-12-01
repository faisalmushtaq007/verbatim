import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// FR-008: the speech servers the app starts answer on this computer only (127.0.0.1), never on the network.
// asrServer.test.ts runs a stand-in server; this keeps every launch site honest.
const dir = join(__dirname, '../../src/main/asr')
const sources = readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => [f, readFileSync(join(dir, f), 'utf8')] as const)

it('every speech server launch binds 127.0.0.1', () => {
  const launches = sources.filter(([, s]) => s.includes("'--port'"))
  expect(launches.length).toBeGreaterThan(0)
  for (const [file, s] of launches) expect(s, file).toContain("'--host', '127.0.0.1'")
})

it('nothing in the speech code listens on every interface', () => {
  for (const [file, s] of sources) {
    expect(s, file).not.toMatch(/['"]0\.0\.0\.0['"]/)
    expect(s, file).not.toMatch(/['"]::['"]/)
  }
})
