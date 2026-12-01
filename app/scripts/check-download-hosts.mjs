// Fails when a catalog model URL is not https or its host is not allowlisted (T010, specs/001-offline-lockdown).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const catalog = JSON.parse(readFileSync(join(root, '../catalog/catalog.json'), 'utf8'))
const source = readFileSync(join(root, 'src/shared/downloadHosts.ts'), 'utf8')
// the arrays as written in the source: `export const NAME: readonly string[] = ['a', 'b']`
const listed = (name) => [...(source.match(new RegExp(`export const ${name}\\b[^=]*=\\s*\\[([^\\]]*)\\]`))?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1])
const allowedCatalogHosts = listed('CATALOG_HOSTS')
const redirects = listed('REDIRECT_HOSTS')

const urls = []
const walk = (v, key) => {
  if (typeof v === 'string') { if (key === 'url') urls.push(v); return }
  if (Array.isArray(v)) return v.forEach((x) => walk(x))
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k)
}
walk(catalog)

const problems = []
if (!urls.length) problems.push('no model URLs found in catalog/catalog.json')
const catalogHosts = new Set()
for (const u of urls) {
  let parsed
  try { parsed = new URL(u) } catch { problems.push(`not a URL: ${u}`); continue }
  if (parsed.protocol !== 'https:') problems.push(`not https: ${u}`)
  catalogHosts.add(parsed.hostname)
  if (!allowedCatalogHosts.includes(parsed.hostname)) problems.push(`host not in CATALOG_HOSTS (src/shared/downloadHosts.ts): ${u}`)
}
for (const h of [...allowedCatalogHosts, ...redirects]) if (h.includes('*') || !/^[a-z0-9.-]+$/.test(h)) problems.push(`redirect host must be an exact name: ${h}`)
if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
console.log(`ok: ${urls.length} catalog URLs on ${[...catalogHosts].join(', ')}; redirect hosts: ${redirects.join(', ') || 'none'}`)
