package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.model.FeatureFlags
import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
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
 * The snapshot this environment configures (`taxfiller.accounting.flags.enabled`): the listed flags on for everyone,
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
 * [flag] off: every route the gate stands before answers 404, as if the service had no such endpoint. Runs before the
 * access check.
 */
class FlagGate(
    private val flags: FeatureFlags,
    private val flag: String,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(flag, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/**
 * The flags: the configured snapshot, the OpenFeature client over it and the gates: `firm.accounting` before every `/v1`
 * route, `firm.payroll` before `/v1/payroll`, `firm.bookkeeping` before `/v1/books` and `firm.corporate_tax` before
 * `/v1/corporate` as well.
 */
@Configuration
class FlagConfig {
    @Bean
    fun flagSnapshotStore(props: AccountingProperties): FlagSnapshotStore {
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
    fun accountingFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(FlagGate(flags, FeatureFlags.ACCOUNTING))
                    .addPathPatterns("/v1/**")
                    .order(Ordered.HIGHEST_PRECEDENCE)
                registry
                    .addInterceptor(FlagGate(flags, FeatureFlags.PAYROLL))
                    .addPathPatterns("/v1/payroll/**")
                    .order(Ordered.HIGHEST_PRECEDENCE)
                registry
                    .addInterceptor(FlagGate(flags, FeatureFlags.BOOKKEEPING))
                    .addPathPatterns("/v1/books/**")
                    .order(Ordered.HIGHEST_PRECEDENCE)
                registry
                    .addInterceptor(FlagGate(flags, FeatureFlags.CORPORATE))
                    .addPathPatterns("/v1/corporate/**")
                    .order(Ordered.HIGHEST_PRECEDENCE)
            }
        }
}
