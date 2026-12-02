# Data Model: Psychiatric Consultation Notes

**Feature**: `003-psychiatric-notes` | **Date**: 2026-12-02 (clinical edition; all tables in the encrypted DB)

## NoteTemplate (policy.json `noteTemplate`, contracts/note-template.md)

| Field | Type | Rule |
|-------|------|------|
| `version` | string | shown in the draft footer for audit |
| `sections[]` | `{ id, heading, clinicianOnly, guidance?, subsections? }` | ids unique; `mse`, `risk`, `impression`, `plan` always `clinicianOnly: true` |

## Draft (Markdown in `notes.enhanced`)

- `## <heading>` per section (and `### <subheading>` for Relevant history subsections), in template order.
- One `- ` bullet per statement, ending with source markers `⟦L3,L7⟧` / `⟦N2⟧`; flags `⟦?⟧` (no source) and
  `⟦check⟧` (loose paraphrase, unknown drug-like word).
- Fixed texts: `Not discussed` (FR-005), `To be completed by clinician` (FR-004).
- Footer comment `<!-- template:<version> -->` (not copied).

## DraftSource (table `draft_sources`)

| Field | Type | Notes |
|-------|------|-------|
| `meeting_id` | text FK | cascade delete |
| `marker` | text | `L3`, `N2` |
| `segment_id` | int \| null | for `L` markers: the segment the line was |
| `note_from`, `note_to` | int \| null | for `N` markers: character range in the typed notes |
| `role` | text | role of the line when drafted |

Rebuilt on each draft; lookups by marker for hover/highlight/play.

## SpeakerRole (table `speaker_roles`) and LineRole (table `line_roles`)

| Field | Type | Values |
|-------|------|--------|
| `meeting_id` / `segment_id` | key | per speaker key (track + speaker name) / per line override |
| `role` | text | `clinician` \| `patient` \| `other` \| `unassigned` |
| `other_role` | text \| null | `carer`, `interpreter`, `student`, `family`, `other` |
| `status` | text | `mic` (track-certain) \| `suggested` (model) \| `confirmed` (clinician) |

Effective role of a line = line override, else speaker role, else track default (telehealth) or `unassigned`.
Clinician-only sections may cite only lines with role `clinician` and status `mic` or `confirmed`.

## CheckResult (in memory, logged as counts only)

| Field | Notes |
|-------|-------|
| `removedClinicianOnly` | statements removed from MSE/Risk/Impression/Plan for non-clinician sources |
| `removedInference` | statements removed for judgement terms not in their sources |
| `unsourced`, `check` | flags added |
| `restoredSections` | template sections the model omitted |

## Audit additions (feature 002 audit log)

`note.regenerated` (ref), `speaker.relabelled` (ref, counts).
