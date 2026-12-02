// Release check (specs/002-patient-data-protection quickstart step 1, T050): searches every file in a profile for
// words from test consultations and for unencrypted audio. Exit 1 on any hit.
//   node scripts/scan-profile.mjs <userData folder> <word> [word…]
// Chromium's own caches are skipped (they hold no consultation data).
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const [dir, ...words] = process.argv.slice(2)
if (!dir || !words.length) { console.error('usage: node scripts/scan-profile.mjs <userData folder> <word> [word…]'); process.exit(2) }
const SKIP = /^(Cache|Code Cache|GPUCache|DawnGraphiteCache|DawnWebGPUCache|blob_storage|Crashpad|Shared Dictionary)$/
// file signatures of unencrypted audio: RIFF (wav), OggS (ogg), ftyp (m4a)
const AUDIO = ['RIFF', 'OggS', 'ftyp']
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (SKIP.test(e.name) ? [] : files(join(d, e.name))) : [join(d, e.name)]))
const hits = []
for (const f of files(dir)) {
  const b = readFileSync(f)
  for (const w of words) if (b.includes(w)) hits.push(`${relative(dir, f)}: contains "${w}"`)
  if (AUDIO.some((m) => b.subarray(0, 12).includes(m))) hits.push(`${relative(dir, f)}: unencrypted audio`)
}
if (hits.length) { console.error(`FAIL (${hits.length}):\n${hits.join('\n')}`); process.exit(1) }
console.log(`ok: nothing readable in ${files(dir).length} files`)
