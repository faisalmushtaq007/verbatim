// Feature 007: a line's own badge is redundant when it only repeats its voice's label (the turn header shows that once)
import { describe, expect, it } from 'vitest'
import type { LineRoleView } from '../../src/shared/types'
import { followsVoice } from '../../src/renderer/src/components/RoleBadge'

const line = (o: Partial<LineRoleView>): LineRoleView => ({ segmentId: 1, speakerKey: '\u001fvoice:1', role: 'unassigned', status: 'suggested', voice: 1, confident: true, ...o })

describe('followsVoice', () => {
  it('a line of an unlabelled voice, itself unassigned, follows it', () => {
    expect(followsVoice(line({}))).toBe(true)
  })
  it('a line with its voice\'s suggested label follows it', () => {
    expect(followsVoice(line({ role: 'patient', voiceRole: { role: 'patient', status: 'suggested' } }))).toBe(true)
  })
  it('a line with its voice\'s confirmed label follows it', () => {
    expect(followsVoice(line({ role: 'clinician', status: 'confirmed', voiceRole: { role: 'clinician', status: 'confirmed' } }))).toBe(true)
  })
  it('a line labelled on its own does not', () => {
    expect(followsVoice(line({ role: 'other', otherRole: 'carer', status: 'confirmed', voiceRole: { role: 'patient', status: 'confirmed' } }))).toBe(false)
    expect(followsVoice(line({ role: 'other', otherRole: 'carer', status: 'confirmed', voiceRole: { role: 'other', otherRole: 'family', status: 'confirmed' } }))).toBe(false)
    expect(followsVoice(line({ role: 'patient', status: 'confirmed' }))).toBe(false)
  })
  it('a line placed without confidence keeps its badge (FR-008)', () => {
    expect(followsVoice(line({ role: 'clinician', confident: false, voiceRole: { role: 'clinician', status: 'confirmed' } }))).toBe(false)
  })
  it('lines no voice holds keep their badge: Unassigned turns, the microphone, ungrouped', () => {
    expect(followsVoice(line({ voice: null }))).toBe(false)
    expect(followsVoice(line({ voice: undefined, role: 'clinician', status: 'mic' }))).toBe(false)
  })
})
