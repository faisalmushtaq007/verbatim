import { FEATURES } from '../../../shared/edition'
import { projectRepository, projectWebsite } from '../../../shared/project'
import type { UpdateStatus } from '../../../shared/types'

const ALL_CORNER_ROWS = ['news', 'github', 'discord', 'shortcuts', 'feedback', 'settings', 'trash'] as const
export type CornerRow = typeof ALL_CORNER_ROWS[number]
const LINK_ROWS: readonly CornerRow[] = ['news', 'github', 'discord', 'feedback']
/** Top to bottom. The corner button sits below the last item. The clinical edition has no web links (FR-009). */
export const cornerRows: readonly CornerRow[] = FEATURES.externalLinks ? ALL_CORNER_ROWS : ALL_CORNER_ROWS.filter(r => !LINK_ROWS.includes(r))
export const cornerLinks = {
  news: projectWebsite + '/updates',
  github: projectRepository,
  discord: projectWebsite + '/discord',
  feedback: projectRepository + '/issues/new',
}

export function restartState(status: UpdateStatus | undefined, recording: boolean) {
  if (status?.state !== 'ready') return 'hidden'
  return recording ? 'after-recording' : 'ready'
}

// Only published, stable versions identify a changelog release. Ignore build metadata.
function release(version?: string) { return version?.match(/^(\d+\.\d+\.\d+)(?:\+[\w.-]+)?$/)?.[1] }

export function newerRelease(candidate?: string, opened?: string | null) {
  const a = release(candidate), b = release(opened ?? undefined)
  return !!a && (!b || a.localeCompare(b, 'en', { numeric: true }) > 0)
}

export function knownRelease(status?: UpdateStatus) {
  return newerRelease(status?.next, status?.version) ? release(status?.next) : release(status?.version)
}
