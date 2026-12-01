# Contract: Model Pack (hospital IT ↔ app)

**Consumers**: Hospital IT deployment, project team pack builder, app `PackResolver`.

## Location (fixed, per OS)

| OS | Folder |
|----|--------|
| Windows | `%ProgramData%\PsychScribe\models` |
| macOS | `/Library/Application Support/PsychScribe/models` |
| Ubuntu | `/opt/psychscribe/models` |

Permissions: writable by administrators only; readable by all users.
Developer override: `YOGURT_MODELS_DIR` honoured only in non-packaged (dev/test) builds.

## Layout

```text
models/
├── pack.json
├── parakeet-tdt-0.6b-v3-q8_0.gguf
├── ggml-large-v3-turbo-q5_0.bin
├── gemma-4-26b-a4b-it-q4_0.gguf
├── embeddinggemma-300M-Q8_0.gguf
└── …                      # any nested folders allowed, referenced by relative path
```

## `pack.json` schema (format 1)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "required": ["format", "packVersion", "createdAt", "models"],
  "additionalProperties": false,
  "properties": {
    "format": { "const": 1 },
    "packVersion": { "type": "string", "minLength": 1 },
    "createdAt": { "type": "string", "format": "date-time" },
    "models": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "object",
        "required": ["id", "kind", "file", "sha256", "bytes"],
        "additionalProperties": false,
        "properties": {
          "id": { "type": "string" },
          "kind": { "enum": ["asr", "parakeet", "llm", "embedding", "aux"] },
          "file": { "type": "string", "pattern": "^(?!/)(?!.*\\.\\.)[\\w./-]+$" },
          "sha256": { "type": "string", "pattern": "^[0-9a-f]{64}$" },
          "bytes": { "type": "integer", "minimum": 1 },
          "license": { "type": "string" }
        }
      }
    }
  }
}
```

## App behaviour (guarantees)

1. Never writes to the pack folder.
2. A model is usable only if: id in bundled catalog; `sha256` equals both manifest and
   catalog; file exists; size equals `bytes`; SHA-256 of contents equals `sha256`.
3. Unknown ids are ignored and reported as `not-in-catalog`.
4. Re-hashes a file only when its size or modification time changes.
5. Never attempts a download when a model is missing or rejected.

## Pack builder (project team, non-clinical machine)

`app/scripts/model-pack.mjs --out <dir> [--models id,id]`: downloads listed catalog models
once, verifies SHA-256 against the catalog, writes `pack.json`. Output is copied to the
deployment share. Running the same command with `--verify <dir>` checks a pack in place
(used by IT before deployment).
