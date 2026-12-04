import { describe, expect, it } from 'vitest'
import { appleSpeechAvailable } from '../src/main/asr/appleSpeech'
import { cornerRows } from '../src/renderer/src/components/cornerMenuModel'
import { sectionFor } from '../src/renderer/src/settingsSections'
import { FEATURES, IS_CLINICAL } from '../src/shared/edition'
import { capabilities, supportedKinds } from '../src/shared/platform'
import { projectRepository, projectWebsite } from '../src/shared/project'
import { settingsSections } from '../src/shared/routes'

// Runs with VERBATIM_EDITION=clinical (pnpm test:clinical): what the clinical build itself does (specs/001-offline-lockdown)
describe.skipIf(!IS_CLINICAL)('clinical edition behaviour', () => {
  it('has no calendar on any system, and keeps names from calls', () => {
    for (const p of ['darwin', 'win32', 'linux']) {
      const c = capabilities(p)
      expect(c.calendar).toBe(false)
      expect(c.calendarLink).toBe(false)
      expect(c.callNames).toBe(true)
      expect(supportedKinds(c)).not.toContain('calendar')
    }
  })

  it('Settings has no Connections section; a calendar link opens General', () => {
    expect(settingsSections).not.toContain('connections')
    expect(sectionFor('calendar')).toBe('general')
  })

  it('links nowhere: no website, repository or web rows in the corner menu', () => {
    expect(projectWebsite).toBe('about:blank')
    expect(projectRepository).toBe('about:blank')
    expect(cornerRows).toEqual(['shortcuts', 'settings', 'trash'])
  })

  it("never asks Apple for its speech model", () => {
    expect(appleSpeechAvailable({ platform: 'darwin', arch: 'arm64', osRelease: '25.4.0' })).toBe(false)
  })

  it('keeps model downloads and nothing else outward', () => {
    expect(FEATURES.modelDownloads).toBe(true)
    expect(Object.entries(FEATURES).filter(([k, v]) => v && k !== 'modelDownloads')).toEqual([])
  })
})
