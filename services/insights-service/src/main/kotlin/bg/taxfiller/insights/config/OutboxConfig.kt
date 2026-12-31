package bg.taxfiller.insights.config

import bg.taxfiller.insights.event.OutboxScheduler
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.JdbcOutboxStore
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.OutboxDecisionRecorder
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxSettings
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.authz.DecisionRecorder
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.datasource.TransactionAwareDataSourceProxy
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration
import javax.sql.DataSource

/** [TransactionRunner] over a transaction template (the relay's passes and the decision records). */
class TemplateTransactionRunner(
    private val template: TransactionTemplate,
) : TransactionRunner {
    @Suppress("UNCHECKED_CAST")
    override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
}

/**
 * The transactional outbox (`outbox_event`): the service publishes no events of its own, only the access decision
 * records (`audit.decision.v1`), each written in a transaction of its own and published by the relay to AUDIT.
 */
@Configuration
class OutboxConfig {
    @Bean
    fun outboxStore(dataSource: DataSource): OutboxStore = JdbcOutboxStore(TransactionAwareDataSourceProxy(dataSource))

    @Bean
    fun decisionRecorder(
        outbox: OutboxStore,
        transactions: PlatformTransactionManager,
    ): DecisionRecorder {
        val ownTransaction =
            TransactionTemplate(
                transactions,
            ).apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW }
        return OutboxDecisionRecorder(outbox, TemplateTransactionRunner(ownTransaction))
    }

    @Bean
    fun outboxPublisher(props: InsightsProperties): CommandPublisher =
        JetStreamCommandPublisher(props.natsUrl, "insights-service-outbox", AuditEvents.streamSpec, listOf(FirmErasureEvents.streamSpec))

    @Bean
    fun outboxRelay(
        outbox: OutboxStore,
        publisher: CommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
        props: InsightsProperties,
    ): OutboxRelay =
        OutboxRelay(
            outbox,
            publisher,
            TemplateTransactionRunner(TransactionTemplate(transactions)),
            clock,
            OutboxSettings(
                props.outbox.batchSize,
                Duration.ofSeconds(props.outbox.baseBackoffSeconds),
                Duration.ofSeconds(props.outbox.maxBackoffSeconds),
                Duration.ofDays(props.outbox.retentionDays),
            ),
        )
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.insights.outbox", name = ["relay-enabled"], havingValue = "true", matchIfMissing = true)
class OutboxSchedulingConfig {
    @Bean
    fun outboxScheduler(relay: OutboxRelay): OutboxScheduler = OutboxScheduler(relay)
}
