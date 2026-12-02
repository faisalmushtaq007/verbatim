/**
 * Consent in the window (specs/002-patient-data-protection US2): the wording, recording consent for the next new
 * consultation (then starting it) or for an existing one (before it records again), and withdrawal.
 */
import { ipcMain } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import { isId } from '../ipcArgs'
import type { StartResult } from '../../shared/types'
import { everyoneAgreed, saveConsent, setPending, validatePersons } from './consent'
import type { Policy } from './policy'

export type ConsentSave = { persons: unknown; meetingId?: unknown; start?: { title?: string; folderId?: string } }
export type ConsentSaveResult = { ok: true; start?: StartResult } | { ok: false; error: string }

export function hookConsent(d: {
  store: { db: Pick<DatabaseSync, 'prepare'>; meeting(id: string): unknown }
  policy(): Policy
  user(): string
  withdraw(id: string): Promise<void>
  start(o: { title?: string; folderId?: string }): Promise<StartResult>
}) {
  ipcMain.handle('consent:wording', () => ({ text: d.policy().consentWording, version: d.policy().consentWordingVersion }))
  ipcMain.handle('consent:record', async (_e, x: ConsentSave): Promise<ConsentSaveResult> => {
    const persons = validatePersons(x?.persons)
    if (typeof persons === 'string') return { ok: false, error: persons }
    if (!everyoneAgreed(persons)) return { ok: false, error: 'Everyone present must agree before recording. Nothing will be recorded.' }
    const record = { persons, clinician: d.user(), wordingVersion: d.policy().consentWordingVersion }
    if (x.meetingId !== undefined) {
      if (!isId(x.meetingId) || !d.store.meeting(x.meetingId)) return { ok: false, error: 'This consultation no longer exists.' }
      saveConsent(d.store.db, { meetingId: x.meetingId, recordedAt: Date.now(), ...record })
      return { ok: true }
    }
    setPending(record)
    return { ok: true, start: await d.start(x.start ?? {}) }
  })
  ipcMain.handle('consent:withdraw', async (_e, id: unknown) => {
    if (!isId(id)) return 'missing'
    await d.withdraw(id)
    return 'withdrawn'
  })
}
