import { existsSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { dbFileName, type Edition } from '../shared/edition'

/** SQLite's files beside the database; renamed before it, so a stop halfway leaves the old name to finish from */
const SIDECARS = ['-wal', '-shm', '-journal']

type Fs = { exists(path: string): boolean; rename(from: string, to: string): void }
const realFs: Fs = { exists: existsSync, rename: renameSync }

/**
 * The profile's database file. The clinical edition's was `yogurt.db` before it took Verbatim's name (verbatim.db);
 * an installed profile still holding the old name is renamed in place once, at launch, before the store opens it.
 */
export function profileDb(dir: string, edition: Edition, fs: Fs = realFs): string {
  const file = join(dir, dbFileName(edition))
  const old = join(dir, dbFileName('upstream'))
  if (file === old || fs.exists(file) || !fs.exists(old)) return file
  for (const s of SIDECARS) if (fs.exists(old + s)) fs.rename(old + s, file + s)
  fs.rename(old, file)
  return file
}
