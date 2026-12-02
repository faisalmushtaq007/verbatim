# Contract: Note Template (department ↔ app)

Part of the machine-wide `policy.json` (feature 002 contracts/policy-file.md):

```json
{
  "noteTemplate": {
    "version": "2026-12-02",
    "sections": [
      { "id": "pc", "heading": "Presenting complaint" },
      { "id": "hpc", "heading": "History of presenting complaint" },
      { "id": "history", "heading": "Relevant history", "subsections": [
        { "id": "psych", "heading": "Past psychiatric" }, { "id": "medical", "heading": "Medical" },
        { "id": "meds", "heading": "Medications & allergies" }, { "id": "substance", "heading": "Substance use" },
        { "id": "social", "heading": "Social" }, { "id": "family", "heading": "Family" }, { "id": "forensic", "heading": "Forensic" } ] },
      { "id": "mse", "heading": "Mental state examination", "clinicianOnly": true },
      { "id": "risk", "heading": "Risk assessment", "clinicianOnly": true },
      { "id": "impression", "heading": "Impression", "clinicianOnly": true },
      { "id": "plan", "heading": "Plan", "clinicianOnly": true }
    ]
  }
}
```

Rules: missing or invalid → the default above. `mse`, `risk`, `impression`, `plan` are clinician-only whatever the
file says. Headings are shown as written (Australian English expected). `guidance` (optional, ≤ 300 chars) is passed
to the prompt for that section.
