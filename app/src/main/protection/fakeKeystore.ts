/** Test (fake) mode only: a stand-in for the computer's keystore, so e2e runs on machines without one (CI). */
import type { SafeStorageLike } from './keys'

export const fakeKeystore = (available: boolean): SafeStorageLike => ({
  isEncryptionAvailable: () => available,
  getSelectedStorageBackend: () => (available ? 'fake' : 'basic_text'),
  encryptString: (s) => Buffer.from(`fake:${Buffer.from(s).toString('base64')}`),
  decryptString: (b) => Buffer.from(b.toString().slice(5), 'base64').toString(),
})
