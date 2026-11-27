# authz

The permission catalogue for TypeScript (`@taxfiller/authz`): permissions, roles, relationship bundles,
service sets and deny reason codes from
[contracts/permissions/catalogue.yaml](../../contracts/permissions/README.md).

`src/catalogue.generated.ts` is **generated** by `scripts/authz-gen.mjs`; do not edit it. Change the
catalogue and run `pnpm authz:gen` from the repository root. `pnpm authz:check` (part of `pnpm lint`) fails
when the file is stale. `src/index.ts` re-exports it with a few helpers (`isPermission`,
`bundlePermissions`, `conditionOf`, `permissionForScope`).

Nothing uses the package yet; the BFF switches to it in PV03.

## Test

```bash
pnpm --filter @taxfiller/authz test        # vitest run
pnpm --filter @taxfiller/authz typecheck   # tsc --noEmit
```

No configuration.
