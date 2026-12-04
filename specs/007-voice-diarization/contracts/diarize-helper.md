# Contract: `verbatim-diarize` helper

A one-shot native child process. No network, no files written, no listening sockets. Shipped in `resources/bin`
with the sherpa-onnx C API and ONNX Runtime shared libraries beside it (pinned prebuilt sherpa-onnx v2.0.3 release,
see `app/scripts/diarize-build.mjs`).

## Invocation

```text
verbatim-diarize diarize --segmentation <seg.onnx> --embedding <emb.onnx> --threads <n>
                       --cluster-threshold <f> --min-region-ms <n> [--max-voices 6] [--centroids]
verbatim-diarize embed   --embedding <emb.onnx> --threads <n>
verbatim-diarize --version
```

## Input (both modes)

stdin: raw little-endian float32 mono samples at 16,000 Hz (the format `verbatim-audio decode` writes), until EOF.
The app pipes the decode helper's stdout straight in; no plaintext file is created.

## Output: JSON lines on stdout, one object per line

`diarize` mode:

```json
{"type":"progress","stage":"grouping","percent":42}
{"type":"region","startMs":12340,"endMs":15870,"voice":1,"overlap":false,"confidence":0.87}
{"type":"centroid","voice":1,"vector":[0.012,-0.044, ...]}
{"type":"done","voices":2,"audioMs":1800000,"elapsedMs":201000}
```

- `region`: ordered by `startMs`; regions may overlap in time. A voice's region is split where another voice speaks at the same time: only the
  overlapped part has `overlap: true`, the parts before and after are clean (`overlap: false`) and keep the same `voice`
  and `confidence`. `voice` is 1-based, in
  order of first speech. `confidence` is the grouping's own per-region certainty in [-1, 1] (larger = more certain),
  or `-2` when it could not be computed (treated as not confident). Regions shorter than `--min-region-ms` are dropped.
- When more than `--max-voices` voices are found, the regions of the voices that spoke least are emitted with
  `voice: 0` (unplaced); the app treats its words as unplaced (spec edge case "More people than the app
  can separate").
- `centroid`: only with `--centroids`; one per voice, emitted after all regions: the L2-normalised mean embedding of
  up to five of the voice's longest non-overlapped regions of at least 1.5 s. Used only in memory for enrolment
  matching, never stored.
- `done` is always last on success.

`embed` mode:

```json
{"type":"embedding","dims":192,"vector":[...],"speechMs":9800,"snr":21.5}
```

`speechMs` and `snr` let the app reject short or noisy enrolment passages (FR-011d).

## Errors

stderr: one-line diagnostics without audio or text content. Exit codes: `0` ok, `2` bad arguments, `3` model failed
to load, `4` input too short (< 1 s speech), `5` internal error. The app (`app/src/main/diarize/helper.ts`) maps a
missing `done` and exit codes 2 and 5 to `reason = helper-failed`, `3` to `model-unverified`, `4` to `no-recording`,
and a cancel to `cancelled`; `diarization_runs.state` is then `failed`.

## Cancellation and priority

The app sends SIGTERM (Windows: `TerminateProcess`) to cancel; the helper holds no state, so no cleanup is needed.
The app starts it with below-normal priority.

## Tests

- Unit: parser for every line type, unknown `type` ignored, partial last line, non-zero exit mapping.
- Native smoke (each OS, in the native build): `--version`, `diarize` on a 20 s two-voice fixture → 2 voices,
  `embed` on a 10 s fixture → vector of the model's dims.
