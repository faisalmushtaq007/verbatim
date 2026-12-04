// pnpm eval:notes (specs/004-clinical-letters T033, Constitution VI): every letter case written as prose by the real
// notes model through the same path as the app (letterPrompt → model → checkLetter), then scored:
//   SC-001 no added judgement · SC-002 every sentence sourced or flagged · SC-003 addressee as typed, no identifiers
//   · SC-006 every Impression/Plan statement present · seconds per letter. Results in eval/results/<date>/letters/.
// Skipped unless VERBATIM_EVAL_MODEL is set (scripts/eval-notes.mjs --model); VERBATIM_EVAL_RESCORE scores saved answers.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkLetter } from '../../src/main/letters/letterCheck'
import { LETTER_TOKENS, letterPrompt } from '../../src/main/letters/letterPrompt'
import { realModel } from '../notes/realModel'
import { letterContext, scoreLetter, type LetterCase } from './evalScore'

const modelPath = process.env.VERBATIM_EVAL_MODEL
const rescore = process.env.VERBATIM_EVAL_RESCORE
const dir = join(__dirname, '../../eval/letters')

describe.skipIf(!modelPath && !(rescore && existsSync(join(rescore, 'letters'))))('letters with the real notes model (eval:notes)', () => {
  it('writes and scores every letter case as prose', { timeout: 60 * 60_000 }, async () => {
    const model = rescore ? undefined : await realModel(modelPath!)
    const day = new Date().toISOString().slice(0, 10)
    const out = join(rescore ?? join(__dirname, '../../eval/results', day), 'letters')
    mkdirSync(out, { recursive: true })
    const rows: string[] = []
    let failures = 0
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
      const name = f.replace(/\.json$/, '')
      const c = JSON.parse(readFileSync(join(dir, f), 'utf8')) as LetterCase
      const ctx = letterContext(c)
      const t0 = performance.now()
      const raw = model ? await model.chat(letterPrompt(ctx), () => {}, { maxTokens: LETTER_TOKENS }) : readFileSync(join(out, `${name}.raw.md`), 'utf8')
      const secs = (performance.now() - t0) / 1000
      const { md, result } = checkLetter(raw, ctx)
      writeFileSync(join(out, `${name}.raw.md`), raw)
      writeFileSync(join(out, `${name}.md`), md)
      const s = scoreLetter(c, md)
      if (s.sc001.length || s.sc002.length || s.sc003.length || s.sc006.length) failures++
      const mark = (x: string[]) => (x.length ? `✗ ${x.join('; ')}` : '✓')
      rows.push(`| ${name} | ${mark(s.sc001)} | ${mark(s.sc002)} | ${mark(s.sc003)} | ${mark(s.sc006)} | ${result.removedInference} / ${result.removedCrossSection} / ${result.removedIdentifier} | ${result.unsourced} / ${result.check} | ${result.restored} / ${result.omitted} | ${secs.toFixed(0)} |`)
      console.info('EVAL', name, rows.at(-1))
    }
    const report = [`# Letters evaluation ${day}`, '', `Model: \`${(modelPath ?? 'saved answers, checked again').split(/[\\/]/).pop()}\``, '',
      '| Case | SC-001 no added judgement | SC-002 sourced or flagged | SC-003 identifiers | SC-006 Impression/Plan | Removed judgement / cross-section / identifier | Unsourced / check | Restored / omitted | s |',
      '|---|---|---|---|---|---|---|---|---|', ...rows, ''].join('\n')
    writeFileSync(join(out, 'README.md'), report)
    console.info(report)
    expect(failures).toBe(0)
  })
})
