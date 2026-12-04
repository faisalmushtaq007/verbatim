# Contract: Setup API (renderer ↔ main), clinical edition only

Exposed as `window.verbatim.firstRun` (`setup` already names the model-download API) in the preload script. It does not exist in the upstream edition. All arguments are
validated in the main process.

| Call | Returns | Notes |
|---|---|---|
| `firstRun.state()` | `{ record: SetupRecord; next: SetupStepId \| null; buildKind: BuildKind }` | `next` is null once setup is complete |
| `firstRun.onState(cb)` | unsubscribe fn | pushed after every check and on download progress |
| `firstRun.check(step)` | `StepResult` | runs that step's check now; `models` starts or resumes the download if anything is missing |
| `firstRun.recheckAll()` | `SetupRecord` | Settings "Check setup again": full checks, re-hashes the models, keeps `displayName` |
| `firstRun.setName(name)` | `{ ok: true; name } \| { ok: false; reason: 'NAME_INVALID' }` | cleans the name, then stores it; used as the signer from then on |
| `firstRun.policy()` | `PolicyView` | read-only |
| `firstRun.test.start({ confirmedAlone })` | `{ ok: true } \| { ok: false; reason: 'TEST_UNCONFIRMED' \| 'TEST_BUSY' \| 'MIC_DENIED' }` | refuses unless `confirmedAlone === true`; audits `firstRun.test_confirmed`; microphone only, at most 30 s, then stops by itself |
| `firstRun.test.stop()` | `{ transcript: string; heard: boolean }` | transcript held in memory only; `heard=false` gives `NO_SPEECH` |
| `firstRun.test.skip()` | `StepResult` | marks `test` as `skipped` |
| `firstRun.test.discard()` | `void` | drops the in-memory transcript (also happens on leaving the step) |
| `firstRun.finish()` | `{ ok: boolean; next?: SetupStepId }` | sets `completedAt` and audits `setup.completed` when `canFinish` |
| `firstRun.itSummary(step)` | `string` | contracts/it-summary.md; the renderer copies it to the clipboard |

**Gates**:

- Until `completedAt` is set, the clinical app shows only `ClinicalSetup` (no Home, no recording).
- Afterwards, the launch checks can still block recording, as they do today, and point the clinician to
  "Check setup again".

**IPC channels**: `first-run:state`, `first-run:check`, `first-run:recheck-all`, `first-run:set-name`, `first-run:policy`,
`first-run:test-start`, `first-run:test-stop`, `first-run:test-skip`, `first-run:test-discard`, `first-run:finish`, `first-run:it-summary`, and
the event `first-run:changed`.
