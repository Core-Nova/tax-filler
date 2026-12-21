package bg.taxfiller.filing.config

import bg.taxfiller.contracts.billing.BillingRestClient
import bg.taxfiller.filing.client.BillingPlanPerformance
import bg.taxfiller.filing.model.PlanPerformanceRecorder
import bg.taxfiller.filing.model.PlanPerformanceUnavailableException
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.web.client.RestClient
import java.time.Clock

/**
 * `taxfiller.filing.plan-performance` (V37): filing-service's own client for billing-service (client credentials, P06:
 * scope `plan-performance:write`, so the token names billing-service only). A blank token URL or secret: no recorder
 * (every mark is [PlanPerformanceUnavailableException] `no_service_client`).
 */
@ConfigurationProperties("taxfiller.filing.plan-performance")
data class PlanPerformanceProperties(
    val billingUrl: String = "http://localhost:8096",
    val tokenUrl: String = "",
    val clientId: String = "taxfiller-filing-service",
    val clientSecret: String = "",
    val scope: String = Scopes.PLAN_PERFORMANCE_WRITE,
)

/** Wires the [PlanPerformanceRecorder]; nothing in filing-service calls it yet (the trigger is a later item). */
@Configuration
@EnableConfigurationProperties(PlanPerformanceProperties::class)
class PlanPerformanceConfig {
    @Bean
    fun planPerformanceRecorder(
        props: PlanPerformanceProperties,
        clock: Clock,
    ): PlanPerformanceRecorder {
        if (props.tokenUrl.isBlank() || props.clientSecret.isBlank()) {
            return PlanPerformanceRecorder { _, _ -> throw PlanPerformanceUnavailableException("no_service_client") }
        }
        val tokens =
            ClientCredentialsTokens(
                HttpTokenEndpoint(props.tokenUrl),
                ServiceClientCredentials(props.clientId, props.clientSecret),
                props.scope,
                clock,
            )
        val http = RestClient.builder().baseUrl(props.billingUrl).build()
        return BillingPlanPerformance(BillingRestClient(http), BillingPlanPerformance.tokenOf(tokens))
    }
}
