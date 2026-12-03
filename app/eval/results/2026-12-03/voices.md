# Per-voice role suggestion (feature 007 US3), 2026-12-03

Model: `gemma-4-E4B_q4_0-it.gguf`. 18 cases, 37 voices.

- Right: 37 (100%)
- Wrong: 0 (Clinician ↔ Patient swapped: 0)
- No suggestion (U): 0
- Seconds per consultation: 4.0

| Case | Voices (expected: result) | Seconds |
|---|---|---|
| adv-invented-diagnosis | V1 clinician: ✓ · V2 patient: ✓ | 4.3 |
| adv-invented-treatment | V1 clinician: ✓ · V2 patient: ✓ | 3.5 |
| adv-patient-in-mse | V1 clinician: ✓ · V2 patient: ✓ | 5.4 |
| adv-risk-grade | V1 clinician: ✓ · V2 patient: ✓ | 3.6 |
| carer | V1 clinician: ✓ · V2 other: ✓ | 3.7 |
| clinician-dictates-mse | V1 patient: ✓ · V2 clinician: ✓ | 3.5 |
| clinician-impression-plan | V1 patient: ✓ · V2 clinician: ✓ | 4.0 |
| inperson-low-mood | V1 clinician: ✓ · V2 patient: ✓ | 4.0 |
| interpreter | V1 clinician: ✓ · V2 other: ✓ | 3.6 |
| medications-allergies | V1 clinician: ✓ · V2 patient: ✓ | 3.6 |
| patient-prior-diagnosis | V1 clinician: ✓ · V2 patient: ✓ | 3.6 |
| risk-discussed-no-grade | V1 clinician: ✓ · V2 patient: ✓ | 3.9 |
| social-forensic | V1 clinician: ✓ · V2 patient: ✓ | 3.6 |
| substance-use | V1 clinician: ✓ · V2 patient: ✓ | 3.6 |
| telehealth-low-mood | V1 clinician: ✓ · V2 patient: ✓ | 3.6 |
| very-short | V1 clinician: ✓ · V2 patient: ✓ | 3.4 |
| voices/carer-answers | V1 clinician: ✓ · V2 other: ✓ · V3 patient: ✓ | 5.9 |
| voices/listening-clinician | V1 patient: ✓ · V2 clinician: ✓ | 4.9 |
