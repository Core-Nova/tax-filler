package bg.taxfiller.audit.config

import bg.taxfiller.audit.event.OutboxScheduler
import bg.taxfiller.audit.repository.AuditErasure
import bg.taxfiller.audit.repository.JdbcFirmRecordRepository
import bg.taxfiller.audit.service.FirmTrailPolicy
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.JdbcOutboxStore
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.records.FirmScope
import bg.taxfiller.records.erasure.ErasureParts
import bg.taxfiller.records.erasure.ErasureRuns
import bg.taxfiller.records.erasure.FirmErasureLifecycle
import bg.taxfiller.records.erasure.FirmErasureListener
import bg.taxfiller.records.erasure.ScopeErasureService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.TransactionAwareDataSourceProxy
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import javax.sql.DataSource

/** V48 (ADR 0007): this service's side of the deletion of a firm or of a client group: it keeps the trail and says so. */
@Configuration
class FirmErasureConfig {
    @Bean
    fun outboxStore(dataSource: DataSource): OutboxStore = JdbcOutboxStore(TransactionAwareDataSourceProxy(dataSource))

    @Bean
    fun erasureParts(
        jdbc: JdbcClient,
        transactions: PlatformTransactionManager,
        outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): ErasureParts = ErasureParts(ErasureRuns(jdbc, json), TransactionTemplate(transactions), FirmScope(jdbc), outbox, json, clock)

    @Bean
    fun scopeErasureService(
        jdbc: JdbcClient,
        props: AuditProperties,
        parts: ErasureParts,
    ): ScopeErasureService =
        ScopeErasureService(SERVICE, AuditErasure.PLAN, FirmTrailPolicy(JdbcFirmRecordRepository(jdbc), props.retentionYears), parts)

    @Bean
    fun firmErasureListener(
        erasure: ScopeErasureService,
        json: ObjectMapper,
    ): FirmErasureListener = FirmErasureListener(erasure, json)

    companion object {
        /** This service's name in identity-service's `FIRM_ERASURE_EXPECTED_SERVICES`. */
        const val SERVICE = "audit-service"
    }
}

/** The durable consumers of identity's three messages, the job behind them and the relay of the answers. */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.audit.nats", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class FirmErasureConsumerConfig {
    @Bean
    fun firmErasureLifecycle(
        props: AuditProperties,
        listener: FirmErasureListener,
        erasure: ScopeErasureService,
    ): FirmErasureLifecycle = FirmErasureLifecycle(props.nats.url, FirmErasureConfig.SERVICE, DURABLES, listener, erasure)

    @Bean(destroyMethod = "close")
    fun outboxPublisher(props: AuditProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.nats.url, "audit-service-outbox", FirmErasureEvents.streamSpec)

    @Bean
    fun outboxRelay(
        outbox: OutboxStore,
        publisher: JetStreamCommandPublisher,
        transactions: PlatformTransactionManager,
        clock: Clock,
    ): OutboxRelay = OutboxRelay(outbox, publisher, SpringTransactionRunner(TransactionTemplate(transactions)), clock)

    @Bean
    fun outboxScheduler(relay: OutboxRelay): OutboxScheduler = OutboxScheduler(relay)

    private companion object {
        val DURABLES =
            mapOf(
                FirmErasureEvents.REQUESTED to "audit-identity-firm-erasure-requested",
                FirmErasureEvents.FIRM_DELETED to "audit-identity-firm-deleted",
                FirmErasureEvents.CLIENT_DELETED to "audit-identity-firm-client-deleted",
            )
    }
}
