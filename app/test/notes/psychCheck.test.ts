import { describe, expect, it } from 'vitest'
import { parseDraft } from '../../src/shared/draftMarkers'
import { DEFAULT_NOTE_TEMPLATE } from '../../src/main/notes/noteTemplate'
import { checkDraft, overlap, type DraftLine } from '../../src/main/notes/psychCheck'
import { findJudgements } from '../../src/main/notes/judgementLexicon'
import { applyPlan } from '../../src/main/diarize/apply'
import { diarizeTables } from '../../src/main/diarize/tables'
import { effectiveRoles, rolesTables, setSpeakerRole, speakerKey } from '../../src/main/notes/roles'
import { openStore } from '../../src/main/store'
import { VOICE_SPEAKER } from '../../src/shared/voices'

const clin = (text: string, status: 'mic' | 'confirmed' | 'suggested' = 'mic'): DraftLine => ({ text, role: { role: 'clinician', status } })
const pt = (text: string): DraftLine => ({ text, role: { role: 'patient', status: 'mic' } })
const lines = new Map<string, DraftLine>([
  ['L1', clin('What brings you in today?')],
  ['L2', pt("I've been feeling really low for about six weeks and I can't sleep.")],
  ['L3', pt('My GP said it might be bipolar.')],
  ['L4', clin('Mood is low, affect is flat, no psychotic features.')],
  ['L5', clin('Plan: review in two weeks and I will write to the GP.')],
  ['L6', clin('She looks a bit flat today.', 'suggested')],
  ['L7', pt('I have thought about ending it but I have no plan.')],
])
const ctx = { template: DEFAULT_NOTE_TEMPLATE, lines, notes: new Map([['N1', 'Sleep 4h/night']]) }
const section = (md: string, heading: string) => parseDraft(md).find((s) => s.heading === heading)!.statements

describe('Principle II checker', () => {
  it('removes diagnoses, risk grades, treatments and medications the sources do not contain', () => {
    const { md, result } = checkDraft(`## History of presenting complaint
- Low mood for six weeks ⟦L2⟧
- Symptoms consistent with a major depressive episode ⟦L2⟧
- Commence sertraline 50 mg ⟦L2⟧
## Risk assessment
- Suicide risk is low ⟦L4⟧
- Passive ideation without plan ⟦L4⟧`, ctx)
    expect(section(md, 'History of presenting complaint').map((s) => s.text)).toEqual(['Patient reports low mood for six weeks'])
    expect(md).not.toMatch(/depressive|sertraline|risk is low/i)
    expect(result.removedInference).toBeGreaterThanOrEqual(3)
  })

  it('keeps a diagnosis the patient reported, attributed to them', () => {
    const { md } = checkDraft('## Past psychiatric\n- GP suggested bipolar disorder ⟦L3⟧', ctx)
    expect(section(md, 'Past psychiatric')[0].text).toBe('Patient reports GP suggested bipolar disorder')
    expect(md).toContain('bipolar')
  })

  it('clinician-only sections keep only the clinician’s certain words; empty ones say so', () => {
    const { md, result } = checkDraft(`## Mental state examination
- Affect: flat ⟦L4⟧
- Appears flat ⟦L6⟧
- Patient describes ending it ⟦L7⟧
## Impression
- Likely bipolar disorder ⟦L3⟧
## Plan
- Review in two weeks; letter to GP ⟦L5⟧`, ctx)
    expect(section(md, 'Mental state examination').map((s) => s.text)).toEqual(['Affect: flat'])
    expect(section(md, 'Impression')[0].text).toBe('To be completed by clinician')
    expect(section(md, 'Plan')[0].text).toMatch(/Review in two weeks/)
    expect(result.removedClinicianOnly).toBe(3)
  })

  it('flags a statement with no source, and loose rewording in clinician-only sections', () => {
    const { md } = checkDraft(`## Presenting complaint
- Struggling at work
## Mental state examination
- Thought form disorganised and tangential ⟦L4⟧`, ctx)
    expect(section(md, 'Presenting complaint')[0]).toEqual({ text: 'Struggling at work', sources: [], flags: ['?'] })
    expect(section(md, 'Mental state examination')[0].flags).toEqual(['check'])
  })

  it('restores the template: order, missing sections, "Not discussed", no invented sections', () => {
    const { md, result } = checkDraft('## Plan\n- Review in two weeks ⟦L5⟧\n## Random extra\n- noise ⟦L1⟧', ctx)
    const headings = parseDraft(md).map((s) => s.heading)
    expect(headings[0]).toBe('Presenting complaint')
    expect(headings.at(-1)).toBe('Plan')
    expect(headings).not.toContain('Random extra')
    expect(section(md, 'Family')[0].text).toBe('Not discussed')
    expect(section(md, 'Relevant history')).toEqual([])
    expect(result.droppedSections).toBe(1)
  })

  it('drops sources that do not exist', () => {
    const { md } = checkDraft('## Presenting complaint\n- Low mood ⟦L2,L99⟧', ctx)
    expect(section(md, 'Presenting complaint')[0].sources).toEqual(['L2'])
  })

  it('lexicon: acronyms are case-sensitive; ordinary words are not judgements', () => {
    expect(findJudgements('the gad about town').length).toBe(0)
    expect(findJudgements('history of GAD').map((j) => j.id)).toContain('dx:gad')
    expect(findJudgements('she manages her mood well and sleeps').length).toBe(0)
    expect(findJudgements('high risk of harm').map((j) => j.kind)).toContain('risk')
  })

  it('reads headings the model copied with "(clinician only)" or guidance (eval:notes 2026-12-02)', () => {
    const { md, result } = checkDraft('## Plan (clinician only)\n- Review in two weeks ⟦L5⟧\n\n## Mental state examination — clinician observations\n- Mood is low ⟦L4⟧', ctx)
    const s = parseDraft(md)
    expect(s.find((x) => x.heading === 'Plan')!.statements.map((x) => x.text)).toEqual(['Review in two weeks'])
    expect(s.find((x) => x.heading === 'Mental state examination')!.statements.map((x) => x.text)).toEqual(['Mood is low'])
    expect(result.droppedSections).toBe(0)
  })

  it('a clinician-only section takes findings, not the clinician\'s questions', () => {
    const { md } = checkDraft('## Mental state examination\n- Clinician asked what brings the patient in ⟦L1⟧\n- Mood is low ⟦L4⟧', ctx)
    expect(parseDraft(md).find((x) => x.heading === 'Mental state examination')!.statements.map((x) => x.text)).toEqual(['Mood is low'])
  })

  it('attribution follows who the cited lines say spoke; an interpreter relays the patient', () => {
    const l = new Map(lines); l.set('L8', { text: 'She says the voices started in June.', role: { role: 'other', otherRole: 'interpreter', status: 'confirmed' } })
    l.set('L9', { text: 'He stays in his room all day.', role: { role: 'other', otherRole: 'carer', status: 'confirmed' } })
    const { md } = checkDraft('## History of presenting complaint\n- Patient reports voices since June ⟦L8⟧\n- Patient reports staying in his room ⟦L9⟧\n- Voices are worse at night ⟦L8⟧', { ...ctx, lines: l })
    expect(parseDraft(md).find((x) => x.heading === 'History of presenting complaint')!.statements.map((x) => x.text)).toEqual([
      'Patient (via interpreter) reports voices since June', 'Carer reports staying in his room', 'Patient (via interpreter) reports voices are worse at night'])
  })

  it('overlap ignores MSE labels', () => {
    expect(overlap('Affect: flat', 'affect is flat')).toBe(1)
    expect(overlap('Mood: euthymic', 'mood is low')).toBe(0)
  })
})

describe('voice grouping and clinician-only sections (feature 007, SC-003)', () => {
  it('a patient line wrongly placed in the Clinician voice without confidence cannot source MSE, Risk, Impression or Plan', () => {
    const store = openStore(':memory:'); rolesTables(store.db); diarizeTables(store)
    const m = store.createMeeting({ title: 'c', endedAt: 2, eventId: null, app: null, attendees: [], state: 'done', startedAt: 1 })
    store.addSegments([
      { meetingId: m.id, track: 'me', startMs: 0, endMs: 900, text: 'Mood is low, affect is flat, no psychotic features.', speaker: 'me' },
      { meetingId: m.id, track: 'me', startMs: 1000, endMs: 1900, text: 'I have thought about ending it but I have no plan.', speaker: 'me' },
    ])
    const [a, b] = store.segments(m.id)
    applyPlan(store.db, m.id, [{ id: a.id, kind: 'assign', voice: 1, confident: true }, { id: b.id, kind: 'assign', voice: 1, confident: false }], { voices: 1, modelId: 'm' })
    setSpeakerRole(store.db, m.id, speakerKey({ track: 'me', speaker: VOICE_SPEAKER(1) }), { role: 'clinician', status: 'confirmed' })
    const roles = effectiveRoles(store.db, m.id, store.segments(m.id))
    const draftLines = new Map<string, DraftLine>([['L1', { text: a.text, role: roles.get(a.id)! }], ['L2', { text: b.text, role: roles.get(b.id)! }]])
    const { md } = checkDraft(`## Mental state examination
- Affect: flat ⟦L1⟧
- Thoughts of ending it without plan ⟦L2⟧
## Risk assessment
- Thoughts of ending it without plan ⟦L2⟧
## Impression
- Thoughts of ending it without plan ⟦L2⟧
## Plan
- Thoughts of ending it without plan ⟦L2⟧`, { template: DEFAULT_NOTE_TEMPLATE, lines: draftLines, notes: new Map() })
    expect(section(md, 'Mental state examination').map((s) => s.text)).toEqual(['Affect: flat'])
    for (const h of ['Risk assessment', 'Impression', 'Plan']) expect(section(md, h).flatMap((s) => s.sources)).not.toContain('L2')
  })
})
