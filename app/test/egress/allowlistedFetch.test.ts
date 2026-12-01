import { describe, expect, it } from 'vitest'
import { allowlistedFetch, DownloadHostRefused } from '../../src/main/egress/allowlistedFetch'
import { inDownloadPermit } from '../../src/main/egress/guard'

const MODEL = 'https://huggingface.co/org/repo/resolve/abc/model.gguf'
const CDN = 'https://us.aws.cdn.hf.co/xet-bridge-us/1/2?sig=x'
const options = { catalogUrls: new Set([MODEL]), hosts: ['huggingface.co', 'us.aws.cdn.hf.co'] }

type Call = { url: string; init: RequestInit; permitted: boolean }
/** a stand-in for proxyAwareFetch: answers from a table of url → response */
function stub(routes: Record<string, () => Response>) {
  const calls: Call[] = []
  const inner = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init, permitted: inDownloadPermit() })
    const r = routes[url]
    if (!r) throw new Error('unexpected request ' + url)
    return r()
  }
  return { calls, fetch: allowlistedFetch(inner, options) }
}
const redirect = (to: string, status = 302) => () => new Response(null, { status, headers: { location: to } })
const ok = (body = 'bytes', status = 200) => () => new Response(body, { status })

describe('allowlistedFetch (contracts/model-downloads.md)', () => {
  it('refuses a URL that is not in the catalog without asking the network', async () => {
    const s = stub({})
    await expect(s.fetch('https://huggingface.co/other/model.gguf')).rejects.toBeInstanceOf(DownloadHostRefused)
    await expect(s.fetch('https://example.com/model.gguf')).rejects.toMatchObject({ code: 'DOWNLOAD_HOST_REFUSED', host: 'example.com' })
    expect(s.calls).toEqual([])
  })

  it('follows an allowlisted redirect by hand, inside the download permit', async () => {
    const s = stub({ [MODEL]: redirect(CDN), [CDN]: ok('model bytes', 206) })
    const res = await s.fetch(MODEL, { headers: { Range: 'bytes=10-' } })
    expect(res.status).toBe(206)
    expect(await res.text()).toBe('model bytes')
    expect(s.calls.map((c) => c.url)).toEqual([MODEL, CDN])
    for (const c of s.calls) {
      expect(c.permitted).toBe(true)
      expect(c.init.redirect).toBe('manual')
      expect(c.init.method).toBe('GET')
      expect(c.init.cache).toBe('no-store')
    }
  })

  it('refuses a redirect to another host or to plain http', async () => {
    for (const to of ['https://evil.example/x', 'http://us.aws.cdn.hf.co/x', 'https://huggingface.co.evil/x']) {
      const s = stub({ [MODEL]: redirect(to) })
      await expect(s.fetch(MODEL)).rejects.toBeInstanceOf(DownloadHostRefused)
      expect(s.calls).toHaveLength(1)
    }
  })

  it('refuses after too many redirects', async () => {
    const s = stub({ [MODEL]: redirect(MODEL) })
    await expect(s.fetch(MODEL)).rejects.toMatchObject({ code: 'DOWNLOAD_HOST_REFUSED' })
    expect(s.calls).toHaveLength(6)
  })

  it('sends a bodyless GET with no header but Range', async () => {
    const s = stub({ [MODEL]: ok() })
    await s.fetch(MODEL, { headers: { Range: 'bytes=0-', Cookie: 'a=b', Authorization: 'Bearer x', 'X-Patient': 'no' } })
    expect(s.calls[0].init.headers).toEqual({ Range: 'bytes=0-' })
    await s.fetch(MODEL)
    expect(s.calls[1].init.headers).toEqual({})
    await expect(s.fetch(MODEL, { method: 'POST' })).rejects.toBeInstanceOf(DownloadHostRefused)
    await expect(s.fetch(MODEL, { body: 'transcript' })).rejects.toBeInstanceOf(DownloadHostRefused)
    expect(s.calls).toHaveLength(2)
  })

  it('refuses an opaque redirect it cannot check', async () => {
    const opaque = Object.assign(new Response(null, { status: 200 }), {})
    Object.defineProperty(opaque, 'type', { value: 'opaqueredirect' })
    const s = stub({ [MODEL]: () => opaque })
    await expect(s.fetch(MODEL)).rejects.toBeInstanceOf(DownloadHostRefused)
  })
})
