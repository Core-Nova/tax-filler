package bg.taxfiller.web

import bg.taxfiller.security.TokenVerifier
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.web.authz.AccessDeniedListener
import bg.taxfiller.web.authz.AuthorizedRecordResolver
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.web.authz.PrincipalSubjectResolver
import bg.taxfiller.web.authz.RequiresInterceptor
import bg.taxfiller.web.authz.SubjectResolver
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.autoconfigure.AutoConfiguration
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.boot.web.servlet.FilterRegistrationBean
import org.springframework.context.annotation.Bean
import org.springframework.core.Ordered
import org.springframework.web.method.support.HandlerMethodArgumentResolver
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.time.Clock

@ConfigurationProperties("taxfiller.security")
data class SecurityProperties(
    /** Where identity-service publishes its signing keys. */
    val jwksUri: String? = null,
    val issuer: String = "http://localhost:8081",
    val audience: String = "taxfiller-api",
    /** Ant patterns that need no token. Everything else does. */
    val publicPaths: List<String> = listOf("/actuator/health/**", "/actuator/info"),
)

@AutoConfiguration
@EnableConfigurationProperties(SecurityProperties::class)
class WebAutoConfiguration {
    @Bean
    fun problemHandler(): ProblemHandler = ProblemHandler()

    @Bean
    fun requestIdFilter(): FilterRegistrationBean<RequestIdFilter> =
        FilterRegistrationBean(RequestIdFilter()).apply { order = Ordered.HIGHEST_PRECEDENCE }

    @Bean
    @ConditionalOnMissingBean
    @ConditionalOnProperty("taxfiller.security.jwks-uri")
    fun tokenVerifier(props: SecurityProperties): TokenVerifier = TokenVerifier.remote(props.jwksUri!!, props.issuer, props.audience)

    @Bean
    @ConditionalOnBean(TokenVerifier::class)
    fun bearerAuthFilter(
        verifier: TokenVerifier,
        props: SecurityProperties,
        mapper: ObjectMapper,
    ): FilterRegistrationBean<BearerAuthFilter> =
        FilterRegistrationBean(BearerAuthFilter(verifier, props.publicPaths, mapper)).apply {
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

    /** The caller as a decision subject; a service with its own authentication (identity-service) defines its own. */
    @Bean
    @ConditionalOnMissingBean
    fun subjectResolver(): SubjectResolver = PrincipalSubjectResolver()

    /** The decision function with its clock; present when the service wires a PolicyDecider in its config. */
    @Bean
    @ConditionalOnBean(PolicyDecider::class)
    @ConditionalOnMissingBean
    fun permissionGuard(
        decider: PolicyDecider,
        clock: ObjectProvider<Clock>,
    ): PermissionGuard = PermissionGuard(decider, clock.getIfUnique { Clock.systemUTC() })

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
