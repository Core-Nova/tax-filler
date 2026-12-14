package bg.taxfiller.identity.config

import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.model.FeatureFlags
import dev.openfeature.sdk.ImmutableContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * The snapshot this environment configures (`taxfiller.identity.flags.enabled`, `IDENTITY_FLAGS_ENABLED`): the listed flags
 * on for everyone, every other flag at its registry default. It stands in for admin-service's snapshot, as in
 * notification-service, until identity fetches that one (libs/flags `HttpSnapshotSource`).
 */
class ConfiguredSnapshotSource(
    private val registry: FlagRegistry,
    private val enabled: Set<String>,
    private val environment: String,
) : SnapshotSource {
    override fun fetch(): FlagSnapshot =
        FlagSnapshot(
            environment,
            REVISION,
            registry.definitions.map { FlagState(it, if (it.key in enabled) FlagRule(everyone = true) else null) },
        )

    private companion object {
        const val REVISION = 0L
    }
}

/** [FeatureFlags] through the shared OpenFeature provider of libs/flags; identity's flags are not targeted. */
class OpenFeatureFlags(
    private val provider: TaxfillerFlagProvider,
) : FeatureFlags {
    override fun enabled(key: String): Boolean = provider.getBooleanEvaluation(key, false, ImmutableContext()).value
}

@Configuration
class FlagConfig {
    @Bean
    fun identityFlagSnapshotStore(props: IdentityProperties): FlagSnapshotStore {
        val registry = FlagRegistry.fromClasspath()
        val enabled =
            props.flags.enabled
                .filter { it.isNotBlank() }
                .map { it.trim() }
                .toSet()
        val store =
            FlagSnapshotStore(registry, ConfiguredSnapshotSource(registry, enabled, props.flags.environment), props.flags.environment)
        store.refresh()
        return store
    }

    @Bean
    fun featureFlags(identityFlagSnapshotStore: FlagSnapshotStore): FeatureFlags =
        OpenFeatureFlags(TaxfillerFlagProvider(identityFlagSnapshotStore))
}
