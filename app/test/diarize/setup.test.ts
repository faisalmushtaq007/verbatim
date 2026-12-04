import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Catalog, Hardware } from '@verbatim/picker'
import bundled from '../../../catalog/catalog.json'
import { SetupController, type SetupDeps } from '../../src/main/setup'
import { fakeDownloadDeps } from '../../src/main/fake'
import type { DownloadDeps } from '../../src/main/downloader'

const catalog = bundled as unknown as Catalog
const m1max: Hardware = { os: 'darwin', arch: 'arm64', cpuModel: 'Apple M1 Max', totalRamGB: 32, freeDiskGB: 500, gpu: { kind: 'unified', name: 'Apple M1 Max', vramGB: 24 } }
const segUrl = catalog.diarization!.segmentation.url
const embUrl = catalog.diarization!.embedding.url
const textEmbedUrl = catalog.embedding.url
const starterUrl = catalog.models.find((m) => m.starter)!.builds[0].url
const bigUrl = catalog.models.find((m) => m.id === 'gemma-4-26b-a4b')!.builds[0].url

function controller(over: Partial<SetupDeps> & { hold?: (u: string) => boolean; fail?: (u: string) => boolean } = {}) {
  const asked: string[] = []
  const released: (() => void)[] = []
  const inner = fakeDownloadDeps({ stepMs: 0 })
  const download: DownloadDeps['download'] = async (url, ...rest) => {
    asked.push(url)
    if (over.fail?.(url)) throw new Error('fetch failed')
    if (over.hold?.(url)) await new Promise<void>((r) => released.push(r))
    return inner.download(url, ...rest)
  }
  const root = mkdtempSync(join(tmpdir(), 'verbatim-diar-setup-'))
  const c = new SetupController({ getHardware: async () => m1max, getCatalog: async () => catalog, modelsDir: root, download: { ...inner, download }, sha256Override: 'FAKE', retryDelaysMs: [0], notesRetryMs: [0], ...over })
  return { c, asked, root, release: () => released.splice(0).forEach((r) => r()) }
}

describe('voice grouping models in setup (feature 007, FR-012)', () => {
  it('the clinical edition downloads both voice models after the search model and before the bigger notes model; ready never waits', async () => {
    const { c, asked, root, release } = controller({ diarization: true, hold: (u) => u === segUrl })
    await c.start()
    expect(c.state.phase).toBe('ready')
    await vi.waitFor(() => expect(asked).toContain(segUrl))
    expect(c.installed()?.diar).toBeUndefined()
    release()
    await c.idle()
    expect(asked.indexOf(segUrl)).toBeGreaterThan(asked.indexOf(textEmbedUrl))
    expect(asked.indexOf(segUrl)).toBeGreaterThan(asked.indexOf(starterUrl))
    expect(asked.indexOf(bigUrl)).toBeGreaterThan(asked.indexOf(embUrl))
    expect(c.installed()?.diar).toEqual({
      segmentation: join(root, 'diar', `${catalog.diarization!.segmentation.id}.onnx`),
      embedding: join(root, 'diar', `${catalog.diarization!.embedding.id}.onnx`),
    })
  })

  it('voice models that fail keep being tried; the bigger notes model does not wait for them', async () => {
    let fails = 3
    const { c, asked } = controller({ diarization: true, fail: (u) => u === embUrl && fails-- > 0 })
    await c.start(); await c.idle()
    expect(c.installed()?.recommendedLlm).toMatch(/gemma-4-26B/)
    expect(c.installed()?.diar?.embedding).toMatch(/nemo-titanet-small\.onnx$/)
    expect(asked.filter((u) => u === embUrl).length).toBe(4)
  })

  it('upstream (no voice grouping) never asks for them', async () => {
    const { c, asked } = controller()
    await c.start(); await c.idle()
    expect(asked).not.toContain(segUrl)
    expect(asked).not.toContain(embUrl)
    expect(c.installed()?.diar).toBeUndefined()
  })

  it('a catalog without voice models is fine for the clinical edition too: grouping is just unavailable', async () => {
    const { diarization: _d, ...rest } = bundled as unknown as Catalog & Record<string, unknown>
    const { c } = controller({ diarization: true, getCatalog: async () => rest as Catalog })
    await c.start(); await c.idle()
    expect(c.state.phase).toBe('ready')
    expect(c.installed()?.diar).toBeUndefined()
  })
})
