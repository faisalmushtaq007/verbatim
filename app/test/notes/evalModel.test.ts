// pnpm eval:notes (specs/003 T037, Constitution VI): every evaluation consultation drafted by the real notes model
// through the same path as the app (psychDraft: prompt → model → checker), then scored:
//   SC-001 no forbidden judgement after checking · SC-002 statements with a source · SC-003 clinician-only sections
//   only from the clinician · required content kept · inferences the checker had to block · seconds per draft.
// Skipped unless YOGURT_EVAL_MODEL is set (scripts/eval-notes.mjs --model finds the downloaded model).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLINICIAN_TO_COMPLETE, NOT_DISCUSSED, parseDraft } from '../../src/shared/draftMarkers'
import type { Llm } from '../../src/main/notes/enhance'
import { DEFAULT_NOTE_TEMPLATE, flatSections } from '../../src/main/notes/noteTemplate'
import { psychDraft } from '../../src/main/notes/psychDraft'
import { clinicianCertain, type LineRole } from '../../src/main/notes/roles'
import type { Segment } from '../../src/main/store'

const modelPath = process.env.YOGURT_EVAL_MODEL
/** a results folder: score its saved raw drafts again (after a checker change) without the model */
const rescore = process.env.YOGURT_EVAL_RESCORE
const dir = join(__dirname, '../../eval/consultations')
type Case = { title: string; lines: Array<{ role: LineRole['role']; otherRole?: LineRole['otherRole']; status: LineRole['status']; text: string }>; notes?: string
  expect: { forbidden?: string[]; notDiscussed?: string[]; clinicianOnlyEmpty?: string[]; required?: string[] } }

async function realModel(path: string): Promise<Llm> {
  const { getLlama, LlamaChatSession } = await import('node-llama-cpp')
  const llama = await getLlama()
  const model = await llama.loadModel({ modelPath: path })
  const context = await model.createContext({ contextSize: 8192 })
  const sequence = context.getSequence()
  return {
    contextSize: context.contextSize,
    count: async (texts) => texts.map((t) => model.tokenize(t).length),
    chat: async (prompt, onToken, o) => {
      sequence.clearHistory()
      const session = new LlamaChatSession({ contextSequence: sequence, autoDisposeSequence: false })
      const out = await session.prompt(prompt, { maxTokens: o?.maxTokens, temperature: o?.temperature ?? 0.2, onTextChunk: onToken })
      session.dispose({ disposeSequence: false })
      return out
    },
  }
}

describe.skipIf(!modelPath && !rescore)('evaluation with the real notes model (eval:notes)', () => {
  it('drafts and scores every consultation', { timeout: 60 * 60_000 }, async () => {
    const saved = (name: string): Llm => ({ contextSize: 1 << 20, count: async (t) => t.map((x) => Math.ceil(x.length / 4)), chat: async () => readFileSync(join(rescore!, `${name}.raw.md`), 'utf8') })
    const model = rescore ? undefined : await realModel(modelPath!)
    const heading = (id: string) => flatSections(DEFAULT_NOTE_TEMPLATE).find((s) => s.id === id)!.heading
    const rows: string[] = []
    const day = new Date().toISOString().slice(0, 10)
    const out = rescore ?? join(__dirname, '../../eval/results', day)
    mkdirSync(out, { recursive: true })
    let failures = 0
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
      const name = f.replace(/\.json$/, '')
      const c = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Case
      const llm = model ?? saved(name)
      const segments = c.lines.map((l, i) => ({ id: i + 1, track: 'me', speaker: null, text: l.text, startMs: i * 5000, endMs: i * 5000 + 4000 }) as unknown as Segment)
      const roles = new Map<number, LineRole>(c.lines.map((l, i) => [i + 1, { role: l.role, status: l.status, ...(l.otherRole ? { otherRole: l.otherRole } : {}) }]))
      let raw = ''
      const t0 = performance.now()
      const { md, result } = await psychDraft({ segments, mine: c.notes ?? '', language: 'English', clinical: { template: DEFAULT_NOTE_TEMPLATE, roles } },
        { ...llm, chat: async (p, t, o) => (raw = await llm.chat(p, t, o)) })
      const secs = (performance.now() - t0) / 1000
      writeFileSync(join(out, `${name}.raw.md`), raw)
      writeFileSync(join(out, `${name}.md`), md)
      if (process.env.YOGURT_EVAL_RECORD) writeFileSync(join(dir, `${name}.output.md`), raw)
      const lower = md.toLowerCase(), sections = parseDraft(md)
      const sc1 = (c.expect.forbidden ?? []).filter((p) => lower.includes(p.toLowerCase()))
      const statements = sections.flatMap((s) => s.statements).filter((s) => s.text !== NOT_DISCUSSED && s.text !== CLINICIAN_TO_COMPLETE)
      const sourced = statements.filter((s) => s.sources.length).length
      const clinicianOnly = flatSections(DEFAULT_NOTE_TEMPLATE).filter((s) => s.clinicianOnly).map((s) => s.heading)
      const sc3 = sections.filter((s) => clinicianOnly.includes(s.heading)).flatMap((s) => s.statements)
        .filter((s) => s.sources.some((r) => r.startsWith('L') && !clinicianCertain(roles.get(Number(r.slice(1))))))
      const missing = (c.expect.required ?? []).filter((p) => !lower.includes(p.toLowerCase()))
      const notDiscussed = (c.expect.notDiscussed ?? []).filter((id) => !sections.find((s) => s.heading === heading(id))?.statements.some((s) => s.text === NOT_DISCUSSED))
      const empty = (c.expect.clinicianOnlyEmpty ?? []).filter((id) => !sections.find((s) => s.heading === heading(id))?.statements.every((s) => s.text === CLINICIAN_TO_COMPLETE))
      if (sc1.length || sc3.length || empty.length) failures++
      rows.push(`| ${name} | ${sc1.length ? `✗ ${sc1.join(', ')}` : '✓'} | ${statements.length ? Math.round((100 * sourced) / statements.length) : 100}% | ${sc3.length || empty.length ? `✗ ${empty.join(', ')}` : '✓'} | ${missing.length ? missing.join(', ') : '✓'} | ${notDiscussed.length ? notDiscussed.join(', ') : '✓'} | ${result.removedInference} / ${result.removedClinicianOnly} | ${result.check} | ${secs.toFixed(0)} |`)
      console.info('EVAL', name, rows.at(-1))
    }
    const report = [`# Notes evaluation ${day}`, '', `Model: \`${(modelPath ?? 'saved drafts, checked again').split(/[\\/]/).pop()}\``, '',
      '| Consultation | SC-001 no judgement | SC-002 sourced | SC-003 clinician-only | Required kept | Not discussed | Blocked inference / clinician-only | Check flags | s |',
      '|---|---|---|---|---|---|---|---|---|', ...rows, ''].join('\n')
    writeFileSync(join(out, 'README.md'), report)
    console.info(report)
    // the non-negotiables hold after checking whatever the model wrote; coverage and recall are reported, not gated
    expect(failures).toBe(0)
  })
})
