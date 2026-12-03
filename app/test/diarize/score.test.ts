// Feature 007 T057: scoring voice grouping against a reference timeline (eval:diar). DER with the best voice ↔ speaker
// mapping; share of speech placed with the right voice (SC-001); Unassigned turns (SC-002); non-clinician turns the
// clinician's voice would carry (SC-003).
import { describe, expect, it } from 'vitest'
import { scoreCase, type Reference } from '../../src/main/diarize/score'

const ref: Reference = {
  speakers: [{ id: 'A', role: 'clinician' }, { id: 'B', role: 'patient' }],
  timeline: [{ speaker: 'A', startMs: 0, endMs: 4000 }, { speaker: 'B', startMs: 4000, endMs: 8000 }],
}
const r = (voice: number, startMs: number, endMs: number, o: { overlap?: boolean; confidence?: number } = {}) => ({ voice, startMs, endMs, overlap: o.overlap ?? false, confidence: o.confidence ?? 0.9 })
const t = { confident: 0.2 }

describe('scoreCase', () => {
  it('perfect grouping, whatever the helper numbers the voices: DER 0, all speech right, nothing Unassigned', () => {
    const s = scoreCase(ref, [r(2, 0, 4000), r(1, 4000, 8000)], t)
    expect(s.der).toBeCloseTo(0)
    expect(s.correctShare).toBeCloseTo(1)
    expect(s.unassignedShare).toBe(0)
    expect(s.clinicianLeaks).toBe(0)
    expect(s.mapping).toEqual({ 2: 'A', 1: 'B' })
  })
  it('one voice for both: half the speech confused; the patient turn would read as the clinician', () => {
    const s = scoreCase(ref, [r(1, 0, 8000)], t)
    expect(s.der).toBeCloseTo(0.5)
    expect(s.correctShare).toBeCloseTo(0.5)
    expect(s.clinicianLeaks).toBe(1)
  })
  it('missed speech and speech where nobody spoke both count', () => {
    const s = scoreCase(ref, [r(1, 0, 2000), r(2, 4000, 10_000)], t)
    // 2000 missed, 2000 false alarm, of 8000 reference
    expect(s.der).toBeCloseTo(0.5)
    expect(s.missMs).toBe(2000); expect(s.falseAlarmMs).toBe(2000); expect(s.confusionMs).toBe(0)
  })
  it('a turn the grouping could not place is Unassigned, and never leaks', () => {
    const s = scoreCase(ref, [r(1, 0, 4000), r(0, 4000, 8000)], t)
    expect(s.unassignedShare).toBeCloseTo(0.5)
    expect(s.clinicianLeaks).toBe(0)
  })
  it('a patient "mm" said over the clinician lands in the clinician\'s voice: counted apart, not as a leak (SC-003)', () => {
    const back: Reference = { ...ref, timeline: [...ref.timeline, { speaker: 'B', startMs: 1000, endMs: 1300 }] }
    const s = scoreCase(back, [r(1, 0, 4000), r(2, 4000, 8000)], t)
    expect(s.clinicianLeaks).toBe(0)
    expect(s.overlapLeaks).toBe(1)
  })
  it('turns placed without confidence are counted: the clinician has to check them', () => {
    const s = scoreCase(ref, [r(1, 0, 4000), r(2, 4000, 8000, { confidence: 0.1 })], t)
    expect(s.unsureShare).toBeCloseTo(0.5)
    expect(s.unsureSpeechShare).toBeCloseTo(0.5)
    // a 1 s unsure turn among 8 s of speech is an eighth of the speech
    const short: Reference = { ...ref, timeline: [{ speaker: 'A', startMs: 0, endMs: 7000 }, { speaker: 'B', startMs: 7000, endMs: 8000 }] }
    expect(scoreCase(short, [r(1, 0, 7000), r(2, 7000, 8000, { confidence: 0.1 })], t).unsureSpeechShare).toBeCloseTo(1 / 8)
    expect(scoreCase(ref, [r(1, 0, 4000), r(2, 4000, 8000)], { ...t, edgeMs: 3000, edgeLineMs: 5000 }).unsureShare).toBeCloseTo(1)
  })
  it('a low-confidence turn under the clinician\'s voice is not counted as a leak: it is only suggested (FR-008)', () => {
    const s = scoreCase(ref, [r(1, 0, 4000), r(1, 4000, 8000, { confidence: 0.1 })], t)
    expect(s.clinicianLeaks).toBe(0)
  })
})
