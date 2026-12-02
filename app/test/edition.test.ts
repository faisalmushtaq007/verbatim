import { describe, expect, it } from 'vitest'
import { appIdentity, dataFolderName, EDITION, featuresFor, IS_CLINICAL } from '../src/shared/edition'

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
