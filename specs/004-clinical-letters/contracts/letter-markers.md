# Contract: Letter Text and Markers

A letter body is Markdown:

```markdown
Dear Dr A. Nguyen,

Thank you for referring [Patient name] (DOB [DOB], UR [UR number]), whom I saw on 2 December 2026.

### Reason for referral
- Patient reports feeling low for about two months. ⟦S1⟧

### Impression
- Panic disorder without agoraphobia. ⟦S9⟧

### Plan
- Start sertraline 25 mg daily, increase to 50 mg after a week. ⟦S10⟧
- Refer to a psychologist for CBT. ⟦S11,restored⟧

Yours sincerely,

Dr B. Smith

<!-- letter:gp-1 -->
```

Assembled letters use one bullet per note statement; prose letters use paragraphs whose sentences each end with a
marker (`Sentence one. ⟦S1⟧ Sentence two. ⟦S2,S3⟧`).

| Marker | Meaning | Shown as | In copied text |
|--------|---------|----------|----------------|
| `⟦S4⟧`, `⟦S4,S5⟧` | note statements (letter_sources) | source chip; hover shows note section + statement + transcript lines | removed |
| `⟦?⟧` | no source | amber flag | removed |
| `⟦check⟧` | reworded beyond close paraphrase | amber flag | removed |
| `⟦restored⟧` (with an `S` ref) | Impression/Plan statement the prose left out, put back | amber flag "restored from the note" | removed |
| `<!-- letter:v -->` | layout version | hidden | removed |

Copying an unsigned letter prefixes `UNREVIEWED DRAFT — not checked by the clinician` and a blank line; signed-off
letters copy clean. Editing a statement or paragraph removes its markers (clinician-authored), as for notes.

IPC (clinical only, main process validates every argument):

| Channel | Args | Returns |
|---------|------|---------|
| `letters:list` | meetingId | `LetterView[]` (no body for other meetings) |
| `letters:create` | meetingId, kind, addressee | `LetterView` \| `{ error: 'not-signed-off' }` |
| `letters:set-body` | letterId, md, revision | save result (refused when signed off) |
| `letters:prose` | letterId, confirmOverwrite? | `LetterView` \| `{ error: 'edited' \| 'model' }` |
| `letters:restore-assembled` | letterId | `LetterView` |
| `letters:sources` | letterId | `{ marker, section, text, lines: DraftSourceView[] }[]` |
| `letters:sign-off` | letterId | `LetterView` |
| `letters:dismiss-omitted` | letterId | `LetterView` |
| `letters:delete` | letterId | boolean (unsigned only) |
| `share:copy-letter` | letterId | `'copied' \| 'failed'` |
