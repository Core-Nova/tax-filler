# flags

Feature flags for TypeScript, read through [OpenFeature](https://openfeature.dev)
(`@openfeature/server-sdk`). The Kotlin counterpart is [libs/flags](../../libs/flags/README.md); flags and
their code defaults are in [flags/registry.yaml](../../flags/README.md), overrides and targeting live in
[admin-service](../../services/admin-service/README.md).

| Piece         | Role                                                                                                                                                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `evaluate.ts` | Pure evaluation (everyone, percentage by a sha-256 bucket of flag key and subject, allow list, roles), ported from `FlagEvaluator` in libs/flags. `flags/test-vectors.json` is run by both test suites, so the two cannot drift apart          |
| `registry.ts` | `FlagRegistry`: reads and validates the registry, `expired(today)`                                                                                                                                                                             |
| `snapshot.ts` | `HttpSnapshotSource` (`GET /v1/flags/snapshot` with a bearer token that has the scope `flags:read`) and `FlagSnapshotStore`: registry defaults at first, replaced on every good fetch, kept when a fetch fails, refreshed every 30 s by `start()` |
| `provider.ts` | `TaxfillerFlagProvider`, an OpenFeature server provider over the store; targeting key is the subject id, context attribute `roles` a list of strings                                                                                           |
| `index.ts`    | `createFlagClient(store, domain)` and `clientFlagValues(store, client, context)`: the evaluated `client: true` flags                                                                                                                           |

The BFF is the only user today (`GET /api/v1/flags`). It is a workspace package with its TypeScript
source as entry point, so it is run through tsx or vitest, not compiled.

```bash
pnpm --filter @taxfiller/flags test        # vitest run
pnpm --filter @taxfiller/flags typecheck   # tsc --noEmit
```
