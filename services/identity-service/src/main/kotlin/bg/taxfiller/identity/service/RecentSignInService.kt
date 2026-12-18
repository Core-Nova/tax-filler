package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.identity.repository.AuthorizationSessionRepository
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
import java.util.UUID

/**
 * "Signed in recently" (G17): when the person last proved who they are in one of their own sessions (`sid` of the token),
 * kept by identity on the session row, never taken from anything the client sends. A sign-in counts from the moment it
 * happened (single sign-on keeps the browser's sign-in time), a re-authentication moves it on.
 */
interface RecentSignIn {
    /** Records the sign-in behind the new session [sessionId] (the moment the browser signed in). */
    fun recordSignIn(
        sessionId: String,
        signedInAt: Instant,
    )

    /** Records a re-authentication in the person's own session; false when [sessionId] is not one of theirs. */
    fun recordReauthentication(
        userId: UUID,
        sessionId: String,
    ): Boolean

    /** True when [userId] proved who they are in their own session [sessionId] within the window. */
    fun isRecent(
        userId: UUID,
        sessionId: String?,
    ): Boolean

    /** Refuses with 403 `reauthentication_required` unless [isRecent]. */
    fun require(
        userId: UUID,
        sessionId: String?,
    ) {
        if (!isRecent(userId, sessionId)) throw ForbiddenException(REAUTHENTICATION_REQUIRED)
    }

    companion object {
        const val REAUTHENTICATION_REQUIRED = "reauthentication_required"
    }
}

@Service
class RecentSignInService(
    private val sessions: AuthorizationSessionRepository,
    private val accounts: AccountErasureRepository,
    private val encoder: PasswordEncoder,
    private val props: IdentityProperties,
    private val clock: Clock,
) : RecentSignIn {
    private val log = LoggerFactory.getLogger(RecentSignInService::class.java)

    override fun recordSignIn(
        sessionId: String,
        signedInAt: Instant,
    ) = sessions.recordAuthentication(sessionId, signedInAt)

    override fun recordReauthentication(
        userId: UUID,
        sessionId: String,
    ): Boolean = sessions.recordReauthentication(userId.toString(), sessionId, clock.instant())

    override fun isRecent(
        userId: UUID,
        sessionId: String?,
    ): Boolean {
        if (sessionId.isNullOrBlank()) return false
        val at = sessions.authenticatedAt(userId.toString(), sessionId) ?: return false
        return !at.isBefore(clock.instant().minus(props.sessions.recentSignIn))
    }

    /**
     * The password again, in the person's own session [sessionId]; returns until when that counts as recent. A wrong password
     * counts like a failed sign-in (five lock the account for a while), so it is kept when the request fails.
     */
    @Transactional(noRollbackFor = [ProblemException::class])
    fun confirmPassword(
        userId: UUID,
        sessionId: String?,
        password: String,
    ): Instant {
        if (sessionId.isNullOrBlank()) throw ConflictException("session_required", "A signed-in session is required")
        val account = accounts.find(userId)?.takeIf { it.status != STATUS_DELETED } ?: throw NotFoundException("user_not_found")
        val now = clock.instant()
        if (account.lockedUntil?.isAfter(now) == true) {
            throw ProblemException(HttpStatus.TOO_MANY_REQUESTS, "too_many_attempts", "Try again later")
        }
        if (!account.passwordHash.startsWith(PASSWORD_HASH_PREFIX)) throw ConflictException("no_password", "The account has no password")
        if (!encoder.matches(password, account.passwordHash)) {
            accounts.recordFailedConfirmation(account.id, MAX_FAILURES, LOCK_FOR)
            log.info("reauthentication refused {}", userId)
            throw ForbiddenException("wrong_password")
        }
        if (!sessions.recordReauthentication(userId.toString(), sessionId, now)) throw NotFoundException("session_not_found")
        log.info("reauthenticated with password {}", userId)
        return now.plus(props.sessions.recentSignIn)
    }

    private companion object {
        const val PASSWORD_HASH_PREFIX = "\$argon2"
        const val STATUS_DELETED = "deleted"
        const val MAX_FAILURES = 5
        val LOCK_FOR: Duration = Duration.ofMinutes(15)
    }
}
