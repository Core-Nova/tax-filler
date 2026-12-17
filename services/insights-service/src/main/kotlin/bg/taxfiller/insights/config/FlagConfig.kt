package bg.taxfiller.insights.config

import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import bg.taxfiller.insights.model.FeatureFlags
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import dev.openfeature.sdk.ImmutableContext
import dev.openfeature.sdk.Value
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

/**
 * The snapshot this environment configures (`taxfiller.insights.flags.enabled`): the listed flags on for everyone,
 * every other flag at its registry default. It stands in for admin-service's snapshot until this service has a service
 * token to fetch it with (libs/flags `HttpSnapshotSource`).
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

/** [FeatureFlags] through the shared OpenFeature provider of libs/flags: the firm is the targeting key, roles its firm roles. */
class OpenFeatureFlags(
    private val provider: TaxfillerFlagProvider,
) : FeatureFlags {
    override fun enabled(
        key: String,
        firmId: String?,
        roles: Set<String>,
    ): Boolean {
        val context = ImmutableContext(firmId.orEmpty(), mapOf(TaxfillerFlagProvider.ROLES to Value(roles.map { Value(it) })))
        return provider.getBooleanEvaluation(key, false, context).value
    }
}

/**
 * `firm.insights` off: every `/v1` route answers 404, as if the service had no such endpoint. Runs before the
 * access check. The provider webhook has no token: its firm is known only from the checkout it names, so the webhook
 * checks the flag itself.
 */
class InsightsFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.INSIGHTS, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** The flag `firm.insights`: the configured snapshot, the OpenFeature client over it and the gate on every `/v1` route. */
@Configuration
class FlagConfig {
    @Bean
    fun flagSnapshotStore(props: InsightsProperties): FlagSnapshotStore {
        val registry = FlagRegistry.fromClasspath()
        val enabled =
            props.flags.enabled
                .filter { it.isNotBlank() }
                .toSet()
        val store =
            FlagSnapshotStore(registry, ConfiguredSnapshotSource(registry, enabled, props.flags.environment), props.flags.environment)
        store.refresh()
        return store
    }

    @Bean
    fun featureFlags(store: FlagSnapshotStore): FeatureFlags = OpenFeatureFlags(TaxfillerFlagProvider(store))

    @Bean
    fun insightsFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(InsightsFlagGate(flags))
                    .addPathPatterns("/v1/**")
                    .excludePathPatterns(WEBHOOKS)
                    .order(Ordered.HIGHEST_PRECEDENCE)
            }
        }

    private companion object {
        /** The provider webhook has no token: it checks the flag of the checkout's firm itself. */
        const val WEBHOOKS = "/v1/webhooks/**"
    }
}
