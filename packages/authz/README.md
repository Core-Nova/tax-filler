# authz

The permission catalogue for TypeScript (`@taxfiller/authz`): permissions, roles, relationship bundles,
service sets and deny reason codes from
[contracts/permissions/catalogue.yaml](../../contracts/permissions/README.md).

`src/catalogue.generated.ts` is **generated** by `scripts/authz-gen.mjs`; do not edit it. Change the
catalogue and run `pnpm authz:gen` from the repository root. `pnpm authz:check` (part of `pnpm lint`) fails
when the file is stale. `src/index.ts` re-exports it with a few helpers (`isPermission`,
`bundlePermissions`, `conditionOf`, `permissionForScope`).

`decide(subject, permission, resource, context)` (`src/decide.ts`, types in `src/model.ts`) is the TypeScript twin of the Kotlin
`CataloguePolicyDecider` and runs every case of `contracts/permissions/vectors.yaml` (`test/vectors.test.ts`, plus seeded
property tests). Pure: no I/O; time comes from `context.now()`. The accountant-workspace rules (AC04: custodian,
workspace and everyone relationships, `tier`, `slots`, `country`, `jurisdictionOpen`) are in `src/workspace.ts`.

`toDecisionRecord(input)` (`src/record.ts`, PV08) builds the `audit.decision.v1` payload with `keepsRecord` (sampling of
owners' own allows) and `failsClosed` (staff and delegates), the same rules as Kotlin and Python; `test/record.test.ts`
runs `contracts/permissions/decision-records.yaml` ([contracts/events/audit.md](../../contracts/events/audit.md)).

Nothing uses the package yet; the BFF switches to it in PV03.

## Test

```bash
pnpm --filter @taxfiller/authz test        # vitest run
pnpm --filter @taxfiller/authz typecheck   # tsc --noEmit
```

No configuration.
