# test-data

Synthetic Bulgarian identifiers (personal number, VAT and similar) with valid checksums, generated from
a seed, for tests. Never real people. Rules for the checksums:
[bg-identifiers-and-validation](../../skills/tax-law/bg/identifiers-and-validation/SKILL.md). The Kotlin
counterpart is `testing.Synthetic` in the test fixtures of [jurisdictions/bg](../../jurisdictions/bg/README.md) (libs/validation until CY11).

## Test

```bash
pnpm --filter @taxfiller/test-data test        # vitest run
pnpm --filter @taxfiller/test-data typecheck   # tsc --noEmit
```

Source in `src/` (`identifiers.ts`, `synthetic.ts`, exported from `index.ts`). No configuration.
