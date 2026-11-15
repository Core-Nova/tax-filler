package bg.taxfiller.web

import bg.taxfiller.security.TokenVerifier
import com.fasterxml.jackson.databind.ObjectMapper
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
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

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
            }
        }
}
