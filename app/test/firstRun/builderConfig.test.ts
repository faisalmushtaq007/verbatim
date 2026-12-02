// specs/006-installer-first-run US1: the clinical installers IT deploys (contracts/it-deployment.md).
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const yaml = createRequire(import.meta.url)('js-yaml') as { load(s: string): unknown }
type Target = { target: string; arch: string[] }
type Cfg = Record<string, any>
const root = join(import.meta.dirname, '../..')
const cfg = yaml.load(readFileSync(join(root, 'electron-builder.clinical.yml'), 'utf8')) as Cfg
const targets = (os: string) => (cfg[os].target as Target[]).map((t) => `${t.target}:${t.arch.join(',')}`)

describe('clinical installers (electron-builder.clinical.yml)', () => {
  it('builds a managed and an interactive installer per platform', () => {
    expect(targets('win')).toEqual(['msi:x64', 'nsis:x64'])
    expect(targets('mac')).toEqual(['pkg:arm64', 'dmg:arm64'])
    expect(targets('linux')).toEqual(['deb:x64', 'AppImage:x64'])
  })

  it('installs per machine, upgrades in place and never deletes user data', () => {
    expect(cfg.msi).toMatchObject({ perMachine: true, oneClick: false })
    expect(cfg.msi.upgradeCode).toBe('E820C302-C7D2-5629-951C-1340E76BE655')
    expect(cfg.nsis).toMatchObject({ perMachine: true, oneClick: false, allowElevation: true, deleteAppDataOnUninstall: false })
    expect(cfg.pkg.installLocation).toBe('/Applications')
  })

  it('has no update feed and no updater, and no models page', () => {
    expect(cfg.publish).toBeNull()
    for (const os of ['win', 'mac', 'linux']) expect(cfg[os].files).toContain('!**/node_modules/electron-updater/**')
    expect(cfg.nsis.include).toBe('build-clinical/installer-clinical.nsh')
    const nsh = readFileSync(join(root, cfg.nsis.include), 'utf8')
    expect(nsh).not.toMatch(/models-dir|nsDialogs/)
    expect(nsh).toMatch(/customUnInstallCheck\b/)
    expect(nsh).toMatch(/!macro customInit[\s\S]*QuietUninstallString/)
  })

  it('names the artefacts as the IT guide says', () => {
    expect(cfg.win.artifactName).toBe('Verbatim-windows-${arch}.${ext}')
    expect(cfg.mac.artifactName).toBe('Verbatim-mac-${arch}.${ext}')
    expect(cfg.linux.artifactName).toBe('Verbatim-linux-${arch}.${ext}')
    expect(cfg.deb.artifactName).toBe('verbatim_${version}_amd64.${ext}')
    // it replaces electron-builder's list: Electron's own libraries must be there too, or the app can't start
    expect(cfg.deb.depends).toEqual(expect.arrayContaining(['libgtk-3-0', 'libgbm1', 'libasound2', 'libnss3', 'libsecret-1-0', 'libpulse0']))
  })
})
