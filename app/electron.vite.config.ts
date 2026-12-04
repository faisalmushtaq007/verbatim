import { execSync } from 'node:child_process'
import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import { normalizePath, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The clinical edition (specs/001-offline-lockdown): VERBATIM_EDITION=clinical at build time
const clinical = process.env.VERBATIM_EDITION === 'clinical'
const gitSha = (() => { try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return 'dev' } })()
const define = {
  __CLINICAL__: JSON.stringify(clinical),
  __BUILD_ID__: JSON.stringify(`${gitSha}-${clinical ? 'clinical' : 'upstream'}`),
  // specs/006-installer-first-run: a signed clinical release, or an unsigned pilot (the default)
  __BUILD_KIND__: JSON.stringify(process.env.VERBATIM_BUILD === 'release' ? 'release' : 'pilot'),
}

/**
 * Clinical edition: modules that reach outside the computer are swapped for stubs with the same exports at build time,
 * so their code (and electron-updater, bonjour-service, ical.js behind them) is absent from the bundle, not just off.
 * Upstream files stay untouched; the stubs live in src/main/clinical/stubs and src/renderer/src/clinical/stubs.
 */
const MAIN_STUBS: Record<string, string> = {
  'src/main/updates.ts': 'src/main/clinical/stubs/updates.ts',
  'src/main/granola.ts': 'src/main/clinical/stubs/granola.ts',
  'src/main/granolaIpc.ts': 'src/main/clinical/stubs/granolaIpc.ts',
  'src/main/mcp/index.ts': 'src/main/clinical/stubs/mcp.ts',
  'src/main/companion/index.ts': 'src/main/clinical/stubs/companion.ts',
  'src/main/companion/ipc.ts': 'src/main/clinical/stubs/companionIpc.ts',
  'src/main/companion/gate.ts': 'src/main/clinical/stubs/companionGate.ts',
  'src/main/calendarLink/index.ts': 'src/main/clinical/stubs/calendarLink.ts',
  'src/main/calendarLink/get.ts': 'src/main/clinical/stubs/calendarLinkGet.ts',
}
const RENDERER_STUBS: Record<string, string> = {
  'src/renderer/src/components/GranolaImport.tsx': 'src/renderer/src/clinical/stubs/GranolaImport.tsx',
  'src/renderer/src/components/CalendarSettings.tsx': 'src/renderer/src/clinical/stubs/CalendarSettings.tsx',
  'src/renderer/src/components/CalendarLinkForm.tsx': 'src/renderer/src/clinical/stubs/CalendarLinkForm.tsx',
  'src/renderer/src/components/PhoneSettings.tsx': 'src/renderer/src/clinical/stubs/PhoneSettings.tsx',
}
function clinicalStubs(stubs: Record<string, string>): Plugin {
  // Vite's module ids use forward slashes on every system (C:/… on Windows), and Windows paths ignore case
  const key = (p: string) => (process.platform === 'win32' ? normalizePath(p).toLowerCase() : normalizePath(p))
  const table = new Map(Object.entries(stubs).map(([from, to]) => [key(resolve(from)), resolve(to)]))
  return {
    name: 'verbatim-clinical-stubs',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!clinical || !importer) return null
      const hit = await this.resolve(source, importer, { ...options, skipSelf: true })
      const stub = hit && table.get(key(hit.id.split('?')[0]))
      return stub ?? null
    },
  }
}

export default defineConfig({
  main: {
    define,
    plugins: [clinicalStubs(MAIN_STUBS)],
    build: {
      // yauzl, yazl and zod are bundled in, so their licences go next to the bundle
      license: { fileName: 'LICENSES.txt' },
      externalizeDeps: { exclude: ['@verbatim/picker'] },
      rollupOptions: { input: { index: resolve('src/main/index.ts'), engine: resolve('src/engine/worker.ts') } },
    },
  },
  preload: {
    define,
    build: { rollupOptions: { input: { index: resolve('src/preload/index.ts') }, output: { format: 'cjs' } } },
  },
  renderer: {
    root: 'src/renderer',
    define,
    // minified: every window loads this bundle, about 23% smaller (Eric's audit: 5.2 MB → 4.0 MB)
    build: { minify: 'esbuild', license: { fileName: 'LICENSES.txt' }, rollupOptions: { input: resolve('src/renderer/index.html') } },
    plugins: [
      clinicalStubs(RENDERER_STUBS),
      react(),
      tailwindcss(),
      {
        // Strict CSP for shipped builds; dev needs inline scripts for hot reload.
        name: 'verbatim-csp',
        apply: 'build',
        transformIndexHtml: (html: string) =>
          html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' blob: verbatim-audio:" />`),
      },
    ],
  },
})
