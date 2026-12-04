// Pure parts of scripts/clinical-dist.mjs (specs/006-installer-first-run research §2), tested in
// test/firstRun/clinicalDist.test.ts.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

/** VERBATIM_BUILD: pilot unless release is asked for by name */
export const buildKindOf = (env) => (env.VERBATIM_BUILD === 'release' ? 'release' : 'pilot')

/** the signing inputs a release needs on this platform; Linux packages are not code-signed (SHA256SUMS instead) */
export function missingSigning(platform, env) {
  const need = (names) => names.filter((n) => !env[n])
  if (platform === 'darwin') return need(['CSC_LINK', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID'])
  if (platform === 'win32') {
    const azure = ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET']
    if (need(azure).length === 0) return []
    const pfx = need(['WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD'])
    return pfx.length ? [...pfx, `(or ${azure.join(', ')})`] : []
  }
  return []
}

const PLATFORM_FLAG = { darwin: '--mac', win32: '--win', linux: '--linux' }

/** electron-builder's arguments; a pilot gets the -Pilot artefact names and no signing */
export function builderArgs(kind, platform) {
  const args = ['--config', 'electron-builder.clinical.yml', PLATFORM_FLAG[platform], '--publish', 'never']
  if (kind === 'pilot') {
    args.push(
      '-c.win.artifactName=Verbatim-Pilot-windows-${arch}.${ext}',
      '-c.mac.artifactName=Verbatim-Pilot-mac-${arch}.${ext}',
      '-c.linux.artifactName=Verbatim-Pilot-linux-${arch}.${ext}',
      '-c.deb.artifactName=verbatim-pilot_${version}_amd64.${ext}',
    )
    if (platform === 'darwin') args.push('-c.mac.identity=null', '-c.dmg.sign=false')
  }
  return args
}

export const builderEnv = (kind, env) => (kind === 'pilot' ? { ...env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' } : { ...env })

/** `sha256sum -c` format: hash, two spaces, file name */
export const sha256Line = (file) => `${createHash('sha256').update(readFileSync(file)).digest('hex')}  ${basename(file)}`

/** the installers IT gets (not the unpacked folders, blockmaps or builder's own files) */
export const isArtefact = (name) => /\.(msi|exe|pkg|dmg|deb|AppImage)$/.test(name) && !/^__uninstaller/.test(name)

/** the helpers an installer cannot work without: the recorder, the system helper and both speech servers */
export function missingHelpers(binDir, platform, exists) {
  const exe = platform === 'win32' ? '.exe' : ''
  return ['verbatim-audio', 'verbatim-system', 'whisper-server', 'parakeet-server'].map((n) => n + exe).filter((n) => !exists(`${binDir}/${n}`))
}
