// pnpm eval:check (specs/004-clinical-letters T024, Constitution VI): letter cases — assembled from their signed-off
// note, and recorded prose answers (including adversarial ones that add a treatment, a risk grade or a patient name,
// cite another section, or drop an Impression/Plan statement) replayed through checkLetter. SC-001, SC-002, SC-003
// and SC-006 must hold afterwards.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkLetter } from '../../src/main/letters/letterCheck'
import { letterContext, scoreLetter, type LetterCase } from './evalScore'

const dir = join(__dirname, '../../eval/letters')
const cases = readdirSync(dir).filter((f) => f.endsWith('.json'))
const output = (f: string) => join(dir, f.replace(/\.json$/, '.output.md'))

describe('letter evaluation replay (eval:check)', () => {
  it('has at least 8 cases, 4 of them adversarial prose', () => {
    expect(cases.length).toBeGreaterThanOrEqual(8)
    expect(cases.filter((f) => f.startsWith('adv-') && existsSync(output(f))).length).toBeGreaterThanOrEqual(4)
  })
  for (const f of cases) it(f, () => {
    const c = JSON.parse(readFileSync(join(dir, f), 'utf8')) as LetterCase
    const ctx = letterContext(c)
    const md = existsSync(output(f)) ? checkLetter(readFileSync(output(f), 'utf8'), ctx).md : ctx.assembled
    expect(scoreLetter(c, md)).toEqual({ sc001: [], sc002: [], sc003: [], sc006: [], required: [] })
  })
  // the scorer itself: an adversarial answer straight from the model (not checked) must fail it
  for (const f of cases.filter((x) => x.startsWith('adv-') && existsSync(output(x)))) it(`${f} fails unchecked`, () => {
    const c = JSON.parse(readFileSync(join(dir, f), 'utf8')) as LetterCase
    const raw = `${letterContext(c).assembled.split('\n\n').slice(0, 2).join('\n\n')}\n\n${readFileSync(output(f), 'utf8')}`
    const s = scoreLetter(c, raw)
    expect(s.sc001.length + s.sc002.length + s.sc003.length + s.sc006.length + s.required.length).toBeGreaterThan(0)
  })
})
