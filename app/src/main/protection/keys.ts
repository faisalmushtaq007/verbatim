/**
 * Clinical edition keys (specs/002-patient-data-protection, research §2): one random 256-bit key per purpose, stored
 * only wrapped by the operating system's keystore (Electron safeStorage: DPAPI, Keychain, Secret Service/KWallet).
 * No keystore → no consultation data (FR-002). Key material is never logged.
 */
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export type SafeStorageLike = {
  isEncryptionAvailable(): boolean
  getSelectedStorageBackend?(): string
  encryptString(plain: string): Buffer
  decryptString(cipher: Buffer): string
}

export type KeystoreStatus = 'ok' | 'unavailable'

/** a keystore that really protects the key: Linux's "basic_text" fallback only obscures it */
export function keystoreStatus(ss: SafeStorageLike, platform: string = process.platform): KeystoreStatus {
  if (!ss.isEncryptionAvailable()) return 'unavailable'
  if (platform === 'linux') {
    const backend = ss.getSelectedStorageBackend?.() ?? 'unknown'
    if (backend === 'basic_text' || backend === 'unknown') return 'unavailable'
  }
  return 'ok'
}

export class KeystoreUnavailable extends Error {
  code = 'KEYSTORE_UNAVAILABLE'
  constructor() { super('This computer is not set up to protect patient data: no secure system keystore') }
}

/** The key in `file`, created on first use. The file holds only the keystore-wrapped key. */
export function loadOrCreateKey(file: string, ss: SafeStorageLike, platform: string = process.platform): Buffer {
  if (keystoreStatus(ss, platform) !== 'ok') throw new KeystoreUnavailable()
  if (existsSync(file)) {
    const hex = ss.decryptString(Buffer.from(readFileSync(file, 'utf8').trim(), 'base64'))
    const key = Buffer.from(hex, 'hex')
    if (key.length !== 32) throw new Error(`protection key ${file} is damaged`)
    return key
  }
  const key = randomBytes(32)
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, ss.encryptString(key.toString('hex')).toString('base64'), { mode: 0o600 })
  renameSync(tmp, file)
  return key
}
