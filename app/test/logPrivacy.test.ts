import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { CLINICAL_TEXT_MAX, logToFile, redactArgs } from '../src/main/log'

// FR-010 / Constitution I: the clinical edition's log never holds transcript text, note text or patient identifiers
const PATIENT = 'ZZPATIENT Jane Citizen'
const MEDICARE = '2123 45670 1'
const NOTE = 'ZZNOTE ' + 'Mental state: low mood, poor sleep, passive ideation. '.repeat(10)
const segments = [{ startMs: 0, endMs: 900, speaker: 'them', text: `My name is ${PATIENT}, Medicare ${MEDICARE}` }]

const saved = { info: console.info, warn: console.warn, error: console.error }
let dir = ''
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'verbatim-log-')) })
afterEach(() => { Object.assign(console, saved); rmSync(dir, { recursive: true, force: true }) })

it('clinical logs keep the shape of objects, never their text', () => {
  const file = join(dir, 'main.log')
  logToFile(file, { redact: true })
  console.info('TRANSCRIBE', 'segments', segments)
  console.info('NOTES', { meetingId: 'm1', summary: NOTE, attendees: [{ name: PATIENT }] })
  console.warn('SUMMARY', NOTE)
  console.error('engine failed', new Error(`could not parse: ${NOTE}`))
  const log = readFileSync(file, 'utf8')
  expect(log).not.toContain('ZZPATIENT')
  expect(log).not.toContain(MEDICARE)
  expect(log).not.toContain('passive ideation. Mental state')
  expect(log).toContain('[array of 1]')
  expect(log).toContain('[Object with meetingId, summary, attendees]')
  expect(log).toContain('characters withheld]')
  expect(log).not.toContain('ZZNOTE')
})

it('upstream logs are unchanged', () => {
  const file = join(dir, 'main.log')
  logToFile(file, { redact: false })
  console.info('NOTES', { summary: 'kept as before' })
  expect(readFileSync(file, 'utf8')).toContain('kept as before')
})

it('network lines (downloads, guard, links) keep their whole message for IT, still within a limit', () => {
  const line = 'embeddinggemma-300M-Q8_0.gguf did not download from huggingface.co: Download blocked: evil.example is not an approved model download address [DOWNLOAD_HOST_REFUSED]'
  expect(redactArgs(['DOWNLOAD', line])).toEqual(['DOWNLOAD', line])
  expect(redactArgs(['NOTES', line])).toEqual(['NOTES', `[text of ${line.length} characters withheld]`])
  expect(redactArgs(['DOWNLOAD', 'x'.repeat(700)])).toEqual(['DOWNLOAD', '[text of 700 characters withheld]'])
})

it('short status text and numbers pass through; longer text is withheld whole', () => {
  expect(redactArgs(['APP', 'started by=person', 3, true, null])).toEqual(['APP', 'started by=person', 3, true, null])
  expect(redactArgs(['x'.repeat(CLINICAL_TEXT_MAX)])).toEqual(['x'.repeat(CLINICAL_TEXT_MAX)])
  expect(redactArgs(['x'.repeat(CLINICAL_TEXT_MAX + 50)])).toEqual([`[text of ${CLINICAL_TEXT_MAX + 50} characters withheld]`])
})

// feature 007 (T060): voice grouping and enrolment log counts and reasons, never transcript text, vectors or names
it('DIARIZE lines and helper errors hold no transcript text, voice vectors or names', async () => {
  const { openStore } = await import('../src/main/store')
  const { rolesTables } = await import('../src/main/notes/roles')
  const { diarizeTables } = await import('../src/main/diarize/tables')
  const { createVoiceGrouping } = await import('../src/main/diarize/run')
  const { DiarizeError } = await import('../src/main/diarize/helper')
  const file = join(dir, 'main.log')
  logToFile(file, { redact: true })
  const store = openStore(':memory:'); rolesTables(store.db); diarizeTables(store)
  const ids = [0, 1].map(() => store.createMeeting({ title: PATIENT, endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 }).id)
  for (const id of ids) store.addSegments([
    { meetingId: id, track: 'me', startMs: 0, endMs: 900, text: `My name is ${PATIENT}`, speaker: 'me', words: [{ text: ' ZZPATIENT', startMs: 0, endMs: 400 }] },
    { meetingId: id, track: 'me', startMs: 2000, endMs: 2900, text: `Medicare ${MEDICARE}`, speaker: 'me', words: [{ text: ' Medicare', startMs: 2000, endMs: 2400 }] },
  ])
  const VEC = [0.123456789, 0.987654321]
  let fail = false
  const g = createVoiceGrouping({
    store, models: () => ({ segmentation: 's', embedding: 'e', modelId: 'm' }), thresholds: () => ({ cluster: 0.5, minRegionMs: 300, confident: 0.2, enrolMatch: 0.6, enrolMargin: 0.1 }),
    audio: () => (async function* () { yield new Float32Array(16000) })(), recording: () => false, lagMs: () => null,
    diarize: async () => {
      if (fail) throw new DiarizeError('helper-failed', `verbatim-diarize exited 1: ${NOTE} vector ${VEC.join(',')}`)
      return { regions: [{ startMs: 0, endMs: 1000, voice: 1, overlap: false, confidence: 0.9 }, { startMs: 1900, endMs: 3000, voice: 2, overlap: false, confidence: 0.9 }], centroids: [{ voice: 1, vector: VEC }, { voice: 2, vector: [0, 1] }], voices: 2, audioMs: 3000, elapsedMs: 1 }
    },
    voiceprint: async () => VEC, audit: () => {}, send: () => {}, tickMs: 5,
  })
  await g.group(ids[0])
  fail = true
  await g.group(ids[1])
  const log = readFileSync(file, 'utf8')
  expect(log).toContain('DIARIZE')
  expect(log).not.toContain('ZZPATIENT')
  expect(log).not.toContain(MEDICARE)
  expect(log).not.toContain('ZZNOTE')
  expect(log).not.toMatch(/0\.1234|0\.9876/)
})
