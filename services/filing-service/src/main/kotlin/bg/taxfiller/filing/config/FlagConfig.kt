package bg.taxfiller.filing.config

import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import dev.openfeature.sdk.ImmutableContext
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * The snapshot this environment configures (`taxfiller.filing.flags.enabled`): the listed flags on for everyone, every
 * other flag at its registry default. It stands in for admin-service's snapshot until this service has a service token
 * to fetch it with (libs/flags `HttpSnapshotSource`).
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

/** [FeatureFlags] through the shared OpenFeature provider of libs/flags: the subject is the targeting key. */
class OpenFeatureFlags(
    private val provider: TaxfillerFlagProvider,
) : FeatureFlags {
    override fun enabled(
        key: String,
        subject: String?,
    ): Boolean = provider.getBooleanEvaluation(key, false, ImmutableContext(subject.orEmpty())).value
}

/** The flags filing-service reads (AC01 `accountant.taxpayer_access`): the configured snapshot and the client over it. */
@Configuration
class FlagConfig {
    @Bean
    fun flagSnapshotStore(
        @Value("\${taxfiller.filing.flags.enabled:}") enabled: String,
        @Value("\${taxfiller.filing.flags.environment:local}") environment: String,
    ): FlagSnapshotStore {
        val registry = FlagRegistry.fromClasspath()
        val keys =
            enabled
                .split(',')
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .toSet()
        val store = FlagSnapshotStore(registry, ConfiguredSnapshotSource(registry, keys, environment), environment)
        store.refresh()
        return store
    }

    @Bean
    fun featureFlags(store: FlagSnapshotStore): FeatureFlags = OpenFeatureFlags(TaxfillerFlagProvider(store))
}
