# libs/flags

Feature flags for Kotlin code, read through [OpenFeature](https://openfeature.dev) (`dev.openfeature:sdk`).
Flags and their code defaults are in [flags/registry.yaml](../../flags/README.md), which this library
packs into its jar; overrides and targeting live in admin-service.

| Piece | Role |
| --- | --- |
| `evaluation/FlagEvaluator`, `Bucketing` | Pure evaluation (everyone, percentage by a sha-256 bucket of flag key and subject, allow list, roles). admin-service uses the same code, so the two cannot diverge. `packages/flags` ports it; `flags/test-vectors.json` is run against both |
| `registry/FlagRegistry` | Reads and validates the registry; `expired(today)` for the removal-date check |
| `client/HttpSnapshotSource` | `GET /v1/flags/snapshot` on admin-service with a service bearer token that has the scope `flags:read` |
| `store/FlagSnapshotStore` | The snapshot being evaluated: registry defaults at first, replaced on every good fetch, kept as it was when a fetch fails |
| `store/SnapshotRefresher` | Refreshes at start and every 30 s, and on request |
| `event/FlagsChangedSubscriber` | Subscribes to `flags.changed` on NATS and asks the refresher to refresh at once |
| `provider/TaxfillerFlagProvider` | The OpenFeature `FeatureProvider` over the store; targeting key is the subject id, context attribute `roles` is a list of strings |

Wiring in a service (in `config/`):

```kotlin
val store = FlagSnapshotStore(FlagRegistry.fromClasspath(), HttpSnapshotSource(adminUrl, tokenSupplier), "dev")
val refresher = SnapshotRefresher(store).start()
FlagsChangedSubscriber(natsUrl, "my-service") { refresher.refreshSoon() }.start()
OpenFeatureAPI.getInstance().setProviderAndWait(TaxfillerFlagProvider(store))
```

Build and test: `.\gradlew.bat :libs:flags:build`. Depends on [libs/messaging](../messaging/README.md).
