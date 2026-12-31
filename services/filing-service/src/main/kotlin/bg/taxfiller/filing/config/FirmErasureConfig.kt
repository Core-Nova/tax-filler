package bg.taxfiller.filing.config

import bg.taxfiller.filing.repository.FilingErasure
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.filing.service.FirmErasurePolicy
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.OutboxWriter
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
        outbox: OutboxRepository,
        json: ObjectMapper,
        clock: Clock,
    ): ErasureParts =
        ErasureParts(ErasureRuns(jdbc, json), TransactionTemplate(transactions), FirmScope(jdbc), OutboxWriter(outbox::add), json, clock)

    @Bean
    fun scopeErasureService(
        policy: FirmErasurePolicy,
        parts: ErasureParts,
    ): ScopeErasureService = ScopeErasureService(SERVICE, FilingErasure.PLAN, policy, parts)

    @Bean
    fun firmErasureListener(
        erasure: ScopeErasureService,
        json: ObjectMapper,
    ): FirmErasureListener = FirmErasureListener(erasure, json)

    companion object {
        /** This service's name in identity-service's `FIRM_ERASURE_EXPECTED_SERVICES`. */
        const val SERVICE = "filing-service"
    }
}

/** The durable consumers of identity's three messages and the job that deletes. */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.filing", name = ["consumer-enabled"], havingValue = "true", matchIfMissing = true)
class FirmErasureConsumerConfig {
    @Bean
    fun firmErasureLifecycle(
        props: FilingProperties,
        listener: FirmErasureListener,
        erasure: ScopeErasureService,
    ): FirmErasureLifecycle = FirmErasureLifecycle(props.natsUrl, FirmErasureConfig.SERVICE, DURABLES, listener, erasure)

    private companion object {
        val DURABLES =
            mapOf(
                FirmErasureEvents.REQUESTED to "filing-identity-firm-erasure-requested",
                FirmErasureEvents.FIRM_DELETED to "filing-identity-firm-deleted",
                FirmErasureEvents.CLIENT_DELETED to "filing-identity-firm-client-deleted",
            )
    }
}
