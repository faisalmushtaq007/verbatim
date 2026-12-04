import { describe, expect, it } from 'vitest'
import { appIdentity, BUILD_KIND, buildKindFor, dataFolderName, dbFileName, EDITION, featuresFor, IS_PILOT, PILOT_LABEL } from '../src/shared/edition'

describe('edition (specs/001-offline-lockdown data-model FeatureSet)', () => {
  it('drops every outward feature but keeps model downloads', () => {
    expect(featuresFor('clinical')).toEqual({
      calendar: false, calendarLink: false, granolaImport: false, aiAppAccess: false, phoneCompanion: false,
      updates: false, modelDownloads: true, appleSpeechAssets: false, externalLinks: false, recordingCredit: false,
    })
  })

  it("Verbatim's name, app id, profile folder and database file", () => {
    expect(EDITION).toBe('clinical')
    expect(appIdentity()).toEqual({ name: 'Verbatim', appId: 'au.verbatim.app' })
    expect(dataFolderName()).toBe('Verbatim')
    expect(dbFileName()).toBe('verbatim.db')
  })
})

describe('build kind (specs/006-installer-first-run research §2)', () => {
  it('builds are pilots unless stamped release', () => {
    expect(buildKindFor('clinical', undefined)).toBe('pilot')
    expect(buildKindFor('clinical', 'pilot')).toBe('pilot')
    expect(buildKindFor('clinical', 'anything')).toBe('pilot')
    expect(buildKindFor('clinical', 'release')).toBe('release')
  })
  it('this build', () => {
    expect(BUILD_KIND).toBe(process.env.VERBATIM_BUILD === 'release' ? 'release' : 'pilot')
    expect(IS_PILOT).toBe(BUILD_KIND === 'pilot')
    expect(PILOT_LABEL).toBe('Pilot – not for clinical use')
  })
})

describe('smoke line (specs/006 research §9)', () => {
  it('says the version, build kind and keystore in one line CI can match', async () => {
    const { smokeLine } = await import('../src/main/smoke')
    expect(smokeLine('1.2.3', 'pilot', false)).toBe('SMOKE ok 1.2.3 pilot keystore=unavailable')
    expect(smokeLine('1.2.3', 'release', true)).toMatch(/^SMOKE ok \S+ (pilot|release) keystore=(ok|unavailable)$/)
  })
})
