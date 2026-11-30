package bg.taxfiller.identity.service

import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.identity.model.DeletionRequester
import bg.taxfiller.identity.repository.AccountErasureRepository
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
 * confirmation; never a delegate. One transaction turns the account into a tombstone, removes everything
 * hanging off it, ends its delegation grants and writes `user.deleted` to the outbox; then every session of the account is ended.
 */
@Service
class AccountDeletionService(
    private val accounts: AccountErasureRepository,
    private val encoder: PasswordEncoder,
    private val events: UserEventRecorder,
    private val sessions: UserSessions,
    private val grants: DelegationGrantService,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(AccountDeletionService::class.java)

    /** Returns the deletion time. A wrong password counts like a failed sign-in, so it is kept when the request fails. */
    @Transactional(noRollbackFor = [ProblemException::class])
    fun delete(
        requester: DeletionRequester,
        password: String,
    ): Instant {
        if (requester.delegated) throw ForbiddenException(DenyReason.OWNER_IN_PERSON_REQUIRED.code)
        val account = accounts.find(requester.userId) ?: throw NotFoundException("user_not_found")
        if (account.status == STATUS_DELETED) throw ConflictException("already_deleted", "This account is already deleted")
        val now = clock.instant()
        if (account.lockedUntil?.isAfter(now) == true) {
            throw ProblemException(HttpStatus.TOO_MANY_REQUESTS, "too_many_attempts", "Try again later")
        }
        if (!encoder.matches(password, account.passwordHash)) {
            accounts.recordFailedConfirmation(account.id, MAX_FAILURES, LOCK_FOR)
            throw ForbiddenException("wrong_password")
        }
        if (!accounts.markDeleted(account.id, now)) throw ConflictException("already_deleted", "This account is already deleted")
        accounts.deleteDependents(account.id)
        events.userDeleted(account.id, now)
        // grants given or held end with the account (identity.grant.revoked.v1 for each)
        grants.endAllOf(account.id)
        // in-memory sessions: ended now; access tokens already issued expire within their 10 minutes
        sessions.revokeAll(account.id)
        log.info("account deleted {}", account.id)
        return now
    }

    private companion object {
        const val STATUS_DELETED = "deleted"
        const val MAX_FAILURES = 5
        val LOCK_FOR: Duration = Duration.ofMinutes(15)
    }
}
