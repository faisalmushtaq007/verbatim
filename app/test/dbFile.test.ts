import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { profileDb } from '../src/main/dbFile'

describe("the profile's database file", () => {
  it('is verbatim.db in the profile folder', () => {
    expect(profileDb('/profile', 'clinical')).toBe(join('/profile', 'verbatim.db'))
  })
})
