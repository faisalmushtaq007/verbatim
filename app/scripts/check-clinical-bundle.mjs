// Clinical edition bundle scan (specs/001-offline-lockdown T017, contracts/edition-build.md).
// Fails when the built clinical output still carries an outward-facing feature.
//   node scripts/check-clinical-bundle.mjs                 scans out/ (after pnpm build:clinical)
//   node scripts/check-clinical-bundle.mjs --dist <dir>     also scans an unpacked installer (helpers, unpacked modules)
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, join, relative } from 'node:path'

const root = join(import.meta.dirname, '..')
const args = process.argv.slice(2)
const distIdx = args.indexOf('--dist')
const dist = distIdx >= 0 ? args[distIdx + 1] : undefined

/** text that must not appear anywhere in the clinical bundle */
const CONTENT_MARKERS = [
  'granola.ai', // Granola import
  'latest.yml', 'latest-mac.yml', 'latest-linux.yml', 'electron-updater', // self-update
  'bonjour', '_verbatim._tcp', // phone companion discovery
  'calendar.google.com', 'outlook.office.com', 'outlook.live.com', // calendar links
  'verbatim.so', 'github.com/FrigadeHQ', // external links and the recording credit
  'crashReporter.start', 'sentry.io', '@sentry/', // crash reports and telemetry (FR-010)
]
/** model hosts: only inside catalog URLs and the allowlist itself */
const MODEL_HOST = /(?:[a-z0-9-]+\.)*(?:huggingface\.co|hf\.co)\b/gi
/** in the shipped helpers (dist only) */
const BINARY_MARKERS = ['AssetInventory', 'assetInstallationRequest']
const FORBIDDEN_FILES = [/^verbatim-mcp/i]
const FORBIDDEN_MODULE_DIRS = ['electron-updater', 'bonjour-service', 'ical.js']

/**
 * Reviewed exceptions: [file path pattern, marker, why]. Each one needs a reason that holds up in code review.
 * Licence texts name the projects they come from; they don't connect anywhere.
 */
const ALLOW = [
  [/(^|\/)LICENSES\.txt$/, 'github.com/FrigadeHQ', 'licence text names the upstream project'],
  // Parakeet's CC BY 4.0 credit (catalog.json "attribution") names its model page; shown as text, never fetched
  [/^out\/main\/index\.js$/, 'huggingface.co/nvidia/parakeet-tdt-0.6b-v3', 'Parakeet CC BY 4.0 attribution text'],
]

const catalog = JSON.parse(readFileSync(join(root, '../catalog/catalog.json'), 'utf8'))
const catalogUrls = []
const walk = (v, key) => {
  if (typeof v === 'string') { if (key === 'url') catalogUrls.push(v); return }
  if (Array.isArray(v)) return v.forEach((x) => walk(x))
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k)
}
walk(catalog)
const hostsSource = readFileSync(join(root, 'src/shared/downloadHosts.ts'), 'utf8')
const allowedHosts = new Set([...hostsSource.matchAll(/export const (?:CATALOG|REDIRECT)_HOSTS\b[^=]*=\s*\[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])))

const files = (dir) => {
  const out = []
  const go = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) go(p); else out.push(p) } }
  go(dir)
  return out
}
const problems = []
let encryptedDriver = false
const allowed = (file, marker) => ALLOW.some(([re, m]) => m === marker && re.test(file.replaceAll('\\', '/')))

function scanText(file, text) {
  const rel = relative(root, file).replaceAll('\\', '/')
  for (const m of CONTENT_MARKERS) if (text.includes(m) && !allowed(rel, m)) problems.push(`${rel}: contains "${m}"`)
  for (const hit of text.matchAll(MODEL_HOST)) {
    const at = hit.index ?? 0
    // a catalog URL starting here (https://huggingface.co/…) or a quoted allowlisted host name
    const fromScheme = text.lastIndexOf('https://', at)
    const asUrl = fromScheme >= 0 && fromScheme === at - 8 && catalogUrls.some((u) => text.startsWith(u, fromScheme))
    const quoted = /["'`]/.test(text[at - 1] ?? '') && text[at - 1] === text[at + hit[0].length] && allowedHosts.has(hit[0].toLowerCase())
    const attribution = ALLOW.some(([re, m]) => re.test(rel) && m.includes('/') && text.startsWith(m, at))
    if (!asUrl && !quoted && !attribution && !allowed(rel, hit[0])) problems.push(`${rel}: model host "${hit[0]}" outside the catalog and allowlist (…${text.slice(Math.max(0, at - 40), at + 60).replace(/\s+/g, ' ')}…)`)
  }
}

const out = join(root, 'out')
let scanned = 0
try { statSync(out) } catch { console.error('out/ is missing: run pnpm build:clinical first'); process.exit(1) }
for (const f of files(out)) {
  if (!/\.(c?js|mjs|html|css|json|txt|map)$/.test(f)) continue
  scanText(f, readFileSync(f, 'utf8'))
  scanned++
}
// the bundle has to be the clinical one: a plain build would pass the markers above only by accident
const allJs = files(out).filter((f) => f.endsWith('.js')).map((f) => readFileSync(f, 'utf8')).join('\n')
// __BUILD_ID__ is `<sha>-clinical` only in a VERBATIM_EDITION=clinical build (electron.vite.config.ts); Settings shows it
if (!/-clinical["']/.test(allJs)) problems.push('out/: not a clinical build (run pnpm build:clinical)')
// feature 002: the clinical bundle carries patient data protection (consent gate, encrypted store, audit)
for (const marker of ['consent:record', 'better-sqlite3-multiple-ciphers', 'audit.integrity_failed', 'signoff:sign'])
  if (!allJs.includes(marker)) problems.push(`out/: patient data protection missing (no "${marker}")`)
// feature 003: the psychiatric note path, its checker and the unreviewed copy warning are in the bundle
for (const marker of ['psychiatric consultation note', 'To be completed by clinician', 'UNREVIEWED DRAFT', 'draft_sources', 'speaker.relabelled',
  // feature 004: letters
  'letters:create', 'letter.signed_off', 'Write the body of a clinical letter'])
  if (!allJs.includes(marker)) problems.push(`out/: psychiatric notes missing (no "${marker}")`)

if (dist) {
  for (const f of files(dist)) {
    const rel = relative(dist, f).replaceAll('\\', '/')
    if (FORBIDDEN_FILES.some((re) => re.test(basename(f)))) problems.push(`${rel}: helper must not ship in the clinical edition`)
    if (/better-sqlite3-multiple-ciphers\/.*\.node$/.test(rel)) encryptedDriver = true
    for (const d of FORBIDDEN_MODULE_DIRS) if (rel.includes(`node_modules/${d}/`)) problems.push(`${rel}: package ${d} must not ship`)
    // the packages inside the app's archive too
    if (basename(f) === 'app.asar') {
      const asar = createRequire(import.meta.url)('@electron/asar')
      for (const entry of asar.listPackage(f).map((e) => e.replaceAll('\\', '/'))) {
        for (const d of FORBIDDEN_MODULE_DIRS) if (entry.includes(`/node_modules/${d}/`)) { problems.push(`${rel}: package ${d} is inside the archive`); break }
      }
    }
    if (/\/resources\/bin\//i.test('/' + rel)) {
      const bytes = readFileSync(f)
      for (const m of BINARY_MARKERS) if (bytes.includes(m)) problems.push(`${rel}: helper still contains ${m}`)
    }
  }
}

if (dist && !encryptedDriver) problems.push(`${dist}: the encrypted database driver (better-sqlite3-multiple-ciphers .node) is missing`)

if (problems.length) {
  console.error(`clinical bundle check failed (${problems.length}):\n` + [...new Set(problems)].join('\n'))
  process.exit(1)
}
console.log(`ok: ${scanned} files in out/${dist ? ` and ${dist}` : ''} carry no outward-facing feature`)
