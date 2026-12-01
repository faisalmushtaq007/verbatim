import { defineConfig, mergeConfig } from 'vitest/config'
import base from './vitest.config'

// The whole unit suite again, with every node:sqlite database swapped for the clinical edition's encrypted driver
// (specs/002-patient-data-protection T016): the store and everything built on it must behave the same. pnpm test:encrypted-store
export default mergeConfig(base, defineConfig({
  test: { setupFiles: ['test/setup/encryptedSqlite.ts'] },
}))
