// The only places the clinical edition may connect to (constitution v2.0.0 Principle I, contracts/model-downloads.md):
// the model URLs in the bundled catalog and the hosts those URLs redirect to. Exact names only, no wildcards.
// REDIRECT_HOSTS comes from scripts/trace-download-hosts.mjs (2026-12-01: every catalog URL answered with one 302 to
// the CDN host below, then 206). Hugging Face may pick another CDN host for another region: run the trace from the
// hospital's network before deployment and add what it prints here, reviewed in code review.
import catalog from '../../../catalog/catalog.json'

/** hosts the catalog's model URLs may use (scripts/check-download-hosts.mjs fails on any other) */
export const CATALOG_HOSTS: readonly string[] = ['huggingface.co']
export const REDIRECT_HOSTS: readonly string[] = ['us.aws.cdn.hf.co']
export const MAX_REDIRECTS = 5

/** every `url` string anywhere in a catalog (models' builds, asr, parakeet, embedding) */
export function catalogUrls(value: unknown): string[] {
  const out: string[] = []
  const walk = (v: unknown, key?: string) => {
    if (typeof v === 'string') { if (key === 'url') out.push(v); return }
    if (Array.isArray(v)) { for (const x of v) walk(x); return }
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k)
  }
  walk(value)
  return out
}

export const CATALOG_URLS: ReadonlySet<string> = new Set(catalogUrls(catalog))

export const DOWNLOAD_HOSTS: readonly string[] = [...new Set([...CATALOG_HOSTS, ...REDIRECT_HOSTS])]

/** exact host match: no suffixes, no IP addresses, no trailing dots */
export function isDownloadHost(host: string, hosts: readonly string[] = DOWNLOAD_HOSTS): boolean {
  const h = host.toLowerCase()
  return hosts.includes(h)
}
