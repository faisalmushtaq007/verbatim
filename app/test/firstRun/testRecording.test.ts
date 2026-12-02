import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createTestRecording, TEST_MAX_MS, type ClipCapture } from '../../src/main/firstRun/testRecording'
import type { StepResult } from '../../src/shared/setup'

function harness(o: { busy?: boolean; mic?: boolean; says?: string } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'testrec-'))
  const dir = join(root, 'setup-test')
  const audits: string[] = []
  const results: StepResult[] = []
  const timers: Array<() => void> = []
  let pcm: ((track: 'me' | 'them', ms: number, s: Float32Array) => void) | undefined
  let heardSamples = 0
  const cap: ClipCapture = { on: (_e, fn) => { pcm = fn }, stop: async () => {} }
  const t = createTestRecording({
    dir,
    startCapture: (d) => { mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'mic.wav'), 'audio'); return cap },
    transcribe: async (s) => { heardSamples = s.length; return o.says ?? 'Testing one two three' },
    busy: () => !!o.busy, micAllowed: async () => o.mic !== false,
    audit: (a) => { audits.push(a) }, result: (r) => { results.push(r) },
    now: () => 7, setTimer: (fn) => { timers.push(fn); return timers.length }, clearTimer: () => {},
  })
  return { t, root, dir, audits, results, timers, feed: (track: 'me' | 'them', n: number) => pcm?.(track, 0, new Float32Array(n).fill(0.1)), heard: () => heardSamples }
}

describe('setup test recording (FR-015, research §6)', () => {
  it('will not start until the clinician confirms they are alone', async () => {
    const h = harness()
    expect(await h.t.start(undefined)).toEqual({ ok: false, reason: 'TEST_UNCONFIRMED' })
    expect(await h.t.start({ confirmedAlone: false })).toEqual({ ok: false, reason: 'TEST_UNCONFIRMED' })
    expect(await h.t.start({ confirmedAlone: 'yes' })).toEqual({ ok: false, reason: 'TEST_UNCONFIRMED' })
    expect(h.audits).toEqual([])
    expect(await h.t.start({ confirmedAlone: true })).toEqual({ ok: true })
    expect(h.audits).toEqual(['setup.test_confirmed'])
  })

  it('is refused during a consultation, and without the microphone', async () => {
    expect(await harness({ busy: true }).t.start({ confirmedAlone: true })).toEqual({ ok: false, reason: 'TEST_BUSY' })
    expect(await harness({ mic: false }).t.start({ confirmedAlone: true })).toEqual({ ok: false, reason: 'MIC_DENIED' })
  })

  it('reads the microphone only, at most 30 s, and leaves no files', async () => {
    const h = harness()
    await h.t.start({ confirmedAlone: true })
    expect(existsSync(h.dir)).toBe(true)
    h.feed('them', 16_000)
    h.feed('me', 16_000 * 20)
    h.feed('me', 16_000 * 20)
    const r = await h.t.stop()
    expect(r).toEqual({ transcript: 'Testing one two three', heard: true })
    expect(h.heard()).toBe(TEST_MAX_MS * 16)
    expect(h.results).toEqual([{ status: 'passed', checkedAt: 7 }])
    expect(existsSync(h.dir)).toBe(false)
    expect(readdirSync(h.root)).toEqual([])
    h.t.discard()
    expect(h.t.transcript()).toBeUndefined()
  })

  it('stops by itself after 30 s', async () => {
    const h = harness()
    await h.t.start({ confirmedAlone: true })
    expect(h.t.recording()).toBe(true)
    h.timers[0]()
    await new Promise((r) => setTimeout(r, 0))
    expect(h.t.recording()).toBe(false)
  })

  it('silence is "no speech", and a skip is recorded', async () => {
    const h = harness({ says: ' ' })
    await h.t.start({ confirmedAlone: true })
    h.feed('me', 16_000)
    expect(await h.t.stop()).toEqual({ transcript: '', heard: false })
    expect(h.results.at(-1)).toEqual({ status: 'failed', checkedAt: 7, reason: 'NO_SPEECH' })
    expect(h.t.skip()).toEqual({ status: 'skipped', checkedAt: 7 })
  })
})
