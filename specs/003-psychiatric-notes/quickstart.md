# Quickstart: Verify Psychiatric Notes

```sh
cd app
pnpm typecheck
pnpm test:clinical                 # checker, template, roles, sources, copy warning, suggestion pass
pnpm eval:check                    # replays recorded model outputs (incl. adversarial) through the checker (CI)
pnpm eval:notes                    # local: drafts every evaluation consultation with the downloaded notes model
                                   #   (~3–4 min each on CPU); report in eval/results/<date>/README.md
pnpm eval:notes -- --rescore eval/results/<date>   # after a checker change: re-check saved drafts, no model
pnpm e2e:clinical                  # draft, sources/flags, speaker roles + regenerate, unreviewed banner + copy warning
```

Results recorded in `research.md` §10 (2026-12-02: 16/16 on SC-001 and SC-003, 100% sourced).

## Manual checks

1. Record a test consultation in person; suggested speaker labels appear muted, "Confirm all" confirms them; the
   draft has the department's sections; untouched sections say "Not discussed"; MSE says "To be completed by
   clinician" unless dictated.
2. Hover a source chip: the cited lines show; click it: the transcript opens at that line (click the line to play).
3. Describe symptoms without stating a diagnosis: no diagnosis or risk grade anywhere in the draft.
4. Copy before sign-off: the first line is `UNREVIEWED DRAFT — not checked by the clinician`; after sign-off: none.
5. Relabel a speaker and regenerate: "Patient reports…" becomes "Carer reports…"; your edits stay.
