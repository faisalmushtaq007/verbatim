/**
 * VERBATIM_SMOKE=1 (specs/006-installer-first-run research §9): the installed app starts, says it did, and quits. CI runs
 * it after a silent install. Honoured in every build because it can do nothing else: the profile is a throwaway temporary
 * folder (never the user's), protection is never unlocked, no keystore is faked, no window or consultation opens.
 * Imported first by main/index.ts, so the temporary profile is in place before anything reads it.
 */
import { app, safeStorage } from 'electron'
import { mkdtempSync, rmSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BUILD_KIND } from '../shared/edition'

export const SMOKE = process.env.VERBATIM_SMOKE === '1'

/** the line CI looks for */
export const smokeLine = (version: string, kind: string, keystore: boolean) => `SMOKE ok ${version} ${kind} keystore=${keystore ? 'ok' : 'unavailable'}`

if (SMOKE) {
  const profile = mkdtempSync(join(tmpdir(), 'verbatim-smoke-'))
  process.env.VERBATIM_USER_DATA = profile
  // first in line once ready: everything else main/index.ts set up has loaded by now; nothing after this runs
  void app.whenReady().then(() => {
    let keystore = false
    try { keystore = safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text') } catch { /* no keystore */ }
    writeSync(1, smokeLine(app.getVersion(), BUILD_KIND, keystore) + '\n')
    try { rmSync(profile, { recursive: true, force: true }) } catch { /* the temporary folder goes with the next cleanup */ }
    app.exit(0)
    process.exit(0)
  })
}
