import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { profileDb } from '../src/main/dbFile'

const dirs: string[] = []
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'verbatim-db-')); dirs.push(d); return d }
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })

describe("the profile's database file", () => {
  it('a clinical profile holding yogurt.db is renamed to verbatim.db once, with its WAL files, contents kept', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'yogurt.db'), 'main')
    writeFileSync(join(dir, 'yogurt.db-wal'), 'wal')
    writeFileSync(join(dir, 'yogurt.db-shm'), 'shm')
    expect(profileDb(dir, 'clinical')).toBe(join(dir, 'verbatim.db'))
    expect(readdirSync(dir).sort()).toEqual(['verbatim.db', 'verbatim.db-shm', 'verbatim.db-wal'])
    expect(readFileSync(join(dir, 'verbatim.db'), 'utf8')).toBe('main')
    expect(readFileSync(join(dir, 'verbatim.db-wal'), 'utf8')).toBe('wal')
  })

  it('a new clinical profile starts as verbatim.db', () => {
    const dir = tmp()
    expect(profileDb(dir, 'clinical')).toBe(join(dir, 'verbatim.db'))
    expect(readdirSync(dir)).toEqual([])
  })

  it('verbatim.db already there wins: a stray yogurt.db is left alone', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'verbatim.db'), 'new')
    writeFileSync(join(dir, 'yogurt.db'), 'old')
    expect(profileDb(dir, 'clinical')).toBe(join(dir, 'verbatim.db'))
    expect(readFileSync(join(dir, 'verbatim.db'), 'utf8')).toBe('new')
    expect(existsSync(join(dir, 'yogurt.db'))).toBe(true)
  })

  it('a stop between the WAL and the database finishes on the next launch (the database is renamed last)', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'yogurt.db'), 'main')
    writeFileSync(join(dir, 'verbatim.db-wal'), 'wal')
    expect(profileDb(dir, 'clinical')).toBe(join(dir, 'verbatim.db'))
    expect(readdirSync(dir).sort()).toEqual(['verbatim.db', 'verbatim.db-wal'])
  })

  it('upstream Yogurt keeps yogurt.db', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'yogurt.db'), 'main')
    expect(profileDb(dir, 'upstream')).toBe(join(dir, 'yogurt.db'))
    expect(readdirSync(dir)).toEqual(['yogurt.db'])
  })
})

