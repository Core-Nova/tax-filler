package bg.taxfiller.practice.config

import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import bg.taxfiller.practice.model.FeatureFlags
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
 * The snapshot this environment configures (`taxfiller.practice.flags.enabled`): the listed flags on for everyone,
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

/** `firm.practice` off: every `/v1` route answers 404, as if the service had no such endpoint. Runs before the access check. */
class PracticeFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.PRACTICE, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** `firm.crm` off: the lead pipeline and related people (AF39) answer 404, as if the service had no such endpoint. */
class CrmFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.CRM, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/** `firm.authorities` off: the filing-authority view (AF33) answers 404. */
class AuthoritiesFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.AUTHORITIES, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/**
 * The provider callback has no token, so the gate cannot know the firm: `ProposalSigningService` asks the flag itself
 * once it has found the proposal's firm.
 */
@Configuration
class FlagConfig {
    @Bean
    fun flagSnapshotStore(props: PracticeProperties): FlagSnapshotStore {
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
    fun practiceFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(PracticeFlagGate(flags))
                    .addPathPatterns("/v1/**")
                    // AF14: service routes carry no firm in their token; they check the request's firm themselves
                    .excludePathPatterns(SIGN_CALLBACK, "/v1/internal/**", PUBLIC)
                    .order(Ordered.HIGHEST_PRECEDENCE)
            }
        }

    @Bean
    fun crmFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(CrmFlagGate(flags))
                    .addPathPatterns("/v1/leads/**", "/v1/leads", "/v1/related-people/**", "/v1/related-people")
                    .order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }

    @Bean
    fun authoritiesFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(AuthoritiesFlagGate(flags))
                    .addPathPatterns("/v1/entities/*/filing-authority")
                    .order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }

    private companion object {
        const val SIGN_CALLBACK = "/v1/proposals/*/sign-callback"

        /** AF27: tokenless reads (a firm's branding); the service asks the named firm's flags itself. */
        const val PUBLIC = "/v1/public/**"
    }
}
