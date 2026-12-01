/**
 * The clinical edition's only way out (specs/001-offline-lockdown FR-001/FR-004, contracts/model-downloads.md):
 * model downloads, wrapped around the upstream download fetch (proxyAwareFetch) without changing setup.ts or
 * downloader.ts.
 *  - the first URL must be one of the bundled catalog's model URLs, exactly;
 *  - redirects are followed here, by hand, at most MAX_REDIRECTS times; every hop must be https to an allowlisted host;
 *  - each request is a bodyless GET whose only header from the app is Range (resuming a partial file);
 *  - everything runs inside the egress guard's download permit, so the guard lets these requests (and only these) out.
 */
import type { Fetch } from '../proxyFetch'
import { CATALOG_URLS, DOWNLOAD_HOSTS, isDownloadHost, MAX_REDIRECTS } from '../../shared/downloadHosts'
import { withDownloadPermit } from './guard'

export class DownloadHostRefused extends Error {
  name = 'DownloadHostRefused'
  code = 'DOWNLOAD_HOST_REFUSED'
  host: string
  hop: number
  constructor(host: string, hop: number, why = 'is not an approved model download address') {
    super(`Download blocked: ${host || 'this address'} ${why}`)
    this.host = host
    this.hop = hop
  }
}

export type AllowlistOptions = { catalogUrls?: ReadonlySet<string>; hosts?: readonly string[]; maxRedirects?: number }

const hostOf = (url: string) => { try { return new URL(url).hostname } catch { return '' } }

/** keeps Range, drops every other header the caller set */
function rangeOnly(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) return {}
  const h = new Headers(headers)
  const range = h.get('range')
  return range ? { Range: range } : {}
}

export function allowlistedFetch(inner: Fetch, o: AllowlistOptions = {}): Fetch {
  const catalogUrls = o.catalogUrls ?? CATALOG_URLS
  const hosts = o.hosts ?? DOWNLOAD_HOSTS
  const max = o.maxRedirects ?? MAX_REDIRECTS
  return async (url, init = {}) => {
    if (!catalogUrls.has(url)) throw new DownloadHostRefused(hostOf(url), 0, 'is not a model in this app version')
    if (init.method && init.method.toUpperCase() !== 'GET') throw new DownloadHostRefused(hostOf(url), 0, `was asked with ${init.method}`)
    if (init.body != null) throw new DownloadHostRefused(hostOf(url), 0, 'was asked with a body')
    const headers = rangeOnly(init.headers)
    return withDownloadPermit(async () => {
      let current = url
      for (let hop = 0; hop <= max; hop++) {
        let u: URL
        try { u = new URL(current) } catch { throw new DownloadHostRefused('', hop, 'is not a valid address') }
        if (u.protocol !== 'https:') throw new DownloadHostRefused(u.hostname, hop, 'is not https')
        if (!isDownloadHost(u.hostname, hosts)) throw new DownloadHostRefused(u.hostname, hop)
        const res = await inner(current, { method: 'GET', headers, signal: init.signal, redirect: 'manual', cache: 'no-store' })
        if (res.type === 'opaqueredirect') throw new DownloadHostRefused(u.hostname, hop, 'redirected where this build cannot check')
        if (res.status >= 300 && res.status < 400 && res.status !== 304) {
          const location = res.headers.get('location')
          await res.body?.cancel().catch(() => {})
          if (!location) throw new Error(`Download failed: HTTP ${res.status}`)
          current = new URL(location, current).toString()
          continue
        }
        return res
      }
      throw new DownloadHostRefused(hostOf(current), max + 1, 'redirected too many times')
    })
  }
}
