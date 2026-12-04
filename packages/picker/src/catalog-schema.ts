import { z } from 'zod'
import type { Catalog } from './types'

const Build = z.object({
  quant: z.string().min(1),
  url: z.string().url(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  sizeGB: z.number().positive(),
  paramsB: z.number().positive(),
  activeParamsB: z.number().positive(),
})

const Model = z.object({
  id: z.string().regex(/^[a-z0-9.-]+$/),
  name: z.string().min(1),
  family: z.string().min(1),
  license: z.string().min(1),
  agentScore: z.number().min(0).max(10),
  chatScore: z.number().min(0).max(10),
  contextMax: z.number().int().positive(),
  minAppVersion: z.string(),
  addedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  starter: z.boolean(),
  lastResort: z.boolean().optional(),
  squeezedOf: z.string().optional(),
  gpuOnly: z.boolean().optional(),
  description: z.string().max(80).optional(),
  builds: z.array(Build).min(1),
})

const Sha = z.string().regex(/^[a-f0-9]{64}$/)
const Id = z.string().regex(/^[a-z0-9._-]+$/)

const Asr = z.object({
  id: Id, name: z.string().min(1), license: z.string().min(1),
  url: z.string().url(), sha256: Sha,
  sizeGB: z.number().positive(), bytes: z.number().int().positive(), minMemGB: z.number().min(0),
  gpuOnly: z.boolean().optional(), lastResort: z.boolean().optional(),
})

/** Parakeet for the languages it covers; languageId is the whisper in `asr` that hears which language a track is in */
const Parakeet = Asr.extend({ languageId: Id, attribution: z.string().min(1) })

/** the model that turns text into vectors for meaning search across meetings (EmbeddingGemma); dims: the length Verbatim keeps */
const Embedding = z.object({
  id: Id, name: z.string().min(1), license: z.string().min(1),
  url: z.string().url(), sha256: Sha, bytes: z.number().int().positive(), dims: z.number().int().positive(),
})

/** voice grouping (feature 007): one ONNX file, at a pinned huggingface revision, with its credit */
const OnnxModel = z.object({
  id: Id, name: z.string().min(1), license: z.string().min(1), attribution: z.string().min(1),
  url: z.string().url().regex(/\/resolve\/[a-f0-9]{40}\//, 'url must pin a commit'), sha256: Sha, bytes: z.number().int().positive(),
})
/** the segmentation and speaker-embedding models, and the thresholds tuned for that embedding model on the evaluation set */
const Diarization = z.object({
  segmentation: OnnxModel,
  embedding: OnnxModel.extend({ dims: z.number().int().positive() }),
  thresholds: z.object({
    cluster: z.number().positive(), minRegionMs: z.number().int().positive(),
    confident: z.number().min(-1).max(1), enrolMatch: z.number().min(-1).max(1), enrolMargin: z.number().min(0).max(2),
    merge: z.number().min(-1).max(1).optional(), fold: z.number().min(-1).max(1).optional(), minVoiceMs: z.number().int().min(0).optional(),
    edgeMs: z.number().int().min(0).optional(), edgeLineMs: z.number().int().min(0).optional(),
  }),
})

// a program Verbatim downloads has url, sha256 and bytes; one that is pending or bundled in the app has none
const Binary = z.object({
  id: Id, tag: z.string().min(1),
  url: z.string().url().optional(), sha256: Sha.optional(), bytes: z.number().int().positive().optional(),
  pending: z.boolean().optional(), bundled: z.boolean().optional(), note: z.string().optional(),
}).refine((b) => b.pending || b.bundled || (b.url && b.sha256 && b.bytes), { message: 'needs url, sha256 and bytes unless pending or bundled' })

export const CatalogSchema = z.object({
  version: z.literal(1),
  models: z.array(Model).min(1),
  whisperCpp: z.object({ tag: z.string().min(1), commit: z.string().regex(/^[a-f0-9]{40}$/) }),
  asr: z.array(Asr).min(1),
  parakeet: Parakeet.optional(),
  whisperServer: Binary,
  parakeetServer: Binary.optional(),
  embedding: Embedding,
  diarization: Diarization.optional(),
})

export function validateCatalog(raw: unknown, allowedLicenses: string[]): { ok: true; catalog: Catalog } | { ok: false; errors: string[] } {
  const parsed = CatalogSchema.safeParse(raw)
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }
  const errors: string[] = []
  const seen = new Set<string>()
  for (const m of parsed.data.models) {
    if (seen.has(m.id)) errors.push(`duplicate id ${m.id}`)
    seen.add(m.id)
    if (!allowedLicenses.includes(m.license)) errors.push(`${m.id}: license ${m.license} not allowed`)
  }
  for (const a of parsed.data.asr) if (!allowedLicenses.includes(a.license)) errors.push(`${a.id}: license ${a.license} not allowed`)
  const pk = parsed.data.parakeet
  if (pk && !allowedLicenses.includes(pk.license)) errors.push(`${pk.id}: license ${pk.license} not allowed`)
  if (pk && !parsed.data.asr.some((a) => a.id === pk.languageId)) errors.push(`${pk.id}: languageId ${pk.languageId} is not a speech model in the catalog`)
  if (!allowedLicenses.includes(parsed.data.embedding.license)) errors.push(`${parsed.data.embedding.id}: license ${parsed.data.embedding.license} not allowed`)
  const d = parsed.data.diarization
  if (d) for (const m of [d.segmentation, d.embedding]) if (!allowedLicenses.includes(m.license)) errors.push(`${m.id}: license ${m.license} not allowed`)
  if (!parsed.data.models.some((m) => m.starter)) errors.push('catalog needs at least one starter model')
  return errors.length ? { ok: false, errors } : { ok: true, catalog: parsed.data as Catalog }
}
