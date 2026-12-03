/**
 * Which models this computer uses, by name, for Settings (specs/001-offline-lockdown T047): IT and clinicians can see
 * what setup downloaded without opening a folder. Matched by file name against the bundled catalog's URLs.
 */
export type ModelPaths = { asr?: string; asrMulti?: string; parakeet?: string; llm?: string; recommendedLlm?: string; embed?: string; diar?: { segmentation: string; embedding: string } }
export type InstalledModel = { role: 'Speech' | 'Speech, other languages' | 'Notes' | 'Search' | 'Voices'; id: string; name: string; license?: string }

type Entry = { id: string; name: string; license?: string; url?: string }
type CatalogLike = {
  models?: { id: string; name: string; license?: string; builds?: { url?: string }[] }[]
  asr?: Entry[]
  parakeet?: Entry
  embedding?: Entry
  /** voice grouping (feature 007): saved under their ids, not their URL's file name */
  diarization?: { segmentation: Entry; embedding: Entry }
}

const fileOf = (pathOrUrl: string): string => decodeURIComponent(pathOrUrl.split(/[\\/]/).pop() ?? '').split('?')[0]

export function installedModels(paths: ModelPaths | undefined, catalog: CatalogLike): InstalledModel[] {
  if (!paths) return []
  const byFile = new Map<string, Entry>()
  for (const m of catalog.models ?? []) for (const b of m.builds ?? []) if (b.url) byFile.set(fileOf(b.url), { id: m.id, name: m.name, license: m.license })
  for (const a of [...(catalog.asr ?? []), ...(catalog.parakeet ? [catalog.parakeet] : []), ...(catalog.embedding ? [catalog.embedding] : [])])
    if (a.url) byFile.set(fileOf(a.url), { id: a.id, name: a.name, license: a.license })
  const out: InstalledModel[] = []
  const add = (role: InstalledModel['role'], path: string | undefined) => {
    if (!path) return
    const e = byFile.get(fileOf(path))
    if (e && !out.some((o) => o.role === role && o.id === e.id)) out.push({ role, id: e.id, name: e.name, ...(e.license ? { license: e.license } : {}) })
  }
  add('Speech', paths.parakeet)
  add('Speech', paths.asr)
  add('Speech, other languages', paths.asrMulti)
  add('Notes', paths.recommendedLlm ?? paths.llm)
  add('Search', paths.embed)
  const d = catalog.diarization
  if (paths.diar && d) for (const e of [d.segmentation, d.embedding]) out.push({ role: 'Voices', id: e.id, name: e.name, ...(e.license ? { license: e.license } : {}) })
  return out
}
