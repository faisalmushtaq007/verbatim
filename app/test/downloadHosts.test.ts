import { expect, it } from 'vitest'
import catalog from '../../catalog/catalog.json'
import { CATALOG_HOSTS, CATALOG_URLS, catalogUrls, DOWNLOAD_HOSTS, isDownloadHost, REDIRECT_HOSTS } from '../src/shared/downloadHosts'

it('collects every model URL in the catalog', () => {
  const urls = catalogUrls(catalog)
  expect(urls.length).toBeGreaterThanOrEqual(14)
  expect(urls).toContain(catalog.embedding.url)
  expect(urls).toContain(catalog.parakeet.url)
  for (const a of catalog.asr) expect(CATALOG_URLS.has(a.url)).toBe(true)
})

it('every catalog URL is https on an allowlisted catalog host', () => {
  for (const url of CATALOG_URLS) {
    const u = new URL(url)
    expect(u.protocol).toBe('https:')
    expect(CATALOG_HOSTS).toContain(u.hostname)
    expect(isDownloadHost(u.hostname)).toBe(true)
  }
})

it('the allowlist is exact names only: no wildcards, look-alikes or addresses', () => {
  for (const h of DOWNLOAD_HOSTS) expect(h).toMatch(/^[a-z0-9.-]+$/)
  expect(DOWNLOAD_HOSTS).toEqual([...new Set([...CATALOG_HOSTS, ...REDIRECT_HOSTS])])
  for (const bad of ['evil.huggingface.co.attacker.com', 'huggingface.co.evil', 'xhuggingface.co', 'evil.hf.co', 'cdn.hf.co', '104.16.0.34', '[::1]', 'localhost', ''])
    expect(isDownloadHost(bad)).toBe(false)
  expect(isDownloadHost('HuggingFace.co')).toBe(true)
})
