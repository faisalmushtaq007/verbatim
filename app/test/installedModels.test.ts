import { describe, expect, it } from 'vitest'
import catalog from '../../catalog/catalog.json'
import { installedModels } from '../src/shared/installedModels'

const file = (url: string) => '/home/x/.config/Verbatim/models/sub/' + url.split('/').pop()

describe('installed models, by name (T047)', () => {
  it('names each role from the catalog by file name', () => {
    const notes = catalog.models[0]
    const got = installedModels({
      asr: file(catalog.asr[0].url), parakeet: file(catalog.parakeet.url), llm: file(notes.builds[0].url), embed: file(catalog.embedding.url),
    }, catalog)
    expect(got.map((m) => [m.role, m.id])).toEqual([
      ['Speech', catalog.parakeet.id], ['Speech', catalog.asr[0].id], ['Notes', notes.id], ['Search', catalog.embedding.id],
    ])
    expect(got[0].name).toBe(catalog.parakeet.name)
  })

  it('shows the better notes model once it is in, and Windows paths work', () => {
    const [small, big] = catalog.models
    const got = installedModels({ asr: 'C:\\Users\\a\\Verbatim\\models\\' + catalog.asr[1].url.split('/').pop(), llm: file(small.builds[0].url), recommendedLlm: file(big.builds[0].url) }, catalog)
    expect(got.find((m) => m.role === 'Notes')?.id).toBe(big.id)
    expect(got.find((m) => m.role === 'Speech')?.id).toBe(catalog.asr[1].id)
  })

  it('lists both voice grouping models under Voices (feature 007)', () => {
    const d = catalog.diarization
    const got = installedModels({ asr: file(catalog.asr[0].url), diar: { segmentation: `/m/diar/${d.segmentation.id}.onnx`, embedding: `C:\\m\\diar\\${d.embedding.id}.onnx` } }, catalog)
    expect(got.filter((m) => m.role === 'Voices').map((m) => [m.id, m.license])).toEqual([[d.segmentation.id, 'MIT'], [d.embedding.id, 'CC-BY-4.0']])
  })

  it('nothing before setup, and unknown files are left out', () => {
    expect(installedModels(undefined, catalog)).toEqual([])
    expect(installedModels({ asr: '/x/not-a-catalog-model.bin' }, catalog)).toEqual([])
  })
})
