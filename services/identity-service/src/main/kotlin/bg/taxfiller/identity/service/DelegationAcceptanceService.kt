package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.event.GrantEventRecorder
import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.EmailHashes
import bg.taxfiller.identity.model.GrantStatus
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.repository.DelegationGrantRepository
import bg.taxfiller.identity.repository.DelegationInvitationRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Accepting a delegation invitation (N02, N03): the grant goes to the accepting accountant, or with `forFirm` to their
 * active firm (AX04), whose working members may then use it ([FirmGrantPolicy]).
 */
@Service
class DelegationAcceptanceService(
    private val invitations: DelegationInvitationRepository,
    private val grants: DelegationGrantRepository,
    private val users: UserRepository,
    private val grantees: FirmGrantPolicy,
    private val events: GrantEventRecorder,
    private val clock: Clock,
    private val props: IdentityProperties,
) {
    private val log = LoggerFactory.getLogger(DelegationAcceptanceService::class.java)

    /**
     * Turns the invitation into a grant. Refused with 403 `accountant_not_verified` when the account's accountant profile
     * is not verified (N01), `permission_missing` when it has no ACCOUNTANT role or, for [forFirm], no active firm in which it is a partner or an accountant. A code that is unknown, used,
     * cancelled or past its time, or that was sent to another address, is 404 `invitation_not_found`, all alike. An
     * invitation naming a country this environment no longer serves (`delegation.countries`, AC05) is 409
     * `countries_invalid`: the client sends a new one.
     */
    @Transactional
    fun accept(
        accountantUserId: UUID,
        code: String,
        forFirm: Boolean,
    ): DelegationGrant {
        val grantee = grantees.granteeFor(accountantUserId, forFirm)
        val accountant = users.findById(accountantUserId) ?: throw NotFoundException("user_not_found")
        val now = clock.instant()
        val invitation = invitations.findByCodeHashForUpdate(OneTimeTokens.hash(code))
        val usable =
            invitation != null &&
                invitation.isOpen(now) &&
                now.isBefore(invitation.terms.expiresAt) &&
                invitation.clientUserId != accountantUserId &&
                invitation.accountantEmailHash == EmailHashes.of(accountant.email)
        if (!usable) throw NotFoundException(DelegationInvitationService.INVITATION_NOT_FOUND)
        if (!DelegationInvitationService.countriesServed(invitation!!.terms.countries, props.delegation.countries)) {
            throw ProblemException(
                HttpStatus.CONFLICT,
                DelegationInvitationService.COUNTRIES_INVALID,
                "The invitation names a country not served",
            )
        }
        val grant =
            DelegationGrant(
                id = UUID.randomUUID(),
                clientUserId = invitation.clientUserId,
                accountantUserId = accountantUserId,
                terms = invitation.terms,
                status = GrantStatus.ACTIVE,
                createdAt = now,
                revokedAt = null,
                revokedBy = null,
                granteeKind = grantee.kind,
                firmId = grantee.firmId,
            )
        grants.insert(grant, invitation.id)
        invitations.markAccepted(invitation.id, grant.id, now)
        events.created(grant)
        log.info("delegation grant created grant={} invitation={} grantee={}", grant.id, invitation.id, grantee.kind.code)
        return grant
    }
}
