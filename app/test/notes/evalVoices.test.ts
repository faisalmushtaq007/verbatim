// pnpm eval:notes (feature 007 T040, Constitution VI): the per-voice role suggestion scored with the real notes model.
// Cases: every evaluation consultation turned into voices (lines grouped by role, numbered by first speech), and the
// hand-written ones in eval/voices. Skipped unless VERBATIM_EVAL_MODEL is set (scripts/eval-notes.mjs --model).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { suggestVoiceRoles, voicePrompt } from '../../src/main/notes/roleSuggest'
import type { Role } from '../../src/main/notes/roles'
import { realModel } from './realModel'

const modelPath = process.env.VERBATIM_EVAL_MODEL
type VoiceCase = { title: string; voices: Array<{ role: Role; lines: string[] }> }
type Consultation = { title: string; lines: Array<{ role: Role; otherRole?: string; text: string }> }

/** a consultation's lines as voices: one per role (Other by kind), in order of first speech */
export function voicesOf(c: Consultation): VoiceCase {
  const voices = new Map<string, { role: Role; lines: string[] }>()
  for (const l of c.lines) {
    if (l.role === 'unassigned') continue
    const key = l.role === 'other' ? `other:${l.otherRole ?? ''}` : l.role
    if (!voices.has(key)) voices.set(key, { role: l.role, lines: [] })
    voices.get(key)!.lines.push(l.text)
  }
  return { title: c.title, voices: [...voices.values()] }
}

describe('voice cases', () => {
  it('a consultation becomes one voice per role, in order of first speech', () => {
    const v = voicesOf({ title: 't', lines: [{ role: 'clinician', text: 'a' }, { role: 'patient', text: 'b' }, { role: 'other', otherRole: 'carer', text: 'c' }, { role: 'clinician', text: 'd' }, { role: 'unassigned', text: 'e' }] })
    expect(v.voices).toEqual([{ role: 'clinician', lines: ['a', 'd'] }, { role: 'patient', lines: ['b'] }, { role: 'other', lines: ['c'] }])
  })
})

describe.skipIf(!modelPath)('per-voice role suggestion with the real notes model (eval:notes)', () => {
  it('suggests a role for each voice and scores it', { timeout: 30 * 60_000 }, async () => {
    const model = await realModel(modelPath!)
    const base = join(__dirname, '../../eval')
    const cases: Array<[string, VoiceCase]> = [
      ...readdirSync(join(base, 'consultations')).filter((f) => f.endsWith('.json')).sort()
        .map((f): [string, VoiceCase] => [f.replace(/\.json$/, ''), voicesOf(JSON.parse(readFileSync(join(base, 'consultations', f), 'utf8')))]),
      ...readdirSync(join(base, 'voices')).filter((f) => f.endsWith('.json')).sort()
        .map((f): [string, VoiceCase] => [`voices/${f.replace(/\.json$/, '')}`, JSON.parse(readFileSync(join(base, 'voices', f), 'utf8'))]),
    ].filter(([, c]) => c.voices.length > 0)
    const out = join(base, 'results', new Date().toISOString().slice(0, 10))
    mkdirSync(out, { recursive: true })
    const rows: string[] = []
    let right = 0, wrong = 0, none = 0, swaps = 0, secs = 0
    for (const [name, c] of cases) {
      const voices = new Map(c.voices.map((v, i) => [i + 1, v.lines]))
      let raw = ''
      const t0 = performance.now()
      const got = await suggestVoiceRoles({ chat: async (p, t, o) => (raw = await model.chat(p, t, o)) }, voices)
      const s = (performance.now() - t0) / 1000
      secs += s
      const marks = c.voices.map((v, i) => {
        const g = got.get(i + 1)
        if (!g) { none++; return `V${i + 1} ${v.role}: –` }
        if (g === v.role) { right++; return `V${i + 1} ${v.role}: ✓` }
        wrong++
        if ((g === 'clinician' && v.role === 'patient') || (g === 'patient' && v.role === 'clinician')) swaps++
        return `V${i + 1} ${v.role}: ✗ ${g}`
      })
      rows.push(`| ${name} | ${marks.join(' · ')} | ${s.toFixed(1)} |`)
      writeFileSync(join(out, `voices-${name.replace('/', '-')}.raw.txt`), `${voicePrompt(voices)}\n\n--- answer ---\n${raw}\n`)
      console.info('EVAL voices', rows.at(-1))
    }
    const total = right + wrong + none
    writeFileSync(join(out, 'voices.md'), [
      `# Per-voice role suggestion (feature 007 US3), ${new Date().toISOString().slice(0, 10)}`, '',
      `Model: \`${modelPath!.split(/[\\/]/).pop()}\`. ${cases.length} cases, ${total} voices.`, '',
      `- Right: ${right} (${Math.round((100 * right) / total)}%)`,
      `- Wrong: ${wrong} (Clinician ↔ Patient swapped: ${swaps})`,
      `- No suggestion (U): ${none}`,
      `- Seconds per consultation: ${(secs / cases.length).toFixed(1)}`, '',
      '| Case | Voices (expected: result) | Seconds |', '|---|---|---|', ...rows, '',
    ].join('\n'))
    expect(total).toBeGreaterThan(0)
  })
})
