package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.PortalContactState
import bg.taxfiller.identity.repository.ActiveFirmRepository
import bg.taxfiller.identity.repository.ContactInvitationRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.repository.PortalContactRepository
import bg.taxfiller.identity.repository.SignupOriginRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * Follows `practice.portal.access_changed.v1`: which portal accesses are active, and for whom. A contact token needs an
 * active one ([PortalContactRepository]), so ending the access takes the claim away at the next refresh. An access that
 * ended also ends its open invitations.
 */
@Service
class PortalContactService(
    private val contacts: PortalContactRepository,
    private val invitations: ContactInvitationRepository,
    private val memberships: MembershipRepository,
    private val activeFirms: ActiveFirmRepository,
    private val origins: SignupOriginRepository,
) {
    private val log = LoggerFactory.getLogger(PortalContactService::class.java)

    /**
     * [ended]: the access was removed or deleted (not merely waiting for an answer). An older event changes nothing.
     * [selfSignup] (AF56): practice-service made the access for the account's sign-up from the firm's page; its waiting
     * origins are taken up and name the access, which then counts like an accepted invitation.
     */
    @Transactional
    fun accessChanged(
        state: PortalContactState,
        ended: Boolean,
        selfSignup: Boolean = false,
    ) {
        val before = contacts.findForUpdate(state.firmId, state.portalAccessId)
        if (!contacts.save(state)) return
        if (ended) invitations.cancelOpen(state.firmId, state.portalAccessId, state.changedAt)
        val wasActive = before?.takeIf { it.active }?.accountId
        val isActive = state.accountId?.takeIf { state.active }
        if (selfSignup && isActive != null) origins.markJoined(isActive, state.firmId, state.portalAccessId, state.changedAt)
        if (wasActive != null && wasActive != isActive) leave(wasActive, state.firmId)
        if (isActive != null) enter(isActive, state.firmId)
        log.info("portal access followed firm={} access={} active={}", state.firmId, state.portalAccessId, state.active)
    }

    /** The firm becomes the person's active one when they have none, as when a member joins. */
    private fun enter(
        userId: UUID,
        firmId: UUID,
    ) {
        if (activeFirms.of(userId) == null && contacts.isContact(userId, firmId)) activeFirms.set(userId, firmId)
    }

    /** The firm stops being active unless another access to it, or a membership, remains. */
    private fun leave(
        userId: UUID,
        firmId: UUID,
    ) {
        val stays = contacts.isContact(userId, firmId) || memberships.activeOf(userId, firmId) != null
        if (!stays) activeFirms.clearIf(userId, firmId)
    }
}
