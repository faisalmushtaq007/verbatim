import { describe, expect, it } from 'vitest'
import { ChecksumError, DiskSpaceError } from '../../src/main/downloader'
import { checkKeystore, checkPermissions, downloadReason, modelsResult } from '../../src/main/firstRun/checks'
import type { SafeStorageLike } from '../../src/main/protection/keys'
import type { PermissionStatus } from '../../src/main/permissions'

const store = (o: Partial<SafeStorageLike> & { backend?: string; broken?: boolean } = {}): SafeStorageLike & { written: string[] } => {
  const written: string[] = []
  return {
    written,
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => o.backend ?? 'gnome_libsecret',
    encryptString: (p) => { written.push(p); return Buffer.from('x' + p) },
    decryptString: (c) => (o.broken ? 'nope' : c.toString().slice(1)),
    ...o,
  }
}

const perms = (o: Partial<PermissionStatus>): PermissionStatus => ({ mic: 'granted', systemAudio: 'granted', calendar: 'unknown', notifications: 'unknown', accessibility: 'unknown', ...o })
const MAC = ['mic', 'systemAudio', 'calendar', 'notifications', 'accessibility'] as const

describe('keystore step (research §4)', () => {
  it('passes with a working keystore and protection unlocked; the probe is random and never kept', () => {
    const ss = store()
    expect(checkKeystore(ss, { platform: 'linux', unlocked: true, now: 1 })).toEqual({ status: 'passed', checkedAt: 1 })
    const again = store()
    checkKeystore(again, { platform: 'linux', unlocked: true })
    expect(ss.written[0]).toMatch(/^[0-9a-f]{64}$/)
    expect(again.written[0]).not.toBe(ss.written[0])
  })
  it('names what is wrong', () => {
    expect(checkKeystore(store({ isEncryptionAvailable: () => false }), { unlocked: true }).reason).toBe('KEYSTORE_UNAVAILABLE')
    expect(checkKeystore(store({ backend: 'basic_text' }), { platform: 'linux', unlocked: true }).reason).toBe('KEYSTORE_BASIC_TEXT')
    expect(checkKeystore(store({ broken: true }), { platform: 'linux', unlocked: true }).reason).toBe('KEYSTORE_ROUNDTRIP')
    expect(checkKeystore(store({ decryptString: () => { throw new Error('locked') } }), { platform: 'darwin', unlocked: true }).reason).toBe('KEYSTORE_ROUNDTRIP')
    expect(checkKeystore(store(), { platform: 'darwin', unlocked: false }).reason).toBe('KEYSTORE_UNAVAILABLE')
  })
})

describe('permissions step', () => {
  it('needs the microphone; call audio is recorded, never required', () => {
    expect(checkPermissions(perms({}), { kinds: MAC, now: 1 })).toEqual({ status: 'passed', checkedAt: 1, telehealth: true })
    expect(checkPermissions(perms({ systemAudio: 'denied' }), { kinds: MAC })).toMatchObject({ status: 'passed', telehealth: false, reason: 'CALL_AUDIO_DENIED' })
    expect(checkPermissions(perms({ mic: 'denied' }), { kinds: MAC })).toMatchObject({ status: 'failed', reason: 'MIC_DENIED' })
    expect(checkPermissions(perms({ mic: 'unknown' }), { kinds: MAC })).toMatchObject({ status: 'failed', reason: 'MIC_DENIED' })
    expect(checkPermissions(perms({ mic: 'restricted' }), { kinds: MAC })).toMatchObject({ status: 'failed', reason: 'MIC_BLOCKED_BY_ORG' })
  })
  it('a computer that does not ask (Windows, Linux) passes unless the mic was found blocked', () => {
    expect(checkPermissions(perms({ mic: 'unknown', systemAudio: 'unknown' }), { kinds: [] })).toMatchObject({ status: 'passed', telehealth: true })
    expect(checkPermissions(perms({ mic: 'denied' }), { kinds: [] })).toMatchObject({ status: 'failed', reason: 'MIC_DENIED' })
  })
})

describe('models step (research §3, FR-011)', () => {
  it('maps download failures to reason codes', () => {
    expect(downloadReason(new DiskSpaceError(12))).toBe('DISK_SPACE')
    expect(downloadReason(new ChecksumError('bad'))).toBe('CHECKSUM')
    expect(downloadReason(Object.assign(new Error('refused'), { code: 'DOWNLOAD_HOST_REFUSED' }))).toBe('HOSTS_BLOCKED')
    expect(downloadReason(Object.assign(new Error('blocked'), { code: 'EGRESS_BLOCKED' }))).toBe('HOSTS_BLOCKED')
    expect(downloadReason(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND' } }))).toBe('HOSTS_BLOCKED')
    expect(downloadReason(new Error('net::ERR_CONNECTION_REFUSED'))).toBe('HOSTS_BLOCKED')
    // not the network: a speech helper missing from the install must not send IT to the firewall
    expect(downloadReason(new Error('whisper-server could not start: spawn /opt/Verbatim/resources/bin/whisper-server ENOENT'))).toBe('MODELS_SETUP_FAILED')
    expect(downloadReason(new Error('something else'))).toBe('MODELS_SETUP_FAILED')
    expect(downloadReason(Object.assign(new TypeError('fetch failed'), { cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', message: 'unable to verify the first certificate' } }))).toBe('TLS_FAILED')
    expect(downloadReason(new Error('The download stopped receiving data. Check your internet connection and try again.'))).toBe('DOWNLOAD_STALLED')
  })
  const diar = { segmentation: '/m/diar/seg.onnx', embedding: '/m/diar/emb.onnx' }
  it('passes once speech, the first notes model and the voice models are in; the better notes model is never required', () => {
    expect(modelsResult({ phase: 'ready', fraction: 1, notesUpgradeBytes: 9e9, notesUpgradeInstalled: false }, { asr: '/m/asr.bin', llm: '/m/small.gguf', diar }, 1)).toEqual({ status: 'passed', checkedAt: 1 })
  })
  it('feature 007: waits for the voice models, verified like the others', () => {
    expect(modelsResult({ phase: 'ready', fraction: 1 }, { asr: '/m/asr.bin', llm: '/m/small.gguf' }, 1)).toBe('running')
  })
  it('feature 007: a voice-model download that fails says why; a blocked host is HOSTS_BLOCKED (huggingface.co, nothing new to allow)', () => {
    expect(modelsResult({ phase: 'ready', fraction: 1, voicesError: 'x', voicesReason: 'HOSTS_BLOCKED' }, { asr: '/m/asr.bin', llm: '/m/small.gguf' })).toMatchObject({ status: 'failed', reason: 'HOSTS_BLOCKED' })
    expect(modelsResult({ phase: 'ready', fraction: 1, voicesError: 'x' }, { asr: '/m/asr.bin', llm: '/m/small.gguf' })).toMatchObject({ status: 'failed', reason: 'MODELS_SETUP_FAILED' })
    // once they land the error is gone
    expect(modelsResult({ phase: 'ready', fraction: 1 }, { asr: '/m/asr.bin', llm: '/m/small.gguf', diar }, 2)).toEqual({ status: 'passed', checkedAt: 2 })
  })
  it('is still running while anything required downloads', () => {
    expect(modelsResult({ phase: 'checking', fraction: 0 }, undefined)).toBe('running')
    expect(modelsResult({ phase: 'downloading', fraction: 0.4 }, undefined)).toBe('running')
    expect(modelsResult({ phase: 'ready', fraction: 1, notesDownloading: true }, { asr: '/m/asr.bin' })).toBe('running')
  })
  it('fails with the download reason', () => {
    expect(modelsResult({ phase: 'error', fraction: 0.2, reason: 'DISK_SPACE' }, undefined)).toMatchObject({ status: 'failed', reason: 'DISK_SPACE' })
    expect(modelsResult({ phase: 'ready', fraction: 1, notesError: 'x', notesReason: 'CHECKSUM' }, { asr: '/m/asr.bin' })).toMatchObject({ status: 'failed', reason: 'CHECKSUM' })
  })
  // resuming an interrupted download from its .part file is the downloader's own behaviour, tested in
  // test/downloader.test.ts (SC-004); setup only reports it as 'running' until it completes
})
