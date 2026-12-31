package bg.taxfiller.billing.config

import bg.taxfiller.billing.repository.BillingErasure
import bg.taxfiller.billing.repository.JdbcOpenMoneyReader
import bg.taxfiller.billing.service.BillingErasurePolicy
import bg.taxfiller.messaging.FirmErasureEvents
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
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock

/** V48 (ADR 0007): this service's side of the deletion of a firm or of a client group. */
@Configuration
class FirmErasureConfig {
    @Bean
    fun erasureParts(
        jdbc: JdbcClient,
        tx: TransactionTemplate,
        outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): ErasureParts = ErasureParts(ErasureRuns(jdbc, json), tx, FirmScope(jdbc), outbox, json, clock)

    @Bean
    fun scopeErasureService(
        parts: ErasureParts,
        jdbc: JdbcClient,
        props: BillingProperties,
        clock: Clock,
    ): ScopeErasureService =
        ScopeErasureService(
            SERVICE,
            BillingErasure.PLAN,
            BillingErasurePolicy(JdbcOpenMoneyReader(jdbc), props.erasure.invoiceYears, props.erasure.zone, clock),
            parts,
        )

    @Bean
    fun firmErasureListener(
        erasure: ScopeErasureService,
        json: ObjectMapper,
    ): FirmErasureListener = FirmErasureListener(erasure, json)

    companion object {
        /** This service's name in identity-service's `FIRM_ERASURE_EXPECTED_SERVICES`. */
        const val SERVICE = "billing-service"
    }
}

/** The durable consumers of identity's three messages and the job that deletes. */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.billing", name = ["consumers-enabled"], havingValue = "true", matchIfMissing = true)
class FirmErasureConsumerConfig {
    @Bean
    fun firmErasureLifecycle(
        props: BillingProperties,
        listener: FirmErasureListener,
        erasure: ScopeErasureService,
    ): FirmErasureLifecycle = FirmErasureLifecycle(props.natsUrl, FirmErasureConfig.SERVICE, DURABLES, listener, erasure)

    private companion object {
        val DURABLES =
            mapOf(
                FirmErasureEvents.REQUESTED to "billing-identity-firm-erasure-requested",
                FirmErasureEvents.FIRM_DELETED to "billing-identity-firm-deleted",
                FirmErasureEvents.CLIENT_DELETED to "billing-identity-firm-client-deleted",
            )
    }
}
