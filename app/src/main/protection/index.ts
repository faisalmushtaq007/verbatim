/**
 * The clinical edition's patient data protection (specs/002-patient-data-protection), as used by index.ts.
 * Upstream Yogurt never calls into this module.
 */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { decryptToFile, encryptFile, ENC_SUFFIX, isEncrypted } from './audioCrypt'
import { openEncryptedDatabase } from './db'
import { dataKey } from './state'

/** files that hold sound: recordings, crash parts, uploads and the mic without echo */
export const isAudioFile = (name: string): boolean => /\.(m4a|ogg|wav|opus|mp3|flac|aac)$/i.test(name)

export { auditKey, dataKey, setKeysForTests, unlockProtection } from './state'

/** how the store opens its database in the clinical edition */
export const encryptedOpener = () => (file: string): DatabaseSync => openEncryptedDatabase(file, dataKey())

/** every audio file in a consultation's folder, encrypted (stop, and the startup sweep) */
export async function encryptMeetingAudio(dir: string): Promise<number> {
  if (!existsSync(dir)) return 0
  let n = 0
  for (const name of readdirSync(dir)) {
    if (isEncrypted(name) || !isAudioFile(name) || name.endsWith('.part')) continue
    await encryptFile(join(dir, name), dataKey())
    n++
  }
  return n
}

/** At startup: any plaintext audio left by a crash or an older build, except in folders still recording */
export async function sweepPlainAudio(meetingsDir: string, active: (id: string) => boolean): Promise<number> {
  if (!existsSync(meetingsDir)) return 0
  let n = 0
  for (const id of readdirSync(meetingsDir)) {
    if (active(id)) continue
    try { n += await encryptMeetingAudio(join(meetingsDir, id)) } catch (e) { console.error('PROTECT', 'encrypting a recording failed', e) }
  }
  return n
}

/** Before a finished consultation records again: its audio back to plaintext, so the recorder can add to it. */
export async function decryptMeetingAudio(dir: string): Promise<void> {
  if (!existsSync(dir)) return
  const { rm } = await import('node:fs/promises')
  for (const name of readdirSync(dir)) {
    if (!isEncrypted(name)) continue
    const plain = join(dir, name.slice(0, -ENC_SUFFIX.length))
    await decryptToFile(join(dir, name), plain, dataKey())
    await rm(join(dir, name), { force: true })
  }
}

/** A plaintext copy of one encrypted file for a tool that reads paths (transcribing again); remove it after */
export async function plainCopy(encPath: string): Promise<{ path: string; done(): Promise<void> }> {
  const { rm } = await import('node:fs/promises')
  const path = encPath.slice(0, -ENC_SUFFIX.length).replace(/(\.[^.]+)$/, '.reading$1')
  await decryptToFile(encPath, path, dataKey())
  return { path, done: () => rm(path, { force: true }) }
}
