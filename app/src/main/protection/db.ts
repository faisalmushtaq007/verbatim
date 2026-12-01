/**
 * The clinical edition's database, encrypted as a whole (specs/002-patient-data-protection research §3): SQLite3
 * Multiple Ciphers through better-sqlite3-multiple-ciphers (ChaCha20-Poly1305), keyed with the profile's data key.
 * FTS5 search, the WAL and every table are encrypted; queries are unchanged.
 *
 * The store is written for node:sqlite (`prepare`, `exec`, `close`), so this adapts the driver to that shape, keeping
 * node:sqlite's leniency: `get`/`all` on a statement that returns nothing runs it, `run` on one that returns rows reads
 * them, and Uint8Array parameters bind like Buffers.
 */
import Database from 'better-sqlite3-multiple-ciphers'
import { existsSync, readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'

type Driver = InstanceType<typeof Database>
// typed loosely: the store passes whatever node:sqlite accepts, and the driver checks it at run time
type Statement = { reader: boolean; get(...a: unknown[]): unknown; all(...a: unknown[]): unknown[]; run(...a: unknown[]): { changes: number; lastInsertRowid: number | bigint }; iterate(...a: unknown[]): IterableIterator<unknown> }

const asParam = (v: unknown): unknown =>
  v instanceof Uint8Array && !Buffer.isBuffer(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength) : v
const params = (args: unknown[]): unknown[] =>
  args.map((a) => (a && typeof a === 'object' && !(a instanceof Uint8Array) && !Array.isArray(a)
    ? Object.fromEntries(Object.entries(a as Record<string, unknown>).map(([k, v]) => [k, asParam(v)]))
    : asParam(a)))

function statement(st: Statement) {
  return {
    get: (...a: unknown[]) => (st.reader ? st.get(...params(a)) : (st.run(...params(a)), undefined)),
    all: (...a: unknown[]) => (st.reader ? st.all(...params(a)) : (st.run(...params(a)), [])),
    run: (...a: unknown[]) => {
      if (st.reader) { st.all(...params(a)); return { changes: 0, lastInsertRowid: 0 } }
      const r = st.run(...params(a))
      return { changes: r.changes, lastInsertRowid: r.lastInsertRowid }
    },
    iterate: (...a: unknown[]) => st.iterate(...params(a)),
  }
}

/** true when the file is an unencrypted SQLite database (a feature-001 profile, before conversion) */
export function isPlaintextDatabase(file: string): boolean {
  if (!existsSync(file)) return false
  return readFileSync(file).subarray(0, 16).toString('latin1') === 'SQLite format 3\0'
}

const keyPragma = (key: Buffer) => `key="x'${key.toString('hex')}'"`

function keyed(file: string, key: Buffer): Driver {
  const db = new Database(file)
  db.pragma(`cipher='chacha20'`)
  db.pragma(keyPragma(key))
  // a wrong key or a damaged file fails here, not on the first real query
  db.prepare('SELECT count(*) FROM sqlite_master').get()
  return db
}

/** Encrypts an unencrypted database in place (research §6). Run with no other connection open. */
export function encryptInPlace(file: string, key: Buffer): void {
  const db = new Database(file)
  try {
    db.pragma('journal_mode = DELETE') // rekey can't change a database in WAL mode
    db.pragma(`cipher='chacha20'`)
    db.pragma(`rekey="x'${key.toString('hex')}'"`)
  } finally { db.close() }
}

/** a driver connection in the node:sqlite shape the store uses */
export function adaptDriver(db: Driver): DatabaseSync {
  return {
    prepare: (sql: string) => statement(db.prepare(sql) as unknown as Statement),
    exec: (sql: string) => { db.exec(sql) },
    close: () => { db.close() },
    // node:sqlite: the file's path, null for an in-memory database
    location: () => (db.memory ? null : db.name),
  } as unknown as DatabaseSync
}

/** The encrypted database at `file` (created if missing), in the node:sqlite shape the store uses */
export function openEncryptedDatabase(file: string, key: Buffer): DatabaseSync {
  if (isPlaintextDatabase(file)) encryptInPlace(file, key)
  return adaptDriver(keyed(file, key))
}
