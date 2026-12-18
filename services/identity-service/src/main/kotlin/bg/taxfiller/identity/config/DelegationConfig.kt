package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.GrantEventRecorder
import bg.taxfiller.identity.event.OutboxGrantEventRecorder
import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.repository.DelegationGrantRepository
import bg.taxfiller.identity.repository.DelegationInvitationRepository
import bg.taxfiller.identity.repository.JdbcTaxpayerRepository
import bg.taxfiller.identity.service.CustodianTokenService
import bg.taxfiller.identity.service.DelegatedTokenService
import bg.taxfiller.identity.service.DelegationGrantService
import bg.taxfiller.identity.service.DelegationInvitationService
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.security.authz.DecisionAudit
import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.security.authz.RevokedGrants
import bg.taxfiller.web.authz.FirmFacts
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationService
import java.time.Clock
import java.util.UUID

/**
 * Wiring of delegation (PV10): grant events through the outbox, the invitation records for `@Requires`, the decision
 * function with identity's own knowledge of ended grants, and the token exchange provider (grants, and custodians: AC05).
 */
@Configuration
class DelegationConfig {
    @Bean
    fun grantEventRecorder(
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): GrantEventRecorder = OutboxGrantEventRecorder(outbox, json, clock)

    /**
     * identity-service owns the grants, so its decisions (and `POST /v1/authz/check`) see a revocation at once: a grant
     * ended before its planned end counts as revoked for every token that still carries it. Firm decisions read the
     * memberships ([FirmFacts], AX04), so a deactivated member is refused at once too.
     */
    @Bean
    fun permissionGuard(
        decider: PolicyDecider,
        clock: Clock,
        audit: DecisionAudit,
        grants: DelegationGrantRepository,
        firmFacts: FirmFacts,
    ): PermissionGuard =
        PermissionGuard(decider, clock, RevokedGrants { grants.endedEarlyIds(clock.instant()) }, audit, firmFacts = firmFacts)

    /**
     * Invitations for `@Requires(resource = "invitation")`, owned by the client who sent them, and accounts for the staff
     * routes on one account (`resource = "account"`, O02), owned by that account.
     */
    @Bean
    fun delegationRecords(invitations: DelegationInvitationRepository): ResourceOwnerLoader =
        IdentityRecordLoader(
            mapOf(
                InvitationOwnerLoader.INVITATION to InvitationOwnerLoader(invitations),
                ResourceTypes.ACCOUNT to AccountOwnerLoader(),
            ),
        )

    /**
     * What the token exchange needs besides its service. The provider itself is built in `SecurityConfig` and is never a
     * bean: a single `AuthenticationProvider` bean would replace the sign-in form's user-details authentication. The
     * token times come from the wall clock, as Spring Authorization Server's own tokens do (decoders check them against it);
     * the grant decisions use the service's clock.
     */
    @Bean
    fun tokenExchangeTools(
        deciders: ExchangeDeciders,
        decoder: JwtDecoder,
        encoder: JwtEncoder,
        authorizations: OAuth2AuthorizationService,
        tiers: AccountTierRepository,
    ): TokenExchangeTools = TokenExchangeTools(deciders, decoder, encoder, authorizations, Clock.systemUTC(), tiers)

    /** The services deciding an exchange: under a grant (PV10) or as a custodian (AC05). */
    @Bean
    fun exchangeDeciders(
        grants: DelegatedTokenService,
        custodians: CustodianTokenService,
    ): ExchangeDeciders = ExchangeDeciders(grants, custodians)

    /**
     * The taxpayers (AC01) and, as the same bean, the custody of managed taxpayers the custodian exchange reads (AC05): a
     * managed taxpayer not archived and not claimed is held by its workspace. AC06 writes the managed ones.
     */
    @Bean
    fun taxpayerRepository(jdbc: JdbcClient): JdbcTaxpayerRepository = JdbcTaxpayerRepository(jdbc)
}

/** Loads an invitation by its id for the permission check; 404 `invitation_not_found` when there is none. */
class InvitationOwnerLoader(
    private val invitations: DelegationInvitationRepository,
) : ResourceOwnerLoader {
    override fun load(
        type: String,
        id: String,
    ): OwnedResource? {
        if (type != INVITATION) return null
        val invitation = runCatching { UUID.fromString(id) }.getOrNull()?.let { invitations.findById(it) } ?: return null
        return OwnedResource(Resource(INVITATION, invitation.id.toString(), owner = invitation.clientUserId.toString()))
    }

    override fun notFoundCode(type: String): String = DelegationInvitationService.INVITATION_NOT_FOUND

    companion object {
        const val INVITATION = "invitation"
    }
}

/** Marks ended grants as expired on a timer, every replica; `for update skip locked` keeps them from doing the same row. */
class GrantExpiryJob(
    private val grants: DelegationGrantService,
) {
    private val log = LoggerFactory.getLogger(GrantExpiryJob::class.java)

    @Scheduled(fixedDelayString = "\${taxfiller.identity.delegation.expiry-interval:PT5M}", initialDelayString = "PT1M")
    fun tick() {
        try {
            grants.expireDue()
        } catch (e: Exception) {
            log.warn("grant expiry failed error={}", e.javaClass.simpleName)
        }
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.identity.delegation", name = ["expiry-enabled"], havingValue = "true", matchIfMissing = true)
class GrantExpiryConfig {
    @Bean
    fun grantExpiryJob(grants: DelegationGrantService): GrantExpiryJob = GrantExpiryJob(grants)
}
