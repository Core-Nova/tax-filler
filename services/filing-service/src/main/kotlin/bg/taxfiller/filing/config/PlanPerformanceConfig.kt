package bg.taxfiller.filing.config

import bg.taxfiller.contracts.billing.BillingRestClient
import bg.taxfiller.filing.client.BillingPlanPerformance
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.PlanPerformanceRecorder
import bg.taxfiller.filing.model.PlanPerformanceSettings
import bg.taxfiller.filing.model.PlanPerformanceUnavailableException
import bg.taxfiller.filing.model.PreparedReturn
import bg.taxfiller.filing.model.PreparedReturns
import bg.taxfiller.filing.repository.PlanPerformanceDueRepository
import bg.taxfiller.filing.service.FlaggedPreparedReturns
import bg.taxfiller.filing.service.PlanPerformanceSender
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Duration
import java.util.UUID

/**
 * `taxfiller.filing.plan-performance` (V37, V40): filing-service's own client for billing-service (client credentials,
 * P06: scope `plan-performance:write`, so the token names billing-service only). A blank token URL or secret: no
 * recorder (every mark is [PlanPerformanceUnavailableException] `no_service_client`, so due rows wait and are retried).
 * The sender ([PlanPerformanceSender]) runs every `interval-ms` while [senderEnabled] (tests: false).
 */
@ConfigurationProperties("taxfiller.filing.plan-performance")
data class PlanPerformanceProperties(
    val billingUrl: String = "http://localhost:8096",
    val tokenUrl: String = "",
    val clientId: String = "taxfiller-filing-service",
    val clientSecret: String = "",
    val scope: String = Scopes.PLAN_PERFORMANCE_WRITE,
    val timeout: Duration = Duration.ofSeconds(3),
    val senderEnabled: Boolean = true,
    val batchSize: Int = PlanPerformanceSettings().batchSize,
    val baseBackoffSeconds: Long = PlanPerformanceSettings().baseBackoffSeconds,
    val maxBackoffSeconds: Long = PlanPerformanceSettings().maxBackoffSeconds,
    val maxAttempts: Int = PlanPerformanceSettings().maxAttempts,
    val retentionDays: Long = PlanPerformanceSettings().retentionDays,
)

/**
 * Wires the [PlanPerformanceRecorder] (billing's two routes), the record of prepared returns ([PreparedReturns],
 * behind `billing.plan_performance`) and the sender that tells billing after the move to `prepared` committed (V40).
 */
@Configuration
@EnableConfigurationProperties(PlanPerformanceProperties::class)
class PlanPerformanceConfig {
    @Bean
    fun planPerformanceRecorder(
        props: PlanPerformanceProperties,
        clock: Clock,
    ): PlanPerformanceRecorder {
        if (props.tokenUrl.isBlank() || props.clientSecret.isBlank()) return NoServiceClient
        val tokens =
            ClientCredentialsTokens(
                HttpTokenEndpoint(props.tokenUrl),
                ServiceClientCredentials(props.clientId, props.clientSecret),
                props.scope,
                clock,
            )
        val requests =
            SimpleClientHttpRequestFactory().apply {
                setConnectTimeout(props.timeout)
                setReadTimeout(props.timeout)
            }
        val http =
            RestClient
                .builder()
                .baseUrl(props.billingUrl)
                .requestFactory(requests)
                .build()
        val billing = BillingRestClient(http)
        return BillingPlanPerformance(billing, billing, BillingPlanPerformance.tokenOf(tokens))
    }

    @Bean
    fun preparedReturns(
        flags: FeatureFlags,
        due: PlanPerformanceDueRepository,
    ): PreparedReturns = FlaggedPreparedReturns(flags, due)

    @Bean
    fun planPerformanceSender(
        due: PlanPerformanceDueRepository,
        recorder: PlanPerformanceRecorder,
        clock: Clock,
        props: PlanPerformanceProperties,
    ): PlanPerformanceSender =
        PlanPerformanceSender(
            due,
            recorder,
            clock,
            PlanPerformanceSettings(
                props.batchSize,
                props.baseBackoffSeconds,
                props.maxBackoffSeconds,
                props.maxAttempts,
                props.retentionDays,
            ),
        )

    /** No client configured: nothing is called and every mark waits (`no_service_client`). */
    private object NoServiceClient : PlanPerformanceRecorder {
        override fun markPerformed(
            accountId: UUID,
            purchaseId: UUID,
        ): Boolean = throw PlanPerformanceUnavailableException(NO_CLIENT)

        override fun markCovering(prepared: PreparedReturn): Int = throw PlanPerformanceUnavailableException(NO_CLIENT)

        private const val NO_CLIENT = "no_service_client"
    }
}

/** Calls the sender on a timer, on every replica (claimed rows are leased, so two never send the same row). */
class PlanPerformanceJob(
    private val sender: PlanPerformanceSender,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.filing.plan-performance.interval-ms:10000}", initialDelayString = "PT30S")
    fun tick() {
        sender.runOnce()
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(
    prefix = "taxfiller.filing.plan-performance",
    name = ["sender-enabled"],
    havingValue = "true",
    matchIfMissing = true,
)
class PlanPerformanceJobConfig {
    @Bean
    fun planPerformanceJob(sender: PlanPerformanceSender): PlanPerformanceJob = PlanPerformanceJob(sender)
}
