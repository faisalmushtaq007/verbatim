// a signed-off note in the 003 format, used by the letter tests
export const NOTE = `## Presenting complaint
- Patient reports feeling low for about two months ⟦L2⟧

## History of presenting complaint
- Patient reports symptoms started after moving house ⟦L4,L5⟧
- Sleeping about four hours a night ⟦N1⟧

## Relevant history

### Past psychiatric
- One previous episode of depression in 2019 ⟦L8⟧

### Medical
- Not discussed

### Medications & allergies
- Not discussed

### Substance use
- Not discussed

### Social
- Patient reports living with partner in Footscray ⟦L10⟧

### Family
- Not discussed

### Forensic
- Not discussed

## Mental state examination
- Affect: flat ⟦L12⟧

## Risk assessment
- Denies thoughts of self-harm ⟦L14⟧

## Impression
- Moderate depressive episode ⟦L16⟧

## Plan
- Start sertraline 25 mg daily, increase to 50 mg after a week ⟦L17⟧
- Refer to a psychologist for CBT ⟦L18⟧
- Review in four weeks

<!-- template:default-1 -->`

export const META = { kind: 'gp' as const, addressee: 'Dr A. Nguyen', date: '2 December 2026', clinician: 'Dr B. Smith' }
