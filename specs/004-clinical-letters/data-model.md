# Data Model: Referral and Discharge Letters

All tables live in the encrypted consultation database (feature 002). No patient identifiers are stored by the app.

## Letter (table `letters`)

| Field | Type | Notes |
|-------|------|-------|
| `id` | text PK | random |
| `meeting_id` | text FK | → `meetings(id)` ON DELETE CASCADE (retention and deletion remove letters) |
| `kind` | text | `gp` \| `referrer` \| `discharge` |
| `addressee` | text | as typed (≤ 300 chars); empty → `[GP name]` / `[Referrer name]` placeholder in the text |
| `layout_version` | text | layout the letter was drafted with |
| `form` | text | `assembled` \| `prose` |
| `body` | text | current letter Markdown with `⟦S…⟧` markers |
| `assembled` | text | the assembled version, kept for "Restore assembled" |
| `edited` | int | 1 once the clinician edited it (write again / prose ask before overwriting) |
| `omitted` | int | statements of non-Impression/Plan sections left out by prose (notice), 0 when dismissed |
| `created_at` | int | ms |
| `signed_at`, `signed_by` | int, text \| null | letter sign-off; set once; locks editing |

Rules: a letter can be created only when the consultation's note is signed off (FR-014). Several letters per
consultation allowed. Signed-off letters refuse edits in the main process.

## LetterSource (table `letter_sources`)

| Field | Type | Notes |
|-------|------|-------|
| `letter_id` | text FK | → `letters(id)` ON DELETE CASCADE |
| `marker` | text | `S1`, `S2`, … (note statement order) |
| `section_id` | text | note template section id (`pc`, `impression`, …) |
| `text` | text | the note statement, markers stripped |
| `note_markers` | text | the note statement's own markers (`L3,N1`) for transcript lookup |

Primary key (`letter_id`, `marker`). Written once when the letter is created (the note is locked).

## LetterLayout (policy, not stored per letter)

`{ version, salutation, opening, closing, sections: [{ id, heading, from: NoteSectionId[] }] }` per kind; see
contracts/letter-layout.md.

## State

```text
(note signed off) → draft(assembled) ⇄ draft(prose) → [edited] → signed off (locked)
                                  ↘ restore assembled ↗
```

## Audit actions (feature 002 log, counts only)

`letter.drafted` (counts: `{ prose: 0|1 }`), `letter.signed_off`, `letter.copied`.
