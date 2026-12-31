package bg.taxfiller.notification.config

import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.notification.repository.NotificationErasure
import bg.taxfiller.records.FirmScope
import bg.taxfiller.records.erasure.ErasureParts
import bg.taxfiller.records.erasure.ErasurePolicy
import bg.taxfiller.records.erasure.ErasureRuns
import bg.taxfiller.records.erasure.FirmErasureLifecycle
import bg.taxfiller.records.erasure.FirmErasureListener
import bg.taxfiller.records.erasure.ScopeErasureService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock

/** V48 (ADR 0007): this service's side of the deletion of a firm or of a client group. */
@Configuration
class FirmErasureConfig {
    @Bean
    fun erasureParts(
        jdbc: JdbcClient,
        transactions: PlatformTransactionManager,
        outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): ErasureParts = ErasureParts(ErasureRuns(jdbc, json), TransactionTemplate(transactions), FirmScope(jdbc), outbox, json, clock)

    @Bean
    fun scopeErasureService(parts: ErasureParts): ScopeErasureService =
        ScopeErasureService(SERVICE, NotificationErasure.PLAN, ErasurePolicy.NOTHING_AGAINST, parts)

    @Bean
    fun firmErasureListener(
        erasure: ScopeErasureService,
        json: ObjectMapper,
    ): FirmErasureListener = FirmErasureListener(erasure, json)

    companion object {
        /** This service's name in identity-service's `FIRM_ERASURE_EXPECTED_SERVICES`. */
        const val SERVICE = "notification-service"
    }
}

/** The durable consumers of identity's three messages and the job that deletes. */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.notification.erasure", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class FirmErasureConsumerConfig {
    @Bean
    fun firmErasureLifecycle(
        props: NotificationProperties,
        listener: FirmErasureListener,
        erasure: ScopeErasureService,
    ): FirmErasureLifecycle = FirmErasureLifecycle(props.nats.url, FirmErasureConfig.SERVICE, DURABLES, listener, erasure)

    private companion object {
        val DURABLES =
            mapOf(
                FirmErasureEvents.REQUESTED to "notification-identity-firm-erasure-requested",
                FirmErasureEvents.FIRM_DELETED to "notification-identity-firm-deleted",
                FirmErasureEvents.CLIENT_DELETED to "notification-identity-firm-client-deleted",
            )
    }
}
