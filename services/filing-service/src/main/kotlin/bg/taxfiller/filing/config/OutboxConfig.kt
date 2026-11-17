package bg.taxfiller.filing.config

import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.event.OutboxCaseEventRecorder
import bg.taxfiller.filing.event.OutboxRelay
import bg.taxfiller.filing.event.OutboxScheduler
import bg.taxfiller.filing.event.OutboxSettings
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.messaging.CommandPublisher
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.transaction.PlatformTransactionManager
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

/** Wiring of the transactional outbox (I15). */
@Configuration
@EnableConfigurationProperties(OutboxProperties::class)
class OutboxConfig {
    @Bean
    fun caseEventRecorder(
        outbox: OutboxRepository,
        json: ObjectMapper,
        clock: Clock,
    ): CaseEventRecorder = OutboxCaseEventRecorder(outbox, json, clock)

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
