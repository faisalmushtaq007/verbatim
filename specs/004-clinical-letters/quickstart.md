# Quickstart: Verify Clinical Letters

```sh
cd app
pnpm typecheck
pnpm test:clinical      # assembleLetter, checkLetter, layout validation, letter storage/cascade, copy warning
pnpm eval:check         # replays recorded prose letters (incl. adversarial) through checkLetter
pnpm eval:notes         # local: also writes prose letters with the real notes model and scores them
pnpm e2e:clinical       # letter from a signed-off note, chips, prose, sign-off, copy warning
```

Locally the cargo step of `pnpm e2e:clinical` may fail; build with `VERBATIM_EDITION=clinical pnpm exec electron-vite build`,
then `node scripts/check-clinical-bundle.mjs` and `pnpm exec playwright test -c playwright.clinical.config.ts`.
Letters only: `pnpm exec playwright test -c playwright.clinical.config.ts e2e/clinical/letters`.

Results (2026-12-02, this laptop): typecheck clean; `pnpm test` 3913 passed; `pnpm test:clinical` 305 passed;
`pnpm eval:check` 20 passed (notes and 9 letter cases, 5 adversarial, each also shown to fail the scorer unchecked);
clinical bundle check ok; clinical e2e 18 passed (letters 3/3). `offlineFlow` and `telehealth` fail only locally
(hidden-window click on the stop button), as in 003.

## Manual checks

1. Open an unsigned consultation: "Write letter" is unavailable and says the note must be signed off.
2. Sign off the note, open **Letters**, write a GP letter: sections Reason for referral, Assessment, Risk, Impression,
   Plan; patient shown only as `[Patient name]`, `[DOB]`, `[UR number]`; appears instantly. The closing carries the
   sign-off identity when it is a name ("Dr B. Smith"); an OS login leaves `[Clinician name]`.
3. Hover a chip: the note section and statement show, with its transcript lines.
4. "Write as prose": a flowing version appears after the model runs; nothing new is added; any plan item it left out
   is back at the end of Plan, flagged "restored from the note"; "Restore assembled" brings back the first version.
5. Copy before letter sign-off: first line is the warning; after sign-off: clean. The audit export shows
   `letter.drafted`, `letter.copied`, `letter.signed_off` with no letter text.
6. Delete the consultation: its letters are gone.
