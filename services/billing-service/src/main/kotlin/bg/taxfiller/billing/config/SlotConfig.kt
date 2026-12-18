package bg.taxfiller.billing.config

import bg.taxfiller.billing.client.IdentityWorkspaceMembership
import bg.taxfiller.billing.model.BearerTokenSource
import bg.taxfiller.billing.model.SlotStore
import bg.taxfiller.billing.repository.JdbcSlotRepository
import bg.taxfiller.billing.service.FirmTransactions
import bg.taxfiller.billing.service.SlotCounter
import bg.taxfiller.billing.service.SlotFactsAccess
import bg.taxfiller.billing.service.SlotService
import bg.taxfiller.contracts.identity.IdentityRestClient
import bg.taxfiller.security.Principal
import bg.taxfiller.security.WorkspaceMembership
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.web.authz.SubjectResolver
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Duration

/**
 * Wiring of the client slots (AC08): the tables, the cached counter, and the subject of a request with its `ws` kept only
 * when identity-service confirms the caller belongs to that workspace ([Subjects.ofVerified]).
 */
@Configuration
class SlotConfig {
    @Bean
    fun slotStore(jdbc: JdbcClient): SlotStore = JdbcSlotRepository(jdbc)

    @Bean
    fun slotCounter(
        store: SlotStore,
        transactions: FirmTransactions,
        clock: Clock,
        props: BillingProperties,
    ): SlotCounter = SlotCounter(store, transactions, clock, Duration.ofSeconds(props.slots.counterTtlSeconds))

    @Bean
    fun slotService(
        store: SlotStore,
        transactions: FirmTransactions,
        counter: SlotCounter,
        clock: Clock,
    ): SlotService = SlotService(store, transactions, counter, clock)

    /** `slots.read` on the facts route, custodian tokens included (AC06). */
    @Bean
    fun slotFactsAccess(
        guard: PermissionGuard,
        membership: WorkspaceMembership,
    ): SlotFactsAccess = SlotFactsAccess(guard, membership)

    /** Identity owns membership; billing asks it with the caller's token and remembers a yes for a minute. */
    @Bean
    fun workspaceMembership(
        props: BillingProperties,
        tokens: BearerTokenSource,
        clock: Clock,
    ): WorkspaceMembership =
        IdentityWorkspaceMembership(
            IdentityRestClient(RestClient.builder().baseUrl(props.identityUrl.trimEnd('/')).build()),
            tokens,
            clock,
            Duration.ofSeconds(props.slots.membershipTtlSeconds),
        )

    @Bean
    fun subjectResolver(membership: WorkspaceMembership): SubjectResolver =
        SubjectResolver { request ->
            (request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal)?.let { Subjects.ofVerified(it, membership) }
        }
}
