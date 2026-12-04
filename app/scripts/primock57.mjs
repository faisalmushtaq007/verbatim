// Voice grouping evaluation cases from PriMock57 (Babylon Health, CC BY 4.0): 57 mock primary-care consultations, a
// doctor and a patient (actors), each recorded on their own track with a timed transcript (Praat TextGrid).
//   node scripts/primock57.mjs [--limit N] [--out DIR]
//   node scripts/primock57.mjs --three [--limit N]   3-person cases in eval/.primock57-3: another consultation's patient
//       (a different actor) put in as a carer, one utterance about every minute, so merging two real people shows
// For each consultation the two tracks are mixed down to one 16 kHz mono wav (as one microphone in the room would hear
// them) and the transcripts' spoken intervals become the reference timeline. Cases go to eval/.primock57 (not kept in
// git: about 1.6 GB of audio); score them with
//   VERBATIM_DIAR_CASES=eval/.primock57 node scripts/eval-diarization.mjs
// The two tracks never bleed into each other, so this is cleaner than a real room: a floor for errors, not a ceiling.
// The transcripts time whole utterances, pauses and the other person's "mm" included; each interval is trimmed to where
// its own track is loud (speechFrames), so the reference says who is audible when, not who holds the turn.
// Attribution: Papadopoulos Korfiatis et al., "PriMock57: A Dataset Of Primary Care Mock Consultations", ACL 2022.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** the dataset as it was when these cases were made */
export const COMMIT = 'cd2ac707ad03cb4d2531f4ec6b90c659bf4357c5'
const RAW = `https://raw.githubusercontent.com/babylonhealth/primock57/${COMMIT}`
const MEDIA = `https://media.githubusercontent.com/media/babylonhealth/primock57/${COMMIT}`

/** a TextGrid's intervals that hold words: [{startMs, endMs, text}] (empty and tag-only intervals are silence) */
export function spokenIntervals(textGrid) {
  const out = []
  const re = /xmin\s*=\s*([\d.eE+-]+)\s*\n\s*xmax\s*=\s*([\d.eE+-]+)\s*\n\s*text\s*=\s*"((?:[^"]|"")*)"/g
  for (const m of textGrid.matchAll(re)) {
    const text = m[3].replace(/""/g, '"')
    // <UNIN/> (unintelligible) and similar tags alone are noise, not a turn; <UNSURE>words</UNSURE> keeps its words
    if (!text.replace(/<[^>]*>/g, '').trim()) continue
    out.push({ startMs: Math.round(Number(m[1]) * 1000), endMs: Math.round(Number(m[2]) * 1000), text })
  }
  return out
}

const FRAME_MS = 30

/** 16 kHz 16-bit samples → which 30 ms frames are speech: louder than the track's own quiet level by 15 dB */
export function speechFrames(pcm, rate = 16000) {
  const size = rate * FRAME_MS / 1000, db = []
  for (let i = 0; i + size <= pcm.length; i += size) {
    let e = 0
    for (let k = i; k < i + size; k++) e += pcm[k] * pcm[k]
    db.push(10 * Math.log10(e / size + 1))
  }
  const quiet = [...db].sort((a, b) => a - b)[Math.floor(db.length * 0.1)] ?? 0
  return { frameMs: FRAME_MS, speech: db.map((x) => x > quiet + 15) }
}

/** each interval cut down to the speech frames inside it: pauses up to bridgeMs joined, pieces under minMs dropped */
export function trimToSpeech(intervals, frames, { bridgeMs = 300, minMs = 200 } = {}) {
  const out = []
  const f = frames.frameMs
  for (const x of intervals) {
    const runs = []
    for (let i = Math.floor(x.startMs / f); i * f < x.endMs && i < frames.speech.length; i++) {
      if (!frames.speech[i]) continue
      const a = Math.max(x.startMs, i * f), b = Math.min(x.endMs, (i + 1) * f)
      const last = runs.at(-1)
      if (last && a - last.endMs <= bridgeMs) last.endMs = b
      else runs.push({ startMs: a, endMs: b })
    }
    out.push(...runs.filter((r) => r.endMs - r.startMs >= minMs))
  }
  return out
}

/**
 * the evaluation case for one consultation (eval/diarization/README.md format); with each track's speech frames, every
 * transcript interval is trimmed to where that person is audible
 */
export function caseOf(name, doctorGrid, patientGrid, frames) {
  const side = (grid, who) => {
    const spoken = spokenIntervals(grid)
    return (frames?.[who] ? trimToSpeech(spoken, frames[who]) : spoken).map((x) => ({ speaker: who, startMs: x.startMs, endMs: x.endMs }))
  }
  const timeline = [...side(doctorGrid, 'doctor'), ...side(patientGrid, 'patient')].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)
  return {
    title: `PriMock57 ${name} (two tracks mixed to mono)`,
    source: `PriMock57 (CC BY 4.0) babylonhealth/primock57@${COMMIT}`,
    speakers: [{ id: 'doctor', role: 'clinician' }, { id: 'patient', role: 'patient' }],
    timeline,
  }
}

/**
 * 3-person cases: a third person's utterances put into a consultation, each right after the turn ending at `afterMs`;
 * everything later moves on by its length (a turn running across the point is split around it). `cuts` says where
 * each insert goes in the original audio.
 */
export function insertSpeaker(timeline, inserts, speaker) {
  const ins = [...inserts].sort((a, b) => a.afterMs - b.afterMs)
  const shiftAt = (ms, inclusive) => ins.reduce((n, x) => n + ((inclusive ? x.afterMs <= ms : x.afterMs < ms) ? x.lenMs : 0), 0)
  const out = []
  for (const x of timeline) {
    // split at every insert point strictly inside the turn
    const points = ins.filter((i) => i.afterMs > x.startMs && i.afterMs < x.endMs).map((i) => i.afterMs)
    let from = x.startMs
    for (const p of [...points, x.endMs]) {
      out.push({ speaker: x.speaker, startMs: from + shiftAt(from, true), endMs: p + shiftAt(p, false) })
      from = p
    }
  }
  let before = 0
  for (const i of ins) { out.push({ speaker, startMs: i.afterMs + before, endMs: i.afterMs + before + i.lenMs }); before += i.lenMs }
  return { timeline: out.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs), cuts: ins.map((x, k) => ({ atMs: x.afterMs, insert: k })) }
}

async function fetchTo(url, file) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`)
  writeFileSync(`${file}.part`, Buffer.from(await r.arrayBuffer()))
  renameSync(`${file}.part`, file)
}

const decode = (file) => {
  const d = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { maxBuffer: 1 << 30 })
  if (d.status !== 0) throw new Error(`ffmpeg could not read ${file}`)
  return new Int16Array(d.stdout.buffer, d.stdout.byteOffset, d.stdout.length >> 1)
}

function threePerson(out, limit) {
  const to = `${out}-3`
  mkdirSync(to, { recursive: true })
  const names = (spawnSync('ls', [out], { encoding: 'utf8' }).stdout.split('\n')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).sort()
  for (let i = 0; i < Math.min(limit, names.length); i++) {
    const name = names[i], from = names[(i + Math.floor(names.length / 2)) % names.length]
    const base = JSON.parse(readFileSync(join(out, `${name}.json`), 'utf8')), other = JSON.parse(readFileSync(join(out, `${from}.json`), 'utf8'))
    const pieces = other.timeline.filter((x) => x.speaker === 'patient' && x.endMs - x.startMs >= 2000 && x.endMs - x.startMs <= 8000)
    const ends = base.timeline.filter((x) => x.speaker === 'doctor').map((x) => x.endMs)
    const inserts = []
    for (let m = 60_000, k = 0; k < pieces.length && inserts.length < 10; m += 60_000, k++) {
      const after = ends.find((e) => e >= m)
      if (after === undefined) break
      if (!inserts.some((x) => x.afterMs === after)) inserts.push({ afterMs: after, lenMs: pieces[k].endMs - pieces[k].startMs, src: pieces[k] })
    }
    const { timeline } = insertSpeaker(base.timeline, inserts, 'carer')
    const pcm = decode(join(out, `${name}.wav`)), src = decode(join(out, 'raw', `${from}_patient.wav`))
    const parts = [], at = (ms) => Math.round(ms * 16)
    let pos = 0
    for (const x of [...inserts].sort((a, b) => a.afterMs - b.afterMs)) {
      parts.push(pcm.subarray(pos, at(x.afterMs)), src.subarray(at(x.src.startMs), at(x.src.startMs) + at(x.lenMs)))
      pos = at(x.afterMs)
    }
    parts.push(pcm.subarray(pos))
    const all = Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength)))
    const w = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 's16le', '-ar', '16000', '-ac', '1', '-i', '-', join(to, `${name}+${from}.wav`)], { input: all })
    if (w.status !== 0) throw new Error(`ffmpeg could not write ${name}+${from}.wav`)
    writeFileSync(join(to, `${name}+${from}.json`), JSON.stringify({
      title: `PriMock57 ${name} with ${from}'s patient as a carer (3 people)`, source: base.source,
      speakers: [...base.speakers, { id: 'carer', role: 'other', otherRole: 'carer' }], timeline,
    }, null, 1) + '\n')
    console.info('PRIMOCK57-3', `${name}+${from}`, `${inserts.length} carer utterances`)
  }
}

async function main() {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }
  const app = resolve(fileURLToPath(new URL('..', import.meta.url)))
  const out = resolve(arg('--out') ?? join(app, 'eval', '.primock57'))
  const limit = Number(arg('--limit') ?? Infinity)
  if (process.argv.includes('--three')) return threePerson(out, Number.isFinite(limit) ? limit : 10)
  const raw = join(out, 'raw')
  mkdirSync(raw, { recursive: true })
  const list = await (await fetch(`https://api.github.com/repos/babylonhealth/primock57/contents/transcripts?ref=${COMMIT}`)).json()
  const names = [...new Set(list.map((f) => f.name).filter((n) => n.endsWith('_doctor.TextGrid')).map((n) => n.replace(/_doctor\.TextGrid$/, '')))].sort().slice(0, limit)
  for (const name of names) {
    const wav = join(out, `${name}.wav`), json = join(out, `${name}.json`)
    if (existsSync(wav) && existsSync(json) && !process.argv.includes('--rebuild-json')) continue
    const grids = {}
    for (const who of ['doctor', 'patient']) {
      const tg = join(raw, `${name}_${who}.TextGrid`), audio = join(raw, `${name}_${who}.wav`)
      if (!existsSync(tg)) await fetchTo(`${RAW}/transcripts/${name}_${who}.TextGrid`, tg)
      if (!existsSync(audio)) await fetchTo(`${MEDIA}/audio/${name}_${who}.wav`, audio)
      grids[who] = readFileSync(tg, 'utf8')
    }
    // summed, not averaged: each track is silent while the other speaks, so the room level is kept
    if (!existsSync(wav)) {
      const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', join(raw, `${name}_doctor.wav`), '-i', join(raw, `${name}_patient.wav`),
        '-filter_complex', 'amix=inputs=2:duration=longest:normalize=0', '-ac', '1', '-ar', '16000', '-sample_fmt', 's16', `${wav}.part.wav`], { stdio: 'inherit' })
      if (r.status !== 0) throw new Error(`ffmpeg failed for ${name}`)
      renameSync(`${wav}.part.wav`, wav)
    }
    const frames = {}
    for (const who of ['doctor', 'patient']) {
      const d = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', join(raw, `${name}_${who}.wav`), '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { maxBuffer: 1 << 30 })
      if (d.status !== 0) throw new Error(`ffmpeg could not read ${name}_${who}.wav`)
      frames[who] = speechFrames(new Int16Array(d.stdout.buffer, d.stdout.byteOffset, d.stdout.length >> 1))
    }
    writeFileSync(json, JSON.stringify(caseOf(name, grids.doctor, grids.patient, frames), null, 1) + '\n')
    console.info('PRIMOCK57', name)
  }
  if (process.argv.includes('--drop-raw')) rmSync(raw, { recursive: true, force: true })
  console.info(`PRIMOCK57 ${names.length} cases in ${out}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
