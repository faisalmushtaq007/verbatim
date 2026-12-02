/**
 * Permanent deletion of one consultation (specs/002-patient-data-protection research §9, FR-016): used by consent
 * withdrawal, retention and deletion. Nothing goes to Trash. Its rows go (meetings cascade to segments, notes, chat,
 * drafts, speakers, folder links, library chunks and vectors; FTS rows follow their triggers), Ask answers that cite it
 * go too (they can quote it), then its folder, then the database is vacuumed so freed pages keep no old content.
 */
import { rm } from 'node:fs/promises'
import type { DatabaseSync } from 'node:sqlite'

export type PurgeDeps = {
  db: Pick<DatabaseSync, 'prepare' | 'exec'>
  deleteMeeting(id: string): void
  dirOf(id: string): string
}

/** Ask turns whose sources cite the meeting: JSON text containing its id as a quoted value */
function deleteCitingTurns(db: PurgeDeps['db'], id: string) {
  db.prepare("DELETE FROM conversation_turns WHERE instr(sources, ?) > 0").run(JSON.stringify(id))
}

export async function purgeConsultation(id: string, d: PurgeDeps): Promise<void> {
  await rm(d.dirOf(id), { recursive: true, force: true })
  d.deleteMeeting(id)
  deleteCitingTurns(d.db, id)
  d.db.exec('VACUUM')
  // and again last: a writer finishing its stop (a closing recorder, a final transcript save) may have made it again
  await rm(d.dirOf(id), { recursive: true, force: true })
}

/** only the audio of a consultation (sign-off, audio retention): the transcript and notes stay */
export async function purgeAudio(id: string, d: Pick<PurgeDeps, 'dirOf'>, isAudio: (name: string) => boolean): Promise<string[]> {
  const { readdir } = await import('node:fs/promises')
  const dir = d.dirOf(id)
  let names: string[] = []
  try { names = await readdir(dir) } catch { return [] }
  const gone = names.filter(isAudio)
  for (const n of gone) await rm(`${dir}/${n}`, { force: true })
  return gone
}
