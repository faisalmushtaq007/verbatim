#!/usr/bin/env node
// Checks the built verbatim-diarize before it ships (feature 007): it starts, it groups the two-reader fixture into two
// voices, and it makes an embedding of the catalog's size. The voice models come from the catalog (same pinned URLs
// and SHA-256 the app downloads), cached in native/.diarize-build/models; a build-time download only.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const catalog = JSON.parse(readFileSync(join(app, '..', 'catalog', 'catalog.json'), 'utf8'))
const d = catalog.diarization
const helper = join(app, 'resources', 'bin', process.platform === 'win32' ? 'verbatim-diarize.exe' : 'verbatim-diarize')
const models = join(app, 'native', '.diarize-build', 'models')
const fixture = join(app, 'test', 'fixtures', 'diarize', 'two-voices.wav')
const fail = (msg) => { console.error(`verbatim-diarize smoke test: ${msg}`); process.exit(1) }
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')

async function model(m) {
  const file = join(models, `${m.id}.onnx`)
  if (existsSync(file) && sha(file) === m.sha256) return file
  mkdirSync(models, { recursive: true })
  let res
  for (let i = 0; i < 4 && !res?.ok; i++) {
    if (i) await new Promise((r) => setTimeout(r, 2000 * i))
    res = await fetch(m.url).catch(() => undefined)
  }
  if (!res?.ok) fail(`${m.url} could not be fetched`)
  writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  if (sha(file) !== m.sha256) { rmSync(file); fail(`${m.id}: checksum is wrong`) }
  return file
}

/** 16-bit PCM wav → float32 samples, as `verbatim-audio decode` hands the helper */
function pcm(wav) {
  const b = readFileSync(wav)
  const data = b.indexOf('data', 12)
  const n = b.readUInt32LE(data + 4) / 2
  const out = Buffer.alloc(n * 4)
  for (let i = 0; i < n; i++) out.writeFloatLE(b.readInt16LE(data + 8 + i * 2) / 32768, i * 4)
  return out
}
const lines = (stdout) => stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l))

const version = spawnSync(helper, ['--version'], { encoding: 'utf8' })
if (version.status !== 0 || !/^verbatim-diarize 1 sherpa-onnx /.test(version.stdout)) fail(`--version: ${version.stderr || version.stdout}`)
console.log(version.stdout.trim())

const seg = await model(d.segmentation), emb = await model(d.embedding)
const audio = pcm(fixture)
const grouped = spawnSync(helper, ['diarize', '--segmentation', seg, '--embedding', emb, '--threads', '2',
  '--cluster-threshold', String(d.thresholds.cluster), '--min-region-ms', String(d.thresholds.minRegionMs), '--centroids'],
{ input: audio, encoding: 'utf8', maxBuffer: 64 << 20 })
if (grouped.status !== 0) fail(`diarize exited ${grouped.status}: ${grouped.stderr}`)
const out = lines(grouped.stdout)
const done = out.at(-1)
if (done?.type !== 'done') fail('diarize did not finish with a done line')
if (done.voices !== 2) fail(`expected 2 voices in the two-reader fixture, found ${done.voices}`)
const centroids = out.filter((l) => l.type === 'centroid')
if (centroids.length !== 2 || centroids.some((c) => c.vector.length !== d.embedding.dims)) fail('centroids missing or the wrong size')
console.log(`diarize: ${done.voices} voices, ${out.filter((l) => l.type === 'region').length} regions, ${done.elapsedMs} ms for ${done.audioMs} ms of audio`)

const embedded = spawnSync(helper, ['embed', '--embedding', emb, '--threads', '2'], { input: audio, encoding: 'utf8', maxBuffer: 16 << 20 })
if (embedded.status !== 0) fail(`embed exited ${embedded.status}: ${embedded.stderr}`)
const e = lines(embedded.stdout)[0]
if (e?.type !== 'embedding' || e.dims !== d.embedding.dims || e.vector.length !== e.dims) fail('embed gave no embedding of the catalog size')
console.log(`embed: ${e.dims} dims, ${e.speechMs} ms speech, snr ${e.snr} dB`)

const short = spawnSync(helper, ['embed', '--embedding', emb], { input: Buffer.alloc(4000), encoding: 'utf8' })
if (short.status !== 4) fail(`under a second of audio should exit 4, exited ${short.status}`)
console.log('verbatim-diarize smoke test passed')
