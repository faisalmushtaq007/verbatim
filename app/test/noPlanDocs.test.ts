import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

// Plans, specs and agent notes are for working on Verbatim, not for the public repo.
const notAllowed = [
  /(^|\/)docs\/superpowers\//i,
  /(^|\/)(plans?|specs?)\/[^/]+\.md$/i,
  /-(plan|design|spec)\.md$/i,
  /(^|\/)(AGENTS|CLAUDE)\.md$/i,
]

// This fork (the psychiatric scribe) is run with Spec Kit: its root CLAUDE.md points agents at the current feature's
// plan (specs/<feature>/plan.md, which this check already leaves alone), so it stays tracked.
const forkAllowed = new Set(['CLAUDE.md'])
// its evaluation set names cases after what they test ("clinician-impression-plan"): results, not plans
const evaluation = /^app\/eval\//

export function planDocs(paths: string[]): string[] {
  return paths.filter((p) => !forkAllowed.has(p) && !evaluation.test(p) && notAllowed.some((re) => re.test(p)))
}

describe('no plan documents in the repo', () => {
  it('spots plans, specs and agent notes', () => {
    expect(planDocs([
      'docs/superpowers/specs/2026-11-20-ios-companion-design.md',
      'docs/superpowers/plans/2026-11-20-ios-companion.md',
      'docs/plans/launch.md',
      'notes/calendar-design.md',
      'AGENTS.md',
      'app/CLAUDE.md',
    ])).toHaveLength(6)
  })

  it('leaves normal docs and test files alone', () => {
    expect(planDocs([
      'README.md',
      'docs/connect-ai-apps.md',
      'app/e2e/speakerColors.spec.ts',
      'app/src/shared/specs.ts',
      'site/app/privacy.md',
      'app/eval/results/2026-12-02/clinician-impression-plan.md',
    ])).toEqual([])
  })

  it('finds none in the files git tracks', () => {
    const tracked = execFileSync('git', ['ls-files'], { cwd: `${__dirname}/../..`, encoding: 'utf8' }).split('\n').filter(Boolean)
    expect(planDocs(tracked)).toEqual([])
  })
})
