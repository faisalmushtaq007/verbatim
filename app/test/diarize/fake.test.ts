import { afterEach, describe, expect, it } from 'vitest'
import { fakeDiarize, fakeDiarizeHooks } from '../../src/main/diarize/fake'

const thresholds = { cluster: 0.5, minRegionMs: 300, confident: 0.2, enrolMatch: 0.6, enrolMargin: 0.1 }
async function* pcm() { yield new Float32Array(16000 * 15) }
const run = (o: { signal?: AbortSignal } = {}) => fakeDiarize({ pcm: pcm(), models: { segmentation: 's', embedding: 'e' }, thresholds, centroids: true, ...o })

describe('fake voice grouping (e2e stand-in)', () => {
  afterEach(() => fakeDiarizeHooks.reset())
  it('two voices, a voice change inside the first line, and an overlapped stretch', async () => {
    const r = await run()
    expect(r.voices).toBe(2)
    expect(r.audioMs).toBe(15000)
    expect(r.regions.some((x) => x.overlap)).toBe(true)
    expect(r.regions.find((x) => x.voice === 2)!.startMs).toBeLessThan(4000)
    expect(r.centroids).toHaveLength(2)
  })
  it('can be told one voice, to fail, or to take its time', async () => {
    fakeDiarizeHooks.oneVoice(true)
    expect((await run()).voices).toBe(1)
    fakeDiarizeHooks.fail('helper-failed')
    await expect(run()).rejects.toMatchObject({ reason: 'helper-failed' })
    fakeDiarizeHooks.fail(null); fakeDiarizeHooks.slow(10_000)
    const ac = new AbortController(); const p = run({ signal: ac.signal }); ac.abort()
    await expect(p).rejects.toMatchObject({ reason: 'cancelled' })
    expect(fakeDiarizeHooks.runs()).toBe(3)
  })
})
