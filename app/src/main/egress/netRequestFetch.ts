/**
 * Chromium's network (Electron net.request) as a fetch that never follows a redirect: it hands the 3xx back with its
 * Location, so allowlistedFetch checks every hop itself. net.fetch would return an opaque redirect for
 * redirect: 'manual' (the browser rule) and hide where it points. Used for downloads through the system proxy
 * (proxyFetch.ts) in the clinical edition. Adds the egress guard's permit header, which the session strips again.
 */
import { net } from 'electron'
import { Readable } from 'node:stream'
import type { Fetch } from '../proxyFetch'
import { PERMIT_HEADER, permitHeaderValue } from './guard'

/** no product name, edition or machine details go to the download host */
export const GENERIC_USER_AGENT = 'Mozilla/5.0'

export const netRequestFetch: Fetch = (url, init = {}) => new Promise<Response>((resolve, reject) => {
  const permit = permitHeaderValue() // throws outside a download permit
  const req = net.request({ url, method: 'GET', redirect: 'manual', cache: 'no-store', credentials: 'omit', useSessionCookies: false } as Parameters<typeof net.request>[0])
  const headers = new Headers(init.headers)
  headers.forEach((value, key) => req.setHeader(key, value))
  req.setHeader('User-Agent', GENERIC_USER_AGENT)
  req.setHeader(PERMIT_HEADER, permit)
  const signal = init.signal
  const onAbort = () => { req.abort(); reject(signal?.reason ?? new DOMException('Aborted', 'AbortError')) }
  if (signal?.aborted) return onAbort()
  signal?.addEventListener('abort', onAbort, { once: true })
  const done = () => signal?.removeEventListener('abort', onAbort)
  req.on('redirect', (status, _method, redirectUrl) => {
    req.abort()
    done()
    resolve(new Response(null, { status, headers: { location: redirectUrl } }))
  })
  req.on('response', (res) => {
    const h = new Headers()
    for (const [k, v] of Object.entries(res.headers)) h.set(k, Array.isArray(v) ? v.join(', ') : String(v))
    const body = Readable.toWeb(Readable.from(res as unknown as AsyncIterable<Buffer>)) as unknown as ReadableStream
    res.on('end', done)
    resolve(new Response(res.statusCode === 204 || res.statusCode === 304 ? null : body, { status: res.statusCode, headers: h }))
  })
  req.on('error', (err) => { done(); reject(err) })
  req.end()
})
