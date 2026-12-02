# Contract: Department Policy File (hospital IT ↔ app)

Location (admin-writable, user-readable):

| OS | Path |
|----|------|
| Windows | `%ProgramData%\PsychScribe\policy.json` |
| macOS | `/Library/Application Support/PsychScribe/policy.json` |
| Linux | `/etc/psychscribe/policy.json` |

```json
{
  "format": 1,
  "audioDays": 30,
  "transcriptDays": 365,
  "auditYears": 7,
  "consentWording": "I've explained that a scribe will record and transcribe this consultation on this computer only, to help write the notes. Everyone present has agreed.",
  "consentWordingVersion": "2026-12-01"
}
```

Rules:
1. Missing file or field → default. Invalid JSON → defaults and an audit entry `policy.invalid`.
2. `audioDays` ≤ 30 and `transcriptDays` ≤ 365: longer values are clamped to the default; the
   clinician has no way to change them.
3. Read at start; changes apply at next start (audit `policy.loaded` with the version only).
