// Clinical stub for ../../calendarLink/index.ts: no calendar feeds (FR-002). index.ts never calls it (capabilities).
import type * as Real from '../../calendarLink'

export type LinkError = Real.LinkError
export type AddResult = Real.AddResult
export type CalendarLinks = Real.CalendarLinks
export const REFRESH_MS: typeof Real.REFRESH_MS = 5 * 60_000
export { calendarAddress as normalize } from '../../../shared/calendarLink'
export const createCalendarLinks: typeof Real.createCalendarLinks = () => { throw new Error('Calendar links are not part of this build') }
