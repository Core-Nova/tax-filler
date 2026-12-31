package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.event.AccountingEventRecorder
import bg.taxfiller.accounting.event.OutboxAccountingEventRecorder
import bg.taxfiller.accounting.event.OutboxScheduler
import bg.taxfiller.messaging.AccountingEvents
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
import com.fasterxml.jackson.databind.ObjectMapper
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

/** [TransactionRunner] over a transaction template (the relay's passes, and with `REQUIRES_NEW` the records of refusals). */
class TemplateTransactionRunner(
    private val template: TransactionTemplate,
) : TransactionRunner {
    @Suppress("UNCHECKED_CAST")
    override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
}

/**
 * The transactional outbox (`outbox_event`): accounting events and the access decision records (`audit.decision.v1`) are
 * written in the transaction of the change and published by the relay to the ACCOUNTING and AUDIT streams.
 */
@Configuration
class OutboxConfig {
    @Bean
    fun outboxStore(dataSource: DataSource): OutboxStore = JdbcOutboxStore(TransactionAwareDataSourceProxy(dataSource))

    @Bean
    fun accountingEventRecorder(
        outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): AccountingEventRecorder = OutboxAccountingEventRecorder(outbox, json, clock)

    /** Every access decision through the same outbox; a refusal in a transaction of its own (no business change to join). */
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
    fun outboxPublisher(props: AccountingProperties): CommandPublisher =
        JetStreamCommandPublisher(
            props.natsUrl,
            "accounting-service-outbox",
            AccountingEvents.streamSpec,
            listOf(AuditEvents.streamSpec, FirmErasureEvents.streamSpec),
        )

    @Bean
    fun outboxRelay(
        outbox: OutboxStore,
        publisher: CommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
        props: AccountingProperties,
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
@ConditionalOnProperty(prefix = "taxfiller.accounting.outbox", name = ["relay-enabled"], havingValue = "true", matchIfMissing = true)
class OutboxSchedulingConfig {
    @Bean
    fun outboxScheduler(relay: OutboxRelay): OutboxScheduler = OutboxScheduler(relay)
}
