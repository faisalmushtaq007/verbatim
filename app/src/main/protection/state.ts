/** The clinical edition's keys, once unlocked at startup (specs/002-patient-data-protection research §2). */
import { join } from 'node:path'
import { loadOrCreateKey, type SafeStorageLike } from './keys'

let keys: { data: Buffer; audit: Buffer } | undefined

/** loads (or creates) the keys; throws KeystoreUnavailable when the computer can't protect them */
export function unlockProtection(userData: string, ss: SafeStorageLike, platform: string = process.platform) {
  keys = {
    data: loadOrCreateKey(join(userData, 'protection.key'), ss, platform),
    audit: loadOrCreateKey(join(userData, 'audit.key'), ss, platform),
  }
  return keys
}

export function dataKey(): Buffer {
  if (!keys) throw new Error('protection is not unlocked')
  return keys.data
}
export function auditKey(): Buffer {
  if (!keys) throw new Error('protection is not unlocked')
  return keys.audit
}
/** tests */
export function setKeysForTests(k: { data: Buffer; audit: Buffer } | undefined) { keys = k }
