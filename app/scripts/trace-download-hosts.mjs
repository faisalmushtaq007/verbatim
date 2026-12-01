// Prints every host the catalog's model URLs reach, following redirects by hand (T008, specs/001-offline-lockdown).
// Run on a networked machine (ideally the hospital's network) and pin new hosts in src/shared/downloadHosts.ts.
//   node scripts/trace-download-hosts.mjs [path/to/catalog.json]
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const file = process.argv[2] ?? join(import.meta.dirname, '../../catalog/catalog.json')
const urls = []
const walk = (v, key) => {
  if (typeof v === 'string') { if (key === 'url') urls.push(v); return }
  if (Array.isArray(v)) return v.forEach((x) => walk(x))
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k)
}
walk(JSON.parse(readFileSync(file, 'utf8')))

const hosts = new Set()
for (const start of urls) {
  let url = start
  const chain = []
  for (let hop = 0; hop <= 5; hop++) {
    const u = new URL(url)
    hosts.add(u.hostname)
    chain.push(u.hostname)
    const res = await fetch(url, { method: 'GET', redirect: 'manual', headers: { Range: 'bytes=0-0' } })
    await res.body?.cancel()
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
    if (!next) { chain.push(String(res.status)); break }
    url = new URL(next, url).toString()
  }
  console.log(`${new URL(start).pathname.split('/').pop()}: ${chain.join(' → ')}`)
}
console.log('\nhosts:', [...hosts].sort().join(', '))
