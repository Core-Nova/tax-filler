package bg.taxfiller.identity.service

import bg.taxfiller.identity.event.GrantEventRecorder
import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.GranteeKind
import bg.taxfiller.identity.model.MyDelegations
import bg.taxfiller.identity.repository.DelegationGrantRepository
import bg.taxfiller.identity.repository.DelegationInvitationRepository
import bg.taxfiller.messaging.GrantEndReason
import bg.taxfiller.security.authz.Grant
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Grants (N03): who sees them, who ends them and the clock that ends them. Every end writes
 * `identity.grant.revoked.v1` to the outbox in the same transaction.
 */
@Service
class DelegationGrantService(
    private val grants: DelegationGrantRepository,
    private val invitations: DelegationInvitationRepository,
    private val events: GrantEventRecorder,
    private val guard: PermissionGuard,
    private val firmGrants: FirmGrantPolicy,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(DelegationGrantService::class.java)

    /**
     * The grants the person gave and holds, and the invitations they sent that are still open. Held are their own
     * accountant grants and the grants to their active firm (AX04), while their membership of it is active.
     */
    @Transactional(readOnly = true)
    fun mine(userId: UUID): MyDelegations {
        val own = grants.listHeld(userId).filter { it.granteeKind == GranteeKind.ACCOUNTANT }
        val firm = firmGrants.heldFirm(userId)?.let { grants.listHeldByFirm(it) }.orEmpty()
        return MyDelegations(
            given = grants.listGiven(userId),
            held = (own + firm).sortedByDescending { it.createdAt },
            openInvitations = invitations.listOpen(userId, clock.instant()),
        )
    }

    /**
     * Ends a grant. The client may (in person, or a delegate under this very grant: `ownGrant`), and so may the accountant
     * who holds it, with their own token: they are asked as the delegate of that grant would be. A grant to a firm is
     * ended by an active partner of that firm (AX04), asked the same way. Anyone else gets 404
     * `grant_not_found`, recorded as a `not_found` decision. A grant that already ended is left alone (204 either way).
     */
    @Transactional
    fun revoke(
        caller: Subject.Person,
        grantId: String,
    ) {
        val id = runCatching { UUID.fromString(grantId) }.getOrNull()
        val grant = id?.let { grants.findById(it) }
        if (grant == null || !isParty(caller, grant)) {
            guard.requireFound(caller, grantId)
        }
        if (!grant.isLive(clock.instant())) return
        guard.require(asRevoker(caller, grant), listOf(Permission.GRANT_REVOKE), resourceOf(grant), GRANT_NOT_FOUND)
        val by = UUID.fromString(caller.actor ?: caller.sub)
        val ended = grants.revoke(grant.id, clock.instant(), by) ?: return
        events.ended(ended, GrantEndReason.REVOKED, by)
        log.info("delegation grant revoked grant={} by={}", grant.id, by)
    }

    /** Ends every live grant the user gave or holds as an accountant (account deletion; a firm's grants stay); returns how many. */
    @Transactional
    fun endAllOf(userId: UUID): Int {
        val ended = grants.listActiveOf(userId).mapNotNull { grants.revoke(it.id, clock.instant(), userId) }
        ended.forEach { events.ended(it, GrantEndReason.REVOKED, userId) }
        return ended.size
    }

    /** Marks the grants whose end has come as expired, in batches; returns how many. Called by the expiry job. */
    @Transactional
    fun expireDue(): Int {
        val ended = grants.expireDue(clock.instant(), EXPIRY_BATCH)
        ended.forEach { events.ended(it, GrantEndReason.EXPIRED, null) }
        if (ended.isNotEmpty()) log.info("delegation grants expired count={}", ended.size)
        return ended.size
    }

    private fun isParty(
        caller: Subject.Person,
        grant: DelegationGrant,
    ): Boolean {
        if (caller.sub == grant.clientUserId.toString()) return true
        if (caller.actor != null) return false
        if (grant.granteeKind == GranteeKind.ACCOUNTANT) return caller.sub == grant.accountantUserId.toString()
        return runCatching { UUID.fromString(caller.sub) }.getOrNull()?.let { firmGrants.isFirmPartner(grant, it) } == true
    }

    /** The accountant (or the firm's partner) with their own token is asked as the delegate of this grant; the client as they are. */
    private fun asRevoker(
        caller: Subject.Person,
        grant: DelegationGrant,
    ): Subject.Person {
        if (caller.sub == grant.clientUserId.toString()) return caller
        return caller.copy(sub = grant.clientUserId.toString(), actor = caller.sub, grant = asGrant(grant))
    }

    private fun PermissionGuard.requireFound(
        caller: Subject.Person,
        grantId: String,
    ): Nothing {
        notFound(caller, listOf(Permission.GRANT_REVOKE), GRANT_TYPE, grantId)
        throw NotFoundException(GRANT_NOT_FOUND)
    }

    companion object {
        const val GRANT_TYPE = "grant"
        const val GRANT_NOT_FOUND = "grant_not_found"
        private const val EXPIRY_BATCH = 200

        /** The grant as the decision function reads it. */
        fun asGrant(grant: DelegationGrant): Grant =
            Grant(
                id = grant.id.toString(),
                scopes = grant.terms.scopes,
                taxYears = grant.terms.taxYears,
                expiresAt = grant.terms.expiresAt,
                countries = grant.terms.countries,
            )

        /** The grant record: its id, owned by the client. */
        fun resourceOf(grant: DelegationGrant): Resource = Resource(GRANT_TYPE, grant.id.toString(), owner = grant.clientUserId.toString())
    }
}
