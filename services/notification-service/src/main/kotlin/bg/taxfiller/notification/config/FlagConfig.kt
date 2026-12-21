package bg.taxfiller.notification.config

import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import dev.openfeature.sdk.ImmutableContext
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

/**
 * The snapshot this environment configures (`taxfiller.notification.flags.enabled`): the listed flags on for
 * everyone, every other flag at its registry default. It stands in for admin-service's snapshot until this service
 * has a service token to fetch it with (libs/flags `HttpSnapshotSource`), as in conversation-service.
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

/** [FeatureFlags] through the shared OpenFeature provider of libs/flags; the firm is the targeting key. */
class OpenFeatureFlags(
    private val provider: TaxfillerFlagProvider,
) : FeatureFlags {
    override fun enabled(
        key: String,
        firmId: String?,
    ): Boolean = provider.getBooleanEvaluation(key, false, ImmutableContext(firmId.orEmpty())).value
}

/**
 * `firm.notifications` off: the firm routes (`firm-defaults`, `controls`) answer 404, before the access check. A person's
 * own routes (`preferences`, `devices`, `inbox`) are not firm routes (O06): they serve the account's own notices (O05, a
 * person with no firm) and are open whatever this flag says; what is sent is decided by the flags of each notice kind
 * (`notifications.account_events`, `firm.notifications` for firm keys, `notifications.push` for the push channel).
 */
class NotificationsFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        if (!isFirmRoute(request.requestURI)) return true
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.NOTIFICATIONS, firm)) throw NotFoundException()
        return true
    }

    private fun isFirmRoute(path: String): Boolean = FIRM_ROUTES.any { path.contains(it) }

    private companion object {
        val FIRM_ROUTES = listOf("/notifications/firm-defaults", "/notifications/controls")
    }
}

/** `admin.email_templates` off: the admin template routes answer 404, before the access check (X18). */
class AdminTemplatesFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        if (!flags.enabled(FeatureFlags.ADMIN_EMAIL_TEMPLATES, null)) throw NotFoundException()
        return true
    }
}

/**
 * `portal.notices_page` off: the portal's Notifications page routes (`/v1/notifications/sent` and `/catalogue`, AF61)
 * answer 404, before the access check. The flag is targeted by the token's firm when it has one.
 */
class NoticesPageFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.NOTICES_PAGE, firm)) throw NotFoundException()
        return true
    }
}

/** The flag `firm.notifications`: the configured snapshot, the OpenFeature client over it and the route gate. */
@Configuration
class FlagConfig {
    @Bean
    fun flagSnapshotStore(props: NotificationProperties): FlagSnapshotStore {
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
    fun notificationsFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(NotificationsFlagGate(flags))
                    .addPathPatterns("/v1/notifications/**")
                    .order(Ordered.HIGHEST_PRECEDENCE)
            }
        }

    @Bean
    fun noticesPageFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(NoticesPageFlagGate(flags))
                    .addPathPatterns("/v1/notifications/sent", "/v1/notifications/catalogue")
                    .order(Ordered.HIGHEST_PRECEDENCE)
            }
        }

    @Bean
    fun adminTemplatesFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(AdminTemplatesFlagGate(flags))
                    .addPathPatterns("/v1/admin/templates/**", "/v1/admin/templates")
                    .order(Ordered.HIGHEST_PRECEDENCE)
            }
        }
}
