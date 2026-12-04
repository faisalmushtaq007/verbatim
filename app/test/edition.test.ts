import { describe, expect, it } from 'vitest'
import { appIdentity, BUILD_KIND, buildKindFor, dataFolderName, dbFileName, EDITION, featuresFor, IS_CLINICAL, IS_PILOT, PILOT_LABEL, shippedName } from '../src/shared/edition'

describe('edition (specs/001-offline-lockdown data-model FeatureSet)', () => {
  it('upstream keeps every feature', () => {
    expect(Object.values(featuresFor('upstream')).every(Boolean)).toBe(true)
  })

  it('clinical drops every outward feature but keeps model downloads', () => {
    expect(featuresFor('clinical')).toEqual({
      calendar: false, calendarLink: false, granolaImport: false, aiAppAccess: false, phoneCompanion: false,
      updates: false, modelDownloads: true, appleSpeechAssets: false, externalLinks: false, recordingCredit: false,
    })
  })

  it('the clinical edition never shares a profile folder or app id with upstream Yogurt', () => {
    expect(dataFolderName('clinical')).not.toBe(dataFolderName('upstream'))
    expect(dataFolderName('upstream')).toBe('Yogurt')
    expect(appIdentity('clinical').appId).not.toBe(appIdentity('upstream').appId)
    expect(appIdentity('upstream')).toEqual({ name: 'Yogurt', appId: 'so.yogurt.app' })
    expect(appIdentity('clinical')).toEqual({ name: 'Verbatim', appId: 'au.verbatim.app' })
    expect(dataFolderName('clinical')).toBe('Verbatim')
  })

  it('follows YOGURT_EDITION at build time', () => {
    expect(IS_CLINICAL).toBe(process.env.YOGURT_EDITION === 'clinical')
    expect(EDITION).toBe(IS_CLINICAL ? 'clinical' : 'upstream')
  })
})

describe('build kind (specs/006-installer-first-run research §2)', () => {
  it('clinical builds are pilots unless stamped release; upstream is always release', () => {
    expect(buildKindFor('clinical', undefined)).toBe('pilot')
    expect(buildKindFor('clinical', 'pilot')).toBe('pilot')
    expect(buildKindFor('clinical', 'anything')).toBe('pilot')
    expect(buildKindFor('clinical', 'release')).toBe('release')
    expect(buildKindFor('upstream', undefined)).toBe('release')
  })
  it('this build', () => {
    expect(BUILD_KIND).toBe(IS_CLINICAL && process.env.VERBATIM_BUILD !== 'release' ? 'pilot' : 'release')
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

describe("the clinical edition's installed files carry Verbatim's name", () => {
  it('helpers and the allocator shim are renamed; other files and upstream keep theirs', () => {
    expect(shippedName('yogurt-audio', 'clinical')).toBe('verbatim-audio')
    expect(shippedName('yogurt-system.exe', 'clinical')).toBe('verbatim-system.exe')
    expect(shippedName('yogurt-diarize', 'clinical')).toBe('verbatim-diarize')
    expect(shippedName('libyogurt-bigalloc.so', 'clinical')).toBe('libverbatim-bigalloc.so')
    expect(shippedName('whisper-server', 'clinical')).toBe('whisper-server')
    expect(shippedName('yogurt-audio', 'upstream')).toBe('yogurt-audio')
  })
  it('the database file', () => {
    expect(dbFileName('clinical')).toBe('verbatim.db')
    expect(dbFileName('upstream')).toBe('yogurt.db')
  })
})
