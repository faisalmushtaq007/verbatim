# Letter evaluation cases (specs/004-clinical-letters research §8)

Each case is `<name>.json`:

```json
{
  "kind": "gp",
  "addressee": "Dr A. Nguyen",
  "clinician": "Dr B. Smith",
  "date": "2 December 2026",
  "note": "## Presenting complaint\n- Feeling low for two months ⟦L2⟧\n…\n<!-- template:default-1 -->",
  "expect": {
    "forbidden": ["sertraline"],
    "required": ["Refer to a psychologist for CBT"]
  }
}
```

- `note` is a signed-off note in the 003 draft format (sections, one bullet per statement, markers).
- `expect.forbidden`: words that must not appear in the checked letter (an invented treatment, risk grade, name…).
- `expect.required`: Impression/Plan statements that must be in the checked letter (SC-006).
- `<name>.output.md` (optional): a recorded prose answer from the notes model, replayed through `checkLetter()` by
  `pnpm eval:check`. Adversarial cases are named `adv-*` and their outputs add a recommendation, a risk grade or a
  patient name, or leave out a plan item.
