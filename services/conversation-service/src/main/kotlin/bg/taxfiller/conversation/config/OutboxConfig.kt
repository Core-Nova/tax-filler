package bg.taxfiller.conversation.config

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.event.MailScheduleScheduler
import bg.taxfiller.conversation.event.OutboxConversationEventRecorder
import bg.taxfiller.conversation.event.OutboxScheduler
import bg.taxfiller.conversation.event.SnoozeScheduler
import bg.taxfiller.conversation.service.MailSendService
import bg.taxfiller.conversation.service.SnoozeSweepService
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.ConversationEvents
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
 * The transactional outbox (`outbox_event`): conversation events, the commands `notify.requested` (mentions, chat) and
 * `work.create_task` (triage `to-task`) and the access decision records (`audit.decision.v1`) are written in the
 * transaction of the change and published by the relay to the CONVERSATION, NOTIFY, WORK and AUDIT streams.
 */
@Configuration
class OutboxConfig {
    @Bean
    fun outboxStore(dataSource: DataSource): OutboxStore = JdbcOutboxStore(TransactionAwareDataSourceProxy(dataSource))

    @Bean
    fun conversationEventRecorder(
        outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): ConversationEventRecorder = OutboxConversationEventRecorder(outbox, json, clock)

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
    fun outboxPublisher(props: ConversationProperties): CommandPublisher =
        JetStreamCommandPublisher(
            props.natsUrl,
            "conversation-service-outbox",
            ConversationEvents.streamSpec,
            listOf(
                AuditEvents.streamSpec,
                FirmErasureEvents.streamSpec,
                NotifyContract.streamSpec,
                SearchEvents.streamSpec,
                WorkEvents.streamSpec,
            ),
        )

    @Bean
    fun outboxRelay(
        outbox: OutboxStore,
        publisher: CommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
        props: ConversationProperties,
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
@ConditionalOnProperty(prefix = "taxfiller.conversation.outbox", name = ["relay-enabled"], havingValue = "true", matchIfMissing = true)
class OutboxSchedulingConfig {
    @Bean
    fun outboxScheduler(relay: OutboxRelay): OutboxScheduler = OutboxScheduler(relay)
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.conversation.snooze", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class SnoozeSchedulingConfig {
    @Bean
    fun snoozeScheduler(
        sweep: SnoozeSweepService,
        props: ConversationProperties,
    ): SnoozeScheduler = SnoozeScheduler(sweep, props.snooze.batchSize)
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.conversation.mail", name = ["schedule-enabled"], havingValue = "true", matchIfMissing = true)
class MailScheduleConfig {
    @Bean
    fun mailScheduleScheduler(
        sending: MailSendService,
        props: ConversationProperties,
    ): MailScheduleScheduler = MailScheduleScheduler(sending, props.mail.batchSize)
}
