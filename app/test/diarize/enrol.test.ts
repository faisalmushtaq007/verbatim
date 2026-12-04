// Feature 007 US5 (T047): the clinician's own voiceprint. Opt-in, encrypted at rest with the profile data key, one per
// profile, replaced by re-enrolment, gone from disk when deleted (FR-011a–d, SC-009). Audio stays in memory.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Embedding } from '../../src/main/diarize/helper'
import { averageVectors, createEnrolment, deleteVoiceprint, judgePassage, loadVoiceprint, MIN_SNR_DB, MIN_SPEECH_MS, PASSAGES, saveVoiceprint, type EnrolDeps } from '../../src/main/diarize/enrol'

const key = randomBytes(32)
const dir = () => mkdtempSync(join(tmpdir(), 'verbatim-enrol-'))
const good = (vector: number[]): Embedding => ({ dims: vector.length, vector, speechMs: 9000, snr: 25 })

function setup(o: Partial<EnrolDeps> & { embeddings?: Embedding[] } = {}) {
  const root = dir()
  const audit = vi.fn()
  const recorded: Float32Array[] = []
  const queue = [...(o.embeddings ?? [good([1, 0, 0, 0]), good([0.9, 0.1, 0, 0]), good([1, 0.1, 0, 0])])]
  const e = createEnrolment({
    path: join(root, 'voiceprint.enc'),
    dataKey: () => key,
    modelId: () => 'titanet-small',
    record: async () => { const s = new Float32Array(16_000 * 10).fill(0.2); recorded.push(s); return s },
    embed: async (pcm) => { for await (const _ of pcm) { /* read like the helper */ } return queue.shift()! },
    busy: () => false,
    audit,
    now: () => 1_700_000_000_000,
    ...o,
  })
  return { e, root, audit, recorded, path: join(root, 'voiceprint.enc') }
}

describe('passage checks (FR-011d)', () => {
  it('rejects silence, too little speech and a noisy room, with a reason', () => {
    expect(judgePassage({ dims: 4, vector: [1, 0, 0, 0], speechMs: 200, snr: 30 })).toBe('no-speech')
    expect(judgePassage({ dims: 4, vector: [1, 0, 0, 0], speechMs: MIN_SPEECH_MS - 1, snr: 30 })).toBe('too-short')
    expect(judgePassage({ dims: 4, vector: [1, 0, 0, 0], speechMs: 9000, snr: MIN_SNR_DB - 1 })).toBe('too-noisy')
    expect(judgePassage(good([1, 0, 0, 0]))).toBeNull()
  })
  it('three passages to read', () => {
    expect(PASSAGES).toHaveLength(3)
    for (const p of PASSAGES) expect(p.split(/\s+/).length).toBeGreaterThan(15)
  })
  it('the voiceprint is the normalised mean of the passages', () => {
    const v = averageVectors([[2, 0], [0, 2]])
    expect(v[0]).toBeCloseTo(Math.SQRT1_2); expect(v[1]).toBeCloseTo(Math.SQRT1_2)
  })
})

describe('the voiceprint file (FR-011b)', () => {
  it('is encrypted: no plaintext vector or model id on disk, and only this key opens it', async () => {
    const path = join(dir(), 'voiceprint.enc')
    await saveVoiceprint(path, { version: 1, modelId: 'titanet-small', dims: 3, vector: [0.123456, 0.654321, 0.111111], enrolledAt: 5, passages: 3 }, key)
    const raw = readFileSync(path)
    expect(raw.toString('latin1')).not.toMatch(/0\.123456|titanet|vector/)
    expect(await loadVoiceprint(path, key, 'titanet-small')).toMatchObject({ state: 'enrolled', print: { vector: [0.123456, 0.654321, 0.111111], enrolledAt: 5 } })
    await expect(loadVoiceprint(path, randomBytes(32), 'titanet-small')).rejects.toThrow()
    // nothing written next to it (no plaintext staging file)
    expect(readdirSync(join(path, '..'))).toEqual(['voiceprint.enc'])
  })
  it('made with another embedding model it is stale, not used', async () => {
    const path = join(dir(), 'voiceprint.enc')
    await saveVoiceprint(path, { version: 1, modelId: 'old-model', dims: 2, vector: [1, 0], enrolledAt: 5, passages: 3 }, key)
    expect(await loadVoiceprint(path, key, 'titanet-small')).toEqual({ state: 'stale', enrolledAt: 5 })
  })
  it('absent when there is none', async () => {
    expect(await loadVoiceprint(join(dir(), 'voiceprint.enc'), key, 'titanet-small')).toEqual({ state: 'absent' })
  })
  it('delete overwrites then removes it: the file is gone (SC-009)', async () => {
    const path = join(dir(), 'voiceprint.enc')
    await saveVoiceprint(path, { version: 1, modelId: 'm', dims: 2, vector: [1, 0], enrolledAt: 5, passages: 3 }, key)
    await deleteVoiceprint(path)
    expect(existsSync(path)).toBe(false)
    await deleteVoiceprint(path) // nothing there: fine
  })
})

describe('enrolment (FR-011a)', () => {
  it('refuses to start without the explicit agreement', async () => {
    const { e } = setup()
    expect(await e.start({})).toEqual({ ok: false, reason: 'not-agreed' })
    expect(await e.start({ agreed: 'yes' })).toEqual({ ok: false, reason: 'not-agreed' })
    expect(await e.passage(0)).toEqual({ ok: false, reason: 'not-started' })
  })
  it('refuses while a consultation records, and before the voice models are in', async () => {
    expect(await setup({ busy: () => true }).e.start({ agreed: true })).toEqual({ ok: false, reason: 'busy' })
    expect(await setup({ modelId: () => null }).e.start({ agreed: true })).toEqual({ ok: false, reason: 'no-model' })
  })
  it('three accepted passages, then finish: one encrypted voiceprint, audited with counts only; the audio is wiped', async () => {
    const { e, audit, recorded, path } = setup()
    expect(await e.start({ agreed: true })).toEqual({ ok: true, passages: PASSAGES })
    for (const i of [0, 1, 2]) expect(await e.passage(i)).toEqual({ ok: true })
    expect(await e.finish()).toEqual({ ok: true })
    expect(existsSync(path)).toBe(true)
    expect(audit).toHaveBeenCalledWith('voice.enrolled', { passages: 3 })
    expect(JSON.stringify(audit.mock.calls)).not.toMatch(/0\.9|vector|titanet/)
    expect(recorded.every((s) => s.every((x) => x === 0))).toBe(true)
    expect(await e.status()).toEqual({ enrolled: true, enrolledAt: 1_700_000_000_000 })
    const print = await e.voiceprint()
    expect(print).toHaveLength(4)
  })
  it('a rejected passage says why and is not counted; finish needs all three', async () => {
    const { e } = setup({ embeddings: [good([1, 0]), { dims: 2, vector: [1, 0], speechMs: 2000, snr: 30 }, good([1, 0])] })
    await e.start({ agreed: true })
    expect(await e.passage(0)).toEqual({ ok: true })
    expect(await e.passage(1)).toEqual({ ok: false, reason: 'too-short' })
    expect(await e.finish()).toEqual({ ok: false, reason: 'passages' })
  })
  it('re-enrolment replaces the voiceprint; one per profile', async () => {
    const { e, path, root } = setup({ embeddings: [good([1, 0]), good([1, 0]), good([1, 0]), good([0, 1]), good([0, 1]), good([0, 1])] })
    await e.start({ agreed: true }); for (const i of [0, 1, 2]) await e.passage(i); await e.finish()
    await e.start({ agreed: true }); for (const i of [0, 1, 2]) await e.passage(i); await e.finish()
    expect(await e.voiceprint()).toEqual([0, 1])
    expect(readdirSync(root)).toEqual(['voiceprint.enc'])
    expect(existsSync(path)).toBe(true)
  })
  it('delete: gone from disk, audited, no longer used', async () => {
    const { e, path, audit } = setup()
    await e.start({ agreed: true }); for (const i of [0, 1, 2]) await e.passage(i); await e.finish()
    expect(await e.delete()).toEqual({ ok: true })
    expect(existsSync(path)).toBe(false)
    expect(audit).toHaveBeenCalledWith('voice.enrolment_deleted', undefined)
    expect(await e.status()).toEqual({ enrolled: false })
    expect(await e.voiceprint()).toBeNull()
  })
  it('a voiceprint from another embedding model is reported stale and not used', async () => {
    let model = 'titanet-small'
    const { e } = setup({ modelId: () => model })
    await e.start({ agreed: true }); for (const i of [0, 1, 2]) await e.passage(i); await e.finish()
    model = 'another'
    expect(await e.status()).toEqual({ enrolled: false, enrolledAt: 1_700_000_000_000, stale: true })
    expect(await e.voiceprint()).toBeNull()
  })
  it('the helper finding no speech is a reason, not an error', async () => {
    const { DiarizeError } = await import('../../src/main/diarize/helper')
    const { e } = setup({ embed: async () => { throw new DiarizeError('no-recording', 'less than a second of audio') } })
    await e.start({ agreed: true })
    expect(await e.passage(0)).toEqual({ ok: false, reason: 'no-speech' })
  })
})

describe('the voiceprint stays out of everything that leaves (FR-011b)', () => {
  it('lives outside the database and the meetings folder, so no export, letter or copy can include it', () => {
    // exports read the database and meeting folders; the voiceprint is userData/voiceprint.enc, beside them
    const src = readFileSync('src/main/index.ts', 'utf8')
    expect(src).toMatch(/voiceprint\.enc/)
    for (const f of ['src/main/protection/audit.ts', 'src/main/store.ts']) expect(readFileSync(f, 'utf8')).not.toMatch(/voiceprint/)
  })
})
