// Clinical stub for ../../calendarLink/get.ts: never fetches a calendar.
import type * as Real from '../../calendarLink/get'

export const MAX_BYTES: typeof Real.MAX_BYTES = 64 * 2 ** 20
export const TIMEOUT_MS: typeof Real.TIMEOUT_MS = 60_000
export class CalendarTooBig extends Error {}
export const getCalendar: typeof Real.getCalendar = async () => { throw new Error('Calendar links are not part of this build') }
