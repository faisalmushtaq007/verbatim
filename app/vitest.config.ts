import { defineConfig } from 'vitest/config'
// the build constants (electron.vite.config.ts)
const define = { __BUILD_ID__: JSON.stringify('test'), __BUILD_KIND__: JSON.stringify(process.env.VERBATIM_BUILD === 'release' ? 'release' : 'pilot') }
// GitHub's Windows runners open and write SQLite many times slower than a Mac: tests that take a second here pass 5 s there
export default defineConfig({ define, test: { include: ['test/**/*.test.ts'], setupFiles: ['test/setup/locale.ts'], testTimeout: process.platform === 'win32' ? 30_000 : 5_000, hookTimeout: process.platform === 'win32' ? 30_000 : 10_000 } })
