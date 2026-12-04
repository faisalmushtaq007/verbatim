// Feature 007 T059 (FR-002, Constitution I): verbatim-diarize never touches the network. The helper and the libraries
// shipped beside it import no socket functions at all, and while it groups a real recording with the real voice models
// it holds no socket. Needs the built helper (pnpm native) and the catalog's models (node scripts/diarize-smoke.mjs);
// skipped without them. Linux (nm and /proc); the app's own egress guard covers every platform (guard.test.ts).
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, readlinkSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runDiarize, runEmbed } from '../../src/main/diarize/helper'

const app = join(__dirname, '../..')
const bin = join(app, 'resources', 'bin', 'verbatim-diarize')
const catalog = JSON.parse(readFileSync(join(app, '..', 'catalog', 'catalog.json'), 'utf8'))
const models = join(app, 'native', '.diarize-build', 'models')
const seg = join(models, `${catalog.diarization.segmentation.id}.onnx`)
const emb = join(models, `${catalog.diarization.embedding.id}.onnx`)
const hasNm = spawnSync('nm', ['--version']).status === 0
const linux = process.platform === 'linux'

const NETWORK = /^(socket|socketpair|connect|bind|listen|accept4?|getaddrinfo|gethostbyname2?|sendto|sendmsg|recvfrom|recvmsg)(@.*)?$/

describe.skipIf(!linux || !existsSync(bin))('verbatim-diarize makes no connections (FR-002)', () => {
  it.skipIf(!hasNm)('the helper and its libraries import no socket functions', () => {
    const files = [bin, ...readdirSync(join(app, 'resources', 'bin')).filter((f) => /sherpa|onnxruntime/.test(f)).map((f) => join(app, 'resources', 'bin', f))]
    for (const f of files) {
      const out = spawnSync('nm', ['-D', '--undefined-only', f], { encoding: 'utf8' }).stdout
      const used = out.split('\n').map((l) => l.trim().split(/\s+/).pop() ?? '').filter((s) => NETWORK.test(s))
      expect(used, f).toEqual([])
    }
  })

  it.skipIf(!existsSync(seg) || !existsSync(emb))('grouping and enrolment with the real models hold no socket', { timeout: 120_000 }, async () => {
    const b = readFileSync(join(app, 'test', 'fixtures', 'diarize', 'two-voices.wav'))
    const data = b.indexOf('data', 12), n = b.readUInt32LE(data + 4) / 2
    const samples = new Float32Array(n)
    for (let i = 0; i < n; i++) samples[i] = b.readInt16LE(data + 8 + i * 2) / 32768
    const pcm = async function* () { yield samples }
    const sockets: string[] = []
    let looked = 0
    const watch = (pid: number) => {
      const look = () => {
        // 0–2 are the app's own stdio pipes (Node makes them as a local socketpair); anything else would be the helper's
        try { for (const fd of readdirSync(`/proc/${pid}/fd`).filter((f) => Number(f) > 2)) { looked++; try { const l = readlinkSync(`/proc/${pid}/fd/${fd}`); if (l.startsWith('socket:')) sockets.push(l) } catch { /* closed */ } } } catch { /* ended */ }
      }
      look()
      const t = setInterval(look, 20)
      setTimeout(() => clearInterval(t), 60_000).unref()
    }
    const r = await runDiarize({ bin, pcm: pcm(), models: { segmentation: seg, embedding: emb }, thresholds: catalog.diarization.thresholds, centroids: true, threads: 2, setPriority: watch })
    expect(r.voices).toBe(2)
    await runEmbed({ bin, pcm: pcm(), embedding: emb, threads: 2, setPriority: watch })
    expect(looked).toBeGreaterThan(0)
    expect(sockets).toEqual([])
  })
})
