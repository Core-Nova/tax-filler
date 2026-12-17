package bg.taxfiller.filing.config

import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.event.CaseHistoryRecorder
import bg.taxfiller.filing.event.OutboxCaseEventRecorder
import bg.taxfiller.filing.event.OutboxRelay
import bg.taxfiller.filing.event.OutboxScheduler
import bg.taxfiller.filing.event.OutboxSettings
import bg.taxfiller.filing.event.RequestActorRoleSource
import bg.taxfiller.filing.event.SealingCaseHistoryRecorder
import bg.taxfiller.filing.repository.CaseHistoryRepository
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.OutboxDecisionRecorder
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.authz.DecisionRecorder
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration

/** `taxfiller.filing.outbox`: the relay is on by default; tests switch it off and drive [OutboxRelay] themselves. */
@ConfigurationProperties("taxfiller.filing.outbox")
data class OutboxProperties(
    val relayEnabled: Boolean = true,
    val intervalMs: Long = 2000,
    val batchSize: Int = 50,
    val baseBackoffSeconds: Long = 5,
    val maxBackoffSeconds: Long = 900,
    val retentionDays: Long = 7,
)

/** [TransactionRunner] that always starts a new transaction (Spring `REQUIRES_NEW`), for records of refusals. */
class NewTransactionRunner(
    transactions: PlatformTransactionManager,
) : TransactionRunner {
    private val template =
        TransactionTemplate(transactions).apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW }

    @Suppress("UNCHECKED_CAST")
    override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
}

/** Wiring of the transactional outbox (I15) and of the access decision records written to it (PV08). */
@Configuration
@EnableConfigurationProperties(OutboxProperties::class)
class OutboxConfig {
    @Bean
    fun caseEventRecorder(
        outbox: OutboxRepository,
        json: ObjectMapper,
        clock: Clock,
    ): CaseEventRecorder = OutboxCaseEventRecorder(outbox, json, clock)

    /** The history of every change to a case (PV18): sealed values, written in the transaction of the change. */
    @Bean
    fun caseHistoryRecorder(
        history: CaseHistoryRepository,
        cipher: FieldCipher,
        json: ObjectMapper,
        clock: Clock,
    ): CaseHistoryRecorder = SealingCaseHistoryRecorder(history, cipher, json, clock, RequestActorRoleSource())

    /** Every access decision as `audit.decision.v1`, through the same outbox and relay as the case events. */
    @Bean
    fun decisionRecorder(
        outbox: OutboxRepository,
        transactions: PlatformTransactionManager,
    ): DecisionRecorder = OutboxDecisionRecorder(OutboxWriter(outbox::add), NewTransactionRunner(transactions))

    @Bean
    fun outboxRelay(
        outbox: OutboxRepository,
        @Qualifier("caseStreamPublisher") publisher: CommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
        props: OutboxProperties,
    ): OutboxRelay =
        OutboxRelay(
            outbox,
            publisher,
            TransactionTemplate(transactions),
            clock,
            OutboxSettings(
                props.batchSize,
                Duration.ofSeconds(props.baseBackoffSeconds),
                Duration.ofSeconds(props.maxBackoffSeconds),
                Duration.ofDays(props.retentionDays),
            ),
        )
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.filing.outbox", name = ["relay-enabled"], havingValue = "true", matchIfMissing = true)
class OutboxSchedulingConfig {
    @Bean
    fun outboxScheduler(relay: OutboxRelay): OutboxScheduler = OutboxScheduler(relay)
}
