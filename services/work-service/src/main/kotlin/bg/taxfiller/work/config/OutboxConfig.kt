package bg.taxfiller.work.config

import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.JdbcOutboxStore
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.OutboxDecisionRecorder
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxSettings
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.SearchEvents
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.work.event.AutomationScheduler
import bg.taxfiller.work.event.OutboxScheduler
import bg.taxfiller.work.event.OutboxWorkEventRecorder
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.repository.PortalDirectory
import bg.taxfiller.work.service.AutomationEngine
import bg.taxfiller.work.service.RecordStore
import bg.taxfiller.work.service.ResponsibleMember
import bg.taxfiller.work.service.WorkEventObservers
import bg.taxfiller.work.service.WorkNoticePorts
import bg.taxfiller.work.service.WorkNotices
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
 * The transactional outbox (`outbox_event`): work events and the access decision records (`audit.decision.v1`) are
 * written in the transaction of the change and published by the relay to the WORK and AUDIT streams, and the command
 * `notify.requested` (reminders, notices, automations) to NOTIFY.
 */
@Configuration
class OutboxConfig {
    @Bean
    fun outboxStore(dataSource: DataSource): OutboxStore = JdbcOutboxStore(TransactionAwareDataSourceProxy(dataSource))

    /** The notices that follow from a work event itself (AX11). */
    @Bean
    fun workNotices(
        ports: WorkNoticePorts,
        json: ObjectMapper,
        clock: Clock,
    ): WorkNotices = WorkNotices(ports, json, clock)

    @Bean
    fun workNoticePorts(
        store: RecordStore,
        portal: PortalDirectory,
        responsible: ResponsibleMember,
        outbox: OutboxStore,
    ): WorkNoticePorts = WorkNoticePorts(store, portal, responsible, outbox)

    /** Every work event is also offered to the notices and the automations, in the transaction of the change. */
    @Bean
    fun workEventObservers(
        notices: WorkNotices,
        automations: AutomationEngine,
    ): WorkEventObservers = WorkEventObservers(listOf(notices, automations))

    @Bean
    fun workEventRecorder(
        outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
        observers: WorkEventObservers,
    ): WorkEventRecorder = OutboxWorkEventRecorder(outbox, json, clock, observers)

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
    fun outboxPublisher(props: WorkProperties): CommandPublisher =
        JetStreamCommandPublisher(
            props.natsUrl,
            "work-service-outbox",
            WorkEvents.streamSpec,
            listOf(AuditEvents.streamSpec, FirmErasureEvents.streamSpec, NotifyContract.streamSpec, SearchEvents.streamSpec),
        )

    @Bean
    fun outboxRelay(
        outbox: OutboxStore,
        publisher: CommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
        props: WorkProperties,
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
@ConditionalOnProperty(prefix = "taxfiller.work.outbox", name = ["relay-enabled"], havingValue = "true", matchIfMissing = true)
class OutboxSchedulingConfig {
    @Bean
    fun outboxScheduler(relay: OutboxRelay): OutboxScheduler = OutboxScheduler(relay)
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.work.automations", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class AutomationSchedulingConfig {
    @Bean
    fun automationScheduler(
        engine: AutomationEngine,
        props: WorkProperties,
    ): AutomationScheduler = AutomationScheduler(engine, props.automations.batchSize)
}
