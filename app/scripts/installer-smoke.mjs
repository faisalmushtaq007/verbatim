// A real silent install of a Verbatim installer, then a launch, then a silent removal (specs/006-installer-first-run
// research §9, SC-001, SC-008). CI runs it on a throwaway runner: it needs admin (sudo on macOS and Linux).
//   node scripts/installer-smoke.mjs --artefact <msi|pkg|deb> [--upgrade-from <previous msi|pkg|deb>]
// The build kind expected is read from the file name (-Pilot- / -pilot_ is a pilot). Either keystore result is accepted
// (CI runners may have no keyring); the app version must match the package's.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined }
const artefact = arg('--artefact') && resolve(arg('--artefact'))
const previous = arg('--upgrade-from') && resolve(arg('--upgrade-from'))
if (!artefact) { console.error('usage: installer-smoke.mjs --artefact <file> [--upgrade-from <file>]'); process.exit(2) }

const fail = (msg) => { console.error(`installer smoke: ${msg}`); process.exit(1) }
const sh = (cmd, args, o = {}) => {
  console.log(`$ ${cmd} ${args.join(' ')}`)
  const r = spawnSync(cmd, args, { stdio: o.capture ? 'pipe' : 'inherit', encoding: 'utf8', env: { ...process.env, ...o.env }, timeout: o.timeout ?? 600_000 })
  if (r.status !== 0 && !o.allowFail) fail(`${cmd} exited ${r.status}${r.stderr ? `: ${r.stderr}` : ''}`)
  return r
}
const pilot = (file) => /-Pilot-|-pilot_/.test(basename(file))

const platform = process.platform
const PLACES = {
  win32: { app: join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Verbatim'), exe: (d) => join(d, 'Verbatim.exe'), data: join(process.env.APPDATA ?? '', 'Verbatim') },
  darwin: { app: '/Applications/Verbatim.app', exe: (d) => join(d, 'Contents/MacOS/Verbatim'), data: join(homedir(), 'Library/Application Support/Verbatim') },
  linux: { app: '/opt/Verbatim', exe: (d) => join(d, 'verbatim'), data: join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'Verbatim') },
}[platform]
if (!PLACES) fail(`unsupported platform ${platform}`)

function install(file) {
  if (platform === 'win32') sh('msiexec', ['/i', file, '/qn', '/norestart', '/l*v', join(process.env.RUNNER_TEMP ?? '.', 'msi-install.log')])
  else if (platform === 'darwin') sh('sudo', ['installer', '-pkg', file, '-target', '/'])
  else sh('sudo', ['apt-get', 'install', '-y', '--allow-downgrades', file])
}

function uninstall(file) {
  if (platform === 'win32') sh('msiexec', ['/x', file, '/qn', '/norestart'])
  else if (platform === 'darwin') sh('sudo', ['rm', '-rf', PLACES.app])
  else sh('sudo', ['apt-get', 'remove', '-y', 'verbatim'])
}

/** the installed app's own report: SMOKE ok <version> <kind> keystore=<ok|unavailable> */
function smoke() {
  const exe = PLACES.exe(PLACES.app)
  if (!existsSync(exe)) fail(`not installed where IT is told it goes: ${exe}`)
  const wrap = platform === 'linux' && !process.env.DISPLAY ? ['xvfb-run', ['-a', exe, '--no-sandbox']] : [exe, platform === 'linux' ? ['--no-sandbox'] : []]
  const r = sh(wrap[0], wrap[1], { capture: true, env: { VERBATIM_SMOKE: '1' }, timeout: 120_000, allowFail: true })
  const line = `${r.stdout ?? ''}`.split('\n').find((l) => l.startsWith('SMOKE '))
  console.log(line ?? '(no smoke line)')
  const m = line?.match(/^SMOKE ok (\S+) (pilot|release) keystore=(ok|unavailable)$/)
  if (r.status !== 0 || !m) fail(`the installed app did not start (exit ${r.status}): ${r.stderr ?? ''}`)
  return { version: m[1], kind: m[2], keystore: m[3] }
}

/** a stand-in for a clinician's data: it must survive upgrades and removal untouched (FR-004) */
function seedData() {
  mkdirSync(PLACES.data, { recursive: true })
  const file = join(PLACES.data, 'smoke-seed.txt')
  writeFileSync(file, `seeded ${Date.now()}`)
  return { file, content: readFileSync(file, 'utf8') }
}
const sameData = (seed) => existsSync(seed.file) && readFileSync(seed.file, 'utf8') === seed.content

function installedCopies() {
  if (platform === 'win32') {
    const out = execFileSync('reg', ['query', 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', '/s', '/f', 'Verbatim', '/d'], { encoding: 'utf8' })
    return (out.match(/DisplayName\s+REG_SZ\s+Verbatim\b/g) ?? []).length
  }
  if (platform === 'darwin') return ['/Applications/Verbatim.app', join(homedir(), 'Applications/Verbatim.app')].filter(existsSync).length
  return spawnSync('dpkg-query', ['-W', '-f=${Status}\\n', 'verbatim'], { encoding: 'utf8' }).stdout.split('\n').filter((l) => l.includes('install ok installed')).length
}

const expectKind = pilot(artefact) ? 'pilot' : 'release'
const seed = seedData()

if (previous) {
  install(previous)
  const before = smoke()
  console.log(`previous build ${before.version} installed`)
}
install(artefact)
const now = smoke()
if (now.kind !== expectKind) fail(`the app says ${now.kind}, the artefact is a ${expectKind}`)
if (previous) {
  const copies = installedCopies()
  if (copies !== 1) fail(`${copies} copies installed after the upgrade, expected 1`)
}
if (!sameData(seed)) fail('the upgrade changed the user data folder')

uninstall(artefact)
if (existsSync(PLACES.app)) fail(`the install folder is still there after removal: ${PLACES.app}`)
if (!sameData(seed)) fail('removal touched the user data folder')
console.log(`installer smoke ok: ${basename(artefact)} → ${now.version} ${now.kind} (keystore ${now.keystore})${previous ? `, upgraded from ${basename(previous)}` : ''}`)
