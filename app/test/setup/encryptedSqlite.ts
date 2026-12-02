// Runs the existing store and library suites on the clinical edition's encrypted database (specs/002 T016):
// every `new DatabaseSync(file)` becomes protection/db.ts openEncryptedDatabase(file, key). Used by vitest.encrypted.config.ts.
import { vi } from 'vitest'

vi.mock('node:sqlite', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:sqlite')>()
  const { adaptDriver, openEncryptedDatabase } = await import('../../src/main/protection/db')
  const Driver = (await import('better-sqlite3-multiple-ciphers')).default
  const key = Buffer.alloc(32, 7)
  // in-memory databases can't take a key: same driver and adapter, unencrypted (only files are kept, and they are encrypted)
  class DatabaseSync {
    constructor(file: string) {
      const memory = file === ':memory:' || file === ''
      return (memory ? adaptDriver(new Driver(file)) : openEncryptedDatabase(file, key)) as unknown as DatabaseSync
    }
  }
  return { ...real, DatabaseSync, default: { ...real, DatabaseSync } }
})
