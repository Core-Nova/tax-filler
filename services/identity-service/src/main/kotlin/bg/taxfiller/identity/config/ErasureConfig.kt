package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.ErasureConfirmationConsumer
import bg.taxfiller.identity.event.ErasureConfirmationListener
import bg.taxfiller.identity.event.OutboxUserEventRecorder
import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.identity.service.ErasureStatusService
import bg.taxfiller.identity.service.ExpectedErasureServices
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.JdbcOutboxStore
import bg.taxfiller.messaging.OutboxDecisionRecorder
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxSettings
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.authz.DecisionRecorder
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.datasource.TransactionAwareDataSourceProxy
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration
import javax.sql.DataSource

/** `taxfiller.identity.erasure`: who must confirm an erasure, and the confirmation consumer (tests switch it off). */
@ConfigurationProperties("taxfiller.identity.erasure")
data class ErasureProperties(
    val expectedServices: List<String> =
        listOf(
            "filing-service",
            "submission-service",
            "document-service",
            "notification-service",
            "admin-service",
            "billing-service",
        ),
    val consumerEnabled: Boolean = true,
    val durable: String = "identity-erasure-completed",
)

/**
 * `taxfiller.identity.outbox`: the relay (and the notify payload cleanup, OP21) is on by default; tests switch it off and drive
 * [OutboxRelay] themselves.
 */
@ConfigurationProperties("taxfiller.identity.outbox")
data class IdentityOutboxProperties(
    val relayEnabled: Boolean = true,
    val intervalMs: Long = 2000,
    val batchSize: Int = 50,
    val baseBackoffSeconds: Long = 5,
    val maxBackoffSeconds: Long = 900,
    val retentionDays: Long = 7,
    /** OP21: how long a published `notify.*` row keeps its payload (address and link) before the cleanup blanks it. */
    val notifyPayloadKeepSeconds: Long = 0,
)

/** [TransactionRunner] on Spring's transaction manager. */
class SpringTransactionRunner(
    private val template: TransactionTemplate,
) : TransactionRunner {
    @Suppress("UNCHECKED_CAST")
    override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
}

/** Wiring of account erasure (M14): outbox, relay and the confirmation consumer. */
@Configuration
@EnableConfigurationProperties(ErasureProperties::class, IdentityOutboxProperties::class)
class ErasureConfig {
    @Bean
    fun identityOutboxStore(dataSource: DataSource): OutboxStore = JdbcOutboxStore(TransactionAwareDataSourceProxy(dataSource))

    @Bean
    fun userEventRecorder(
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): UserEventRecorder = OutboxUserEventRecorder(outbox, json, clock)

    /** Every access decision as `audit.decision.v1` through the outbox (PV08); refusals in a transaction of their own. */
    @Bean
    fun decisionRecorder(
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        transactions: PlatformTransactionManager,
    ): DecisionRecorder =
        OutboxDecisionRecorder(
            outbox,
            SpringTransactionRunner(
                TransactionTemplate(transactions).apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW },
            ),
        )

    @Bean
    fun expectedErasureServices(props: ErasureProperties): ExpectedErasureServices = ExpectedErasureServices(props.expectedServices)

    @Bean
    fun identityOutboxRelay(
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        @Qualifier("identityStreamPublisher") publisher: CommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
        props: IdentityOutboxProperties,
    ): OutboxRelay =
        OutboxRelay(
            outbox,
            publisher,
            SpringTransactionRunner(TransactionTemplate(transactions)),
            clock,
            OutboxSettings(
                props.batchSize,
                Duration.ofSeconds(props.baseBackoffSeconds),
                Duration.ofSeconds(props.maxBackoffSeconds),
                Duration.ofDays(props.retentionDays),
            ),
        )

    @Bean
    fun erasureConfirmationListener(
        json: ObjectMapper,
        service: ErasureStatusService,
    ): ErasureConfirmationListener = ErasureConfirmationListener(json, service)
}

/** Calls the relay on a timer. */
class IdentityOutboxScheduler(
    private val relay: OutboxRelay,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.identity.outbox.interval-ms:2000}")
    fun tick() {
        relay.runOnce()
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.identity.outbox", name = ["relay-enabled"], havingValue = "true", matchIfMissing = true)
class IdentityOutboxSchedulingConfig {
    @Bean
    fun identityOutboxScheduler(relay: OutboxRelay): IdentityOutboxScheduler = IdentityOutboxScheduler(relay)
}

@Configuration
@ConditionalOnProperty(prefix = "taxfiller.identity.erasure", name = ["consumer-enabled"], havingValue = "true", matchIfMissing = true)
class ErasureConsumerConfig {
    @Bean
    fun erasureConfirmationConsumer(
        props: ErasureProperties,
        identity: IdentityProperties,
        listener: ErasureConfirmationListener,
    ): ErasureConfirmationConsumer =
        ErasureConfirmationConsumer(
            ConsumerRunner(
                identity.natsUrl,
                "identity-service-erasure",
                IdentityEvents.streamSpec,
                ConsumerSettings(ErasureEvents.STREAM, props.durable, ErasureEvents.ERASURE_COMPLETED),
                listener::onEvent,
            ),
        )
}
