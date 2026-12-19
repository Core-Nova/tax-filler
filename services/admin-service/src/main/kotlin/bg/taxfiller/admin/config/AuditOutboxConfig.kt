package bg.taxfiller.admin.config

import bg.taxfiller.admin.event.AuditOutboxScheduler
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.IdentityEvents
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

/** [TransactionRunner] on Spring's transaction manager. */
class SpringTransactionRunner(
    private val template: TransactionTemplate,
) : TransactionRunner {
    @Suppress("UNCHECKED_CAST")
    override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
}

/**
 * PV08: admin-service had no outbox; its staff calls are the ones the audit trail must never miss, so it gets the
 * `outbox_event` table (V3), the shared [JdbcOutboxStore] and relay, and writes every access decision there.
 */
@Configuration
class AuditOutboxConfig {
    @Bean
    fun outboxStore(dataSource: DataSource): OutboxStore = JdbcOutboxStore(TransactionAwareDataSourceProxy(dataSource))

    /** Every access decision as `audit.decision.v1`; refusals in a transaction of their own. */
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

    /** Publishes on the AUDIT stream (decisions) and the IDENTITY stream (`user.erasure_completed`), creating them if missing. Connects on first use. */
    @Bean(destroyMethod = "close")
    fun auditStreamPublisher(props: AdminProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.nats.url, "admin-service-audit", AuditEvents.streamSpec, listOf(IdentityEvents.streamSpec))

    @Bean
    fun outboxRelay(
        outbox: OutboxStore,
        publisher: JetStreamCommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
    ): OutboxRelay = OutboxRelay(outbox, publisher, SpringTransactionRunner(TransactionTemplate(transactions)), clock)
}

/** The relay runs only with NATS on (`taxfiller.admin.nats.enabled`, off in tests). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.admin.nats", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class AuditOutboxSchedulingConfig {
    @Bean
    fun auditOutboxScheduler(relay: OutboxRelay): AuditOutboxScheduler = AuditOutboxScheduler(relay)
}
