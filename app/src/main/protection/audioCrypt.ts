/**
 * Encrypted audio files (specs/002-patient-data-protection data-model.md EncryptedAudioFile, research §4).
 * `<name>.enc` = header + 64 KiB chunks, each AES-256-GCM with its own nonce and tag, under a random per-file key that
 * is itself wrapped with the profile's data key. Any byte range decrypts by reading only the chunks it covers (playback
 * seeks). A changed byte anywhere fails the tag check.
 *
 * header: "PSA1" | version(1) | fileId(16) | wrapNonce(12) | wrappedKey(32) | wrapTag(16) | chunkSize u32 | plainLen u64
 * chunk i: ciphertext | tag(16); nonce = fileId[0..4] ‖ i (u64 BE); AAD = sha256(header) ‖ i (u64 BE)
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { open, rename, rm, stat } from 'node:fs/promises'

const MAGIC = Buffer.from('PSA1')
const VERSION = 1
export const CHUNK = 64 * 1024
const HEADER_LEN = 4 + 1 + 16 + 12 + 32 + 16 + 4 + 8
const TAG = 16

export const ENC_SUFFIX = '.enc'
export const isEncrypted = (name: string): boolean => name.endsWith(ENC_SUFFIX)

type Header = { fileId: Buffer; fileKey: Buffer; chunkSize: number; plainLen: number; aadBase: Buffer }

const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b }
const nonceOf = (fileId: Buffer, i: number) => Buffer.concat([fileId.subarray(0, 4), u64(i)])
const aadOf = (h: Pick<Header, 'aadBase'>, i: number) => Buffer.concat([h.aadBase, u64(i)])

function buildHeader(fileId: Buffer, fileKey: Buffer, dataKey: Buffer, plainLen: number): Buffer {
  const wrapNonce = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', dataKey, wrapNonce)
  const wrapped = Buffer.concat([c.update(fileKey), c.final()])
  const chunk = Buffer.alloc(4); chunk.writeUInt32BE(CHUNK)
  return Buffer.concat([MAGIC, Buffer.from([VERSION]), fileId, wrapNonce, wrapped, c.getAuthTag(), chunk, u64(plainLen)])
}

function parseHeader(buf: Buffer, dataKey: Buffer): Header {
  if (buf.length < HEADER_LEN || !buf.subarray(0, 4).equals(MAGIC) || buf[4] !== VERSION) throw new Error('not an encrypted audio file')
  let o = 5
  const fileId = buf.subarray(o, (o += 16))
  const wrapNonce = buf.subarray(o, (o += 12))
  const wrapped = buf.subarray(o, (o += 32))
  const wrapTag = buf.subarray(o, (o += 16))
  const chunkSize = buf.readUInt32BE(o); o += 4
  const plainLen = Number(buf.readBigUInt64BE(o))
  const d = createDecipheriv('aes-256-gcm', dataKey, wrapNonce)
  d.setAuthTag(wrapTag)
  const fileKey = Buffer.concat([d.update(wrapped), d.final()])
  return { fileId: Buffer.from(fileId), fileKey, chunkSize, plainLen, aadBase: createHash('sha256').update(buf.subarray(0, HEADER_LEN)).digest() }
}

/** Encrypts `path` into `path.enc` (flushed to disk) and then removes `path`. Returns the new path. */
export async function encryptFile(path: string, dataKey: Buffer): Promise<string> {
  const plainLen = (await stat(path)).size
  const fileId = randomBytes(16)
  const fileKey = randomBytes(32)
  const header = buildHeader(fileId, fileKey, dataKey, plainLen)
  const h = { aadBase: createHash('sha256').update(header).digest() }
  const out = `${path}${ENC_SUFFIX}`
  const tmp = `${out}.part`
  const src = await open(path, 'r')
  const dst = await open(tmp, 'w', 0o600)
  try {
    await dst.write(header)
    const buf = Buffer.alloc(CHUNK)
    for (let i = 0, pos = 0; pos < plainLen; i++, pos += CHUNK) {
      const { bytesRead } = await src.read(buf, 0, Math.min(CHUNK, plainLen - pos), pos)
      const c = createCipheriv('aes-256-gcm', fileKey, nonceOf(fileId, i))
      c.setAAD(aadOf(h, i))
      await dst.write(Buffer.concat([c.update(buf.subarray(0, bytesRead)), c.final(), c.getAuthTag()]))
    }
    await dst.sync()
  } finally { await src.close(); await dst.close() }
  await rename(tmp, out)
  await rm(path, { force: true })
  return out
}

/**
 * The same format from bytes in memory, written to `out` (via a .part file, flushed, then renamed): for small secrets
 * that must never be on disk in plaintext, even briefly (feature 007's voiceprint).
 */
export async function encryptBuffer(plain: Buffer, out: string, dataKey: Buffer): Promise<void> {
  const fileId = randomBytes(16)
  const fileKey = randomBytes(32)
  const header = buildHeader(fileId, fileKey, dataKey, plain.length)
  const h = { aadBase: createHash('sha256').update(header).digest() }
  const tmp = `${out}.part`
  const dst = await open(tmp, 'w', 0o600)
  try {
    await dst.write(header)
    for (let i = 0, pos = 0; pos < plain.length; i++, pos += CHUNK) {
      const c = createCipheriv('aes-256-gcm', fileKey, nonceOf(fileId, i))
      c.setAAD(aadOf(h, i))
      await dst.write(Buffer.concat([c.update(plain.subarray(pos, pos + CHUNK)), c.final(), c.getAuthTag()]))
    }
    await dst.sync()
  } finally { await dst.close() }
  await rename(tmp, out)
}

async function readHeader(fh: Awaited<ReturnType<typeof open>>, dataKey: Buffer): Promise<Header> {
  const buf = Buffer.alloc(HEADER_LEN)
  await fh.read(buf, 0, HEADER_LEN, 0)
  return parseHeader(buf, dataKey)
}

export async function plaintextLength(encPath: string, dataKey: Buffer): Promise<number> {
  const fh = await open(encPath, 'r')
  try { return (await readHeader(fh, dataKey)).plainLen } finally { await fh.close() }
}

/** bytes start..end (inclusive, plaintext offsets) of an encrypted file */
export async function decryptRange(encPath: string, start: number, end: number, dataKey: Buffer): Promise<Buffer> {
  const fh = await open(encPath, 'r')
  try {
    const h = await readHeader(fh, dataKey)
    const last = Math.min(end, h.plainLen - 1)
    if (start > last) return Buffer.alloc(0)
    const first = Math.floor(start / h.chunkSize)
    const final = Math.floor(last / h.chunkSize)
    const parts: Buffer[] = []
    for (let i = first; i <= final; i++) {
      const plainSize = Math.min(h.chunkSize, h.plainLen - i * h.chunkSize)
      const enc = Buffer.alloc(plainSize + TAG)
      await fh.read(enc, 0, enc.length, HEADER_LEN + i * (h.chunkSize + TAG))
      const d = createDecipheriv('aes-256-gcm', h.fileKey, nonceOf(h.fileId, i))
      d.setAAD(aadOf(h, i))
      d.setAuthTag(enc.subarray(plainSize))
      parts.push(Buffer.concat([d.update(enc.subarray(0, plainSize)), d.final()]))
    }
    const all = Buffer.concat(parts)
    const offset = start - first * h.chunkSize
    return all.subarray(offset, offset + (last - start + 1))
  } finally { await fh.close() }
}

/** plaintext start..end (inclusive) as a stream of chunk-sized pieces, for playback without holding the file in memory */
export async function* decryptStream(encPath: string, start: number, end: number, dataKey: Buffer): AsyncGenerator<Buffer> {
  for (let pos = start; pos <= end; pos += CHUNK) {
    const piece = await decryptRange(encPath, pos, Math.min(end, pos + CHUNK - 1), dataKey)
    if (!piece.length) return
    yield piece
  }
}

/** writes the plaintext of `encPath` to `out` (a temporary copy for the recorder's tools), flushed */
export async function decryptToFile(encPath: string, out: string, dataKey: Buffer): Promise<void> {
  const len = await plaintextLength(encPath, dataKey)
  const fh = await open(out, 'w', 0o600)
  try {
    for await (const piece of decryptStream(encPath, 0, len - 1, dataKey)) await fh.write(piece)
    await fh.sync()
  } finally { await fh.close() }
}

/** the whole file decrypted (small files, checks) */
export async function decryptAll(encPath: string, dataKey: Buffer): Promise<Buffer> {
  return decryptRange(encPath, 0, Number.MAX_SAFE_INTEGER, dataKey)
}
