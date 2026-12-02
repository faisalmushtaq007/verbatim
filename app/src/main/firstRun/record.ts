/**
 * The setup record in the user's settings file (specs/006-installer-first-run data-model.md). Not patient data:
 * step results, versions and the clinician's display name.
 */
import { loadSettings, updateSettings } from '../settings'
import { readRecord, type SetupRecord } from '../../shared/setup'

export const readSetup = (settingsFile: string): SetupRecord => readRecord((loadSettings(settingsFile) as { setup?: unknown }).setup)
export const writeSetup = (settingsFile: string, r: SetupRecord): SetupRecord => {
  updateSettings(settingsFile, { setup: r })
  return r
}
