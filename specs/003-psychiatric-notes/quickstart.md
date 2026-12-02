# Quickstart: Verify Psychiatric Notes

```sh
cd app
pnpm test:clinical                 # checker, template, roles, copy warning unit tests
pnpm eval:check                    # replays recorded model outputs (incl. adversarial) through the checker
pnpm eval:notes                    # local: drafts every evaluation consultation with the real notes model, prints SC-001–SC-003
pnpm e2e:clinical                  # draft sections, sources, flags, roles, unreviewed banner, copy warning
```

## Manual checks

1. Record a test consultation (in-person); confirm suggested speaker labels appear, "Confirm all" works, the draft
   has the department's sections, untouched sections say "Not discussed", MSE says "To be completed by clinician"
   unless dictated.
2. Hover a statement: its transcript lines highlight; click plays that moment.
3. Describe symptoms without stating a diagnosis: no diagnosis or risk grade anywhere in the draft.
4. Copy before sign-off: the warning line is first; after sign-off: no warning.
5. Relabel a speaker and regenerate: attributions follow; your edits stay.
