#!/usr/bin/env node
// Builds verbatim-diarize (feature 007, native/verbatim-diarize) into resources/bin, with the sherpa-onnx C API and ONNX
// Runtime shared libraries beside it. Called by native.mjs (Windows, Linux) and native.sh (Mac).
//
// sherpa-onnx (Apache-2.0) and ONNX Runtime (MIT) come from sherpa-onnx's pinned GitHub release: the prebuilt
// "shared, no TTS, lib" archive for this OS, checked against its SHA-256 before use. The C header comes from the same
// tag, also checked. These are build-time downloads only; the app itself never fetches them.
// VERBATIM_NO_DIARIZE=1 leaves the helper out (CI fake-mode runs don't need it). Needs cmake and a C++17 compiler.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SHERPA_VERSION = 'v2.0.3'
const RELEASE = `https://github.com/k2-fsa/sherpa-onnx/releases/download/${SHERPA_VERSION}`
const HEADER = { url: `https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/${SHERPA_VERSION}/sherpa-onnx/c-api/c-api.h`, sha256: '1f738de63a206328253ff471edda96b011fa1bd6f2a028f82967a7761abc2edd' }
/** the prebuilt archive per platform; Windows uses the static C++ runtime (MT) so nothing needs installing */
const ARCHIVES = {
  'linux-x64': { name: `sherpa-onnx-${SHERPA_VERSION}-linux-x64-shared-no-tts-lib`, sha256: '7e8dcc277dfab8efdb4a3461df46983fa565a95313732ecb4ae1682f0b3ff58d' },
  'win32-x64': { name: `sherpa-onnx-${SHERPA_VERSION}-win-x64-shared-MT-Release-no-tts-lib`, sha256: '06bfa330d96cba1963fc7f43df1049db785e0662724a15ff8eb8467d3086db16' },
  'darwin-arm64': { name: `sherpa-onnx-${SHERPA_VERSION}-osx-arm64-shared-no-tts-lib`, sha256: 'fb8854a17d2abd0704217da577a555a6b4b949f509f54f6e5386ded7c74b8818' },
}
/** the libraries the helper needs at run time, copied next to it */
export const RUNTIME_LIBS = {
  linux: ['libsherpa-onnx-c-api.so', 'libonnxruntime.so'],
  win32: ['sherpa-onnx-c-api.dll', 'onnxruntime.dll', 'onnxruntime_providers_shared.dll'],
  darwin: ['libsherpa-onnx-c-api.dylib', 'libonnxruntime.dylib'],
}

const here = dirname(fileURLToPath(import.meta.url))
const app = join(here, '..')
const src = join(app, 'native', 'verbatim-diarize')
const dir = join(app, 'native', '.diarize-build')
const bin = join(app, 'resources', 'bin')
const win = process.platform === 'win32'
const exe = win ? 'verbatim-diarize.exe' : 'verbatim-diarize'
const out = join(bin, exe)

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts })
  if (r.status !== 0) { console.error(`${cmd} ${args.join(' ')} failed`); process.exit(1) }
}
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
async function fetchChecked(url, file, sha256) {
  if (existsSync(file) && sha(file) === sha256) return
  let res
  for (let i = 0; i < 4 && !res?.ok; i++) {
    if (i) await new Promise((r) => setTimeout(r, 2000 * i))
    res = await fetch(url).catch(() => undefined)
  }
  if (!res?.ok) { console.error(`${url} could not be fetched`); process.exit(1) }
  writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  if (sha(file) !== sha256) { rmSync(file); console.error(`${url}: checksum is wrong`); process.exit(1) }
}

if (process.env.VERBATIM_NO_DIARIZE === '1') { console.log('verbatim-diarize left out (VERBATIM_NO_DIARIZE=1)'); process.exit(0) }
const archive = ARCHIVES[`${process.platform}-${process.arch}`]
if (!archive) { console.log(`no verbatim-diarize for ${process.platform}-${process.arch}`); process.exit(0) }

const libs = RUNTIME_LIBS[process.platform]
const inputs = [join(src, 'main.cpp'), join(src, 'CMakeLists.txt'), fileURLToPath(import.meta.url)]
const upToDate = existsSync(out) && libs.every((l) => existsSync(join(bin, l))) && inputs.every((f) => statSync(f).mtimeMs < statSync(out).mtimeMs)
if (upToDate) console.log(`${exe} is up to date`)
else {
  mkdirSync(dir, { recursive: true })
  const tarball = join(dir, `${archive.name}.tar.bz2`)
  await fetchChecked(`${RELEASE}/${archive.name}.tar.bz2`, tarball, archive.sha256)
  const sherpa = join(dir, archive.name)
  rmSync(sherpa, { recursive: true, force: true })
  run('tar', ['-xjf', tarball, '-C', dir])
  const include = join(sherpa, 'include', 'sherpa-onnx', 'c-api')
  mkdirSync(include, { recursive: true })
  await fetchChecked(HEADER.url, join(include, 'c-api.h'), HEADER.sha256)

  const build = join(dir, 'build')
  rmSync(build, { recursive: true, force: true })
  run('cmake', ['-S', src, '-B', build, '-DCMAKE_BUILD_TYPE=Release', `-DSHERPA_DIR=${sherpa}`, ...(win ? ['-DCMAKE_POLICY_DEFAULT_CMP0091=NEW'] : [])])
  run('cmake', ['--build', build, '--config', 'Release', '-j', String(cpus().length)])

  mkdirSync(bin, { recursive: true })
  copyFileSync(join(build, ...(win ? ['Release', exe] : [exe])), out)
  if (!win) chmodSync(out, 0o755)
  const libDir = join(sherpa, 'lib')
  const found = readdirSync(libDir)
  for (const l of libs) {
    if (!found.includes(l)) { console.error(`${l} is missing from ${archive.name}`); process.exit(1) }
    copyFileSync(join(libDir, l), join(bin, l))
  }
  console.log(`built ${out}`)
}

run(process.execPath, [join(here, 'diarize-smoke.mjs')])
