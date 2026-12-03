// PriMock57 → voice grouping evaluation cases (scripts/primock57.mjs)
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ES module script, no types
import { caseOf, insertSpeaker, speechFrames, spokenIntervals, trimToSpeech } from '../../scripts/primock57.mjs'

const grid = (intervals: Array<[number, number, string]>) => `File type = "ooTextFile"
Object class = "TextGrid"
item []:
    item [1]:
        class = "IntervalTier"
        intervals: size = ${intervals.length}
${intervals.map(([a, b, t], i) => `        intervals [${i + 1}]:
            xmin = ${a}
            xmax = ${b}
            text = "${t}" `).join('\n')}
`

describe('PriMock57 cases', () => {
  it('keeps intervals with words, drops silence and tag-only noise', () => {
    const g = grid([[0, 2.5334561157322537, ''], [2.5334561157322537, 12.4998, 'Hello? <UNSURE>Hello how</UNSURE> um.'], [12.4998, 13, '<UNIN/>'], [13, 14, 'He said ""no"".']])
    expect(spokenIntervals(g)).toEqual([
      { startMs: 2533, endMs: 12500, text: 'Hello? <UNSURE>Hello how</UNSURE> um.' },
      { startMs: 13000, endMs: 14000, text: 'He said "no".' },
    ])
  })

  it('merges both tracks into one timeline, doctor as clinician', () => {
    const c = caseOf('day1_consultation01', grid([[0, 1, 'Hi'], [5, 6, 'And?']]), grid([[1.2, 4.8, 'Hello doctor']]))
    expect(c.speakers).toEqual([{ id: 'doctor', role: 'clinician' }, { id: 'patient', role: 'patient' }])
    expect(c.timeline).toEqual([
      { speaker: 'doctor', startMs: 0, endMs: 1000 },
      { speaker: 'patient', startMs: 1200, endMs: 4800 },
      { speaker: 'doctor', startMs: 5000, endMs: 6000 },
    ])
  })
  it('finds speech on a track by loudness above its own quiet level', () => {
    // 16 kHz: 0.3 s quiet, 0.6 s loud, 0.3 s quiet (30 ms frames)
    const n = 16000 * 1.2, pcm = new Int16Array(n)
    for (let i = 0; i < n; i++) pcm[i] = Math.round((i >= 4800 && i < 14400 ? 8000 : 30) * Math.sin(i / 3))
    const f = speechFrames(pcm)
    expect(f.frameMs).toBe(30)
    expect(f.speech.slice(0, 9).some(Boolean)).toBe(false)
    expect(f.speech.slice(11, 29).every(Boolean)).toBe(true)
    expect(f.speech.slice(32).some(Boolean)).toBe(false)
  })

  it('trims each transcript interval to the speech inside it, bridging short pauses', () => {
    const frames = { frameMs: 100, speech: [0, 0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0].map(Boolean) }
    // 0–2000 ms: speech 200–500, a 200 ms pause (bridged), 700–900; 1000–2000: one 100 ms blip (dropped, too short)
    expect(trimToSpeech([{ startMs: 0, endMs: 1000 }, { startMs: 1000, endMs: 2000 }], frames, { bridgeMs: 300, minMs: 200 }))
      .toEqual([{ startMs: 200, endMs: 900 }])
  })
  it('inserts a third person\'s utterances after turns, shifting what follows (3-person cases)', () => {
    const timeline = [{ speaker: 'doctor', startMs: 0, endMs: 2000 }, { speaker: 'patient', startMs: 2500, endMs: 5000 }, { speaker: 'doctor', startMs: 6000, endMs: 7000 }]
    // one 1.5 s utterance after the turn ending at 2000 (gap up to the next turn is kept after it)
    const r = insertSpeaker(timeline, [{ afterMs: 2000, lenMs: 1500 }], 'carer')
    expect(r.timeline).toEqual([
      { speaker: 'doctor', startMs: 0, endMs: 2000 },
      { speaker: 'carer', startMs: 2000, endMs: 3500 },
      { speaker: 'patient', startMs: 4000, endMs: 6500 },
      { speaker: 'doctor', startMs: 7500, endMs: 8500 },
    ])
    expect(r.cuts).toEqual([{ atMs: 2000, insert: 0 }])
  })
})
