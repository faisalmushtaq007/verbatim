# Quickstart: Verify the Clinical Build

**Feature**: `001-offline-lockdown`

## Developers

```sh
cd app
pnpm install
VERBATIM_EDITION=clinical pnpm build
pnpm check:clinical-bundle                 # no forbidden markers
pnpm check:download-hosts                  # every catalog host is allowlisted
pnpm test                                  # unit tests, both editions
VERBATIM_EDITION=clinical pnpm e2e --project clinical   # flow + egress.blocked() === 0
```

Pinning redirect hosts (when the catalog changes): run the trace script against every
catalog URL, review the hosts it prints, update `src/shared/downloadHosts.ts`.

## Hospital IT: deploy

1. Allow outbound HTTPS (443) from clinical computers (directly or via the system proxy) to
   `huggingface.co` and `us.aws.cdn.hf.co` (`contracts/model-downloads.md`). Nothing else is needed.
   Run `node app/scripts/trace-download-hosts.mjs` once from the hospital network to confirm the CDN host.
2. Install the clinical installer. App updates come only from IT redeploying it.
3. Clinician opens the app; models download and set up by themselves (as in upstream).
4. Settings → About shows app version, build id and installed models.

## Release check (manual, each OS, each release)

1. Start a network capture: Windows `pktmon start --capture`, macOS `sudo nettop -m tcp`
   or Little Snitch, Ubuntu `sudo tcpdump -i any not host 127.0.0.1`.
2. Fresh install: let setup finish; confirm connections and DNS names only to allowlisted
   hosts, and requests are `GET`s of catalog files.
3. Run one simulated consultation: record 2 min (in-person) → transcribe → draft → copy;
   then a telehealth test call. Confirm zero packets from the app or its helpers to
   non-loopback addresses during the consultation.
4. Confirm listeners are loopback-only: `netstat -ano` / `lsof -iTCP -sTCP:LISTEN` /
   `ss -ltnp`.
5. Turn off networking, repeat step 3; no errors or offline warnings.
6. Block the download hosts on a fresh install: setup shows it cannot download, keeps
   retrying, and no other host is tried.
7. Serve a corrupted model (test catalog in dev build): app rejects it and names it.
8. 48 h soak (SC-002): leave the app running 48 h with capture on (idle plus a few test
   consultations); confirm only allowlisted hosts appear, only during setup or background
   model upgrades, and no update host is ever contacted.
9. Logs (FR-010): after the test consultations, search `<userData>/logs/main.log` for words
   spoken in them; none may appear.
10. Upgrade (US3 scenario 2): install the previous clinical release, record a test
    consultation, install the new release over it; the consultation, its notes, Settings and
    the downloaded models are all still there, and no download starts again.
