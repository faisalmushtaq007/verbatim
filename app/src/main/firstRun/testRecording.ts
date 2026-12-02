/**
 * The setup test recording (specs/006-installer-first-run FR-015, research §6): the clinician confirms they are alone,
 * says a few words, and sees them transcribed on this computer. At most 30 s; only the microphone's samples are kept,
 * in memory; the recorder's own working folder is deleted when it stops (and any leftover at the next launch). It
 * creates no consultation, saves no transcript, and is refused while a consultation is recording.
 */
import { rmSync } from 'node:fs'
import { ipcMain } from 'electron'
import type { StepResult } from '../../shared/setup'

export const TEST_MAX_MS = 30_000
const RATE = 16_000

/** the parts of a capture this needs (main/capture.ts Capture) */
export type ClipCapture = {
  on(e: 'pcm', fn: (track: 'me' | 'them', ms: number, samples: Float32Array) => void): unknown
  stop(): Promise<void>
}

export type TestRecordingDeps = {
  /** the recorder's working folder: deleted after every test */
  dir: string
  startCapture(dir: string): ClipCapture
  transcribe(samples: Float32Array): Promise<string>
  /** a consultation is recording now */
  busy(): boolean
  micAllowed(): Promise<boolean>
  audit(action: 'setup.test_confirmed'): void
  /** the step's result goes to the first-run record */
  result(r: StepResult): void
  now?: () => number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (t: unknown) => void
}

export type TestRecording = ReturnType<typeof createTestRecording>

/** "heard" means words, not a cough: at least two letters' worth of text */
const heardWords = (t: string) => /\p{L}.*\p{L}/u.test(t)

export function createTestRecording(d: TestRecordingDeps) {
  const now = () => (d.now ?? Date.now)()
  const setTimer = d.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
  const clearTimer = d.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>))
  let cap: ClipCapture | undefined
  let parts: Float32Array[] = []
  let count = 0
  let timer: unknown
  let transcript: string | undefined
  let stopping: Promise<{ transcript: string; heard: boolean }> | undefined

  const wipe = () => { try { rmSync(d.dir, { recursive: true, force: true }) } catch { /* nothing to remove */ } }

  async function start(o: unknown): Promise<{ ok: true } | { ok: false; reason: 'TEST_UNCONFIRMED' | 'TEST_BUSY' | 'MIC_DENIED' }> {
    if (!o || typeof o !== 'object' || (o as { confirmedAlone?: unknown }).confirmedAlone !== true) return { ok: false, reason: 'TEST_UNCONFIRMED' }
    if (d.busy()) return { ok: false, reason: 'TEST_BUSY' }
    if (!(await d.micAllowed())) return { ok: false, reason: 'MIC_DENIED' }
    if (cap) await stop()
    discard()
    d.audit('setup.test_confirmed')
    parts = []; count = 0
    cap = d.startCapture(d.dir)
    cap.on('pcm', (track, _ms, samples) => {
      if (track !== 'me' || count >= TEST_MAX_MS * RATE / 1000) return
      const room = TEST_MAX_MS * RATE / 1000 - count
      const s = samples.length > room ? samples.slice(0, room) : samples
      parts.push(s); count += s.length
    })
    timer = setTimer(() => { void stop() }, TEST_MAX_MS)
    return { ok: true }
  }

  function stop(): Promise<{ transcript: string; heard: boolean }> {
    if (stopping) return stopping
    stopping = (async () => {
      clearTimer(timer)
      const c = cap
      cap = undefined
      try { await c?.stop() } catch { /* the recorder ended on its own */ }
      wipe()
      const samples = new Float32Array(count)
      let at = 0
      for (const p of parts) { samples.set(p, at); at += p.length }
      parts = []; count = 0
      let text = ''
      if (samples.length) { try { text = await d.transcribe(samples) } catch (e) { console.warn('SETUP', 'test recording could not be transcribed', e instanceof Error ? e.message : e) } }
      samples.fill(0)
      const heard = heardWords(text)
      transcript = heard ? text : undefined
      d.result(heard ? { status: 'passed', checkedAt: now() } : { status: 'failed', checkedAt: now(), reason: 'NO_SPEECH' })
      return { transcript: transcript ?? '', heard }
    })().finally(() => { stopping = undefined })
    return stopping
  }

  function discard() { transcript = undefined }

  return {
    start,
    stop,
    discard,
    skip(): StepResult {
      const r: StepResult = { status: 'skipped', checkedAt: now() }
      d.result(r)
      return r
    },
    /** at launch: anything a crash left behind goes */
    sweep: wipe,
    /** tests */
    transcript: () => transcript,
    recording: () => !!cap,
  }
}

export function hookTestRecording(t: TestRecording, view: () => unknown) {
  ipcMain.handle('first-run:test-start', (_e, o: unknown) => t.start(o))
  ipcMain.handle('first-run:test-stop', () => t.stop())
  ipcMain.handle('first-run:test-skip', () => { t.skip(); return view() })
  ipcMain.handle('first-run:test-discard', () => { t.discard() })
}
