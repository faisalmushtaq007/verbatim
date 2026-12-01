/**
 * Which build this is: upstream Yogurt, or the clinical edition for the psychiatry department
 * (specs/001-offline-lockdown). Set at build time from YOGURT_EDITION (electron.vite.config.ts `define`), so the
 * clinical bundle leaves out every outward-facing module instead of only switching it off.
 * Plain Node and tests that don't define the constants get the upstream edition.
 */
declare const __CLINICAL__: boolean | undefined
declare const __BUILD_ID__: string | undefined

export type Edition = 'upstream' | 'clinical'

export const IS_CLINICAL: boolean = typeof __CLINICAL__ === 'boolean' ? __CLINICAL__ : false
export const EDITION: Edition = IS_CLINICAL ? 'clinical' : 'upstream'
/** `<git short sha>-<edition>`, shown in Settings so IT can confirm what is installed */
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : `dev-${EDITION}`

/** What each edition may do (data-model.md FeatureSet). Names from calls stay per platform (shared/platform.ts). */
export type FeatureSet = {
  calendar: boolean
  calendarLink: boolean
  granolaImport: boolean
  aiAppAccess: boolean
  phoneCompanion: boolean
  updates: boolean
  /** model downloads stay on in both: the clinical edition sends them through egress/allowlistedFetch only */
  modelDownloads: boolean
  appleSpeechAssets: boolean
  externalLinks: boolean
  recordingCredit: boolean
}

export function featuresFor(edition: Edition): FeatureSet {
  const upstream = edition === 'upstream'
  return {
    calendar: upstream,
    calendarLink: upstream,
    granolaImport: upstream,
    aiAppAccess: upstream,
    phoneCompanion: upstream,
    updates: upstream,
    modelDownloads: true,
    appleSpeechAssets: upstream,
    externalLinks: upstream,
    recordingCredit: upstream,
  }
}

export const FEATURES: FeatureSet = featuresFor(EDITION)

/** The profile folder's name: the clinical edition never reads or writes an upstream Yogurt profile */
export const dataFolderName = (edition: Edition): string => (edition === 'clinical' ? 'PsychScribe' : 'Yogurt')
/** The app's name and Windows app id per edition (the clinical ones are provisional until the department names it) */
export const appIdentity = (edition: Edition): { name: string; appId: string } =>
  edition === 'clinical' ? { name: 'PsychScribe', appId: 'au.psychscribe.app' } : { name: 'Yogurt', appId: 'so.yogurt.app' }
