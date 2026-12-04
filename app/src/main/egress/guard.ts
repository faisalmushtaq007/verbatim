/**
 * Clinical edition egress guard (specs/001-offline-lockdown research §4, contracts/edition-build.md).
 *
 * Fails closed on every network connection except:
 *  - loopback (the app's own whisper/parakeet servers on 127.0.0.1) and local sockets/pipes between the app and its helpers;
 *  - model downloads to the allowlisted hosts (shared/downloadHosts.ts).
 *
 * Two layers:
 *  - Request layer (fetch, http(s).request/get, Chromium's network via the session): an allowlisted host is allowed only
 *    inside withDownloadPermit(), i.e. from egress/allowlistedFetch. Anything else to a non-local host is refused.
 *  - Socket layer (net.Socket connect, dns.lookup, net.Server listen): only loopback, local paths and allowlisted hosts.
 *    No permit here on purpose: pooled keep-alive sockets and library internals don't keep the caller's async context,
 *    and the request layer has already checked the permit.
 *
 * Refused attempts are counted and logged with the host name only, never a path, query or body.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomBytes } from 'node:crypto'
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { DOWNLOAD_HOSTS, isDownloadHost } from '../../shared/downloadHosts'

export type GuardOptions = {
  /** allowlisted download hosts (default: shared/downloadHosts.ts) */
  hosts?: readonly string[]
  /** tests: treat loopback like any other host, to exercise the permit with a local server */
  loopbackIsRemote?: boolean
  log?: (line: string) => void
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0:0:0:0:0:0:0:1'])
export const isLoopbackHost = (host: string): boolean => {
  const h = host.toLowerCase().replace(/\.$/, '')
  return LOOPBACK.has(h) || /^127(\.\d{1,3}){3}$/.test(h) || h.endsWith('.localhost')
}

const permit = new AsyncLocalStorage<true>()
/** runs fn as a model download: requests inside it may reach allowlisted hosts */
export const withDownloadPermit = <T>(fn: () => T): T => permit.run(true, fn)
export const inDownloadPermit = (): boolean => permit.getStore() === true

/** sent by allowlistedFetch on Chromium's network (net.fetch) so the session can tell a download from anything else */
export const PERMIT_HEADER = 'x-verbatim-download-permit'
const token = randomBytes(16).toString('hex')
/** the header value; only handed out inside a download permit */
export function permitHeaderValue(): string {
  if (!inDownloadPermit()) throw new EgressBlocked('permit', 'download permit header asked for outside a download')
  return token
}

export class EgressBlocked extends Error {
  code = 'EGRESS_BLOCKED'
  constructor(public host: string, message = `Network access to ${host} is not allowed in this build`) { super(message) }
}

let options: Required<Omit<GuardOptions, 'log'>> & { log: (line: string) => void } = { hosts: DOWNLOAD_HOSTS, loopbackIsRemote: false, log: (l) => console.warn('EGRESS', l) }
let blockedCount = 0
const recentBlocked: string[] = []
const allowed = new Set<string>()

/** refused attempts since start (tests) */
export const blocked = (): number => blockedCount
/** the last 20 refused hosts (tests, logs) */
export const lastHosts = (): string[] => [...recentBlocked]
/** allowlisted hosts actually contacted since start (tests: empty during a consultation) */
export const allowedHosts = (): string[] => [...allowed]
export function resetEgressCounters(): void { blockedCount = 0; recentBlocked.length = 0; allowed.clear() }

const local = (host: string) => !options.loopbackIsRemote && isLoopbackHost(host)
const download = (host: string) => isDownloadHost(host.replace(/^\[|\]$/g, ''), options.hosts)

function refuse(host: string, via: string): EgressBlocked {
  blockedCount++
  recentBlocked.push(host)
  if (recentBlocked.length > 20) recentBlocked.shift()
  options.log(`blocked host=${host || '?'} via=${via}`)
  return new EgressBlocked(host)
}

/** request layer: local always; allowlisted only inside a download permit */
export function requestAllowed(host: string): boolean {
  if (local(host)) return true
  if (download(host) && inDownloadPermit()) { allowed.add(host.toLowerCase()); return true }
  return false
}
/** socket layer: local or allowlisted */
export const socketAllowed = (host: string): boolean => local(host) || download(host)

const hostOfUrl = (url: string): string | undefined => { try { return new URL(url).hostname } catch { return undefined } }
const LOCAL_SCHEMES = new Set(['file:', 'data:', 'blob:', 'about:', 'devtools:', 'chrome:', 'chrome-extension:'])

/** whether a URL may be requested (renderer/session and fetch): app and file schemes are local, the rest by host */
export function urlAllowed(url: string, appSchemes: readonly string[] = []): boolean {
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (LOCAL_SCHEMES.has(u.protocol) || appSchemes.includes(u.protocol.slice(0, -1))) return true
  if (u.protocol !== 'http:' && u.protocol !== 'https:' && u.protocol !== 'ws:' && u.protocol !== 'wss:') return false
  if (local(u.hostname)) return true
  // allowlisted hosts only over https
  return u.protocol === 'https:' && requestAllowed(u.hostname)
}

// ----- Node -----

type Restore = () => void
let restoreNode: Restore | undefined

/** the target of socket.connect(...) in any of its call forms: a host, or a local path */
function connectTarget(args: unknown[]): { path?: string; host?: string } {
  let first = args[0]
  if (Array.isArray(first)) first = first[0] // net.connect passes its normalized [options, cb]
  if (first && typeof first === 'object') {
    const o = first as { path?: string; host?: string; hostname?: string }
    if (o.path) return { path: o.path }
    return { host: o.host ?? o.hostname ?? 'localhost' }
  }
  if (typeof first === 'string' && !/^\d+$/.test(first)) return { path: first }
  return { host: typeof args[1] === 'string' ? args[1] : 'localhost' }
}

/** the host of http(s).request(url | options, ...) */
function requestTarget(args: unknown[]): { path?: string; host: string } {
  const [a, b] = args
  if (typeof a === 'string' || a instanceof URL) {
    const u = new URL(String(a))
    const extra = (b && typeof b === 'object' ? b : {}) as { hostname?: string; host?: string; socketPath?: string }
    if (extra.socketPath) return { path: extra.socketPath, host: '' }
    return { host: extra.hostname ?? u.hostname }
  }
  const o = (a ?? {}) as { hostname?: string; host?: string; socketPath?: string }
  if (o.socketPath) return { path: o.socketPath, host: '' }
  return { host: o.hostname ?? (o.host ?? 'localhost').replace(/:\d+$/, '') }
}

/** listen(...) target: a pipe/path is local; a port needs an explicit loopback host */
function listenAllowed(args: unknown[]): { ok: boolean; host: string } {
  const [a, b] = args
  if (a && typeof a === 'object' && !Array.isArray(a)) {
    const o = a as { path?: string; host?: string; port?: number; fd?: number; handle?: unknown }
    if (o.path || o.handle || o.fd !== undefined) return { ok: true, host: '' }
    return { ok: !!o.host && isLoopbackHost(o.host), host: o.host ?? '0.0.0.0' }
  }
  if (typeof a === 'string' && !/^\d+$/.test(a)) return { ok: true, host: '' } // a pipe or socket path
  const host = typeof b === 'string' ? b : '0.0.0.0'
  return { ok: isLoopbackHost(host), host }
}

export function installNodeGuard(o: GuardOptions = {}): Restore {
  if (restoreNode) return restoreNode
  options = { hosts: o.hosts ?? DOWNLOAD_HOSTS, loopbackIsRemote: o.loopbackIsRemote ?? false, log: o.log ?? options.log }
  const restores: Restore[] = []
  const patch = <T extends object, K extends keyof T>(target: T, key: K, make: (orig: T[K]) => T[K]) => {
    const orig = target[key]
    target[key] = make(orig)
    restores.push(() => { target[key] = orig })
  }

  patch(net.Socket.prototype, 'connect', (orig) => function (this: net.Socket, ...args: unknown[]) {
    const t = connectTarget(args)
    if (t.host !== undefined && !socketAllowed(t.host)) {
      const err = refuse(t.host, 'socket')
      process.nextTick(() => this.destroy(err))
      return this
    }
    return (orig as (...a: unknown[]) => net.Socket).apply(this, args)
  } as never)

  patch(net.Server.prototype, 'listen', (orig) => function (this: net.Server, ...args: unknown[]) {
    const r = listenAllowed(args)
    if (!r.ok) throw refuse(r.host, 'listen')
    return (orig as (...a: unknown[]) => net.Server).apply(this, args)
  } as never)

  patch(dns, 'lookup', (orig) => function (hostname: string, ...rest: unknown[]) {
    if (!socketAllowed(hostname)) {
      const err = refuse(hostname, 'dns')
      const cb = rest.find((x) => typeof x === 'function') as ((e: Error) => void) | undefined
      if (cb) process.nextTick(() => cb(err))
      return {} as never
    }
    return (orig as (...a: unknown[]) => unknown).call(dns, hostname, ...rest)
  } as never)
  patch(dns.promises, 'lookup', (orig) => async function (hostname: string, ...rest: unknown[]) {
    if (!socketAllowed(hostname)) throw refuse(hostname, 'dns')
    return (orig as (...a: unknown[]) => Promise<unknown>).call(dns.promises, hostname, ...rest)
  } as never)

  for (const mod of [http, https] as const) {
    for (const key of ['request', 'get'] as const) {
      patch(mod, key, (orig) => function (...args: unknown[]) {
        const t = requestTarget(args)
        if (!t.path && !requestAllowed(t.host)) throw refuse(t.host, mod === https ? 'https' : 'http')
        return (orig as (...a: unknown[]) => unknown).apply(mod, args)
      } as never)
    }
  }

  patch(globalThis, 'fetch', (orig) => async function (input: string | URL | Request, init?: RequestInit) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const host = hostOfUrl(url) ?? ''
    const scheme = (() => { try { return new URL(url).protocol } catch { return '' } })()
    const ok = scheme === 'data:' || scheme === 'blob:' || (scheme === 'https:' ? requestAllowed(host) : (scheme === 'http:' && local(host)))
    if (!ok) throw refuse(host, 'fetch')
    return (orig as typeof fetch)(input, init)
  } as never)

  restoreNode = () => { for (const r of restores.reverse()) r(); restoreNode = undefined }
  return restoreNode
}

// ----- Electron (Chromium's network: renderer, net.fetch, net.request) -----

type WebRequestSession = {
  webRequest: {
    onBeforeRequest(listener: (d: { url: string }, cb: (r: { cancel?: boolean }) => void) => void): void
    onBeforeSendHeaders(listener: (d: { url: string; requestHeaders: Record<string, string> }, cb: (r: { cancel?: boolean; requestHeaders?: Record<string, string> }) => void) => void): void
  }
}

/** Every request in the session: app schemes, files and loopback pass; allowlisted hosts only with the permit header */
export function installSessionGuard(session: WebRequestSession, appSchemes: readonly string[]): void {
  const host = (url: string) => hostOfUrl(url) ?? ''
  const isRemote = (url: string) => {
    try {
      const u = new URL(url)
      return !(LOCAL_SCHEMES.has(u.protocol) || appSchemes.includes(u.protocol.slice(0, -1)) || ((u.protocol === 'http:' || u.protocol === 'ws:') && local(u.hostname)))
    } catch { return true }
  }
  session.webRequest.onBeforeRequest((d, cb) => {
    if (!isRemote(d.url)) return cb({})
    let ok = false
    try { const u = new URL(d.url); ok = u.protocol === 'https:' && download(u.hostname) } catch { /* refused */ }
    if (!ok) { refuse(host(d.url), 'session'); return cb({ cancel: true }) }
    cb({}) // the permit header is checked once headers are known
  })
  session.webRequest.onBeforeSendHeaders((d, cb) => {
    if (!isRemote(d.url)) return cb({ requestHeaders: d.requestHeaders })
    const key = Object.keys(d.requestHeaders).find((k) => k.toLowerCase() === PERMIT_HEADER)
    if (!key || d.requestHeaders[key] !== token) { refuse(host(d.url), 'session'); return cb({ cancel: true }) }
    const headers = { ...d.requestHeaders }
    delete headers[key]
    allowed.add(host(d.url).toLowerCase())
    cb({ requestHeaders: headers })
  })
}

/** Chromium switches for a build that must not talk to Google's services in the background */
export const CLINICAL_CHROMIUM_SWITCHES: readonly (readonly [string, string?])[] = [
  ['disable-background-networking'],
  ['disable-component-update'],
  ['disable-domain-reliability'],
  ['disable-breakpad'],
  ['disable-crash-reporter'],
  ['no-pings'],
]
