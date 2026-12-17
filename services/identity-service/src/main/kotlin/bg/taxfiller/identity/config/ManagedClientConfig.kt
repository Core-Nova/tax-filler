package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.GrantEventRecorder
import bg.taxfiller.identity.event.OutboxTaxpayerEventRecorder
import bg.taxfiller.identity.event.TaxpayerEventRecorder
import bg.taxfiller.identity.repository.ClientClaimRepository
import bg.taxfiller.identity.repository.DelegationGrantRepository
import bg.taxfiller.identity.repository.JdbcClientClaimRepository
import bg.taxfiller.identity.repository.JdbcManagedClientRepository
import bg.taxfiller.identity.repository.ManagedClientRepository
import bg.taxfiller.identity.service.ClaimStores
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock

/** Wiring of the managed clients and their claim (AC06): the two tables, the taxpayer events and the claim's stores. */
@Configuration
class ManagedClientConfig {
    @Bean
    fun managedClientRepository(jdbc: JdbcClient): ManagedClientRepository = JdbcManagedClientRepository(jdbc)

    @Bean
    fun clientClaimRepository(jdbc: JdbcClient): ClientClaimRepository = JdbcClientClaimRepository(jdbc)

    @Bean
    fun taxpayerEventRecorder(
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): TaxpayerEventRecorder = OutboxTaxpayerEventRecorder(outbox, json, clock)

    @Bean
    fun claimStores(
        clients: ManagedClientRepository,
        claims: ClientClaimRepository,
        grants: DelegationGrantRepository,
        grantEvents: GrantEventRecorder,
        taxpayerEvents: TaxpayerEventRecorder,
    ): ClaimStores = ClaimStores(clients, claims, grants, grantEvents, taxpayerEvents)
}
