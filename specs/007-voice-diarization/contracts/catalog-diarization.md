# Contract: catalog `diarization` key

`catalog/catalog.json` gains a top-level key. `CatalogSchema` in `packages/picker/src/catalog-schema.ts` is a closed
object, so the key and its zod schema are added there and the type in `types.ts`.

```json
"diarization": {
  "segmentation": {
    "id": "pyannote-segmentation-3.0",
    "name": "pyannote segmentation 3.0",
    "license": "MIT",
    "attribution": "pyannote segmentation 3.0 by CNRS / pyannote (MIT)",
    "url": "https://huggingface.co/<repo>/resolve/<commit>/model.onnx",
    "sha256": "<64 hex>",
    "bytes": 0
  },
  "embedding": {
    "id": "nemo-titanet-small",
    "name": "NeMo TitaNet small",
    "license": "CC-BY-4.0",
    "attribution": "TitaNet by NVIDIA (CC BY 4.0)",
    "url": "https://huggingface.co/<repo>/resolve/<commit>/nemo_en_titanet_small.onnx",
    "sha256": "<64 hex>",
    "bytes": 0,
    "dims": 192
  },
  "thresholds": {
    "cluster": 0.9,
    "minRegionMs": 300,
    "confident": 0.2,
    "enrolMatch": 0.6,
    "enrolMargin": 0.1,
    "merge": 0.6,
    "fold": 0.5,
    "minVoiceMs": 15000,
    "edgeMs": 300,
    "edgeLineMs": 1500
  }
}
```

Placeholders (`<repo>`, `<commit>`, `sha256`, `bytes`, threshold values) are filled from the R2/R6 work; the schema
requires them to be concrete before merge.

`merge`, `fold` and `minVoiceMs` are optional (absent: clusters are not merged). After threshold clustering the helper
joins clusters whose centroids are at least `merge` alike, then folds a cluster that spoke less than `minVoiceMs` into
the most alike longer voice when they are at least `fold` alike (`native/verbatim-diarize/merge.h`). Values tuned on
PriMock57 (57 two-person consultations) and 3-person cases built from it (`scripts/primock57.mjs`), 2026-12-03:
DER 14.7 % (was ~64 % at cluster 0.5), right voice count in 91 % of consultations, a third person kept apart in 10/10.

`edgeMs` and `edgeLineMs` are optional and act in placement only (`src/main/diarize/place.ts`): a line shorter than
`edgeLineMs` within `edgeMs` of a region's start or end is placed but never confident, because the segmentation often
runs one voice's region on over the other person's quick reply. On PriMock57 (2026-12-04) this cut patient turns
confidently under the clinician's voice from 379 to 103 of 4967; the speech left as a suggestion to check went from
9.1 % to 14.7 %. DER is unchanged.

Embedding models compared on 10 PriMock57 cases (2026-12-04, sherpa-onnx v2.0.3): TitaNet-small stays. TitaNet-large
matched it (DER 12.5 % vs 12.6 %) at about 2.5× the time and 101 MB; WeSpeaker ResNet34-LM and CAM++-LM grouped
nearly everyone as one voice at every threshold (DER 39–44 %), which points to their embeddings in this sherpa-onnx
build rather than to the models. Speed: a 46-minute recording grouped in 402 s on 4 efficiency cores of an i7-1355U
with 4 threads (263 s per 30 minutes; SC-004 target 300 s), peak 572 MB.

## Rules

- `license` must be in `catalog/licenses.json` (MIT and CC-BY-4.0 already are).
- Every `url` host must be a catalog host (`huggingface.co`); `check-download-hosts` and the egress test cover it.
- URLs pin a commit (no `main`), as for Parakeet.
- Thresholds belong to the embedding model: changing the model or a threshold is a catalog change and must be
  re-scored with `pnpm eval:diar` (Principle VI).

## App side

- Files go to `<models>/diar/` with the downloader's `.ok` sha marker.
- `Installed.diar = { segmentation, embedding }`; `ModelPaths.diar`; Settings lists both under role **Voices**.
- First-run `modelsResult` requires `diar` verified as well as `asr` and `llm` (FR-012). An existing install that
  lacks them downloads them in the background like the embedding model; until then grouping is `unavailable`
  (`no-model`).
