package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.DeletableAccountEntity
import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.identity.repository.ManagedClientRepository
import bg.taxfiller.web.ConflictException
import org.springframework.stereotype.Service
import java.time.Instant

/**
 * The one path that erases an account (M14), shared by "Delete my account" ([AccountDeletionService], after the person
 * proved who they are) and the inactivity purge (V17, [InactiveAccountPurgeService]), so every service erases through the
 * same `user.deleted`. Runs in the caller's transaction: tombstone, dependent rows, `user.deleted` to the outbox, firm
 * memberships ended, grants ended, sessions ended. Refuses with 409 `workspace_holds_clients` (AC06) and `last_partner`
 * (AX04) before anything is written, and `already_deleted` when a concurrent caller won.
 */
@Service
class AccountErasureService(
    private val accounts: AccountErasureRepository,
    private val events: UserEventRecorder,
    private val sessions: UserSessions,
    private val grants: DelegationGrantService,
    private val managedClients: ManagedClientRepository,
    private val firms: MembershipErasureService,
) {
    /** Erases [account] at [now]; the caller holds the transaction and has already checked who asks. */
    fun erase(
        account: DeletableAccountEntity,
        now: Instant,
    ) {
        // AC06 (A-AC-03d): a workspace's managed clients are not the owner's to erase, and there is no transfer yet
        if (managedClients.unclaimedInOwnWorkspace(account.id) > 0) {
            throw ConflictException("workspace_holds_clients", "Your workspace still holds clients")
        }
        // AX04: the last partner of a firm with other active members hands the role on first (409 last_partner)
        firms.requireNoFirmLeftWithoutPartner(account.id)
        if (!accounts.markDeleted(account.id, now)) throw ConflictException("already_deleted", "This account is already deleted")
        accounts.deleteDependents(account.id)
        events.userDeleted(account.id, now)
        // memberships end as a deactivation does (identity.member.deactivated.v1); absences, covers, invitations go too
        firms.leaveAll(account.id, account.emailHash)
        // grants given or held end with the account (identity.grant.revoked.v1 for each)
        grants.endAllOf(account.id)
        // sessions: ended now; access tokens already issued expire within their 10 minutes
        sessions.revokeAll(account.id)
    }
}
