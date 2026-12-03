import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import type { DiarizeResult, runDiarize } from '../../src/main/diarize/helper'
import { DiarizeError } from '../../src/main/diarize/helper'
import { createVoiceGrouping, type GroupingDeps } from '../../src/main/diarize/run'
import { diarizeTables } from '../../src/main/diarize/tables'
import { effectiveRoles, rolesTables, setSpeakerRole, speakerKey } from '../../src/main/notes/roles'
import { openStore } from '../../src/main/store'
import { AUDIO_SPEAKER } from '../../src/shared/audioUpload'
import { VOICE_SPEAKER } from '../../src/shared/voices'

const thresholds = { cluster: 0.5, minRegionMs: 300, confident: 0.2, enrolMatch: 0.6, enrolMargin: 0.1 }
const w = (text: string, startMs: number) => ({ text: ` ${text}`, startMs, endMs: startMs + 400 })
const TWO: DiarizeResult = { regions: [{ startMs: 0, endMs: 1000, voice: 1, overlap: false, confidence: 0.9 }, { startMs: 1900, endMs: 3000, voice: 2, overlap: false, confidence: 0.9 }], centroids: [{ voice: 1, vector: [1, 0] }], voices: 2, audioMs: 3000, elapsedMs: 10 }

function setup(o: { kind?: 'mic' | 'import' | 'telehealth'; diarize?: typeof runDiarize; over?: Partial<GroupingDeps> } = {}) {
  const store = openStore(':memory:'); rolesTables(store.db); diarizeTables(store)
  const m = store.createMeeting({ title: 'c', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 })
  const kind = o.kind ?? 'mic'
  const track = kind === 'import' ? 'them' as const : 'me' as const
  const speaker = kind === 'import' ? AUDIO_SPEAKER : 'me'
  store.addSegments([
    { meetingId: m.id, track, startMs: 0, endMs: 900, text: 'How are you', speaker, words: [w('How', 0), w('are', 300), w('you', 500)] },
    { meetingId: m.id, track, startMs: 2000, endMs: 2900, text: 'Not great', speaker, words: [w('Not', 2000), w('great', 2500)] },
    ...(kind === 'telehealth' ? [{ meetingId: m.id, track: 'them' as const, startMs: 1000, endMs: 1500, text: 'Hi', speaker: null }] : []),
  ])
  const sent: Array<{ meetingId: string; state: string; progress: number }> = []
  const audit = vi.fn()
  const state = { recording: false, lag: null as number | null }
  const diarize = vi.fn(o.diarize ?? (async (x) => { for await (const _ of x.pcm) { /* read */ } x.onProgress?.(50); return TWO }))
  const deps: GroupingDeps = {
    store, models: () => ({ segmentation: 's.onnx', embedding: 'e.onnx', modelId: 'nemo-titanet-small' }), thresholds: () => thresholds,
    audio: (_id, t) => (t === track ? (async function* () { yield new Float32Array(48000) })() : null),
    recording: () => state.recording, lagMs: () => state.lag, diarize, audit, send: (e) => sent.push(e), cores: () => 8, tickMs: 5,
    ...o.over,
  }
  return { store, id: m.id, g: createVoiceGrouping(deps), sent, audit, diarize, state }
}
const runRow = (store: ReturnType<typeof openStore>, id: string) => store.db.prepare('SELECT state, progress, reason, voices FROM diarization_runs WHERE meeting_id = ?').get(id)
/** a diariser that waits to be told, and honours its signal */
function held() {
  const opts: Array<Parameters<typeof runDiarize>[0]> = []
  let release: () => void = () => {}
  const diarize: typeof runDiarize = (x) => new Promise((resolve, reject) => {
    opts.push(x)
    release = () => resolve(TWO)
    x.signal?.addEventListener('abort', () => reject(new DiarizeError('cancelled', 'cancelled')), { once: true })
  })
  return { diarize, opts, release: () => release() }
}

describe('voice grouping runs (FR-001, FR-001a, FR-009, FR-013, research R5/R9)', () => {
  it('a one-microphone consultation is grouped: lines get voices, the run is recorded, progress is sent, counts audited', async () => {
    const { store, id, g, sent, audit, diarize } = setup()
    expect(await g.group(id)).toBe('done')
    expect(store.segments(id).map((s) => s.speaker)).toEqual([VOICE_SPEAKER(1), VOICE_SPEAKER(2)])
    expect(runRow(store, id)).toEqual({ state: 'done', progress: 100, reason: null, voices: 2 })
    expect(sent.map((e) => e.state)).toEqual(['running', 'running', 'done'])
    expect(sent[1].progress).toBe(50)
    expect(diarize.mock.calls[0][0]).toMatchObject({ threads: 6, lowest: false, models: { segmentation: 's.onnx', embedding: 'e.onnx' } })
    expect(audit).toHaveBeenCalledWith('voices.grouped', id, expect.objectContaining({ voices: 2, lines: 2, unassigned: 0, split: 0 }))
    for (const [, , counts] of audit.mock.calls) for (const v of Object.values(counts as object)) expect(typeof v).toBe('number')
  })

  it('an imported file is grouped too; a telehealth consultation never is', async () => {
    const imported = setup({ kind: 'import' })
    expect(await imported.g.group(imported.id)).toBe('done')
    const tele = setup({ kind: 'telehealth' })
    expect(await tele.g.group(tele.id)).toBeNull()
    expect(tele.diarize).not.toHaveBeenCalled()
    expect(runRow(tele.store, tele.id)).toBeUndefined()
    expect(tele.store.segments(tele.id).map((s) => s.speaker)).toEqual(['me', null, 'me'])
  })

  it('unavailable, with a reason, when the models or the recording are missing; failed when the helper fails', async () => {
    const noModel = setup({ over: { models: () => null } })
    expect(await noModel.g.group(noModel.id)).toBe('unavailable')
    expect(runRow(noModel.store, noModel.id)).toMatchObject({ state: 'unavailable', reason: 'no-model' })
    const noAudio = setup({ over: { audio: () => null } })
    expect(await noAudio.g.group(noAudio.id)).toBe('unavailable')
    expect(runRow(noAudio.store, noAudio.id)).toMatchObject({ state: 'unavailable', reason: 'no-recording' })
    const bad = setup({ diarize: async () => { throw new DiarizeError('model-unverified', 'x') } })
    expect(await bad.g.group(bad.id)).toBe('unavailable')
    expect(runRow(bad.store, bad.id)).toMatchObject({ state: 'unavailable', reason: 'model-unverified' })
    const broken = setup({ diarize: async () => { throw new DiarizeError('helper-failed', 'x') } })
    expect(await broken.g.group(broken.id)).toBe('failed')
    expect(runRow(broken.store, broken.id)).toMatchObject({ state: 'failed', reason: 'helper-failed' })
    expect(broken.store.segments(broken.id).map((s) => s.speaker)).toEqual(['me', 'me'])
  })

  it('cancel stops it and leaves the transcript as it was', async () => {
    const h = held()
    const { store, id, g } = setup({ diarize: h.diarize })
    const p = g.group(id)
    await vi.waitFor(() => expect(h.opts).toHaveLength(1))
    g.cancel(id)
    expect(await p).toBe('cancelled')
    expect(runRow(store, id)).toMatchObject({ state: 'cancelled', reason: 'cancelled' })
    expect(store.segments(id).map((s) => s.speaker)).toEqual(['me', 'me'])
  })

  it('during a recording: one thread at the lowest priority; a run started before it is restarted that way', async () => {
    const h = held()
    const { id, g, state } = setup({ diarize: h.diarize })
    const p = g.group(id)
    await vi.waitFor(() => expect(h.opts).toHaveLength(1))
    expect(h.opts[0]).toMatchObject({ threads: 6, lowest: false })
    state.recording = true
    await vi.waitFor(() => expect(h.opts).toHaveLength(2))
    expect(h.opts[1]).toMatchObject({ threads: 1, lowest: true })
    h.release()
    expect(await p).toBe('done')
  })

  it('makes way when live transcription falls behind, and starts again when it catches up', async () => {
    const h = held()
    const { store, id, g, state, sent } = setup({ diarize: h.diarize })
    state.recording = true
    const p = g.group(id)
    await vi.waitFor(() => expect(h.opts).toHaveLength(1))
    state.lag = 3500
    await vi.waitFor(() => expect(runRow(store, id)).toMatchObject({ state: 'waiting', reason: 'asr-lag' }))
    expect(sent.some((e) => e.state === 'waiting')).toBe(true)
    state.lag = 2000
    await new Promise((r) => setTimeout(r, 40))
    expect(h.opts).toHaveLength(1)
    state.lag = 1000
    await vi.waitFor(() => expect(h.opts).toHaveLength(2))
    h.release()
    expect(await p).toBe('done')
  })

  it('times out only on time spent running with no recording', async () => {
    const h = held()
    const { store, id, g, state } = setup({ diarize: h.diarize, over: { timeoutMs: 60 } })
    state.recording = true
    const p = g.group(id)
    await new Promise((r) => setTimeout(r, 120))
    expect(runRow(store, id)).toMatchObject({ state: 'running' })
    state.recording = false
    expect(await p).toBe('failed')
    expect(runRow(store, id)).toMatchObject({ state: 'failed', reason: 'timeout' })
  })

  it('a run left running when the app closed is waiting again, and runs from the start', async () => {
    const { store, id, g } = setup()
    store.db.prepare("INSERT INTO diarization_runs (meeting_id, state, progress, voices, updated_at) VALUES (?, 'running', 40, 0, 0)").run(id)
    expect(g.interrupted()).toEqual([id])
    expect(runRow(store, id)).toMatchObject({ state: 'waiting', progress: 0 })
  })

  it('one run at a time; asking again for the same consultation joins it', async () => {
    const h = held()
    const { id, g } = setup({ diarize: h.diarize })
    const a = g.group(id), b = g.group(id)
    await vi.waitFor(() => expect(h.opts).toHaveLength(1))
    h.release()
    expect(await a).toBe('done'); expect(await b).toBe('done')
    expect(h.opts).toHaveLength(1)
  })

  it('no voice print is kept: nothing in the database holds a vector (FR-011)', async () => {
    const { store, id, g } = setup()
    await g.group(id)
    const tables = (store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '%fts%'").all() as { name: string }[]).map((t) => t.name)
    for (const t of tables) expect(JSON.stringify(store.db.prepare(`SELECT * FROM ${t}`).all())).not.toMatch(/vector|\[1,0\]/)
    expect(readdirSync('src/main/diarize').filter((f) => /writeFile|appendFile/.test(readFileSync(`src/main/diarize/${f}`, 'utf8')))).toEqual([])
  })
})

describe('grouping again (FR-009a)', () => {
  it('"Group voices" can start only with a recording kept and the models in, never on telehealth or while running', async () => {
    const s = setup(); expect(s.g.cannotGroup(s.id)).toBeNull()
    const noModel = setup({ over: { models: () => null } }); expect(noModel.g.cannotGroup(noModel.id)).toBe('no-model')
    const noAudio = setup({ over: { audio: () => null } }); expect(noAudio.g.cannotGroup(noAudio.id)).toBe('no-recording')
    const tele = setup({ kind: 'telehealth' }); expect(tele.g.cannotGroup(tele.id)).toBe('two-track')
    const h = held(); const busy = setup({ diarize: h.diarize })
    const p = busy.g.group(busy.id)
    expect(busy.g.cannotGroup(busy.id)).toBe('busy')
    await vi.waitFor(() => expect(h.opts).toHaveLength(1)); h.release(); await p
  })

  it('a grouped consultation grouped again keeps the clinician\'s confirmed labels on their lines', async () => {
    const { store, id, g } = setup()
    expect(await g.group(id)).toBe('done')
    const key = speakerKey({ track: 'me', speaker: VOICE_SPEAKER(1) })
    setSpeakerRole(store.db, id, key, { role: 'clinician', status: 'confirmed' })
    expect(await g.group(id)).toBe('done')
    const segs = store.segments(id)
    expect(effectiveRoles(store.db, id, segs).get(segs[0].id)).toEqual({ role: 'clinician', status: 'confirmed' })
    expect(store.db.prepare('SELECT COUNT(*) AS n FROM speaker_roles').get()).toEqual({ n: 0 })
  })
})

// US5 (T048, FR-011c): the enrolled clinician's voice, found among the consultation's voices
describe('the enrolled clinician (FR-011c)', () => {
  const two = (a: number[], b: number[]): DiarizeResult => ({ ...TWO, centroids: [{ voice: 1, vector: a }, { voice: 2, vector: b }] })
  const roleOf = (store: ReturnType<typeof openStore>, id: string, voice: number) =>
    store.db.prepare('SELECT role, status FROM speaker_roles WHERE meeting_id = ? AND speaker_key = ?').get(id, speakerKey({ track: 'me', speaker: VOICE_SPEAKER(voice) }))
  const matchedOf = (store: ReturnType<typeof openStore>, id: string) => (store.db.prepare('SELECT matched FROM diarization_runs WHERE meeting_id = ?').get(id) as { matched: number }).matched

  it('one voice matches: it is Clinician, confirmed; the run says so; voice.matched audited with no content', async () => {
    const { store, id, g, audit, diarize } = setup({ diarize: async () => two([1, 0], [0, 1]), over: { voiceprint: async () => [1, 0] } })
    expect(await g.group(id)).toBe('done')
    expect(diarize.mock.calls[0][0].centroids).toBe(true)
    expect(roleOf(store, id, 1)).toEqual({ role: 'clinician', status: 'confirmed' })
    expect(roleOf(store, id, 2)).toBeUndefined()
    expect(matchedOf(store, id)).toBe(1)
    expect(audit).toHaveBeenCalledWith('voice.matched', id, undefined)
  })
  it('the voices are numbered by first speech: the match follows the voice, not the helper\'s number', async () => {
    // the helper calls the first speaker 2: in the transcript they are Speaker 1
    const swapped: DiarizeResult = { ...TWO, regions: TWO.regions.map((r) => ({ ...r, voice: 3 - r.voice })), centroids: [{ voice: 1, vector: [0, 1] }, { voice: 2, vector: [1, 0] }] }
    const { store, id, g } = setup({ diarize: async () => swapped, over: { voiceprint: async () => [1, 0] } })
    await g.group(id)
    expect(roleOf(store, id, 1)).toEqual({ role: 'clinician', status: 'confirmed' })
  })
  it('no voice, or two, match: nothing is labelled', async () => {
    for (const r of [two([0, 1], [0, 1]), two([1, 0.05], [1, 0])]) {
      const { store, id, g, audit } = setup({ diarize: async () => r, over: { voiceprint: async () => [1, 0] } })
      await g.group(id)
      expect(roleOf(store, id, 1)).toBeUndefined(); expect(roleOf(store, id, 2)).toBeUndefined()
      expect(matchedOf(store, id)).toBe(0)
      expect(audit).not.toHaveBeenCalledWith('voice.matched', id, undefined)
    }
  })
  it('not enrolled: no centroids asked for, nothing labelled', async () => {
    const { store, id, g, diarize } = setup({ over: { voiceprint: async () => null } })
    await g.group(id)
    expect(diarize.mock.calls[0][0].centroids).toBe(false)
    expect(roleOf(store, id, 1)).toBeUndefined()
  })
  it("the clinician's own labels are never overwritten", async () => {
    const { store, id, g } = setup({ diarize: async () => two([1, 0], [0, 1]), over: { voiceprint: async () => [1, 0] } })
    await g.group(id)
    // the clinician says Speaker 1 is the patient; grouping again matches Speaker 1 again
    setSpeakerRole(store.db, id, speakerKey({ track: 'me', speaker: VOICE_SPEAKER(1) }), { role: 'patient', status: 'confirmed' })
    const lines = store.segments(id)
    const roles = effectiveRoles(store.db, id, lines.map((s) => ({ id: s.id, track: s.track, speaker: s.speaker })))
    expect(roles.get(lines[0].id)).toMatchObject({ role: 'patient', status: 'confirmed' })
    await g.group(id)
    const again = store.segments(id)
    const after = effectiveRoles(store.db, id, again.map((s) => ({ id: s.id, track: s.track, speaker: s.speaker })))
    expect(after.get(again[0].id)).toMatchObject({ role: 'patient', status: 'confirmed' })
  })
})
