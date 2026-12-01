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
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'yogurt-log-')) })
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
