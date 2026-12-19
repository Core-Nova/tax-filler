package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.DeletableAccountEntity
import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.identity.model.DeletionRequester
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.identity.repository.ManagedClientRepository
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * Deletes an account at its owner's request (M14). Only the owner in person, with a fresh password
 * confirmation, or, for an account without a password, a fresh Google sign-in of its linked Google account recorded by
 * [AccountReauthenticationService] from the same session; never a delegate. One transaction turns the account into a tombstone, removes everything
 * hanging off it, ends its delegation grants and writes `user.deleted` to the outbox; then every session of the account is ended.
 * While the person's own workspace holds managed clients that never claimed their account (archived ones included), the
 * deletion is refused with 409 `workspace_holds_clients` (AC06): the clients' records are not the accountant's to erase,
 * and they can neither be handed over nor deleted yet. The last active partner of a firm that has other active members is
 * refused with 409 `last_partner`; otherwise every firm membership ends like a deactivation ([MembershipErasureService]).
 */
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
@Service
class AccountDeletionService(
    private val accounts: AccountErasureRepository,
    private val encoder: PasswordEncoder,
    private val reauthentication: AccountReauthenticationService,
    private val events: UserEventRecorder,
    private val sessions: UserSessions,
    private val grants: DelegationGrantService,
    private val managedClients: ManagedClientRepository,
    private val firms: MembershipErasureService,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(AccountDeletionService::class.java)

    /**
     * Returns the deletion time. A wrong password counts like a failed sign-in, so it is kept when the request fails. [password]
     * is null or blank only for an account without one, which needs a live re-authentication proof of this session instead.
     */
    @Transactional(noRollbackFor = [ProblemException::class])
    fun delete(
        requester: DeletionRequester,
        password: String?,
    ): Instant {
        if (requester.delegated) throw ForbiddenException(DenyReason.OWNER_IN_PERSON_REQUIRED.code)
        val account = accounts.find(requester.userId) ?: throw NotFoundException("user_not_found")
        if (account.status == STATUS_DELETED) throw ConflictException("already_deleted", "This account is already deleted")
        val now = clock.instant()
        if (account.lockedUntil?.isAfter(now) == true) {
            throw ProblemException(HttpStatus.TOO_MANY_REQUESTS, "too_many_attempts", "Try again later")
        }
        confirmPerson(requester, account, password)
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
        // in-memory sessions: ended now; access tokens already issued expire within their 10 minutes
        sessions.revokeAll(account.id)
        log.info("account deleted {}", account.id)
        return now
    }

    /** The proof of the person: the password when the account has one, else a fresh Google re-authentication of this session. */
    private fun confirmPerson(
        requester: DeletionRequester,
        account: DeletableAccountEntity,
        password: String?,
    ) {
        if (!account.passwordHash.startsWith(PASSWORD_HASH_PREFIX)) {
            if (!reauthentication.consume(account.id, requester.sessionId)) {
                throw ForbiddenException("reauthentication_required")
            }
            return
        }
        if (password.isNullOrBlank()) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "The password is required")
        }
        if (!encoder.matches(password, account.passwordHash)) {
            accounts.recordFailedConfirmation(account.id, MAX_FAILURES, LOCK_FOR)
            throw ForbiddenException("wrong_password")
        }
    }

    private companion object {
        const val PASSWORD_HASH_PREFIX = "\$argon2"
        const val STATUS_DELETED = "deleted"
        const val MAX_FAILURES = 5
        val LOCK_FOR: Duration = Duration.ofMinutes(15)
    }
}
