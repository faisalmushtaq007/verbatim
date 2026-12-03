import { describe, expect, it } from 'vitest'
import { AUDIO_SPEAKER } from '../../src/shared/audioUpload'
import { isVoiceKey, MAX_VOICES, VOICE_SPEAKER, VOICE_UNASSIGNED, voiceOf } from '../../src/shared/voices'

describe('voice speaker values (feature 007)', () => {
  it('names a voice by its number, as a reserved marker no person can have', () => {
    expect(VOICE_SPEAKER(1)).toBe('\u001fvoice:1')
    expect(VOICE_UNASSIGNED).toBe('\u001fvoice:?')
    expect(MAX_VOICES).toBe(6)
  })
  it('refuses numbers outside 1 to 6', () => {
    expect(() => VOICE_SPEAKER(0)).toThrow()
    expect(() => VOICE_SPEAKER(7)).toThrow()
    expect(() => VOICE_SPEAKER(1.5)).toThrow()
  })
  it('reads the voice back: a number, null for Unassigned, undefined when not grouped', () => {
    expect(voiceOf(VOICE_SPEAKER(3))).toBe(3)
    expect(voiceOf(VOICE_UNASSIGNED)).toBeNull()
    for (const s of ['me', AUDIO_SPEAKER, null, undefined, 'Sam', '\u001fvoice:9', '\u001fvoice:x', 'voice:1']) expect(voiceOf(s)).toBeUndefined()
  })
  it('tells voice keys from other speakers', () => {
    expect(isVoiceKey(VOICE_SPEAKER(2))).toBe(true)
    expect(isVoiceKey(VOICE_UNASSIGNED)).toBe(true)
    expect(isVoiceKey('me')).toBe(false)
    expect(isVoiceKey(null)).toBe(false)
  })
})
