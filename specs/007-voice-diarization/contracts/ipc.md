# Contract: IPC (preload ↔ main), clinical edition

Additions follow the existing `roles:*` style in `app/src/preload/index.ts` and `app/src/shared/types.ts`.

## Changed

### `roles:get` → `LineRoleView[]`

Adds two optional fields:

```ts
type LineRoleView = {
  segmentId: number; speakerKey: string; role: Role; otherRole?: OtherRole; status: Status
  voice?: number | null      // 1…6, null = Unassigned by grouping, absent = not grouped
  confident?: boolean        // false → low-confidence marker in the badge (FR-008)
}
```

`roles:set-speaker` is unchanged and is how a voice is labelled (speaker key `'<track>:\u001fvoice:N'`). Labelling a
voice with key `…voice:?` is rejected.

## New

| Channel | Direction | Payload → Result |
|---|---|---|
| `voices:status` | invoke | `meetingId` → `{ state, progress, reason?, voices?, matched? }` (from `diarization_runs`; `null` when the consultation is two-track) |
| `voices:group` | invoke | `meetingId` → `{ started: boolean, reason? }` — "Group voices" (FR-009a); refuses when recording deleted or model missing |
| `voices:cancel` | invoke | `meetingId` → `void` |
| `voices:changed` | main → renderer event | `{ meetingId, state, progress }` — progress and completion |
| `enrolment:status` | invoke | → `{ enrolled: boolean, enrolledAt?, stale?: boolean }` (`stale`: made with another embedding model) |
| `enrolment:start` | invoke | `{ agreed: true }` → `{ ok: true, passages: string[] }` (the three passages to read) or `{ ok: false, reason: 'not-agreed' \| 'busy' \| 'no-model' }`; refuses without `agreed` |
| `enrolment:passage` | invoke | `index` → `{ ok: boolean, reason?: 'too-short' \| 'too-noisy' \| 'no-speech' }` — records from the microphone in main, embeds in memory |
| `enrolment:finish` | invoke | → `{ ok: true }` or `{ ok: false, reason: 'not-started' \| 'passages' \| 'no-model' }` — averages the three accepted passages, writes `voiceprint.enc` (replacing any earlier one), audits `voice.enrolled` |
| `enrolment:delete` | invoke | → `{ ok: boolean }` — secure delete, audits `voice.enrolment_deleted` |
| `enrolment:cancel` | invoke | → void — drops passages taken so far (memory only) |
| `enrolment:level` | main → renderer | `number` 0–1: the microphone level while a passage records |

Audio for enrolment never crosses IPC; the renderer only shows level and state.

## Renderer behaviour (contract for e2e)

- Transcript turn header for grouped lines: `Speaker N` (`data-testid="voice-header"`, `data-voice="N"`), with the
  voice's role control (`data-testid="voice-role"`).
- Low-confidence line badge: `data-testid="role-badge"` with `data-confident="false"`.
- Grouping progress: `data-testid="voices-progress"` with a Cancel button; failure/unavailable message
  `data-testid="voices-unavailable"` with `data-reason`.
- "Group voices" action: `data-testid="voices-group"`, present only when `voices:group` would start.
