package bg.taxfiller.engine.config

import bg.taxfiller.engine.event.AuditOutboxScheduler
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.JdbcOutboxStore
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.OutboxDecisionRecorder
import bg.taxfiller.messaging.OutboxRelay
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
import javax.sql.DataSource

/** [TransactionRunner] over a transaction template (the relay's passes and the decision records). */
class TemplateTransactionRunner(
    private val template: TransactionTemplate,
) : TransactionRunner {
    @Suppress("UNCHECKED_CAST")
    override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
}

/**
 * The transactional outbox (`outbox_event`, CY07): the admin endpoints of the pack registry are staff calls, whose
 * access decisions must reach the audit trail (PV08; without a recorder they would be refused with 503
 * `audit_unavailable`). The engine publishes no events of its own, only these `audit.decision.v1` records.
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
            TransactionTemplate(transactions).apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW }
        return OutboxDecisionRecorder(outbox, TemplateTransactionRunner(ownTransaction))
    }

    /** Publishes on the AUDIT stream, creating it if it is missing. Connects on first use. */
    @Bean(destroyMethod = "close")
    fun outboxPublisher(props: RegistryProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.natsUrl, "tax-engine-outbox", AuditEvents.streamSpec)

    @Bean
    fun outboxRelay(
        outbox: OutboxStore,
        publisher: CommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
    ): OutboxRelay = OutboxRelay(outbox, publisher, TemplateTransactionRunner(TransactionTemplate(transactions)), clock)
}

/** The relay runs only when `taxfiller.engine.registry.outbox.relay-enabled` is on (off in tests). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.engine.registry.outbox", name = ["relay-enabled"], havingValue = "true", matchIfMissing = true)
class OutboxSchedulingConfig {
    @Bean
    fun auditOutboxScheduler(relay: OutboxRelay): AuditOutboxScheduler = AuditOutboxScheduler(relay)
}
