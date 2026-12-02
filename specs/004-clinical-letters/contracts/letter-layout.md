# Contract: Letter Layout (department policy file)

`policy.json` (feature 002) gains `letterLayouts`; any kind left out uses its default.

```json
{
  "letterLayouts": {
    "gp": {
      "version": "gp-1",
      "salutation": "Dear {addressee},",
      "opening": "Thank you for referring [Patient name] (DOB [DOB], UR [UR number]), whom I saw on {date}.",
      "sections": [
        { "id": "reason", "heading": "Reason for referral", "from": ["pc"] },
        { "id": "assessment", "heading": "Assessment", "from": ["hpc"] },
        { "id": "risk", "heading": "Risk", "from": ["risk"] },
        { "id": "impression", "heading": "Impression", "from": ["impression"] },
        { "id": "plan", "heading": "Plan", "from": ["plan"] }
      ],
      "closing": "Yours sincerely,\n\n{clinician}"
    }
  }
}
```

Rules (validated on load; a failing layout falls back to the default and `policy.invalid` is audited):

- `from` lists note template section ids (feature 003 template); unknown ids are an error.
- A layout section whose `from` includes a clinician-only note section (`mse`, `risk`, `impression`, `plan`) may not
  include any other id: those sections stay the clinician's own words (FR-004, Constitution II).
- A parent note section id (e.g. `history`) includes all its subsections.
- Linking text (`salutation`, `opening`, `closing`, `heading`) may use only `{addressee}`, `{date}` (consultation
  date), `{clinician}` (signing clinician's name) and the placeholders `[Patient name]`, `[DOB]`, `[UR number]`;
  at most 300 characters each. No other free text reaches a letter from the policy.
- Defaults: `gp` and `referrer` as above (referrer: "Thank you for your referral of …"); `discharge`: Reason for
  referral (pc), Summary of care (hpc, history), Risk (risk), Impression at discharge (impression), Plan and
  follow-up (plan).
