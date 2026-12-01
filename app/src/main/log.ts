import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { inspect } from 'node:util'
import { IS_CLINICAL } from '../shared/edition'

/** longest text the clinical edition writes from one argument: room for a status line, not a transcript or a note */
export const CLINICAL_TEXT_MAX = 160
/**
 * Lines about the network itself (downloads, the egress guard, suppressed links, the proxy) carry file names, hosts and
 * error codes, never consultation text, and IT needs them whole to fix a blocked download: a longer limit there.
 */
export const NETWORK_TAGS: ReadonlySet<string> = new Set(['DOWNLOAD', 'EGRESS', 'LINK', 'NET'])
export const NETWORK_TEXT_MAX = 600

/**
 * Clinical edition (specs/001-offline-lockdown FR-010): logs must never hold transcript text, note text or patient
 * identifiers. Objects are logged by their shape only (type and keys, no values), longer text is withheld whole (a cut
 * would still keep its start), and an error keeps its name and stack frames but its message only when short.
 */
export function redactArgs(args: unknown[]): unknown[] {
  const max = typeof args[0] === 'string' && NETWORK_TAGS.has(args[0]) ? NETWORK_TEXT_MAX : CLINICAL_TEXT_MAX
  const cut = (s: string) => (s.length > max ? `[text of ${s.length} characters withheld]` : s)
  return args.map((a) => {
    if (typeof a === 'string') return cut(a)
    if (typeof a === 'number' || typeof a === 'boolean' || a == null || typeof a === 'bigint') return a
    if (a instanceof Error) {
      const frames = (a.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 8).join('\n')
      return `${a.name}: ${cut(a.message)}${frames ? '\n' + frames : ''}`
    }
    if (Array.isArray(a)) return `[array of ${a.length}]`
    if (typeof a === 'object') return `[${a.constructor?.name ?? 'object'} with ${Object.keys(a).slice(0, 12).join(', ') || 'no keys'}]`
    return `[${typeof a}]`
  })
}

/** One line per message: time, level, then the message (errors with their stack). */
export function logLine(level: string, args: unknown[], at = new Date()): string {
  return `${at.toISOString()} ${level} ${args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.stack ?? String(a) : inspect(a, { depth: 3 }))).join(' ')}\n`
}

/** main.log's previous file, next to it (main.old.log) */
export const oldLogFile = (file: string): string => file.replace(/(\.log)?$/, '.old$1')

/**
 * Append, keeping the file under cap bytes: past it, the file becomes main.old.log (replacing the one before) and a new
 * one starts. Two files are kept, so a morning's trouble is still there in the afternoon (#156: dropping the older half
 * of one file lost it).
 */
export function writeLog(file: string, line: string, cap = 4_000_000) {
  mkdirSync(dirname(file), { recursive: true })
  if (existsSync(file) && statSync(file).size + line.length > cap) renameSync(file, oldLogFile(file))
  appendFileSync(file, line)
}

/**
 * Warnings, errors and info (where a reply's time went) also go to a file in the profile (logs/main.log, and the one
 * before it, logs/main.old.log), so a problem on someone's computer can be looked at afterwards; nothing leaves the computer.
 */
export function logToFile(file: string, o: { redact?: boolean } = {}) {
  const redact = o.redact ?? IS_CLINICAL
  for (const level of ['info', 'warn', 'error'] as const) {
    const original = console[level].bind(console)
    console[level] = (...raw: unknown[]) => {
      const args = redact ? redactArgs(raw) : raw
      original(...args)
      try { writeLog(file, logLine(level, args)) } catch { /* never let logging break the app */ }
    }
  }
}
