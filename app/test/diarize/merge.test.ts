// verbatim-diarize's cluster merging (native/verbatim-diarize/merge.h): its C++ tests, compiled here with the system's
// compiler. Skipped where there is none (the Linux build machines have one).
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const cxx = ['c++', 'g++', 'clang++'].find((c) => spawnSync(c, ['--version']).status === 0)
const dir = join(__dirname, '../../native/verbatim-diarize')

describe.skipIf(!cxx)('verbatim-diarize merges the clusters one voice was split into', () => {
  it('passes merge_test.cpp', () => {
    const out = join(mkdtempSync(join(tmpdir(), 'merge-')), 'merge_test')
    const build = spawnSync(cxx!, ['-std=c++17', '-O1', '-Wall', '-o', out, join(dir, 'merge_test.cpp')], { encoding: 'utf8' })
    expect(build.stderr).toBe('')
    expect(build.status).toBe(0)
    const run = spawnSync(out, { encoding: 'utf8' })
    expect(run.stdout.trim()).toBe('ok')
  })
})
