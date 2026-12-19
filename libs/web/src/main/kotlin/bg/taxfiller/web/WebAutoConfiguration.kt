package bg.taxfiller.web

import bg.taxfiller.security.TokenVerifier
import bg.taxfiller.security.authz.DecisionAudit
import bg.taxfiller.security.authz.DecisionMetrics
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.security.authz.RevokedGrants
import bg.taxfiller.web.authz.AccessDeniedListener
import bg.taxfiller.web.authz.AuthorizedRecordResolver
import bg.taxfiller.web.authz.BearerCallerSource
import bg.taxfiller.web.authz.CallerSource
import bg.taxfiller.web.authz.DecisionAuditProperties
import bg.taxfiller.web.authz.FirmFacts
import bg.taxfiller.web.authz.MicrometerDecisionMetrics
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.web.authz.PrincipalSubjectResolver
import bg.taxfiller.web.authz.RequiresInterceptor
import bg.taxfiller.web.authz.ServiceCallInterceptor
import bg.taxfiller.web.authz.SubjectResolver
import bg.taxfiller.web.errors.ErrorReporter
import bg.taxfiller.web.errors.NoErrorReporter
import bg.taxfiller.web.versioning.ApiVersionConfigurer
import bg.taxfiller.web.versioning.DeprecationInterceptor
import com.fasterxml.jackson.databind.ObjectMapper
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.AutoConfiguration
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.boot.web.servlet.FilterRegistrationBean
import org.springframework.context.annotation.Bean
import org.springframework.core.Ordered
import org.springframework.core.env.Environment
import org.springframework.web.method.support.HandlerMethodArgumentResolver
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.time.Clock

/** A path every service answers without a token, like its health checks and [METRICS_PATH]. */
const val VERSION_PATH = "/version"

/**
 * The Prometheus scrape (Y12, bg.taxfiller.web.metrics): no token, like the health checks, whatever `public-paths` says.
 * Kong and the ingress route no `/actuator` path; the NetworkPolicy admits only Prometheus besides the service's callers.
 */
const val METRICS_PATH = "/actuator/prometheus"

@ConfigurationProperties("taxfiller.security")
data class SecurityProperties(
    /** Where identity-service publishes its signing keys. */
    val jwksUri: String? = null,
    val issuer: String = "http://localhost:8081",
    val audience: String = "taxfiller-api",
    /**
     * This service's own audience (P06): the `aud` identity-service puts on a client-credentials token fetched for it.
     * Blank (the default) means `spring.application.name`.
     */
    val serviceAudience: String = "",
    /** Ant patterns that need no token. Everything else does. */
    val publicPaths: List<String> = listOf("/actuator/health/**", "/actuator/info"),
)

@AutoConfiguration
@EnableConfigurationProperties(SecurityProperties::class, DecisionAuditProperties::class)
class WebAutoConfiguration {
    /** Where the build identity comes from; a service may define its own source. */
    @Bean
    @ConditionalOnMissingBean
    fun versionInfoSource(environment: Environment): VersionInfoSource = EnvironmentVersionInfoSource(environment)

    /** `GET /version` in every service (PV22); public in the bearer filter whatever `public-paths` says. */
    @Bean
    fun versionController(source: VersionInfoSource): VersionController = VersionController(source)

    /** The shared problem responses; unexpected errors also go to the error reporter (OP01c, bg.taxfiller.web.errors). */
    @Bean
    fun problemHandler(reporter: ObjectProvider<ErrorReporter>): ProblemHandler = ProblemHandler(reporter.getIfUnique { NoErrorReporter })

    @Bean
    fun requestIdFilter(): FilterRegistrationBean<RequestIdFilter> =
        FilterRegistrationBean(RequestIdFilter()).apply { order = Ordered.HIGHEST_PRECEDENCE }

    @Bean
    @ConditionalOnMissingBean
    @ConditionalOnProperty("taxfiller.security.jwks-uri")
    fun tokenVerifier(
        props: SecurityProperties,
        environment: Environment,
    ): TokenVerifier = TokenVerifier.remote(props.jwksUri!!, props.issuer, props.audience, serviceAudience(props, environment))

    @Bean
    @ConditionalOnBean(TokenVerifier::class)
    fun bearerAuthFilter(
        verifier: TokenVerifier,
        props: SecurityProperties,
        mapper: ObjectMapper,
    ): FilterRegistrationBean<BearerAuthFilter> =
        FilterRegistrationBean(BearerAuthFilter(verifier, props.publicPaths + VERSION_PATH + METRICS_PATH, mapper)).apply {
            order = Ordered.HIGHEST_PRECEDENCE + 10
        }

    @Bean
    fun principalResolverConfigurer(): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addArgumentResolvers(resolvers: MutableList<HandlerMethodArgumentResolver>) {
                resolvers.add(PrincipalArgumentResolver())
                resolvers.add(AuthorizedRecordResolver())
            }
        }

    /** Every controller answers under `/v1` unless it is `@Unversioned` (PV14); an empty `taxfiller.web.api-prefix` turns it off. */
    @Bean
    fun apiVersionConfigurer(
        @Value("\${taxfiller.web.api-prefix:${ApiVersionConfigurer.DEFAULT_PREFIX}}") prefix: String,
    ): WebMvcConfigurer = ApiVersionConfigurer(prefix)

    /** Deprecation and Sunset headers for handlers marked `@DeprecatedEndpoint` (PV14). */
    @Bean
    fun deprecationConfigurer(): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry.addInterceptor(DeprecationInterceptor())
            }
        }

    /** The caller as a decision subject; a service with its own authentication (identity-service) defines its own. */
    @Bean
    @ConditionalOnMissingBean
    fun subjectResolver(): SubjectResolver = PrincipalSubjectResolver()

    /**
     * Records every decision (PV08) through the service's [DecisionRecorder] bean (its outbox). A service without one
     * loses every record, so its staff and delegate requests are refused with 503 `audit_unavailable`.
     */
    @Bean
    @ConditionalOnBean(PolicyDecider::class)
    @ConditionalOnMissingBean
    fun decisionAudit(
        props: DecisionAuditProperties,
        recorder: ObjectProvider<DecisionRecorder>,
        registry: ObjectProvider<MeterRegistry>,
        clock: ObjectProvider<Clock>,
        environment: Environment,
    ): DecisionAudit {
        val service = props.service ?: environment.getProperty("spring.application.name", "unknown")
        val metrics: DecisionMetrics = registry.ifUnique?.let { MicrometerDecisionMetrics(it, service) } ?: DecisionMetrics.NONE
        return DecisionAudit(
            recorder.getIfUnique { DecisionRecorder.UNAVAILABLE },
            service,
            props.sampling(),
            metrics,
            clock.getIfUnique { Clock.systemUTC() },
        )
    }

    /**
     * The decision function with its clock, audit and revoked grants; present when the service wires a PolicyDecider in
     * its config. The revoked grants come from the service's [RevokedGrants] bean (PV11: libs/messaging
     * `RevokedGrantCache`), else none are known.
     */
    @Bean
    @ConditionalOnBean(PolicyDecider::class)
    @ConditionalOnMissingBean
    fun permissionGuard(
        decider: PolicyDecider,
        clock: ObjectProvider<Clock>,
        audit: DecisionAudit,
        revoked: ObjectProvider<RevokedGrants>,
        firmFacts: ObjectProvider<FirmFacts>,
    ): PermissionGuard =
        PermissionGuard(
            decider,
            clock.getIfUnique { Clock.systemUTC() },
            revoked.getIfUnique { RevokedGrants.NONE },
            audit,
            firmFacts = firmFacts.getIfUnique { FirmFacts.NONE },
        )

    /** The caller for `@ServiceCall` checks; a service with its own authentication (identity-service) defines its own. */
    @Bean
    @ConditionalOnMissingBean
    fun callerSource(): CallerSource = BearerCallerSource()

    /** Enforces `@ServiceCall` (P06) and refuses client tokens on endpoints that declare no service call. */
    @Bean
    fun serviceCallConfigurer(
        callers: CallerSource,
        props: SecurityProperties,
        environment: Environment,
    ): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry.addInterceptor(ServiceCallInterceptor(callers, serviceAudience(props, environment)))
            }
        }

    /** Enforces `@Requires` on every controller method that carries it. */
    @Bean
    fun requiresConfigurer(
        guard: ObjectProvider<PermissionGuard>,
        subjects: SubjectResolver,
        loaders: ObjectProvider<ResourceOwnerLoader>,
        listeners: ObjectProvider<AccessDeniedListener>,
    ): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry.addInterceptor(RequiresInterceptor(guard, subjects, loaders, listeners))
            }
        }
}

/** This service's own audience: `taxfiller.security.service-audience`, else `spring.application.name` (P06). */
internal fun serviceAudience(
    props: SecurityProperties,
    environment: Environment,
): String = props.serviceAudience.ifBlank { environment.getProperty("spring.application.name", "") }
