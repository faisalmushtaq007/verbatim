import { describe, expect, it } from 'vitest'
import { auSpelling, unknownDrugLike } from '../../src/main/notes/auEnglish'

describe('Australian English (FR-013)', () => {
  it('turns US spelling Australian outside quotes, keeping case', () => {
    expect(auSpelling('Behavior was organized; anemia noted')).toBe('Behaviour was organised; anaemia noted')
    expect(auSpelling('Patient said "my behavior center"')).toBe('Patient said "my behavior center"')
    expect(auSpelling('Takes Tylenol for pain')).toBe('Takes Paracetamol for pain')
  })

  it('flags drug-like words that are not known generics, never ordinary words', () => {
    expect(unknownDrugLike('Sertraline 50 mg and quetiapine')).toEqual([])
    expect(unknownDrugLike('Takes sertraleen and quetiopine')).toEqual(['quetiopine'])
    expect(unknownDrugLike('Morning routine, examined baseline; no one else at home')).toEqual([])
  })
})
