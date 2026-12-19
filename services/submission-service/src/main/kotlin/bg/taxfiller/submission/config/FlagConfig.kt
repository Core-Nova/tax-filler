package bg.taxfiller.submission.config

import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * The snapshot this environment configures (`taxfiller.submission.flags.enabled`): the listed flags on for everyone, every
 * other flag at its registry default. It stands in for admin-service's snapshot until this service has a service token
 * to fetch it with (libs/flags `HttpSnapshotSource`), as in filing-service.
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

/**
 * OP01c: the flag client of submission-service. Its one reader is libs/web's error reporter, which asks `ops.error_reporting` at every
 * report through this store (`FlagSwitchAutoConfiguration`); without this bean the service never reports an error.
 */
@Configuration
class FlagConfig {
    @Bean
    fun flagSnapshotStore(
        @Value("\${taxfiller.submission.flags.enabled:}") enabled: String,
        @Value("\${taxfiller.submission.flags.environment:local}") environment: String,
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
}
