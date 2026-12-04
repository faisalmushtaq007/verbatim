# Quickstart: Installer and First-Run Setup

## Develop and test locally

```sh
cd app
pnpm typecheck && pnpm lint
pnpm test:clinical                          # setup state, checks, IT summary, builder config
VERBATIM_EDITION=clinical pnpm -s exec electron-vite build
node scripts/check-clinical-bundle.mjs
pnpm exec playwright test -c playwright.clinical.config.ts e2e/clinical/setup
```

## Scenarios to see working (fake mode, `VERBATIM_FAKE=1`)

1. **Happy path** (US2/US3): new profile → setup shows keystore ✓, permissions ✓, models ✓ (the fake download shows
   progress), name "Dr Jane Citizen", policy (all defaults), test recording → transcript → Finish → Home. Sign a note
   off: the signer is "Dr Jane Citizen".
2. **Resume** (US2-8): quit at the name step; relaunch → setup reopens at the name step, with the earlier steps still
   ticked.
3. **No keystore** (US2-2): `VERBATIM_FAKE_KEYSTORE=none` → stops at the keystore step showing `KEYSTORE_UNAVAILABLE`;
   Finish is disabled; "Copy for IT" gives the summary with no name.
4. **Mic denied** (US2-6): the fake permissions deny the microphone → the permissions step fails with a fix and a
   "Check again" button.
5. **Models offline** (edge): a fake download fails with `HOSTS_BLOCKED` → the fix names the two hosts.
6. **Bad checksum** (US2-5, SC-005): the fake download serves one changed byte → `CHECKSUM`, the file is discarded.
7. **Invalid policy** (US3-2): an invalid policy file → the policy step lists the problems; values show "Default".
8. **Test leaves nothing** (SC-007): after the test, the profile holds no new audio file, meeting or transcript; the
   egress log shows no connection.
9. **Re-check** (US4): Settings → "Check setup again" → every step is re-run; the name is kept.

## Installers (CI or by hand)

```sh
cd app
VERBATIM_BUILD=pilot node scripts/clinical-dist.mjs --linux     # unsigned pilot .deb + AppImage
node scripts/installer-smoke.mjs --artefact dist-clinical/verbatim_*_amd64.deb
VERBATIM_BUILD=release node scripts/clinical-dist.mjs --win     # fails without signing variables
```

The workflow `.github/workflows/clinical-installers.yml` builds all six artefacts, smoke-tests a silent install and
uninstall on each OS, and publishes `SHA256SUMS`.
