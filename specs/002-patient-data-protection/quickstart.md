# Quickstart: Verify Patient Data Protection

**Feature**: `002-patient-data-protection` (clinical edition)

## Developers

```sh
cd app
pnpm test:clinical                       # protection unit tests included
pnpm test:encrypted-store                # the whole unit suite on the encrypted database driver
pnpm e2e:clinical                        # consent, withdrawal, sign-off, retention, audit, disk scan
node scripts/scan-profile.mjs <userData> "<a spoken word>" …   # release check: nothing readable on disk
```

Test-mode switches (fake mode only, never in a real install): `VERBATIM_FAKE_KEYSTORE=none` (a computer
without a keystore), `VERBATIM_FAKE_DAYS_AHEAD=<n>` (retention clock), `VERBATIM_POLICY_FILE=<path>` (a test policy).

```sh
```

## Manual checks (each OS, each release)

1. **Lost laptop**: record 3 test consultations, quit, then
   `node app/scripts/scan-profile.mjs <userData> "<spoken word>" "<patient name>"`: nothing readable.
2. **No keystore** (Linux without Secret Service): the app shows "not set up to protect patient
   data — contact IT" and records nothing.
3. **Consent**: every way of starting (button, shortcut, tray, call detection, prompt card) opens
   the consent step; nothing records until consent is saved. Withdraw mid-recording: stops within
   2 s; the consultation is gone from lists, search and disk.
4. **Sign-off**: sign off a note → its audio is deleted; the note can no longer be edited.
5. **Retention**: with a test `policy.json` (`audioDays: 1`, `transcriptDays: 2`) and the clock
   advanced, the right items disappear at next start, each with an audit entry.
6. **Audit**: export from Settings; no consultation words or names inside; edit one line in the
   file → Settings shows the log was altered.
7. **Upgrade**: install over a feature-001 build with existing consultations: they open, and no
   plaintext copy remains in `<userData>`.

## IT notes

- Keep OS full-disk encryption on (BitLocker/FileVault/LUKS): it also covers the audio of a
  recording in progress and blocks left by deleted files on SSDs.
- Deploy `policy.json` to set retention and consent wording (contracts/policy-file.md).

## Results

| Date | OS | Steps | Result |
|------|----|-------|--------|
| 2026-12-02 | Ubuntu 24.04 (dev laptop) | 1–7 as automated tests: `atRest`, `noKeystore`, `consent`, `signOff`, `retention`, `audit` e2e specs and `migrate.test.ts` | all pass (fake-mode keystore) |
| — | Windows, macOS, Ubuntu with the real OS keystore | 1–7 by hand | to do before release |
