import { join } from 'node:path'
import { dbFileName, type Edition } from '../shared/edition'

/** The profile's database file */
export function profileDb(dir: string, edition: Edition): string {
  return join(dir, dbFileName(edition))
}
