package bg.taxfiller.engine.config

import bg.taxfiller.engine.model.JurisdictionFlags
import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import bg.taxfiller.jurisdiction.CountryCode
import dev.openfeature.sdk.ImmutableContext
import dev.openfeature.sdk.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * The snapshot this environment configures (`taxfiller.engine.registry.flags`): listed flags on or off for everyone,
 * every other flag at its registry default. It stands in for admin-service's snapshot until this service has a service
 * token to fetch it with (libs/flags `HttpSnapshotSource`), as in billing-service.
 */
class ConfiguredSnapshotSource(
    private val registry: FlagRegistry,
    private val enabled: Set<String>,
    private val disabled: Set<String>,
    private val environment: String,
) : SnapshotSource {
    override fun fetch(): FlagSnapshot = FlagSnapshot(environment, REVISION, registry.definitions.map { FlagState(it, rule(it.key)) })

    private fun rule(key: String): FlagRule? =
        when (key) {
            in enabled -> FlagRule(everyone = true)
            in disabled -> FlagRule()
            else -> null
        }

    private companion object {
        const val REVISION = 0L
    }
}

/** [JurisdictionFlags] through the shared OpenFeature provider: the caller is the targeting key, their roles the context. */
class OpenFeatureJurisdictionFlags(
    private val provider: TaxfillerFlagProvider,
) : JurisdictionFlags {
    override fun enabled(
        country: CountryCode,
        subject: String?,
        roles: Set<String>,
    ): Boolean {
        val context = ImmutableContext(subject.orEmpty(), mapOf(TaxfillerFlagProvider.ROLES to Value(roles.map { Value(it) })))
        // a country without a flag in the registry is hidden (the provider answers the default, false)
        return provider.getBooleanEvaluation(JurisdictionFlags.key(country), false, context).value
    }
}

/** The per-country flags `jurisdiction.<cc>_enabled` (CY07). */
@Configuration
class FlagConfig {
    @Bean
    fun flagSnapshotStore(props: RegistryProperties): FlagSnapshotStore {
        val registry = FlagRegistry.fromClasspath()
        val flags = props.flags
        val source = ConfiguredSnapshotSource(registry, clean(flags.enabled), clean(flags.disabled), flags.environment)
        val store = FlagSnapshotStore(registry, source, flags.environment)
        store.refresh()
        return store
    }

    @Bean
    fun jurisdictionFlags(store: FlagSnapshotStore): JurisdictionFlags = OpenFeatureJurisdictionFlags(TaxfillerFlagProvider(store))

    private fun clean(keys: List<String>): Set<String> = keys.map { it.trim() }.filter { it.isNotEmpty() }.toSet()
}
