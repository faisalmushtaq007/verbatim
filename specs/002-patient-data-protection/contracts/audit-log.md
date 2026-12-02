# Contract: Audit Log

File: `<userData>/audit/audit.log` (JSON lines, append-only). Export: Settings → Audit log →
choose dates → a `.jsonl` file plus a summary line with the integrity result.

## Actions (closed set; no free text anywhere)

| Action | When | `ref` |
|--------|------|-------|
| `recording.started` / `recording.stopped` | capture starts/stops | yes |
| `consent.recorded` | consent saved (counts only: persons, consented) | yes |
| `consent.withdrawn` | withdrawal; consultation purged | yes |
| `consultation.viewed` | a note/transcript opened | yes |
| `note.signed_off` | sign-off | yes |
| `note.copied` | copy of a summary/transcript | yes |
| `consultation.deleted` | user deletion / Trash empty | yes |
| `retention.audio_deleted` / `retention.consultation_deleted` | retention job | yes |
| `model.changed` | notes/speech model switched | no |
| `policy.loaded` / `policy.invalid` | start | no |
| `protection.migrated` | first-start conversion done | no |
| `audit.exported` | export | no |
| `audit.integrity_failed` / `audit.trimmed` | verify / retention | no |

## Guarantees

- Entries contain only: `seq`, `at`, `user`, `action`, `ref`, `mac` (+ small integer counts for
  `consent.recorded`). No titles, names, transcript or note text.
- Any edited, removed, reordered or truncated entry fails verification; the app shows a warning in
  Settings and appends `audit.integrity_failed`.
