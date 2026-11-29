package bg.taxfiller.submission.config

import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.JdbcOutboxStore
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.OutboxDecisionRecorder
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.submission.event.ErasureEventRecorder
import bg.taxfiller.submission.event.OutboxErasureEventRecorder
import bg.taxfiller.submission.event.OutboxScheduler
import bg.taxfiller.submission.event.UserDeletedConsumer
import bg.taxfiller.submission.event.UserDeletedListener
import bg.taxfiller.submission.repository.ErasureRepository
import bg.taxfiller.submission.repository.JdbcErasureRepository
import bg.taxfiller.submission.service.UserErasureService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.TransactionAwareDataSourceProxy
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import javax.sql.DataSource

/** [TransactionRunner] on Spring's transaction manager. */
class SpringTransactionRunner(
    private val template: TransactionTemplate,
) : TransactionRunner {
    @Suppress("UNCHECKED_CAST")
    override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
}

/** Wiring of the erasure of a deleted account (M14): repository, outbox, relay and the `user.deleted` consumer. */
@Configuration
class ErasureConfig {
    @Bean
    fun erasureRepository(jdbc: JdbcClient): ErasureRepository = JdbcErasureRepository(jdbc)

    @Bean
    fun outboxStore(dataSource: DataSource): OutboxStore = JdbcOutboxStore(TransactionAwareDataSourceProxy(dataSource))

    @Bean
    fun erasureEventRecorder(
        outbox: OutboxStore,
        json: ObjectMapper,
    ): ErasureEventRecorder = OutboxErasureEventRecorder(outbox, json)

    /** Every access decision as `audit.decision.v1` through the outbox (PV08); refusals in a transaction of their own. */
    @Bean
    fun decisionRecorder(
        outbox: OutboxStore,
        transactions: PlatformTransactionManager,
    ): DecisionRecorder =
        OutboxDecisionRecorder(
            outbox,
            SpringTransactionRunner(
                TransactionTemplate(transactions).apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW },
            ),
        )

    /**
     * Publishes on the IDENTITY stream (`user.>`), creating it if it is missing, and on AUDIT for the decision records.
     * Connects on first use.
     */
    @Bean(destroyMethod = "close")
    fun identityStreamPublisher(props: SubmissionProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.natsUrl, "submission-service-erasure", IdentityEvents.streamSpec, listOf(AuditEvents.streamSpec))

    @Bean
    fun outboxRelay(
        outbox: OutboxStore,
        publisher: CommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
    ): OutboxRelay = OutboxRelay(outbox, publisher, SpringTransactionRunner(TransactionTemplate(transactions)), clock)

    @Bean
    fun userDeletedListener(
        json: ObjectMapper,
        service: UserErasureService,
    ): UserDeletedListener = UserDeletedListener(json, service)

    @Bean
    fun userDeletedConsumer(
        props: SubmissionProperties,
        listener: UserDeletedListener,
    ): UserDeletedConsumer =
        UserDeletedConsumer(
            props.consumerEnabled,
            ConsumerRunner(
                props.natsUrl,
                "submission-service-erasure",
                IdentityEvents.streamSpec,
                ConsumerSettings(ErasureEvents.STREAM, "${props.consumerPrefix}-user-deleted", ErasureEvents.USER_DELETED),
                listener::onEvent,
            ),
        )
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.submission.outbox", name = ["relay-enabled"], havingValue = "true", matchIfMissing = true)
class OutboxSchedulingConfig {
    @Bean
    fun outboxScheduler(relay: OutboxRelay): OutboxScheduler = OutboxScheduler(relay)
}
