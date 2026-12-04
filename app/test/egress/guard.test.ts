import dns from 'node:dns'
import http from 'node:http'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  allowedHosts, blocked, installNodeGuard, installSessionGuard, isLoopbackHost, lastHosts, PERMIT_HEADER, permitHeaderValue,
  requestAllowed, resetEgressCounters, socketAllowed, urlAllowed, withDownloadPermit,
} from '../../src/main/egress/guard'

const logs: string[] = []
let restore: () => void
beforeAll(() => { restore = installNodeGuard({ hosts: ['huggingface.co', 'us.aws.cdn.hf.co'], log: (l) => logs.push(l) }) })
afterAll(() => restore())
beforeEach(() => { resetEgressCounters(); logs.length = 0 })

describe('host rules', () => {
  it('loopback is local', () => {
    for (const h of ['localhost', '127.0.0.1', '127.1.2.3', '::1', '[::1]']) expect(isLoopbackHost(h)).toBe(true)
    for (const h of ['example.com', '10.0.0.1', '0.0.0.0', 'huggingface.co']) expect(isLoopbackHost(h)).toBe(false)
  })

  it('allowlisted hosts pass the request layer only inside a download permit', () => {
    expect(requestAllowed('huggingface.co')).toBe(false)
    expect(withDownloadPermit(() => requestAllowed('huggingface.co'))).toBe(true)
    expect(withDownloadPermit(() => requestAllowed('example.com'))).toBe(false)
    expect(allowedHosts()).toEqual(['huggingface.co'])
  })

  it('the socket layer allows loopback and allowlisted hosts, nothing else', () => {
    expect(socketAllowed('127.0.0.1')).toBe(true)
    expect(socketAllowed('us.aws.cdn.hf.co')).toBe(true)
    expect(socketAllowed('example.com')).toBe(false)
  })

  it('URLs: app schemes, files and loopback are local; allowlisted hosts need https and the permit', () => {
    expect(urlAllowed('file:///x/index.html')).toBe(true)
    expect(urlAllowed('verbatim-audio://m/1', ['verbatim-audio'])).toBe(true)
    expect(urlAllowed('http://127.0.0.1:4321/inference')).toBe(true)
    expect(urlAllowed('https://example.com/')).toBe(false)
    expect(urlAllowed('https://huggingface.co/x')).toBe(false)
    expect(withDownloadPermit(() => urlAllowed('https://huggingface.co/x'))).toBe(true)
    expect(withDownloadPermit(() => urlAllowed('http://huggingface.co/x'))).toBe(false)
  })
})

describe('Node network calls', () => {
  it('fetch to another host is refused and counted, by host only', async () => {
    await expect(fetch('https://example.com/secret/path?q=transcript')).rejects.toMatchObject({ code: 'EGRESS_BLOCKED' })
    expect(blocked()).toBe(1)
    expect(lastHosts()).toEqual(['example.com'])
    expect(logs.join('\n')).not.toMatch(/secret|transcript/)
  })

  it('fetch to an allowlisted host is refused outside a download permit', async () => {
    await expect(fetch('https://huggingface.co/')).rejects.toMatchObject({ code: 'EGRESS_BLOCKED' })
    expect(blocked()).toBe(1)
  })

  it('http.request and http.get to another host throw', () => {
    expect(() => http.request('http://example.com/')).toThrow(/not allowed/)
    expect(() => http.get({ host: 'example.com', port: 80 })).toThrow(/not allowed/)
    expect(blocked()).toBe(2)
  })

  it('a raw socket to another host is destroyed with an error', async () => {
    const err = await new Promise<Error>((resolve) => net.connect(80, 'example.com').on('error', resolve))
    expect(err).toMatchObject({ code: 'EGRESS_BLOCKED' })
  })

  it('dns lookups of other names fail', async () => {
    const err = await new Promise<Error | null>((resolve) => dns.lookup('example.com', (e) => resolve(e)))
    expect(err).toMatchObject({ code: 'EGRESS_BLOCKED' })
    await expect(dns.promises.lookup('example.com')).rejects.toMatchObject({ code: 'EGRESS_BLOCKED' })
  })

  it('loopback servers and local pipes work; listening on every interface is refused', async () => {
    const server = http.createServer((_q, r) => r.end('ok'))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as net.AddressInfo).port
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('ok')
    server.close()

    const pipe = process.platform === 'win32' ? '\\\\.\\pipe\\verbatim-guard-test' : join(tmpdir(), `verbatim-guard-${process.pid}.sock`)
    const ipc = net.createServer((s) => s.end('hi'))
    await new Promise<void>((resolve) => ipc.listen(pipe, resolve))
    const said = await new Promise<string>((resolve) => net.connect(pipe).on('data', (d) => resolve(String(d))))
    expect(said).toBe('hi')
    ipc.close()

    expect(() => net.createServer().listen(0)).toThrow(/not allowed/)
    expect(() => net.createServer().listen(0, '0.0.0.0')).toThrow(/not allowed/)
    expect(blocked()).toBe(2)
  })

  it('the permit header is only handed out inside a download', () => {
    expect(() => permitHeaderValue()).toThrow()
    expect(withDownloadPermit(() => permitHeaderValue())).toMatch(/^[0-9a-f]{32}$/)
  })
})

describe('session (Chromium network)', () => {
  type Listener<A, R> = (d: A, cb: (r: R) => void) => void
  const make = () => {
    let before: Listener<{ url: string }, { cancel?: boolean }> = () => {}
    let headers: Listener<{ url: string; requestHeaders: Record<string, string> }, { cancel?: boolean; requestHeaders?: Record<string, string> }> = () => {}
    installSessionGuard({ webRequest: { onBeforeRequest: (l) => { before = l }, onBeforeSendHeaders: (l) => { headers = l } } }, ['verbatim-audio'])
    const run = <A, R>(l: Listener<A, R>, d: A) => new Promise<R>((resolve) => l(d, resolve))
    return { before: (url: string) => run(before, { url }), headers: (url: string, h: Record<string, string>) => run(headers, { url, requestHeaders: h }) }
  }

  it('lets app schemes and loopback through, cancels other hosts', async () => {
    const s = make()
    expect(await s.before('file:///app/index.html')).toEqual({})
    expect(await s.before('verbatim-audio://meeting/1')).toEqual({})
    expect(await s.before('http://127.0.0.1:9000/')).toEqual({})
    expect(await s.before('https://example.com/')).toEqual({ cancel: true })
    expect(await s.before('http://huggingface.co/')).toEqual({ cancel: true })
  })

  it('allowlisted hosts need the permit header, which is stripped before sending', async () => {
    const s = make()
    expect(await s.before('https://huggingface.co/x')).toEqual({})
    expect(await s.headers('https://huggingface.co/x', { Range: 'bytes=0-' })).toEqual({ cancel: true })
    const value = withDownloadPermit(() => permitHeaderValue())
    expect(await s.headers('https://huggingface.co/x', { Range: 'bytes=0-', [PERMIT_HEADER]: value })).toEqual({ requestHeaders: { Range: 'bytes=0-' } })
    expect(await s.headers('https://huggingface.co/x', { [PERMIT_HEADER]: 'guess' })).toEqual({ cancel: true })
    expect(allowedHosts()).toEqual(['huggingface.co'])
  })
})
