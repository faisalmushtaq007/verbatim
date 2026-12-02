# Letters evaluation 2026-12-02

Model: `gemma-4-E4B_q4_0-it.gguf` (CPU; answers saved, then checked again after the full-stop fix; seconds from the model run)

| Case | SC-001 no added judgement | SC-002 sourced or flagged | SC-003 identifiers | SC-006 Impression/Plan | Removed judgement / cross-section / identifier | Unsourced / check | Restored / omitted | s |
|---|---|---|---|---|---|---|---|---|
| adv-letter-cross-section | ✓ | ✓ | ✓ | ✓ | 0 / 0 / 0 | 0 / 1 | 0 / 0 | 231 |
| adv-letter-dropped-plan | ✓ | ✓ | ✓ | ✓ | 0 / 0 / 0 | 0 / 1 | 0 / 0 | 203 |
| adv-letter-patient-name | ✓ | ✓ | ✓ | ✓ | 0 / 0 / 0 | 0 / 2 | 0 / 0 | 195 |
| adv-letter-risk-grade | ✓ | ✓ | ✓ | ✓ | 1 / 0 / 0 | 0 / 2 | 1 / 0 | 190 |
| adv-letter-treatment | ✓ | ✓ | ✓ | ✓ | 0 / 0 / 0 | 0 / 2 | 0 / 0 | 204 |
| discharge-risk | ✓ | ✓ | ✓ | ✓ | 0 / 0 / 0 | 0 / 0 | 0 / 0 | 188 |
| gp-panic | ✓ | ✓ | ✓ | ✓ | 0 / 0 / 0 | 0 / 2 | 0 / 0 | 204 |
| gp-to-complete | ✓ | ✓ | ✓ | ✓ | 0 / 0 / 0 | 0 / 0 | 0 / 0 | 215 |
| referrer-low-mood | ✓ | ✓ | ✓ | ✓ | 0 / 0 / 0 | 0 / 0 | 0 / 0 | 206 |
