// Feature 007 US5 (T048): the enrolled clinician's voice is found among a consultation's voices only when exactly one
// voice matches with confidence (FR-011c); it is then labelled Clinician, confirmed, without overwriting anything the
// clinician labelled themselves.
import { describe, expect, it } from 'vitest'
import { match } from '../../src/main/diarize/enrol'

const t = { enrolMatch: 0.6, enrolMargin: 0.1 }
const n = (v: number[]) => { const l = Math.hypot(...v); return v.map((x) => x / l) }

describe('match (FR-011c)', () => {
  it('exactly one voice above the threshold and ahead of the others by the margin: that voice', () => {
    expect(match([{ voice: 1, vector: n([1, 0.1, 0]) }, { voice: 2, vector: n([0, 1, 0]) }], n([1, 0, 0]), t)).toBe(1)
  })
  it('no voice above the threshold: none (another clinician)', () => {
    expect(match([{ voice: 1, vector: n([0, 1, 0]) }, { voice: 2, vector: n([0, 0, 1]) }], n([1, 0, 0]), t)).toBeNull()
  })
  it('two voices close to it: none, never a guess', () => {
    expect(match([{ voice: 1, vector: n([1, 0.2, 0]) }, { voice: 2, vector: n([1, 0.25, 0]) }], n([1, 0, 0]), t)).toBeNull()
  })
  it('no voices, or vectors of another size: none', () => {
    expect(match([], n([1, 0, 0]), t)).toBeNull()
    expect(match([{ voice: 1, vector: [1, 0] }], n([1, 0, 0]), t)).toBeNull()
  })
})
