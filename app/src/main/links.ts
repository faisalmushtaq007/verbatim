/**
 * Every link the app opens outside itself goes through here (specs/001-offline-lockdown FR-009).
 * Upstream: https links open in the browser, as before. Clinical edition: only the operating system's own settings
 * pages open (they are local: the permission rows' Manage buttons); web pages never do, and nothing is sent. A suppressed
 * link is logged by host only.
 */
export const SYSTEM_SETTINGS = /^(x-apple\.systempreferences|ms-settings):/i

export type LinkResult = { opened: boolean }

export function createOpenLink(d: { clinical: boolean; open(url: string): unknown; log?(line: string): void }) {
  const log = d.log ?? ((line: string) => console.info('LINK', line))
  return (url: string): LinkResult => {
    const trimmed = url.trim()
    if (SYSTEM_SETTINGS.test(trimmed)) { void d.open(trimmed); return { opened: true } }
    if (!/^https:\/\//i.test(trimmed)) return { opened: false }
    if (d.clinical) {
      let host = '?'
      try { host = new URL(trimmed).host } catch { /* not a URL */ }
      log(`link suppressed host=${host}`)
      return { opened: false }
    }
    void d.open(trimmed)
    return { opened: true }
  }
}
