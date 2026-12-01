# Quickstart: Verify the Offline Clinical Build

**Feature**: `001-offline-lockdown`

## Developers

```sh
cd app
pnpm install
YOGURT_EDITION=clinical pnpm build
pnpm check:clinical-bundle                 # no forbidden markers
pnpm test                                  # unit tests, both editions
YOGURT_EDITION=clinical pnpm e2e --project clinical   # flow + egress.blocked() === 0
```

Dev model folder: `YOGURT_MODELS_DIR=/path/to/pack` (ignored in packaged builds).

## Build a model pack (project team, non-clinical machine with internet)

```sh
node app/scripts/model-pack.mjs --out ./pack --models parakeet-tdt-0.6b-v3-q8_0,whisper-large-v3-turbo-q5_0,gemma-4-26b-a4b,embeddinggemma-300m-q8_0
node app/scripts/model-pack.mjs --verify ./pack
```

## Hospital IT: deploy

1. Copy the pack to the OS folder (`%ProgramData%\PsychScribe\models`,
   `/Library/Application Support/PsychScribe/models`, `/opt/psychscribe/models`); make it
   admin-writable, user-readable.
2. Install the clinical installer.
3. Launch: Settings → About shows app version, build id and pack version.

## Release check (manual, each OS, each release)

1. Start a network capture: Windows `pktmon start --capture`, macOS `sudo nettop -m tcp`
   or Little Snitch, Ubuntu `sudo tcpdump -i any not host 127.0.0.1`.
2. Run one simulated consultation: record 2 min (in-person) → transcribe → draft →
   copy; then a telehealth test call.
3. Confirm zero packets from the app or its helpers to non-loopback addresses.
4. Confirm listeners are loopback-only: `netstat -ano` / `lsof -iTCP -sTCP:LISTEN` /
   `ss -ltnp`.
5. Turn off networking, repeat step 2; no errors or offline warnings.
6. Corrupt one byte of a model file (copy of the pack): app names it as rejected.
