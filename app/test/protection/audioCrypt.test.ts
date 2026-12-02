import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CHUNK, decryptAll, decryptRange, encryptFile, plaintextLength } from '../../src/main/protection/audioCrypt'

const key = randomBytes(32)
const make = (bytes: Buffer) => { const p = join(mkdtempSync(join(tmpdir(), 'audio-')), 'me.ogg'); writeFileSync(p, bytes); return p }

describe('encrypted audio (FR-001)', () => {
  it('replaces the file with an encrypted one that holds no plaintext', async () => {
    const plain = Buffer.concat([Buffer.from('OggS'), randomBytes(CHUNK * 3 + 123)])
    const p = make(plain)
    const enc = await encryptFile(p, key)
    expect(existsSync(p)).toBe(false)
    expect(enc).toBe(`${p}.enc`)
    expect(readFileSync(enc).includes(Buffer.from('OggS'))).toBe(false)
    expect(await plaintextLength(enc, key)).toBe(plain.length)
    expect((await decryptAll(enc, key)).equals(plain)).toBe(true)
  })

  it('any byte range decrypts to the same bytes (playback seeks)', async () => {
    const plain = randomBytes(CHUNK * 2 + 777)
    const enc = await encryptFile(make(plain), key)
    for (const [s, e] of [[0, 0], [0, 99], [CHUNK - 5, CHUNK + 5], [CHUNK * 2, CHUNK * 2 + 776], [10, plain.length + 1000], [CHUNK + 1, CHUNK * 2 + 3]])
      expect((await decryptRange(enc, s, e, key)).equals(plain.subarray(s, Math.min(e, plain.length - 1) + 1))).toBe(true)
  })

  it('empty file round-trips', async () => {
    const enc = await encryptFile(make(Buffer.alloc(0)), key)
    expect((await decryptAll(enc, key)).length).toBe(0)
  })

  it('a changed byte, a wrong key, or a moved chunk fails', async () => {
    const plain = randomBytes(CHUNK * 2)
    const enc = await encryptFile(make(plain), key)
    const bytes = readFileSync(enc)
    const flipped = Buffer.from(bytes); flipped[bytes.length - 40] ^= 1
    writeFileSync(enc + '.x', flipped)
    await expect(decryptRange(enc + '.x', CHUNK, CHUNK + 10, key)).rejects.toThrow()
    await expect(decryptAll(enc, randomBytes(32))).rejects.toThrow()
    const header = 4 + 1 + 16 + 12 + 32 + 16 + 4 + 8, size = CHUNK + 16
    const swapped = Buffer.concat([bytes.subarray(0, header), bytes.subarray(header + size, header + 2 * size), bytes.subarray(header, header + size)])
    writeFileSync(enc + '.y', swapped)
    await expect(decryptAll(enc + '.y', key)).rejects.toThrow()
  })
})
