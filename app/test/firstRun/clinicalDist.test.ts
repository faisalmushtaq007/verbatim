// specs/006-installer-first-run research §2: pilot vs release packaging (scripts/clinical-dist.mjs).
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM script without types
import { builderArgs, builderEnv, buildKindOf, isArtefact, missingHelpers, missingSigning, sha256Line } from '../../scripts/clinicalDistLib.mjs'

describe('clinical-dist', () => {
  it('is a pilot unless release is named', () => {
    expect(buildKindOf({})).toBe('pilot')
    expect(buildKindOf({ VERBATIM_BUILD: 'Release' })).toBe('pilot')
    expect(buildKindOf({ VERBATIM_BUILD: 'release' })).toBe('release')
  })

  it('names the signing inputs a release is missing', () => {
    expect(missingSigning('darwin', { CSC_LINK: 'x' })).toEqual(['APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID'])
    expect(missingSigning('win32', {})).toEqual(['WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD', '(or AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET)'])
    expect(missingSigning('win32', { AZURE_TENANT_ID: 't', AZURE_CLIENT_ID: 'c', AZURE_CLIENT_SECRET: 's' })).toEqual([])
    expect(missingSigning('linux', {})).toEqual([])
  })

  it('a release with no signing inputs exits 1 before building anything', () => {
    const env: Record<string, string | undefined> = { ...process.env, VERBATIM_BUILD: 'release' }
    for (const k of ['CSC_LINK', 'APPLE_ID', 'WIN_CSC_LINK', 'AZURE_TENANT_ID']) delete env[k]
    if (process.platform === 'linux') return // Linux packages are not code-signed: nothing to refuse
    const r = spawnSync(process.execPath, [join(import.meta.dirname, '../../scripts/clinical-dist.mjs')], { env, encoding: 'utf8' })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/must be signed\. Missing: /)
  })

  it('a pilot is unsigned and named Pilot; a release keeps the IT guide names', () => {
    const pilot = builderArgs('pilot', 'win32')
    expect(pilot).toContain('-c.win.artifactName=Verbatim-Pilot-windows-${arch}.${ext}')
    expect(builderArgs('pilot', 'darwin')).toContain('-c.mac.identity=null')
    expect(builderEnv('pilot', {}).CSC_IDENTITY_AUTO_DISCOVERY).toBe('false')
    expect(builderArgs('release', 'win32').some((a: string) => a.includes('Pilot'))).toBe(false)
    expect(builderEnv('release', {}).CSC_IDENTITY_AUTO_DISCOVERY).toBeUndefined()
  })

  it('writes sha256sum -c lines for installers only', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sums-'))
    writeFileSync(join(dir, 'Verbatim-linux-x86_64.AppImage'), 'abc')
    expect(sha256Line(join(dir, 'Verbatim-linux-x86_64.AppImage'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  Verbatim-linux-x86_64.AppImage')
    expect(['a.msi', 'a.exe', 'a.pkg', 'a.dmg', 'a.deb', 'a.AppImage', 'a.exe.blockmap', 'builder-debug.yml', '__uninstaller-nsis.exe'].filter(isArtefact))
      .toEqual(['a.msi', 'a.exe', 'a.pkg', 'a.dmg', 'a.deb', 'a.AppImage'])
  })
  it('refuses to package without the helpers', () => {
    const have = new Set(['bin/verbatim-audio.exe', 'bin/verbatim-system.exe'])
    expect(missingHelpers('bin', 'win32', (f: string) => have.has(f))).toEqual(['whisper-server.exe', 'parakeet-server.exe'])
    expect(missingHelpers('bin', 'linux', () => true)).toEqual([])
  })
})
