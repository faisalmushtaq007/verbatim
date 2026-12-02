// T001 spike (specs/002-patient-data-protection): can the clinical edition encrypt its whole database?
//   pnpm exec electron scripts/spike-sqlite-mc.cjs
// Checks, inside Electron: the encrypted driver loads; PRAGMA key encrypts the file; FTS5 and WAL work; the WAL is not
// plaintext; a wrong key fails; a plaintext database converts in place. Prints one line per check and exits 1 on failure.
const { app } = require('electron')
const { mkdtempSync, readFileSync, readdirSync, existsSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

app.whenReady().then(() => {
  let failed = 0
  const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`); if (!ok) failed++ }
  try {
    const Database = require('better-sqlite3-multiple-ciphers')
    check(true, 'driver loads in Electron', `${process.versions.electron} / node ${process.versions.node}`)
    const dir = mkdtempSync(join(tmpdir(), 'spike-mc-'))
    const file = join(dir, 'enc.db')
    const key = 'x'.repeat(64)
    const word = 'ZZSECRETWORD'
    let db = new Database(file)
    db.pragma(`cipher='chacha20'`)
    db.pragma(`key="x'${key}'"`)
    db.pragma('journal_mode = WAL')
    db.exec(`CREATE TABLE segments (id INTEGER PRIMARY KEY, text TEXT); CREATE VIRTUAL TABLE segments_fts USING fts5(text, content='segments', content_rowid='id');`)
    db.prepare('INSERT INTO segments (text) VALUES (?)').run(`the patient said ${word} today`)
    db.exec(`INSERT INTO segments_fts(segments_fts) VALUES('rebuild')`)
    const hits = db.prepare('SELECT rowid FROM segments_fts WHERE segments_fts MATCH ?').all(word)
    check(hits.length === 1, 'FTS5 search works encrypted')
    const wal = join(dir, 'enc.db-wal')
    check(!existsSync(wal) || !readFileSync(wal).includes(word), 'WAL holds no plaintext')
    db.close()
    const head = readFileSync(file).subarray(0, 16).toString('latin1')
    check(head !== 'SQLite format 3\0', 'file header is not plain SQLite')
    check(!readFileSync(file).includes(word), 'database file holds no plaintext')
    db = new Database(file); db.pragma(`cipher='chacha20'`); db.pragma(`key="x'${key}'"`)
    check(db.prepare('SELECT count(*) n FROM segments').get().n === 1, 'reopens with the same key')
    db.close()
    let wrong = false
    try { const w = new Database(file); w.pragma(`cipher='chacha20'`); w.pragma(`key="x'${'y'.repeat(64)}'"`); w.prepare('SELECT count(*) FROM segments').get() } catch { wrong = true }
    check(wrong, 'a wrong key cannot read it')
    // a plaintext database (feature 001) converts in place
    const plain = join(dir, 'plain.db')
    let p = new Database(plain)
    p.exec(`CREATE TABLE t (x TEXT); INSERT INTO t VALUES ('${word}')`); p.close()
    p = new Database(plain); p.pragma(`cipher='chacha20'`); p.pragma(`rekey="x'${key}'"`); p.close()
    check(!readFileSync(plain).includes(word), 'plaintext database converts in place (rekey)')
    p = new Database(plain); p.pragma(`cipher='chacha20'`); p.pragma(`key="x'${key}'"`)
    check(p.prepare('SELECT x FROM t').get().x === word, 'converted database reads back')
    p.close()
    console.log('files:', readdirSync(dir).join(' '))
  } catch (e) { check(false, 'spike threw', e && e.stack || String(e)) }
  app.exit(failed ? 1 : 0)
})
