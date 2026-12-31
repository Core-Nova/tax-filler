package bg.taxfiller.compliance.config

import bg.taxfiller.compliance.event.ComplianceEventRecorder
import bg.taxfiller.compliance.event.OutboxComplianceEventRecorder
import bg.taxfiller.compliance.event.OutboxScheduler
import bg.taxfiller.compliance.event.SweepScheduler
import bg.taxfiller.compliance.service.IdExpiryService
import bg.taxfiller.compliance.service.RetentionService
import bg.taxfiller.compliance.service.ReviewReminderService
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.JdbcOutboxStore
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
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
 * The transactional outbox (`outbox_event`): compliance events, the access decision records (`audit.decision.v1`) and
 * the `notify.requested` commands of the re-review reminders are written in the transaction of the change and published
 * by the relay to the COMPLIANCE, AUDIT and NOTIFY streams.
 */
@Configuration
class OutboxConfig {
    @Bean
    fun outboxStore(dataSource: DataSource): OutboxStore = JdbcOutboxStore(TransactionAwareDataSourceProxy(dataSource))

    @Bean
    fun complianceEventRecorder(
        outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): ComplianceEventRecorder = OutboxComplianceEventRecorder(outbox, json, clock)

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
    fun outboxPublisher(props: ComplianceProperties): CommandPublisher =
        JetStreamCommandPublisher(
            props.natsUrl,
            "compliance-service-outbox",
            ComplianceEvents.streamSpec,
            listOf(AuditEvents.streamSpec, FirmErasureEvents.streamSpec, NotifyContract.streamSpec),
        )

    @Bean
    fun outboxRelay(
        outbox: OutboxStore,
        publisher: CommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
        props: ComplianceProperties,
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
@ConditionalOnProperty(prefix = "taxfiller.compliance.outbox", name = ["relay-enabled"], havingValue = "true", matchIfMissing = true)
class OutboxSchedulingConfig {
    @Bean
    fun outboxScheduler(relay: OutboxRelay): OutboxScheduler = OutboxScheduler(relay)
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.compliance.sweep", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class SweepSchedulingConfig {
    @Bean
    fun sweepScheduler(
        reminders: ReviewReminderService,
        retention: RetentionService,
        idExpiry: IdExpiryService,
        props: ComplianceProperties,
    ): SweepScheduler = SweepScheduler(reminders, retention, idExpiry, props.sweep.batchSize)
}
