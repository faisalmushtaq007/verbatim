import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { defaultThreads, DiarizeError, lineParser, runDiarize, type SpawnLike } from '../../src/main/diarize/helper'

const models = { segmentation: '/m/seg.onnx', embedding: '/m/emb.onnx' }
const thresholds = { cluster: 0.5, minRegionMs: 300, confident: 0.2, enrolMatch: 0.6, enrolMargin: 0.1 }

/** a stand-in for the helper process: says the given stdout, then exits with code */
function stub(out: string[], code: number | null = 0, o: { hang?: boolean } = {}) {
  const calls: { args: string[]; stdin: Buffer[] }[] = []
  const spawn: SpawnLike = (_cmd, args) => {
    const p = new EventEmitter() as EventEmitter & ReturnType<SpawnLike>
    const stdin = new PassThrough(), stdout = new PassThrough(), stderr = new PassThrough()
    const call = { args, stdin: [] as Buffer[] }
    calls.push(call)
    stdin.on('data', (b: Buffer) => call.stdin.push(b))
    Object.assign(p, { stdin, stdout, stderr, pid: 4242, kill: vi.fn(() => { setImmediate(() => p.emit('exit', null, 'SIGTERM')); return true }) })
    stdin.on('finish', () => {
      if (o.hang) return
      for (const l of out) stdout.write(l)
      stdout.end()
      setImmediate(() => p.emit('exit', code, null))
    })
    return p
  }
  return { spawn, calls }
}
async function* pcm(...lens: number[]) { for (const n of lens) yield new Float32Array(n).fill(0.25) }
const run = (s: ReturnType<typeof stub>, over: Partial<Parameters<typeof runDiarize>[0]> = {}) =>
  runDiarize({ bin: '/bin/verbatim-diarize', pcm: pcm(16000, 8000), models, thresholds, threads: 2, spawn: s.spawn, setPriority: () => {}, ...over })

describe('verbatim-diarize client (contracts/diarize-helper.md)', () => {
  it('parses every line type, ignores unknown ones, and keeps a line split across chunks', () => {
    const p = lineParser()
    p.push('{"type":"progress","stage":"grouping","percent":40}\n{"type":"region","startMs":0,"endMs":1500,"voi')
    p.push('ce":1,"overlap":false,"confidence":0.9}\n{"type":"surprise","x":1}\nnot json\n')
    p.push('{"type":"centroid","voice":1,"vector":[0.6,0.8]}\n{"type":"done","voices":1,"audioMs":2000,"elapsedMs":90}')
    const r = p.end()
    expect(r.progress).toEqual([40])
    expect(r.regions).toEqual([{ startMs: 0, endMs: 1500, voice: 1, overlap: false, confidence: 0.9 }])
    expect(r.centroids).toEqual([{ voice: 1, vector: [0.6, 0.8] }])
    expect(r.done).toEqual({ voices: 1, audioMs: 2000, elapsedMs: 90 })
  })

  it('rejects regions that break the contract instead of trusting them', () => {
    const p = lineParser()
    p.push('{"type":"region","startMs":900,"endMs":100,"voice":1,"overlap":false,"confidence":0.9}\n')
    p.push('{"type":"region","startMs":0,"endMs":100,"voice":9,"overlap":false,"confidence":0.9}\n')
    p.push('{"type":"region","startMs":0,"endMs":100,"voice":"1","overlap":false,"confidence":0.9}\n')
    p.push('{"type":"region","startMs":0,"endMs":100,"voice":0,"overlap":true}\n')
    expect(p.end().regions).toEqual([{ startMs: 0, endMs: 100, voice: 0, overlap: true, confidence: -2 }])
  })

  it('runs the helper with the catalog models and thresholds, streams the audio in, and gives back what it found', async () => {
    const s = stub(['{"type":"progress","stage":"grouping","percent":50}\n', '{"type":"region","startMs":0,"endMs":1400,"voice":1,"overlap":false,"confidence":0.8}\n',
      '{"type":"centroid","voice":1,"vector":[1,0]}\n{"type":"done","voices":1,"audioMs":1500,"elapsedMs":40}\n'])
    const progress: number[] = []
    const r = await run(s, { centroids: true, onProgress: (n) => progress.push(n) })
    expect(r).toEqual({ regions: [{ startMs: 0, endMs: 1400, voice: 1, overlap: false, confidence: 0.8 }], centroids: [{ voice: 1, vector: [1, 0] }], voices: 1, audioMs: 1500, elapsedMs: 40 })
    expect(progress).toEqual([50])
    expect(s.calls[0].args).toEqual(['diarize', '--segmentation', '/m/seg.onnx', '--embedding', '/m/emb.onnx', '--threads', '2',
      '--cluster-threshold', '0.5', '--min-region-ms', '300', '--max-voices', '6', '--centroids'])
    expect(Buffer.concat(s.calls[0].stdin).length).toBe((16000 + 8000) * 4)
  })

  it('passes the merge thresholds when the catalog has them (research: merging one voice split in two)', async () => {
    const s = stub(['{"type":"done","voices":0,"audioMs":1500,"elapsedMs":40}\n'])
    await run(s, { thresholds: { ...thresholds, merge: 0.7, fold: 0.45, minVoiceMs: 8000 } })
    expect(s.calls[0].args.slice(-6)).toEqual(['--merge-threshold', '0.7', '--fold-threshold', '0.45', '--min-voice-ms', '8000'])
  })

  it('a helper that stops without its done line, or with an error code, has failed; a model that will not load says so', async () => {
    await expect(run(stub(['{"type":"region","startMs":0,"endMs":1400,"voice":1,"overlap":false,"confidence":0.8}\n']))).rejects.toMatchObject({ reason: 'helper-failed' })
    await expect(run(stub([], 5))).rejects.toMatchObject({ reason: 'helper-failed' })
    await expect(run(stub([], 3))).rejects.toMatchObject({ reason: 'model-unverified' })
    await expect(run(stub([], 4))).rejects.toMatchObject({ reason: 'no-recording' })
    const failed = await run(stub([], 2)).catch((e) => e)
    expect(failed).toBeInstanceOf(DiarizeError)
  })

  it('stopping it kills the helper and says cancelled', async () => {
    const s = stub([], 0, { hang: true })
    const ac = new AbortController()
    const p = run(s, { signal: ac.signal })
    await vi.waitFor(() => expect(s.calls).toHaveLength(1))
    ac.abort()
    await expect(p).rejects.toMatchObject({ reason: 'cancelled' })
  })

  it('runs below normal priority, lowest during a recording; leaves two cores for the rest of the computer', async () => {
    const set = vi.fn()
    await run(stub(['{"type":"done","voices":0,"audioMs":1500,"elapsedMs":1}\n']), { setPriority: set })
    await run(stub(['{"type":"done","voices":0,"audioMs":1500,"elapsedMs":1}\n']), { setPriority: set, lowest: true })
    expect(set.mock.calls).toEqual([[4242, 10], [4242, 19]])
    expect(defaultThreads(4)).toBe(2)
    expect(defaultThreads(2)).toBe(1)
    expect(defaultThreads(16)).toBe(14)
  })
})
