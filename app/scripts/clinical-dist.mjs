// Packages Verbatim's installers for this platform (specs/006-installer-first-run research §2, contracts/it-deployment.md).
//   VERBATIM_BUILD=pilot (default): unsigned, artefacts named Verbatim-Pilot-*, the app says "Pilot – not for clinical use".
//   VERBATIM_BUILD=release: refuses without this platform's signing inputs, then signs and checks the signatures.
// Builds the clinical bundle (VERBATIM_EDITION=clinical, with the build kind stamped in), packages, and writes SHA256SUMS.
// Usage: node scripts/clinical-dist.mjs [--skip-build]
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { builderArgs, builderEnv, buildKindOf, isArtefact, missingHelpers, missingSigning, sha256Line } from './clinicalDistLib.mjs'

const root = join(import.meta.dirname, '..')
const out = join(root, 'dist-clinical')
const kind = buildKindOf(process.env)
const platform = process.platform

const run = (cmd, args, env = process.env) => {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env, shell: platform === 'win32' })
  if (r.status !== 0) { console.error(`${cmd} ${args.join(' ')} failed (${r.status})`); process.exit(r.status ?? 1) }
}

if (kind === 'release') {
  const missing = missingSigning(platform, process.env)
  if (missing.length) {
    console.error(`A release build must be signed. Missing: ${missing.join(', ')}. Build a pilot instead (VERBATIM_BUILD=pilot).`)
    process.exit(1)
  }
}

const env = { ...process.env, VERBATIM_EDITION: 'clinical', VERBATIM_BUILD: kind }
if (!process.argv.includes('--skip-build')) run('pnpm', ['run', 'build'], env)
// an installer without its helpers installs and starts, but can never record or transcribe
const noHelpers = platform === 'darwin' ? [] : missingHelpers(join(root, 'resources/bin'), platform, existsSync)
if (noHelpers.length) {
  console.error(`resources/bin is missing ${noHelpers.join(', ')}: build them first (node scripts/native.mjs, or drop --skip-build).`)
  process.exit(1)
}
run('pnpm', ['exec', 'electron-builder', ...builderArgs(kind, platform)], builderEnv(kind, env))

const artefacts = readdirSync(out).filter(isArtefact).sort()
if (kind === 'release') {
  for (const a of artefacts) {
    const file = join(out, a)
    if (platform === 'win32' && /\.(msi|exe)$/.test(a)) run('signtool', ['verify', '/pa', file])
    if (platform === 'darwin' && a.endsWith('.pkg')) run('pkgutil', ['--check-signature', file])
  }
  if (platform === 'darwin') {
    const app = join(out, 'mac-arm64', 'Verbatim.app')
    run('codesign', ['--verify', '--deep', '--strict', app])
    run('spctl', ['-a', '-vv', app])
  }
}
writeFileSync(join(out, 'SHA256SUMS'), artefacts.map((a) => sha256Line(join(out, a))).join('\n') + '\n')
console.log(`${kind} build: ${artefacts.join(', ')} (SHA256SUMS written)`)
