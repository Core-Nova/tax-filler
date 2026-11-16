# test-data

Synthetic Bulgarian identifiers (personal number, VAT and similar) with valid checksums, generated from
a seed, for tests. Never real people. Rules for the checksums:
[bg-identifiers-and-validation](../../skills/tax-law/bg-identifiers-and-validation/SKILL.md). The Kotlin
counterpart is [libs/validation](../../libs/validation/README.md).

## Test

```bash
pnpm --filter @taxfiller/test-data test        # vitest run
pnpm --filter @taxfiller/test-data typecheck   # tsc --noEmit
```

Source in `src/` (`identifiers.ts`, `synthetic.ts`, exported from `index.ts`). No configuration.
