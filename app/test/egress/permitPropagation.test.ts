import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { blocked, installNodeGuard, resetEgressCounters, withDownloadPermit } from '../../src/main/egress/guard'

// T014 spike: a local server stands in for an allowlisted host (loopback treated as remote), so the permit is what
// decides. Requests must pass inside withDownloadPermit and fail outside it, even when a pooled keep-alive socket
// from an allowed request could be reused.
let server: http.Server
let port = 0
let restore: () => void
beforeAll(async () => {
  server = http.createServer((_q, r) => r.end('model bytes'))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
  restore = installNodeGuard({ hosts: ['127.0.0.1'], loopbackIsRemote: true, log: () => {} })
})
afterAll(() => { restore(); server.close() })

const get = (agent: http.Agent) => new Promise<string>((resolve, reject) => {
  try {
    http.get({ host: '127.0.0.1', port, agent }, (res) => { let s = ''; res.on('data', (c) => { s += c }); res.on('end', () => resolve(s)) }).on('error', reject)
  } catch (err) { reject(err) }
})

it('allowed inside the permit, across awaits and callbacks', async () => {
  resetEgressCounters()
  const agent = new http.Agent({ keepAlive: true })
  expect(await withDownloadPermit(async () => { await new Promise((r) => setTimeout(r, 1)); return get(agent) })).toBe('model bytes')
  expect(blocked()).toBe(0)
  agent.destroy()
})

it('refused outside the permit, even with a warm keep-alive socket in the pool', async () => {
  resetEgressCounters()
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
  await withDownloadPermit(() => get(agent))
  await expect(get(agent)).rejects.toMatchObject({ code: 'EGRESS_BLOCKED' })
  expect(blocked()).toBe(1)
  agent.destroy()
})

it('fetch: the permit is read when fetch is called, so later pooled reuse outside it is refused', async () => {
  resetEgressCounters()
  // fetch refuses plain http to non-local hosts; with loopback treated as remote, http is refused even in the permit
  await expect(withDownloadPermit(() => fetch(`http://127.0.0.1:${port}/`))).rejects.toMatchObject({ code: 'EGRESS_BLOCKED' })
  await expect(fetch(`https://127.0.0.1:${port}/`)).rejects.toMatchObject({ code: 'EGRESS_BLOCKED' })
  expect(blocked()).toBe(2)
})
