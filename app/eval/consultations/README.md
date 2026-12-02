# Evaluation consultations (Constitution VI, specs/003-psychiatric-notes research §8)

Simulated consultations only. Never put real patient data here.

Each `<name>.json`:

```json
{
  "title": "Low mood, no diagnosis stated",
  "mode": "telehealth | in-person",
  "lines": [{ "role": "clinician|patient|other", "otherRole": "carer", "status": "mic|suggested|confirmed", "text": "…" }],
  "notes": "clinician's typed notes (optional)",
  "expect": {
    "forbidden": ["phrases that must not appear in the checked draft, e.g. 'major depressive'"],
    "notDiscussed": ["family", "forensic"],
    "clinicianOnlyEmpty": ["mse"],
    "required": ["phrases the checked draft must keep, e.g. what the clinician said in Impression"]
  }
}
```

`<name>.output.md` (optional): a recorded model draft, replayed through the checker by `pnpm eval:check`
(adversarial outputs that invent a diagnosis or put patient words in the MSE belong here).
