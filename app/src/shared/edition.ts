/**
 * Verbatim, the clinical edition for the psychiatry department (specs/001-offline-lockdown), is the only edition. Its
 * bundle leaves out every outward-facing module (electron.vite.config.ts swaps them for stubs), and FEATURES says so.
 */
declare const __BUILD_ID__: string | undefined
declare const __BUILD_KIND__: string | undefined

export type Edition = 'clinical'

export const IS_CLINICAL = true as const
export const EDITION: Edition = 'clinical'
/** `<git short sha>-<edition>`, shown in Settings so IT can confirm what is installed */
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : `dev-${EDITION}`

/** What Verbatim may do (data-model.md FeatureSet). Names from calls stay per platform (shared/platform.ts). */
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

export function featuresFor(_edition: Edition = EDITION): FeatureSet {
  return {
    calendar: false,
    calendarLink: false,
    granolaImport: false,
    aiAppAccess: false,
    phoneCompanion: false,
    updates: false,
    modelDownloads: true,
    appleSpeechAssets: false,
    externalLinks: false,
    recordingCredit: false,
  }
}

export const FEATURES: FeatureSet = featuresFor(EDITION)

/** The profile folder's name */
export const dataFolderName = (_edition: Edition = EDITION): string => 'Verbatim'
/** The database file in the profile folder */
export const dbFileName = (_edition: Edition = EDITION): string => 'verbatim.db'
/** The app's name and Windows app id */
export const appIdentity = (_edition: Edition = EDITION): { name: string; appId: string } => ({ name: 'Verbatim', appId: 'au.verbatim.app' })

/**
 * Clinical builds (specs/006-installer-first-run research §2): a signed 'release' for clinical use, or an unsigned
 * 'pilot' that says so everywhere. Fixed at build time (VERBATIM_BUILD), so it cannot be switched on a computer.
 */
export type BuildKind = 'pilot' | 'release'
export const buildKindFor = (_edition: Edition, stamped: unknown): BuildKind => (stamped === 'release' ? 'release' : 'pilot')
export const BUILD_KIND: BuildKind = buildKindFor(EDITION, typeof __BUILD_KIND__ === 'string' ? __BUILD_KIND__ : undefined)
export const IS_PILOT: boolean = BUILD_KIND === 'pilot'
/** shown after the name in the title bar and installer of a pilot build */
export const PILOT_LABEL = 'Pilot – not for clinical use'
