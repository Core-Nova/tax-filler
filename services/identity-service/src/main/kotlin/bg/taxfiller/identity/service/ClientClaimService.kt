package bg.taxfiller.identity.service

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.UserRepository
import bg.taxfiller.identity.UserService
import bg.taxfiller.identity.entity.ManagedClientEntity
import bg.taxfiller.identity.event.GrantEventRecorder
import bg.taxfiller.identity.event.TaxpayerEventRecorder
import bg.taxfiller.identity.event.TaxpayerEvents
import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.identity.model.ClaimOutcome
import bg.taxfiller.identity.model.ClaimSignUp
import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.EmailHashes
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.GrantStatus
import bg.taxfiller.identity.model.GrantTerms
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.model.SignUpConsentRecorder
import bg.taxfiller.identity.repository.ClientClaimRepository
import bg.taxfiller.identity.repository.DelegationGrantRepository
import bg.taxfiller.identity.repository.ManagedClientRepository
import bg.taxfiller.security.Scopes
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.dao.DuplicateKeyException
import org.springframework.http.HttpStatus
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/** What the claim writes besides the account: the client rows, the links, the grant and the events. */
data class ClaimStores(
    val clients: ManagedClientRepository,
    val claims: ClientClaimRepository,
    val grants: DelegationGrantRepository,
    val grantEvents: GrantEventRecorder,
    val taxpayerEvents: TaxpayerEventRecorder,
)

/**
 * The claim by sign-up (AC06): a managed client opens the link the workspace sent and creates their account. The code
 * proves the mailbox, so the address must be the invited one and the account starts verified. **The account's id is the
 * managed taxpayer's id**, and the taxpayer row becomes the account's own (`self`): AC01's "own taxpayer id = account
 * id" holds, the token's `sub` names every case and document the workspace made, and nothing in filing- or
 * document-service is moved or re-keyed (the data is moved unchanged, and AC09's per-taxpayer keys stay valid). The
 * workspace keeps working under a grant the claim gives its owner (the delegable scopes, the last
 * [IdentityProperties.ManagedClients.grantPastYears] years and this one, the longest grant), which the client may revoke
 * like any other; an archived client's claim gives none. An address that already has an account is 409
 * `account_exists`: an existing account cannot take over another taxpayer yet (owner decision). Unknown, used or
 * expired codes and another address are all 404 `claim_not_found`.
 */
@Service
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
class ClientClaimService(
    private val users: UserRepository,
    private val stores: ClaimStores,
    private val encoder: PasswordEncoder,
    private val consents: SignUpConsentRecorder,
    private val userEvents: UserEventRecorder,
    private val flags: FeatureFlags,
    private val props: IdentityProperties,
    private val clock: java.time.Clock,
) {
    private val log = LoggerFactory.getLogger(ClientClaimService::class.java)
    private val zone: ZoneId = ZoneId.of(props.delegation.zone)

    @Transactional
    fun claim(request: ClaimSignUp): ClaimOutcome {
        if (!flags.enabled(FeatureFlags.MANAGED_CLIENTS)) throw NotFoundException()
        val now = clock.instant()
        val email = request.email.trim().lowercase()
        val claim = stores.claims.lockOpen(OneTimeTokens.hash(request.code)) ?: throw notFound()
        if (!now.isBefore(claim.expiresAt) || claim.emailHash != EmailHashes.of(email)) throw notFound()
        val client = stores.clients.lockForClaim(claim.taxpayerId)?.takeIf { it.claimedAt == null } ?: throw notFound()
        if (!UserService.isAcceptablePassword(request.password, email)) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "weak_password", "Choose a longer or less common password")
        }
        if (users.findByEmail(email) != null) throw accountExists()
        val accountId = client.taxpayerId
        try {
            users.insert(accountId, email, encoder.encode(request.password))
        } catch (_: DuplicateKeyException) {
            throw accountExists()
        }
        users.markVerified(accountId)
        consents.acceptAtSignUp(accountId, request.acceptedOn)
        stores.clients.markClaimed(accountId, now)
        stores.claims.markUsed(claim.id, now)
        stores.claims.cancelOpen(accountId)
        val grant = if (client.archivedAt == null) grantFor(client, now) else null
        userEvents.userRegistered(accountId)
        userEvents.userVerified(accountId)
        stores.taxpayerEvents.record(TaxpayerEvents.CLAIMED, accountId, client.workspaceId, accountId)
        log.info("managed client claimed taxpayer={} workspace={} grant={}", accountId, client.workspaceId, grant?.id)
        return ClaimOutcome(accountId, grant?.id)
    }

    /** The workspace owner's grant from the new account; none when the workspace has no owner any more. */
    private fun grantFor(
        client: ManagedClientEntity,
        now: Instant,
    ): DelegationGrant? {
        val owner = stores.clients.ownerOf(client.workspaceId) ?: return null
        val today = now.atZone(zone).toLocalDate()
        val terms =
            GrantTerms(
                scopes = Scopes.ALL_DELEGABLE,
                taxYears = (today.year - props.managedClients.grantPastYears..today.year).toSet(),
                countries =
                    props.delegation.countries
                        .map { it.uppercase() }
                        .toSet(),
                expiresAt =
                    today
                        .plusMonths(props.delegation.maxGrantMonths)
                        .plusDays(1)
                        .atStartOfDay(zone)
                        .toInstant(),
            )
        val grant = DelegationGrant(UUID.randomUUID(), client.taxpayerId, owner, terms, GrantStatus.ACTIVE, now, null, null)
        stores.grants.insert(grant, invitationId = null)
        stores.grantEvents.created(grant)
        return grant
    }

    private fun notFound() = NotFoundException(CLAIM_NOT_FOUND)

    private fun accountExists() = ConflictException(ACCOUNT_EXISTS, "This address already has an account")

    companion object {
        const val CLAIM_NOT_FOUND = "claim_not_found"
        const val ACCOUNT_EXISTS = "account_exists"
    }
}
