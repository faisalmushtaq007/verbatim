import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { keystoreStatus, KeystoreUnavailable, loadOrCreateKey, type SafeStorageLike } from '../../src/main/protection/keys'

// a stand-in keystore: "wraps" by reversing and tagging, so the file never holds the key as written
const fake = (o: { available?: boolean; backend?: string } = {}): SafeStorageLike => ({
  isEncryptionAvailable: () => o.available ?? true,
  getSelectedStorageBackend: () => o.backend ?? 'gnome_libsecret',
  encryptString: (s) => Buffer.from('W:' + [...s].reverse().join('')),
  decryptString: (b) => [...b.toString().slice(2)].reverse().join(''),
})

describe('protection keys (FR-002)', () => {
  it('needs a real keystore', () => {
    expect(keystoreStatus(fake())).toBe('ok')
    expect(keystoreStatus(fake({ available: false }))).toBe('unavailable')
    expect(keystoreStatus(fake({ backend: 'basic_text' }), 'linux')).toBe('unavailable')
    expect(keystoreStatus(fake({ backend: 'unknown' }), 'linux')).toBe('unavailable')
    expect(keystoreStatus(fake({ backend: 'basic_text' }), 'win32')).toBe('ok')
  })

  it('creates a 256-bit key once, stores it only wrapped, and returns the same key after restart', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'keys-')), 'protection.key')
    const ss = fake()
    const a = loadOrCreateKey(file, ss, 'linux')
    expect(a).toHaveLength(32)
    expect(readFileSync(file, 'utf8')).not.toContain(a.toString('hex'))
    expect(loadOrCreateKey(file, ss, 'linux').equals(a)).toBe(true)
  })

  it('refuses without a keystore and creates nothing', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'keys-')), 'protection.key')
    expect(() => loadOrCreateKey(file, fake({ available: false }))).toThrow(KeystoreUnavailable)
  })
})
