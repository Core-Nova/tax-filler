package bg.taxfiller.billing.config

import bg.taxfiller.billing.model.FeatureFlags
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
 * The snapshot this environment configures (`taxfiller.billing.flags.enabled`): the listed flags on for everyone,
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
 * `firm.billing` off: every `/v1` route answers 404, as if the service had no such endpoint. Runs before the
 * access check. The provider webhook has no token: its firm is known only from the checkout it names, so the webhook
 * checks the flag itself.
 */
class BillingFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.BILLING, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** `accountant.slots` off: the slot routes (under `/v1/workspaces`) answer 404. Targeting key is the caller's workspace, if any. */
class SlotsFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        if (!flags.enabled(FeatureFlags.SLOTS, principal?.ws, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/**
 * The flags `firm.billing` and `accountant.slots`: the configured snapshot, the OpenFeature client over it and the gate
 * on every `/v1` route (a person's plans, V14, sit behind `billing.withdrawal` in [PlanPurchaseConfig] instead).
 */
@Configuration
class FlagConfig {
    @Bean
    fun flagSnapshotStore(props: BillingProperties): FlagSnapshotStore {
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
    fun billingFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(BillingFlagGate(flags))
                    .addPathPatterns("/v1/**")
                    .excludePathPatterns(listOf(WEBHOOKS, SLOT_ROUTES, SANDBOX_PAGES, EXPORT) + PlanPurchaseConfig.ROUTES)
                    .order(Ordered.HIGHEST_PRECEDENCE)
                registry
                    .addInterceptor(SlotsFlagGate(flags))
                    .addPathPatterns(SLOT_ROUTES)
                    .order(Ordered.HIGHEST_PRECEDENCE)
            }
        }

    private companion object {
        /** The provider webhook has no token: it checks the flag of the checkout's firm itself. */
        const val WEBHOOKS = "/v1/webhooks/**"

        /**
         * The sandbox provider's development checkout page (V31): no token, served only with `sandbox-pages=true`; it
         * pays firm and plan checkouts alike, whose own checks run when its notice reaches the webhook.
         */
        const val SANDBOX_PAGES = "/v1/sandbox/**"

        /** "Export my data" (V49) answers whatever any flag says: what is stored is the person's. */
        const val EXPORT = "/v1/users/me/export"

        /** The client slots routes sit behind their own flag, not `firm.billing`. */
        const val SLOT_ROUTES = "/v1/workspaces/**"
    }
}
