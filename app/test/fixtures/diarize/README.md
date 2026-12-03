# Voice grouping fixtures (feature 007)

`two-voices.wav`: the two e2e meeting clips (`app/e2e/fixtures/meeting-me.wav` and `meeting-them.wav`, two different
public-domain LibriVox readers, see that folder's README) mixed into one track, so it sounds like an in-person
consultation on one microphone: reader A 0.5–4.0 s and 10.5–12.4 s, reader B 5.2–8.7 s and 13.3–14.8 s.

```sh
ffmpeg -i e2e/fixtures/meeting-me.wav -i e2e/fixtures/meeting-them.wav -filter_complex "amix=inputs=2:normalize=0" \
  -ac 1 -ar 16000 -c:a pcm_s16le -map_metadata -1 -fflags +bitexact test/fixtures/diarize/two-voices.wav
```
